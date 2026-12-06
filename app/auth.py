"""Security helpers: scrypt password hashing, HMAC signed sessions, API Key verification, and login rate-limiting."""

import base64
import hashlib
import hmac
import json
import secrets
import time
from collections import defaultdict
from http.cookies import SimpleCookie
from threading import Lock

from .config import SESSION_TTL_SECONDS

COOKIE_NAME = "lmb_session"

# Simple in-memory per-IP login failure rate limiter (10 attempts per 5 minutes)
_login_failures: dict[str, list[float]] = defaultdict(list)
_comment_hits: dict[str, list[float]] = defaultdict(list)
_like_hits: dict[str, list[float]] = defaultdict(list)
_rate_lock = Lock()
_RATE_WINDOW = 300.0
_RATE_MAX_ATTEMPTS = 10


def check_comment_rate_limit(ip: str) -> bool:
    """Allow up to 6 comments per 5 minutes per IP to mitigate spam."""
    now = time.time()
    with _rate_lock:
        recent = [t for t in _comment_hits[ip] if now - t < 300.0]
        _comment_hits[ip] = recent
        if len(recent) >= 6:
            return False
        recent.append(now)
        return True


def check_like_rate_limit(ip: str) -> bool:
    """Allow up to 30 likes per 5 minutes per IP."""
    now = time.time()
    with _rate_lock:
        recent = [t for t in _like_hits[ip] if now - t < 300.0]
        _like_hits[ip] = recent
        if len(recent) >= 30:
            return False
        recent.append(now)
        return True


def hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
    return f"scrypt${base64.b64encode(salt).decode('ascii')}${base64.b64encode(dk).decode('ascii')}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        parts = stored_hash.split("$")
        if len(parts) != 3 or parts[0] != "scrypt":
            return False
        salt = base64.b64decode(parts[1])
        expected = base64.b64decode(parts[2])
        dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
        return hmac.compare_digest(dk, expected)
    except Exception:
        return False


def generate_api_key() -> str:
    return f"lmb_{secrets.token_urlsafe(24)}"


def generate_secret_key() -> str:
    return secrets.token_hex(32)


def create_session_token(secret_key: str) -> str:
    payload = {"role": "admin", "exp": int(time.time()) + SESSION_TTL_SECONDS, "jti": secrets.token_hex(8)}
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(secret_key.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def verify_session_token(token: str, secret_key: str) -> bool:
    if not token or "." not in token:
        return False
    try:
        b64, sig = token.split(".", 1)
        expected = hmac.new(secret_key.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return False
        padding = "=" * (-len(b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(b64 + padding).decode("utf-8"))
        return payload.get("role") == "admin" and int(payload.get("exp", 0)) > int(time.time())
    except Exception:
        return False


def extract_cookie_token(cookie_header: str) -> str:
    if not cookie_header:
        return ""
    cookie = SimpleCookie()
    try:
        cookie.load(cookie_header)
        morsel = cookie.get(COOKIE_NAME)
        return morsel.value if morsel else ""
    except Exception:
        return ""


def is_authenticated(headers, secret_key: str, api_key: str) -> tuple[bool, str]:
    """Check either admin HttpOnly session cookie or AI publishing API Key header."""
    # 1. Check Bearer / X-API-Key header (ideal for AI agents & automation scripts)
    auth_header = headers.get("Authorization", "").strip()
    if auth_header.lower().startswith("bearer "):
        candidate = auth_header[7:].strip()
        if api_key and hmac.compare_digest(candidate, api_key):
            return True, "api_key"

    x_api_key = headers.get("X-API-Key", "").strip()
    if x_api_key and api_key and hmac.compare_digest(x_api_key, api_key):
        return True, "api_key"

    # 2. Check signed admin session cookie
    token = extract_cookie_token(headers.get("Cookie", ""))
    if verify_session_token(token, secret_key):
        return True, "session"

    return False, ""


def check_login_rate_limit(ip: str) -> bool:
    now = time.time()
    with _rate_lock:
        recent = [t for t in _login_failures[ip] if now - t < _RATE_WINDOW]
        _login_failures[ip] = recent
        return len(recent) < _RATE_MAX_ATTEMPTS


def record_login_failure(ip: str) -> None:
    now = time.time()
    with _rate_lock:
        _login_failures[ip].append(now)


def clear_login_failures(ip: str) -> None:
    with _rate_lock:
        _login_failures.pop(ip, None)
