from typing import Literal, Optional

from pydantic import BaseModel, model_validator

Role = Literal["judge", "lscso", "civilian"]


class User(BaseModel):
    id: str
    discord_id: str
    discord_username: str
    display_name: str
    avatar_url: Optional[str] = None
    role: Role  # primary role (badge)
    roles: list[Role] = []  # every department role held (a judge can also be LSPD)

    @model_validator(mode="after")
    def default_roles(self):
        if not self.roles:
            self.roles = [self.role]
        return self


class AuthUrlResponse(BaseModel):
    auth_url: str
    state: str
    redirect_uri: str


class CallbackRequest(BaseModel):
    code: str
    state: str


class ClaimRequest(BaseModel):
    state: str


class AuthResult(BaseModel):
    ok: bool
    user: User


class ConfigStatus(BaseModel):
    configured: bool
    missing: list[str]
    bot_invite_url: Optional[str] = None
