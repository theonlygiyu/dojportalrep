"""Test helper (NOT an endpoint): creates test users + session tokens for the `doj_session`
cookie, so the app can be exercised without a real Discord login. Run: python make_test_session.py"""

import asyncio
import os
import sys
from datetime import datetime, timedelta, timezone

from lib.db import db  # also loads backend/.env

USERS = [
    {"id": "test-judge", "discord_id": "100000000000000001", "discord_username": "test_judge",
     "display_name": "Hon. Test Judge", "avatar_url": None, "role": "judge", "roles": ["judge"],
     "token": "test-judge-session-token"},
    {"id": "test-judge2", "discord_id": "100000000000000004", "discord_username": "test_judge2",
     "display_name": "Hon. Second Judge", "avatar_url": None, "role": "judge", "roles": ["judge"],
     "token": "test-judge2-session-token"},
    {"id": "test-lscso", "discord_id": "100000000000000003", "discord_username": "test_deputy",
     "display_name": "Deputy Test", "avatar_url": None, "role": "lscso", "roles": ["lscso"],
     "token": "test-lscso-session-token"},
    {"id": "test-civ", "discord_id": "100000000000000002", "discord_username": "test_civilian",
     "display_name": "Test Civilian", "avatar_url": None, "role": "civilian", "roles": ["civilian"],
     "token": "test-civilian-session-token"},
]


def _is_local_db() -> bool:
    url = os.environ.get("MONGO_URL", "")
    return "localhost" in url or "127.0.0.1" in url


async def main() -> None:
    # Known, fixed tokens: only ever allowed against the in-pod preview database.
    if not _is_local_db():
        sys.exit("Refusing to create test sessions: MONGO_URL is not a local preview database.")
    now = datetime.now(timezone.utc)
    for u in USERS:
        u = dict(u)
        token = u.pop("token")
        await db.users.update_one({"id": u["id"]}, {"$set": u}, upsert=True)
        await db.sessions.update_one(
            {"token": token},
            {"$set": {"token": token, "user_id": u["id"], "created_at": now, "expires_at": now + timedelta(days=30)}},
            upsert=True,
        )
        print(f"{u['role']}: doj_session={token}")


if __name__ == "__main__":
    asyncio.run(main())
