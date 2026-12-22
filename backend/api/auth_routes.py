"""
JWT authentication endpoints: signup, login, and current-user lookup.
"""
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel

from backend.tools import auth
from backend.tools.auth import get_current_user
from backend.tools.db import get_user_by_email, create_user
from backend.tools.logger import log_api, log_error

router = APIRouter(prefix="/auth", tags=["auth"])


class Credentials(BaseModel):
    email: str
    password: str


class SignupCredentials(Credentials):
    name: str | None = None


def _validate(email: str, password: str):
    if not auth.is_valid_email(email):
        raise HTTPException(status_code=422, detail="Please enter a valid email address.")
    errors = auth.password_errors(password)
    if errors:
        raise HTTPException(status_code=422, detail="Password does not meet the requirements: " + "; ".join(errors))


def _public_user(user: dict) -> dict:
    return {"id": user["id"], "email": user["email"], "name": user.get("name")}


@router.post("/signup")
def signup(body: SignupCredentials):
    email = body.email.strip().lower()
    log_api("/auth/signup", f"Signup attempt for {email}")
    _validate(email, body.password)

    if get_user_by_email(email):
        raise HTTPException(status_code=409, detail="An account with this email already exists. Please sign in.")

    name = (body.name or email.split("@")[0]).strip()
    hashed = auth.hash_password(body.password)
    user = create_user(email, hashed, name)
    if user is None:
        log_error("/auth/signup", "Could not create user (DB error or duplicate).")
        raise HTTPException(status_code=500, detail="Could not create account. Please try again.")

    token = auth.create_access_token(user)
    return {"token": token, "user": _public_user(user)}


@router.post("/login")
def login(body: Credentials):
    email = body.email.strip().lower()
    log_api("/auth/login", f"Login attempt for {email}")
    if not auth.is_valid_email(email):
        raise HTTPException(status_code=422, detail="Please enter a valid email address.")

    user = get_user_by_email(email)
    if user is None or not auth.verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    token = auth.create_access_token(user)
    return {"token": token, "user": _public_user(user)}


@router.get("/me")
def me(current_user: dict = Depends(get_current_user)):
    return {"user": current_user}
