"""
Authentication utilities — password hashing, JWT tokens, and
email / password validation. Rules are kept in one place so the
backend is the single source of truth (the frontend mirrors them
for live UX feedback only).
"""
import os
import re
import bcrypt
import jwt
from datetime import datetime, timedelta, timezone
from dotenv import load_dotenv
from fastapi import Depends, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), ".env"), override=True)

JWT_SECRET = os.getenv("JWT_SECRET", "careernode-dev-secret-change-me")
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_DAYS = 7

# ── Validation rules (mirrored on the frontend) ─────────────────────
EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")

PASSWORD_RULES = [
    (r".{8,}",        "At least 8 characters"),
    (r"[A-Z]",        "One uppercase letter (A–Z)"),
    (r"[a-z]",        "One lowercase letter (a–z)"),
    (r"[0-9]",        "One number (0–9)"),
    (r"[^A-Za-z0-9]", "One special character (!@#$…)"),
]


def is_valid_email(email: str) -> bool:
    return bool(email) and bool(EMAIL_RE.match(email.strip()))


def password_errors(password: str) -> list[str]:
    """Returns the list of unmet rule descriptions (empty = valid)."""
    if not password:
        return [desc for _, desc in PASSWORD_RULES]
    return [desc for pattern, desc in PASSWORD_RULES if not re.search(pattern, password)]


# ── Password hashing ────────────────────────────────────────────────
def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


# ── JWT ─────────────────────────────────────────────────────────────
def create_access_token(user: dict) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user["id"]),
        "email": user["email"],
        "name": user.get("name"),
        "iat": now,
        "exp": now + timedelta(days=JWT_EXPIRE_DAYS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.PyJWTError:
        return None


# ── FastAPI dependency — require a valid bearer token on any route ──
_bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(creds: HTTPAuthorizationCredentials = Depends(_bearer_scheme)) -> dict:
    if creds is None:
        raise HTTPException(status_code=401, detail="Not authenticated. Please sign in.")
    payload = decode_access_token(creds.credentials)
    if payload is None:
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")
    return {"id": int(payload["sub"]), "email": payload["email"], "name": payload.get("name")}
