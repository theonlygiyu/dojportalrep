import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from lib import discord
from lib.auth import create_session, current_user, destroy_session
from lib.db import db
from models.user import AuthResult, AuthUrlResponse, CallbackRequest, ClaimRequest, ConfigStatus, User

router = APIRouter(prefix="/auth", tags=["auth"])
STATE_TTL = timedelta(minutes=15)


@router.get("/config", response_model=ConfigStatus)
async def config_status():
    missing = discord.missing_config()
    return ConfigStatus(configured=not missing, missing=missing, bot_invite_url=discord.bot_invite_url())


@router.get("/discord/url", response_model=AuthUrlResponse)
async def discord_url(redirect_uri: str):
    discord.require_config()
    if not redirect_uri.startswith(("https://", "http://localhost")) or not redirect_uri.endswith("/discord-connect"):
        raise HTTPException(status_code=400, detail="Invalid redirect URI")
    state = secrets.token_urlsafe(24)
    await db.oauth_states.insert_one(
        {
            "state": state,
            "redirect_uri": redirect_uri,
            "status": "pending",
            "user_id": None,
            "created_at": datetime.now(timezone.utc),
        }
    )
    return AuthUrlResponse(auth_url=discord.build_auth_url(redirect_uri, state), state=state, redirect_uri=redirect_uri)


async def _load_state(state: str) -> dict:
    doc = await db.oauth_states.find_one({"state": state})
    if not doc:
        raise HTTPException(status_code=400, detail="This sign-in link is invalid or was already used. Please try again.")
    if doc["created_at"].replace(tzinfo=timezone.utc) + STATE_TTL < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="This sign-in attempt expired. Please try again.")
    return doc


@router.post("/discord/callback", response_model=AuthResult)
async def discord_callback(body: CallbackRequest, response: Response):
    discord.require_config()
    st = await _load_state(body.state)
    if st["status"] != "pending":
        raise HTTPException(status_code=400, detail="This sign-in link was already used. Please try again.")
    # Mark used first so a replayed code can't race in.
    await db.oauth_states.update_one({"state": body.state}, {"$set": {"status": "exchanging"}})
    try:
        token = await discord.exchange_code(body.code, st["redirect_uri"])
        du = await discord.fetch_user(token)
        role_ids = await discord.fetch_member_roles(du["id"])
    except HTTPException as exc:
        await db.oauth_states.update_one({"state": body.state}, {"$set": {"status": "failed", "error": exc.detail}})
        raise

    roles = discord.map_roles(role_ids)
    existing = await db.users.find_one({"discord_id": du["id"]}, {"_id": 0})
    user = User(
        id=existing["id"] if existing else str(uuid.uuid4()),
        discord_id=du["id"],
        discord_username=du.get("username", ""),
        display_name=du.get("global_name") or du.get("username", ""),
        avatar_url=discord.avatar_url(du),
        role=roles[0],  # type: ignore[arg-type]
        roles=roles,  # type: ignore[arg-type]
    )
    await db.users.update_one(
        {"discord_id": user.discord_id},
        {"$set": {**user.model_dump(), "last_login": datetime.now(timezone.utc)}},
        upsert=True,
    )
    await db.oauth_states.update_one(
        {"state": body.state}, {"$set": {"status": "completed", "user_id": user.id}}
    )
    await create_session(response, user.id)
    return AuthResult(ok=True, user=user)


@router.post("/discord/claim", response_model=AuthResult)
async def discord_claim(body: ClaimRequest, response: Response):
    """Lets the framed preview pick up a sign-in that finished in another tab."""
    st = await _load_state(body.state)
    if st["status"] == "failed":
        raise HTTPException(status_code=400, detail=st.get("error") or "Sign-in failed in the Discord tab. Please try again.")
    if st["status"] != "completed" or not st.get("user_id"):
        raise HTTPException(status_code=409, detail="Not connected yet")
    res = await db.oauth_states.update_one(
        {"state": body.state, "status": "completed"}, {"$set": {"status": "claimed"}}
    )
    if res.modified_count != 1:
        raise HTTPException(status_code=400, detail="This sign-in was already used.")
    doc = await db.users.find_one({"id": st["user_id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=400, detail="User not found")
    await create_session(response, st["user_id"])
    return AuthResult(ok=True, user=User(**doc))


@router.get("/me", response_model=User)
async def me(user: User = Depends(current_user)):
    return user


@router.post("/logout")
async def logout(request: Request, response: Response):
    await destroy_session(request, response)
    return {"ok": True}
