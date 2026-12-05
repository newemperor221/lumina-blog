"""Runtime configuration loaded from environment variables."""

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"
DATA_DIR = Path(os.environ.get("BLOG_DATA_DIR", str(BASE_DIR / "data"))).resolve()
UPLOADS_DIR = DATA_DIR / "uploads"
DB_PATH = DATA_DIR / "blog.db"

HOST = os.environ.get("BLOG_HOST", "0.0.0.0")
PORT = int(os.environ.get("BLOG_PORT", os.environ.get("PORT", "8000")))

# Optional environment overrides for initial bootstrap / container config
ENV_ADMIN_PASSWORD = os.environ.get("BLOG_ADMIN_PASSWORD", "").strip()
ENV_API_KEY = os.environ.get("BLOG_API_KEY", "").strip()
ENV_SECRET_KEY = os.environ.get("BLOG_SECRET_KEY", "").strip()
ENV_SITE_TITLE = os.environ.get("BLOG_SITE_TITLE", "").strip()

MAX_UPLOAD_BYTES = int(os.environ.get("BLOG_MAX_UPLOAD_MB", "8")) * 1024 * 1024
SESSION_TTL_SECONDS = 7 * 24 * 3600  # 7 days
