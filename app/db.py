"""SQLite WAL data access layer, frontmatter parser, stats, and auto-seeding."""

import json
import math
import re
import sqlite3
from datetime import datetime, timezone
from threading import Lock
from typing import Any

from .auth import generate_api_key, generate_secret_key, hash_password
from .config import (
    DATA_DIR,
    DB_PATH,
    ENV_ADMIN_PASSWORD,
    ENV_API_KEY,
    ENV_SECRET_KEY,
    ENV_SITE_TITLE,
    UPLOADS_DIR,
)
from .seed import SEED_POSTS

_init_lock = Lock()

PUBLIC_SETTING_KEYS = (
    "site_title",
    "site_subtitle",
    "hero_greeting",
    "author_name",
    "author_bio",
    "avatar_url",
    "github_url",
    "email",
    "logo_url",
    "footer_text",
    "about_markdown",
)

DEFAULT_ABOUT_MARKDOWN = """## 你好，很高兴在这里遇见你

这里是我的个人博客，记录我在 **AI 工程、系统运维、开发工具与技术探索** 中的真实思考与实践笔记。

### 我在这里写什么

- **AI 协作与大模型工程**：流式渲染、Agent 工作流、Prompt 与推理优化
- **Linux / 容器 / 运维实战**：Podman、Arch / Debian 折腾、网络安全与自动化脚本
- **工具与效率体系**：把零散的踩坑经验整理成清晰、可复用的长效文章

> [!TIP] 关于内容协作
> 站内不少技术笔记由我提出问题与架构思路、并借助 AI 共同整理润色而成，力求兼具可读性与工程准确度。

### 联系与订阅

欢迎通过页面底部的 **RSS 订阅** 或在文章评论区留言交流！
"""

DEFAULT_SETTINGS = {
    "site_title": ENV_SITE_TITLE or "Object #0",
    "site_subtitle": "AI 工程、系统折腾与代码之外的思考记录",
    "hero_greeting": "你好，这里是 Object #0",
    "author_name": "Object #0",
    "author_bio": "探索 AI 工程、Linux 系统与优雅架构，在代码之内构造对象，在代码之外留存思考。",
    "avatar_url": "/static/avatar.jpg",
    "github_url": "https://github.com/newemperor221",
    "email": "",
    "logo_url": "/static/logo.svg",
    "footer_text": "© Object #0 · oop.im · Powered by LuminaMD",
    "about_markdown": DEFAULT_ABOUT_MARKDOWN,
}


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def slugify(text: str) -> str:
    cleaned = re.sub(r"[^\w\u4e00-\u9fff\s-]+", "", (text or "").strip().lower())
    cleaned = re.sub(r"[\s_]+", "-", cleaned).strip("-")
    return cleaned[:80] or f"note-{int(datetime.now(timezone.utc).timestamp())}"


def calc_text_metrics(markdown: str) -> tuple[int, int]:
    """Count CJK characters + Latin words and compute estimated reading minutes."""
    plain = re.sub(r"```[\s\S]*?```", " ", markdown or "")
    plain = re.sub(r"[#>*`~_\[\]()\-!]+", " ", plain)
    cjk_chars = len(re.findall(r"[\u4e00-\u9fff\u3400-\u4dbf]", plain))
    latin_words = len(re.findall(r"[A-Za-z0-9]+", plain))
    total = cjk_chars + latin_words
    minutes = max(1, math.ceil(total / 320))
    return total, minutes


