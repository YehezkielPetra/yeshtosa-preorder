from datetime import datetime

from pydantic import BaseModel, EmailStr, Field


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


class AdminUserResponse(BaseModel):
    id: int
    email: EmailStr
    created_at: datetime


class MessageResponse(BaseModel):
    message: str
