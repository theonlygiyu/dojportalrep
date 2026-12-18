"""Cookie sessions: an opaque random token in an httpOnly cookie, mapped to a user in Mongo."""

import secrets
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, Request, Response

from lib.db import db
from models.user import User

COOKIE_NAME = "doj_session"
SESSION_DAYS = 7


async def create_session(response: Response, user_id: str) -> None:
    token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    await db.sessions.insert_one(
        {"token": token, "user_id": user_id, "created_at": now, "expires_at": now + timedelta(days=SESSION_DAYS)}
    )
    # SameSite=None + Secure so the cookie also works when the app is shown inside a preview frame.
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=SESSION_DAYS * 86400,
        httponly=True,
        secure=True,
        samesite="none",
        path="/",
    )


async def destroy_session(request: Request, response: Response) -> None:
    token = request.cookies.get(COOKIE_NAME)
    if token:
        await db.sessions.delete_one({"token": token})
    response.delete_cookie(COOKIE_NAME, path="/", secure=True, samesite="none")


async def current_user(request: Request) -> User:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Not signed in")
    session = await db.sessions.find_one({"token": token})
    if not session:
        raise HTTPException(status_code=401, detail="Session expired")
    expires = session["expires_at"].replace(tzinfo=timezone.utc)
    if expires < datetime.now(timezone.utc):
        await db.sessions.delete_one({"token": token})
        raise HTTPException(status_code=401, detail="Session expired")
    doc = await db.users.find_one({"id": session["user_id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=401, detail="User not found")
    return User(**doc)


async def require_judge(request: Request) -> User:
    user = await current_user(request)
    if "judge" not in user.roles:
        raise HTTPException(status_code=403, detail="Only judges can access the case archive")
    return user
