"""Discord OAuth2 + guild role lookup (via bot token)."""

import logging
import os
from urllib.parse import urlencode

import httpx
from fastapi import HTTPException

API = "https://discord.com/api/v10"
logger = logging.getLogger(__name__)
REQUIRED = [
    "DISCORD_CLIENT_ID",
    "DISCORD_CLIENT_SECRET",
    "DISCORD_BOT_TOKEN",
    "DISCORD_GUILD_ID",
    "DISCORD_JUDGE_ROLE_ID",
    "DISCORD_LSCSO_ROLE_ID",
]


def missing_config() -> list[str]:
    return [k for k in REQUIRED if not os.environ.get(k, "").strip()]


def require_config() -> None:
    missing = missing_config()
    if missing:
        raise HTTPException(
            status_code=503,
            detail=f"Discord sign-in is not configured yet. Missing: {', '.join(missing)}",
        )


def _ids(name: str) -> set[str]:
    return {x.strip() for x in os.environ.get(name, "").split(",") if x.strip()}


def build_auth_url(redirect_uri: str, state: str) -> str:
    params = {
        "client_id": os.environ["DISCORD_CLIENT_ID"].strip(),
        "response_type": "code",
        "redirect_uri": redirect_uri,
        "scope": "identify",
        "state": state,
    }
    return f"https://discord.com/oauth2/authorize?{urlencode(params)}"


async def exchange_code(code: str, redirect_uri: str) -> str:
    data = {
        "client_id": os.environ["DISCORD_CLIENT_ID"].strip(),
        "client_secret": os.environ["DISCORD_CLIENT_SECRET"].strip(),
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": redirect_uri,
    }
    async with httpx.AsyncClient(timeout=15) as http:
        res = await http.post(
            f"{API}/oauth2/token",
            data=data,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
    if res.status_code != 200:
        try:
            body = res.json()
        except ValueError:
            body = {}
        err = body.get("error", "token_error")
        desc = body.get("error_description", res.text[:200])
        raise HTTPException(status_code=400, detail=f"Discord rejected the sign-in ({err}): {desc}")
    return res.json()["access_token"]


async def fetch_user(access_token: str) -> dict:
    async with httpx.AsyncClient(timeout=15) as http:
        res = await http.get(f"{API}/users/@me", headers={"Authorization": f"Bearer {access_token}"})
    if res.status_code != 200:
        raise HTTPException(status_code=400, detail="Could not read your Discord profile")
    return res.json()


async def fetch_member_roles(discord_id: str) -> list[str]:
    guild = os.environ["DISCORD_GUILD_ID"].strip()
    async with httpx.AsyncClient(timeout=15) as http:
        res = await http.get(
            f"{API}/guilds/{guild}/members/{discord_id}",
            headers={"Authorization": f"Bot {os.environ['DISCORD_BOT_TOKEN'].strip()}"},
        )
    code = res.json().get("code") if res.status_code == 404 else None
    if code == 10004:  # Unknown Guild — bot not in server or wrong guild id
        raise HTTPException(
            status_code=502,
            detail="bot_not_in_guild: The DOJ Portal bot isn't in the Empire RP server yet (or the server ID is wrong). A server admin must invite the bot, then sign in again.",
        )
    if res.status_code == 404:
        raise HTTPException(
            status_code=403,
            detail="not_in_guild: You need to join the Empire RP Discord server first, then sign in again.",
        )
    if res.status_code in (401, 403):
        raise HTTPException(
            status_code=502,
            detail="The Empire RP bot can't read server members. Check the bot token and that the bot is in the server.",
        )
    if res.status_code != 200:
        raise HTTPException(status_code=502, detail=f"Discord role check failed ({res.status_code})")
    return res.json().get("roles", [])


def map_roles(role_ids: list[str]) -> list[str]:
    """Every department role held, highest first. Nobody with no role → ['civilian']."""
    roles = set(role_ids)
    out = []
    if roles & _ids("DISCORD_JUDGE_ROLE_ID"):
        out.append("judge")
    if roles & _ids("DISCORD_LSCSO_ROLE_ID"):
        out.append("lscso")
    return out or ["civilian"]


async def send_dm(discord_id: str, content: str) -> bool:
    """DM a user via the bot. False if their DMs are closed or the bot shares no server with them."""
    token = os.environ.get("DISCORD_BOT_TOKEN", "").strip()
    if not token or not discord_id:
        return False
    headers = {"Authorization": f"Bot {token}"}
    try:
        async with httpx.AsyncClient(timeout=15) as http:
            ch = await http.post(f"{API}/users/@me/channels", json={"recipient_id": discord_id}, headers=headers)
            if ch.status_code != 200:
                logger.warning("DM channel open failed %s: %s", ch.status_code, ch.text[:200])
                return False
            msg = await http.post(f"{API}/channels/{ch.json()['id']}/messages", json={"content": content, "allowed_mentions": {"parse": []}}, headers=headers)
            if msg.status_code != 200:
                logger.warning("DM send failed %s: %s", msg.status_code, msg.text[:200])
            return msg.status_code == 200
    except httpx.HTTPError as e:
        logger.warning("DM error: %s", e)
        return False


async def log_to_channel(content: str) -> bool:
    """Post to DISCORD_LOG_CHANNEL_ID if configured (optional)."""
    token = os.environ.get("DISCORD_BOT_TOKEN", "").strip()
    channel = os.environ.get("DISCORD_LOG_CHANNEL_ID", "").strip()
    if not token or not channel:
        return False
    try:
        async with httpx.AsyncClient(timeout=15) as http:
            res = await http.post(
                f"{API}/channels/{channel}/messages", json={"content": content, "allowed_mentions": {"parse": []}}, headers={"Authorization": f"Bot {token}"}
            )
        if res.status_code != 200:
            logger.warning("Log channel post failed %s: %s", res.status_code, res.text[:200])
        return res.status_code == 200
    except httpx.HTTPError as e:
        logger.warning("Log channel error: %s", e)
        return False


def bot_invite_url() -> str | None:
    cid = os.environ.get("DISCORD_CLIENT_ID", "").strip()
    guild = os.environ.get("DISCORD_GUILD_ID", "").strip()
    if not cid:
        return None
    params = {"client_id": cid, "scope": "bot", "permissions": "0"}
    if guild:
        params["guild_id"] = guild
        params["disable_guild_select"] = "true"
    return f"https://discord.com/oauth2/authorize?{urlencode(params)}"


def avatar_url(user: dict) -> str | None:
    if user.get("avatar"):
        return f"https://cdn.discordapp.com/avatars/{user['id']}/{user['avatar']}.png?size=256"
    return None