def extract_summary(markdown: str, max_len: int = 150) -> str:
    """Derive a clean plain-text excerpt from Markdown if no explicit summary is given."""
    text = re.sub(r"```[\s\S]*?```", "", markdown or "")
    text = re.sub(r"\$\$[\s\S]*?\$\$", "", text)
    lines = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or line.startswith(":::") or line.startswith("> [!"):
            continue
        if line.startswith("|") or line.startswith("---") or line.startswith("[^"):
            continue
        cleaned = re.sub(r"::badge\[([^\]]+)\](?:\{[^}]*\})?", r"\1", line)
        cleaned = re.sub(r"!\[[^\]]*\]\([^)]+\)", "", cleaned)
        cleaned = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", cleaned)
        cleaned = re.sub(r"[*_`~=>]+", "", cleaned).strip()
        if cleaned:
            lines.append(cleaned)
        if sum(len(x) for x in lines) >= max_len:
            break
    joined = " ".join(lines).strip()
    return (joined[: max_len - 1] + "…") if len(joined) > max_len else joined


def parse_frontmatter(raw_markdown: str) -> tuple[dict[str, Any], str]:
    """Parse lightweight YAML frontmatter from AI-generated Markdown (`--- ... ---`)."""
    text = (raw_markdown or "").replace("\r\n", "\n")
    m = re.match(r"^---\n([\s\S]*?)\n---\n?", text)
    if not m:
        return {}, text

    meta_block = m.group(1)
    body = text[m.end() :].lstrip("\n")
    meta: dict[str, Any] = {}

    for line in meta_block.splitlines():
        if ":" not in line or line.strip().startswith("#"):
            continue
        key, val = line.split(":", 1)
        key = key.strip().lower()
        val = val.strip()
        if not key:
            continue
        if val.startswith("[") and val.endswith("]"):
            items = [x.strip().strip("'\"") for x in val[1:-1].split(",") if x.strip()]
            meta[key] = items
        elif val.lower() in ("true", "false"):
            meta[key] = val.lower() == "true"
        else:
            meta[key] = val.strip("'\"")

    return meta, body


def extract_first_h1(markdown: str) -> str:
    for line in (markdown or "").splitlines():
        m = re.match(r"^#\s+(.+)$", line.strip())
        if m:
            title = re.sub(r"::badge\[([^\]]+)\](?:\{[^}]*\})?", "", m.group(1))
            return title.strip()
    return ""


def init_db() -> None:
    with _init_lock:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

        with get_conn() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS posts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    slug TEXT NOT NULL UNIQUE,
                    title TEXT NOT NULL,
                    summary TEXT NOT NULL DEFAULT '',
                    content TEXT NOT NULL DEFAULT '',
                    tags TEXT NOT NULL DEFAULT '[]',
                    ai_model TEXT NOT NULL DEFAULT 'AI 协作',
                    cover_image TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'published',
                    pinned INTEGER NOT NULL DEFAULT 0,
                    word_count INTEGER NOT NULL DEFAULT 0,
                    reading_minutes INTEGER NOT NULL DEFAULT 1,
                    views INTEGER NOT NULL DEFAULT 0,
                    likes INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    published_at TEXT
                );

                CREATE INDEX IF NOT EXISTS idx_posts_status_pub
                    ON posts(status, pinned DESC, published_at DESC);

                CREATE TABLE IF NOT EXISTS comments (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    post_id INTEGER NOT NULL,
                    author TEXT NOT NULL,
                    website TEXT NOT NULL DEFAULT '',
                    content TEXT NOT NULL,
                    is_admin INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_comments_post_id
                    ON comments(post_id, created_at ASC);

                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                """
            )

            # Seamless non-destructive migration for existing v1 databases (e.g. live oop.im /data/blog.db)
            existing_cols = {row["name"] for row in conn.execute("PRAGMA table_info(posts)").fetchall()}
            if "cover_image" not in existing_cols:
                conn.execute("ALTER TABLE posts ADD COLUMN cover_image TEXT NOT NULL DEFAULT ''")
            if "likes" not in existing_cols:
                conn.execute("ALTER TABLE posts ADD COLUMN likes INTEGER NOT NULL DEFAULT 0")

            # Seed default public settings if absent
            for k, v in DEFAULT_SETTINGS.items():
                conn.execute("INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)", (k, v))

            # Smoothly upgrade old placeholder defaults to Object #0 + built-in avatar.jpg
            conn.execute(
                "UPDATE settings SET value = ? WHERE key = 'site_title' AND value IN ('Lumina Notes', '星环日志')",
                (DEFAULT_SETTINGS["site_title"],),
            )
            conn.execute(
                "UPDATE settings SET value = ? WHERE key = 'hero_greeting' AND value IN ('你好，欢迎来到我的个人博客', '你好，欢迎来到星环日志')",
                (DEFAULT_SETTINGS["hero_greeting"],),
            )
            conn.execute(
                "UPDATE settings SET value = ? WHERE key = 'site_subtitle' AND value IN ('AI 协作驱动的现代技术笔记、架构拆解与工程实践', '记录 AI 工程实践、系统折腾与技术思考的个人博客', '与 AI 一起，在代码与系统深处记录每一次灵感闪现')",
                (DEFAULT_SETTINGS["site_subtitle"],),
            )
            conn.execute(
                "UPDATE settings SET value = ? WHERE key = 'author_name' AND value IN ('AI 笔记作者', '博主', '星环日志')",
                (DEFAULT_SETTINGS["author_name"],),
            )
            conn.execute(
                "UPDATE settings SET value = ? WHERE key = 'author_bio' AND value IN ('专注大模型工程、前端渲染架构与云原生运维自动化，与 AI 协同沉淀可复用的技术知识库。', '热爱探索 AI 工具链、Linux 系统与优雅的工程架构，用文字与代码记录每一次灵感与实践。', '热爱探索 AI 工具链、Linux 系统与优雅的工程架构，与 AI 协同把零散思考沉淀为长效技术笔记。')",
                (DEFAULT_SETTINGS["author_bio"],),
            )
            conn.execute(
                "UPDATE settings SET value = ? WHERE key = 'footer_text' AND value IN ('Powered by LuminaMD · AI Tech Notes', 'Powered by LuminaMD · 独立博客', '© 星环日志 · oop.im · Powered by LuminaMD')",
                (DEFAULT_SETTINGS["footer_text"],),
            )
            conn.execute(
                "UPDATE settings SET value = ? WHERE key = 'avatar_url' AND value IN ('', 'https://pan.oop.im/api/files/175a1187-3eb2-43d2-9b11-e03a2baf0246/content')",
                (DEFAULT_SETTINGS["avatar_url"],),
            )

            # Env override for site title if explicitly passed
            if ENV_SITE_TITLE:
                conn.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('site_title', ?)", (ENV_SITE_TITLE,))

            # Bootstrap secret key
            existing_secret = _get_setting(conn, "secret_key")
            if ENV_SECRET_KEY:
                conn.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('secret_key', ?)", (ENV_SECRET_KEY,))
            elif not existing_secret:
                conn.execute("INSERT INTO settings(key, value) VALUES ('secret_key', ?)", (generate_secret_key(),))

            # Bootstrap API key
            existing_api_key = _get_setting(conn, "api_key")
            if ENV_API_KEY:
                conn.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('api_key', ?)", (ENV_API_KEY,))
            elif not existing_api_key:
                conn.execute("INSERT INTO settings(key, value) VALUES ('api_key', ?)", (generate_api_key(),))

            # Bootstrap admin password
            existing_pw = _get_setting(conn, "admin_password_hash")
            if ENV_ADMIN_PASSWORD:
                conn.execute(
                    "INSERT OR REPLACE INTO settings(key, value) VALUES ('admin_password_hash', ?)",
                    (hash_password(ENV_ADMIN_PASSWORD),),
                )
                conn.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('is_default_password', '0')")
            elif not existing_pw:
                conn.execute(
                    "INSERT INTO settings(key, value) VALUES ('admin_password_hash', ?)",
                    (hash_password("admin123"),),
                )
                conn.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('is_default_password', '1')")

            # Seed curated AI tech notes only when database has zero posts
            count = conn.execute("SELECT COUNT(*) FROM posts").fetchone()[0]
            if count == 0:
                ts = now_iso()
                for item in SEED_POSTS:
                    wc, mins = calc_text_metrics(item["content"])
                    conn.execute(
                        """
                        INSERT INTO posts (
                            slug, title, summary, content, tags, ai_model,
                            status, pinned, word_count, reading_minutes, views,
                            created_at, updated_at, published_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
                        """,
                        (
                            item["slug"],
                            item["title"],
                            item["summary"],
                            item["content"],
                            json.dumps(item["tags"], ensure_ascii=False),
                            item["ai_model"],
                            item["status"],
                            item["pinned"],
                            wc,
                            mins,
                            ts,
                            ts,
                            ts,
                        ),
                    )
            conn.commit()


def _get_setting(conn: sqlite3.Connection, key: str, default: str = "") -> str:
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else default


def get_auth_secrets() -> tuple[str, str, str]:
    with get_conn() as conn:
        return (
            _get_setting(conn, "secret_key"),
            _get_setting(conn, "api_key"),
            _get_setting(conn, "admin_password_hash"),
        )


def get_public_settings() -> dict[str, str]:
    with get_conn() as conn:
        result = {}
        for k in PUBLIC_SETTING_KEYS:
            result[k] = _get_setting(conn, k, DEFAULT_SETTINGS.get(k, ""))
        return result


def get_admin_settings() -> dict[str, Any]:
    with get_conn() as conn:
        data: dict[str, Any] = get_public_settings()
        data["api_key"] = _get_setting(conn, "api_key")
        data["is_default_password"] = _get_setting(conn, "is_default_password", "0") == "1"
        return data


def update_public_settings(payload: dict[str, Any]) -> dict[str, str]:
    with get_conn() as conn:
        for k in PUBLIC_SETTING_KEYS:
            if k in payload and isinstance(payload[k], str):
                max_len = 20000 if k == "about_markdown" else 400
                conn.execute("INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)", (k, payload[k].strip()[:max_len]))
        conn.commit()
    return get_public_settings()


def update_admin_password(new_password: str) -> None:
    with get_conn() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO settings(key, value) VALUES ('admin_password_hash', ?)",
            (hash_password(new_password),),
        )
        conn.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('is_default_password', '0')")
        conn.commit()


def rotate_api_key() -> str:
    new_key = generate_api_key()
    with get_conn() as conn:
        conn.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('api_key', ?)", (new_key,))
        conn.commit()
    return new_key


def _serialize_post(row: sqlite3.Row, include_content: bool = True, comment_count: int = 0) -> dict[str, Any]:
    try:
        tags = json.loads(row["tags"] or "[]")
    except Exception:
        tags = []
    keys = row.keys()
    data = {
        "id": row["id"],
        "slug": row["slug"],
        "title": row["title"],
        "summary": row["summary"],
        "tags": tags if isinstance(tags, list) else [],
        "ai_model": row["ai_model"],
        "cover_image": row["cover_image"] if "cover_image" in keys else "",
        "status": row["status"],
        "pinned": bool(row["pinned"]),
        "word_count": row["word_count"],
        "reading_minutes": row["reading_minutes"],
        "views": row["views"],
        "likes": row["likes"] if "likes" in keys else 0,
        "comment_count": row["comment_count"] if "comment_count" in keys else comment_count,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "published_at": row["published_at"],
    }
    if include_content:
        data["content"] = row["content"]
    return data


def _unique_slug(conn: sqlite3.Connection, desired: str, exclude_id: int | None = None) -> str:
    base = slugify(desired)
    candidate = base
    suffix = 2
    while True:
        if exclude_id is None:
            row = conn.execute("SELECT id FROM posts WHERE slug = ?", (candidate,)).fetchone()
        else:
            row = conn.execute("SELECT id FROM posts WHERE slug = ? AND id != ?", (candidate, exclude_id)).fetchone()
        if not row:
            return candidate
        candidate = f"{base}-{suffix}"
        suffix += 1


def list_posts(
    *,
    status: str = "published",
    tag: str = "",
    q: str = "",
    limit: int = 50,
    offset: int = 0,
    include_content: bool = False,
) -> list[dict[str, Any]]:
    clauses = []
    params: list[Any] = []

    if status in ("published", "draft"):
        clauses.append("status = ?")
        params.append(status)

    if q.strip():
        like = f"%{q.strip()}%"
        clauses.append("(title LIKE ? OR summary LIKE ? OR content LIKE ? OR tags LIKE ? OR ai_model LIKE ?)")
        params.extend([like, like, like, like, like])

    if tag.strip():
        # Match exact tag inside JSON array safely
        clauses.append("tags LIKE ?")
        params.append(f'%"{tag.strip()}"%')

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    safe_limit = max(1, min(200, int(limit)))
    safe_offset = max(0, int(offset))

    sql = f"""
        SELECT p.*,
               (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count
        FROM posts p
        {where_sql}
        ORDER BY p.pinned DESC, COALESCE(p.published_at, p.created_at) DESC, p.id DESC
        LIMIT ? OFFSET ?
    """
    params.extend([safe_limit, safe_offset])

    with get_conn() as conn:
        rows = conn.execute(sql, params).fetchall()
    return [_serialize_post(r, include_content=include_content) for r in rows]


def get_post(identifier: str, *, allow_draft: bool = False, increment_views: bool = False) -> dict[str, Any] | None:
    with get_conn() as conn:
        if identifier.isdigit():
            row = conn.execute("SELECT * FROM posts WHERE id = ?", (int(identifier),)).fetchone()
        else:
            row = conn.execute("SELECT * FROM posts WHERE slug = ?", (identifier,)).fetchone()

        if not row:
            return None
        if row["status"] != "published" and not allow_draft:
            return None

        if increment_views and row["status"] == "published":
            conn.execute("UPDATE posts SET views = views + 1 WHERE id = ?", (row["id"],))
            conn.commit()
            row = conn.execute("SELECT * FROM posts WHERE id = ?", (row["id"],)).fetchone()

        comment_count = conn.execute("SELECT COUNT(*) FROM comments WHERE post_id = ?", (row["id"],)).fetchone()[0]
        post = _serialize_post(row, include_content=True, comment_count=comment_count)

        # Fetch adjacent published posts for smooth prev/next reading navigation
        if row["status"] == "published":
            ordered = conn.execute(
                """
                SELECT id, slug, title FROM posts
                WHERE status = 'published'
                ORDER BY pinned DESC, COALESCE(published_at, created_at) DESC, id DESC
                """
            ).fetchall()
            idx = next((i for i, r in enumerate(ordered) if r["id"] == row["id"]), -1)
            if idx != -1:
                post["prev_post"] = (
                    {"slug": ordered[idx - 1]["slug"], "title": ordered[idx - 1]["title"]} if idx > 0 else None
                )
                post["next_post"] = (
                    {"slug": ordered[idx + 1]["slug"], "title": ordered[idx + 1]["title"]}
                    if idx + 1 < len(ordered)
                    else None
                )
        return post


def _normalize_tags(raw_tags: Any) -> list[str]:
    if isinstance(raw_tags, list):
        items = [str(t).strip() for t in raw_tags if str(t).strip()]
    elif isinstance(raw_tags, str):
        items = [t.strip() for t in re.split(r"[,，]", raw_tags) if t.strip()]
    else:
        items = []
    # Deduplicate while preserving order
    seen = set()
    out = []
    for t in items:
        if t not in seen:
            seen.add(t)
            out.append(t[:32])
    return out[:12]


def create_post(payload: dict[str, Any]) -> dict[str, Any]:
    """Create a post from structured JSON OR raw Markdown with optional YAML frontmatter."""
    raw_md = payload.get("markdown")
    fm: dict[str, Any] = {}
    if isinstance(raw_md, str) and raw_md.strip():
        fm, body = parse_frontmatter(raw_md)
        content = body
    else:
        content = str(payload.get("content", ""))

    title = str(payload.get("title") or fm.get("title") or extract_first_h1(content) or "未命名技术笔记").strip()
    summary = str(payload.get("summary") or fm.get("summary") or fm.get("description") or "").strip()
    if not summary:
        summary = extract_summary(content)

    tags = _normalize_tags(payload.get("tags") if payload.get("tags") is not None else fm.get("tags", []))
    ai_model = str(payload.get("ai_model") or fm.get("ai_model") or fm.get("model") or "AI 协作").strip()[:48]
    cover_image = str(payload.get("cover_image") or fm.get("cover_image") or fm.get("cover") or "").strip()[:500]
    status = "draft" if str(payload.get("status") or fm.get("status") or "published").lower() == "draft" else "published"
    pinned = 1 if bool(payload.get("pinned", fm.get("pinned", False))) else 0

    desired_slug = str(payload.get("slug") or fm.get("slug") or title).strip()
    wc, mins = calc_text_metrics(content)
    ts = now_iso()
    pub_ts = ts if status == "published" else None

    with get_conn() as conn:
        slug = _unique_slug(conn, desired_slug)
        cur = conn.execute(
            """
            INSERT INTO posts (
                slug, title, summary, content, tags, ai_model, cover_image,
                status, pinned, word_count, reading_minutes, views, likes,
                created_at, updated_at, published_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)
            """,
            (
                slug,
                title[:200],
                summary[:400],
                content,
                json.dumps(tags, ensure_ascii=False),
                ai_model,
                cover_image,
                status,
                pinned,
                wc,
                mins,
                ts,
                ts,
                pub_ts,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM posts WHERE id = ?", (cur.lastrowid,)).fetchone()
    return _serialize_post(row, include_content=True)


def update_post(post_id: int, payload: dict[str, Any]) -> dict[str, Any] | None:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM posts WHERE id = ?", (post_id,)).fetchone()
        if not existing:
            return None

        content = str(payload.get("content", existing["content"]))
        title = str(payload.get("title", existing["title"])).strip() or existing["title"]
        summary = str(payload.get("summary", existing["summary"])).strip()
        if not summary:
            summary = extract_summary(content)

        tags = (
            _normalize_tags(payload["tags"])
            if "tags" in payload
            else json.loads(existing["tags"] or "[]")
        )
        ai_model = str(payload.get("ai_model", existing["ai_model"])).strip()[:48] or "AI 协作"
        cover_image = str(payload.get("cover_image", existing["cover_image"])).strip()[:500]
        status = (
            "draft"
            if str(payload.get("status", existing["status"])).lower() == "draft"
            else "published"
        )
        pinned = 1 if bool(payload.get("pinned", bool(existing["pinned"]))) else 0

        desired_slug = str(payload.get("slug", existing["slug"])).strip() or title
        slug = (
            existing["slug"]
            if desired_slug == existing["slug"]
            else _unique_slug(conn, desired_slug, exclude_id=post_id)
        )

        wc, mins = calc_text_metrics(content)
        ts = now_iso()
        pub_ts = existing["published_at"] or (ts if status == "published" else None)

        conn.execute(
            """
            UPDATE posts
            SET slug = ?, title = ?, summary = ?, content = ?, tags = ?,
                ai_model = ?, cover_image = ?, status = ?, pinned = ?, word_count = ?,
                reading_minutes = ?, updated_at = ?, published_at = ?
            WHERE id = ?
            """,
            (
                slug,
                title[:200],
                summary[:400],
                content,
                json.dumps(tags, ensure_ascii=False),
                ai_model,
                cover_image,
                status,
                pinned,
                wc,
                mins,
                ts,
                pub_ts,
                post_id,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM posts WHERE id = ?", (post_id,)).fetchone()
    return _serialize_post(row, include_content=True)


def delete_post(post_id: int) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM posts WHERE id = ?", (post_id,))
        conn.commit()
        return cur.rowcount > 0


def increment_post_likes(post_id: int) -> int | None:
    with get_conn() as conn:
        row = conn.execute("SELECT id, likes FROM posts WHERE id = ? AND status = 'published'", (post_id,)).fetchone()
        if not row:
            return None
        new_likes = int(row["likes"] or 0) + 1
        conn.execute("UPDATE posts SET likes = ? WHERE id = ?", (new_likes, post_id))
        conn.commit()
        return new_likes


def list_comments(post_id: int) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT id, post_id, author, website, content, is_admin, created_at
            FROM comments
            WHERE post_id = ?
            ORDER BY created_at ASC, id ASC
            """,
            (post_id,),
        ).fetchall()
    return [
        {
            "id": r["id"],
            "post_id": r["post_id"],
            "author": r["author"],
            "website": r["website"],
            "content": r["content"],
            "is_admin": bool(r["is_admin"]),
            "created_at": r["created_at"],
        }
        for r in rows
    ]


def create_comment(post_id: int, author: str, content: str, website: str = "", is_admin: bool = False) -> dict[str, Any] | None:
    clean_author = (author or "").strip()[:40]
    clean_content = (content or "").strip()[:2000]
    clean_website = (website or "").strip()[:200]
    if clean_website and not re.match(r"^https?://", clean_website, re.I):
        clean_website = ""
    if not clean_author or not clean_content:
        return None

    with get_conn() as conn:
        exists = conn.execute("SELECT id FROM posts WHERE id = ? AND status = 'published'", (post_id,)).fetchone()
        if not exists:
            return None
        ts = now_iso()
        cur = conn.execute(
            """
            INSERT INTO comments (post_id, author, website, content, is_admin, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (post_id, clean_author, clean_website, clean_content, 1 if is_admin else 0, ts),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM comments WHERE id = ?", (cur.lastrowid,)).fetchone()
    return {
        "id": row["id"],
        "post_id": row["post_id"],
        "author": row["author"],
        "website": row["website"],
        "content": row["content"],
        "is_admin": bool(row["is_admin"]),
        "created_at": row["created_at"],
    }


def delete_comment(comment_id: int) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM comments WHERE id = ?", (comment_id,))
        conn.commit()
        return cur.rowcount > 0


def list_tags(include_drafts: bool = False) -> list[dict[str, Any]]:
    counts: dict[str, int] = {}
    sql = "SELECT tags FROM posts" if include_drafts else "SELECT tags FROM posts WHERE status = 'published'"
    with get_conn() as conn:
        for row in conn.execute(sql).fetchall():
            try:
                arr = json.loads(row["tags"] or "[]")
            except Exception:
                arr = []
            for t in arr:
                counts[t] = counts.get(t, 0) + 1
    return [{"name": k, "count": v} for k, v in sorted(counts.items(), key=lambda x: (-x[1], x[0]))]


def get_stats() -> dict[str, Any]:
    with get_conn() as conn:
        pub = conn.execute(
            "SELECT COUNT(*) AS c, COALESCE(SUM(word_count), 0) AS w, COALESCE(SUM(views), 0) AS v FROM posts WHERE status = 'published'"
        ).fetchone()
        drafts = conn.execute("SELECT COUNT(*) AS c FROM posts WHERE status = 'draft'").fetchone()
    tags = list_tags(include_drafts=False)
    return {
        "published_count": pub["c"],
        "draft_count": drafts["c"],
        "total_words": pub["w"],
        "total_views": pub["v"],
        "tag_count": len(tags),
    }
