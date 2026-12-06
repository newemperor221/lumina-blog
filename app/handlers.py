"""HTTP request router, JSON REST API, magic-byte image uploader, RSS feed, and SPA static server."""

import json
import mimetypes
import secrets
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse
from xml.sax.saxutils import escape as xml_escape

from . import auth, db
from .config import MAX_UPLOAD_BYTES, SESSION_TTL_SECONDS, STATIC_DIR, UPLOADS_DIR

# Ensure modern JS/CSS/SVG MIME types on all platforms (including Windows)
mimetypes.add_type("application/javascript; charset=utf-8", ".js")
mimetypes.add_type("application/javascript; charset=utf-8", ".mjs")
mimetypes.add_type("text/css; charset=utf-8", ".css")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("text/markdown; charset=utf-8", ".md")


def detect_safe_image_ext(data: bytes) -> str | None:
    """Validate uploaded binary image via magic bytes (blocks disguised HTML/JS/SVG)."""
    if len(data) < 12:
        return None
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return ".gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    return None


def extract_multipart_file(content_type: str, body: bytes) -> bytes | None:
    """Minimal dependency-free multipart/form-data file extractor."""
    boundary = ""
    for part in content_type.split(";"):
        p = part.strip()
        if p.lower().startswith("boundary="):
            boundary = p.split("=", 1)[1].strip().strip('"')
            break
    if not boundary:
        return None
    delim = ("--" + boundary).encode("latin-1")
    for chunk in body.split(delim):
        if b"filename=" in chunk and b"\r\n\r\n" in chunk:
            _, file_bytes = chunk.split(b"\r\n\r\n", 1)
            if file_bytes.endswith(b"\r\n"):
                file_bytes = file_bytes[:-2]
            return file_bytes
    return None


class BlogRequestHandler(BaseHTTPRequestHandler):
    server_version = "LuminaBlog/1.0"

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        # Clean concise request log
        print(f"[{self.address_string()}] {format % args}")

    # -------------------- Response Helpers --------------------

    def _send_security_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")

    def _send_json(self, status: int, data: object, extra_headers: list[tuple[str, str]] | None = None) -> None:
        raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._send_security_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(raw)

    def _send_bytes(
        self,
        status: int,
        data: bytes,
        content_type: str,
        cache_control: str = "no-cache",
    ) -> None:
        self.send_response(status)
        self._send_security_headers()
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", cache_control)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def _read_body(self, max_bytes: int = 2 * 1024 * 1024) -> bytes | None:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid Content-Length"})
            return None
        if length < 0 or length > max_bytes:
            self._send_json(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {"error": f"Payload exceeds {max_bytes} bytes"})
            return None
        return self.rfile.read(length) if length > 0 else b""

    def _read_json(self) -> dict | None:
        body = self._read_body()
        if body is None:
            return None
        if not body:
            return {}
        try:
            parsed = json.loads(body.decode("utf-8"))
            if not isinstance(parsed, dict):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "JSON body must be an object"})
                return None
            return parsed
        except Exception:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Malformed JSON payload"})
            return None

    def _check_auth(self) -> tuple[bool, str]:
        secret_key, api_key, _ = db.get_auth_secrets()
        return auth.is_authenticated(self.headers, secret_key, api_key)

    def _require_auth(self) -> bool:
        ok, _ = self._check_auth()
        if not ok:
            self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "未登录或 API Key 无效"})
            return False
        return True

    def _client_ip(self) -> str:
        fwd = self.headers.get("X-Forwarded-For", "").split(",")[0].strip()
        return fwd or self.client_address[0]

    # -------------------- HTTP Method Dispatch --------------------

    def do_HEAD(self) -> None:
        self.do_GET()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        qs = parse_qs(parsed.query)

        if path == "/health":
            self._send_json(HTTPStatus.OK, {"status": "ok"})
            return

        if path == "/favicon.ico":
            self._serve_file_safe(STATIC_DIR, "favicon.svg", cache="public, max-age=86400")
            return

        if path == "/rss.xml":
            self._handle_rss()
            return

        if path.startswith("/api/"):
            self._handle_api_get(path, qs)
            return

        if path.startswith("/uploads/"):
            self._serve_file_safe(UPLOADS_DIR, path[len("/uploads/") :], cache="public, max-age=2592000")
            return

        # Serve static assets directly when matched (force CDN/browser revalidation)
        if path.startswith("/static/"):
            self._serve_file_safe(STATIC_DIR, path[len("/static/") :], cache="no-cache, no-store, must-revalidate")
            return

        # Dedicated Admin SPA
        if path == "/admin" or path.startswith("/admin/"):
            self._serve_file_safe(STATIC_DIR, "admin.html", cache="no-cache")
            return

        # Public Blog SPA fallback (/, /post/<slug>, /archive, /tags)
        self._serve_file_safe(STATIC_DIR, "index.html", cache="no-cache")

    def do_POST(self) -> None:
        path = unquote(urlparse(self.path).path)

        if path == "/api/auth/login":
            self._handle_login()
            return

        if path == "/api/auth/logout":
            cookie = f"{auth.COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0"
            self._send_json(HTTPStatus.OK, {"ok": True}, [("Set-Cookie", cookie)])
            return

        if path.startswith("/api/posts/") and path.endswith("/like"):
            raw_id = path[len("/api/posts/") : -len("/like")].strip("/")
            if not raw_id.isdigit():
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Post ID must be numeric"})
                return
            if not auth.check_like_rate_limit(self._client_ip()):
                self._send_json(HTTPStatus.TOO_MANY_REQUESTS, {"error": "点赞太快啦，稍后再试"})
                return
            likes = db.increment_post_likes(int(raw_id))
            if likes is None:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "文章不存在"})
                return
            self._send_json(HTTPStatus.OK, {"likes": likes})
            return

        if path.startswith("/api/posts/") and path.endswith("/comments"):
            raw_id = path[len("/api/posts/") : -len("/comments")].strip("/")
            if not raw_id.isdigit():
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Post ID must be numeric"})
                return
            payload = self._read_json()
            if payload is None:
                return
            if str(payload.get("hp", "")).strip():
                self._send_json(HTTPStatus.OK, {"ok": True})
                return
            is_owner, _ = self._check_auth()
            if not is_owner and not auth.check_comment_rate_limit(self._client_ip()):
                self._send_json(HTTPStatus.TOO_MANY_REQUESTS, {"error": "评论发送过于频繁，请稍后再试"})
                return
            author = str(payload.get("author", "")).strip()
            if is_owner and not author:
                author = db.get_public_settings().get("author_name") or "博主"
            content = str(payload.get("content", "")).strip()
            website = str(payload.get("website", "")).strip()
            if not author or not content:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "请填写昵称和评论内容"})
                return
            comment = db.create_comment(int(raw_id), author, content, website, is_admin=is_owner)
            if not comment:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "文章不存在或内容无效"})
                return
            self._send_json(HTTPStatus.CREATED, comment)
            return

        if path == "/api/posts":
            if not self._require_auth():
                return
            payload = self._read_json()
            if payload is None:
                return
            post = db.create_post(payload)
            self._send_json(HTTPStatus.CREATED, post)
            return

        if path == "/api/upload":
            if not self._require_auth():
                return
            self._handle_upload()
            return

        if path == "/api/settings/rotate-key":
            if not self._require_auth():
                return
            new_key = db.rotate_api_key()
            self._send_json(HTTPStatus.OK, {"api_key": new_key})
            return

        if path == "/api/settings/password":
            if not self._require_auth():
                return
            payload = self._read_json()
            if payload is None:
                return
            new_pw = str(payload.get("new_password", "")).strip()
            if len(new_pw) < 6:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "新密码长度至少 6 位"})
                return
            db.update_admin_password(new_pw)
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})

    def do_PUT(self) -> None:
        path = unquote(urlparse(self.path).path)

        if path == "/api/settings":
            if not self._require_auth():
                return
            payload = self._read_json()
            if payload is None:
                return
            updated = db.update_public_settings(payload)
            self._send_json(HTTPStatus.OK, updated)
            return

        if path.startswith("/api/posts/"):
            if not self._require_auth():
                return
            raw_id = path[len("/api/posts/") :].strip("/")
            if not raw_id.isdigit():
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Post ID must be numeric"})
                return
            payload = self._read_json()
            if payload is None:
                return
            updated = db.update_post(int(raw_id), payload)
            if not updated:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "文章不存在"})
                return
            self._send_json(HTTPStatus.OK, updated)
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})

    def do_DELETE(self) -> None:
        path = unquote(urlparse(self.path).path)

        if path.startswith("/api/comments/"):
            if not self._require_auth():
                return
            raw_id = path[len("/api/comments/") :].strip("/")
            if not raw_id.isdigit():
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Comment ID must be numeric"})
                return
            if not db.delete_comment(int(raw_id)):
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "评论不存在"})
                return
            self._send_json(HTTPStatus.OK, {"deleted": True})
            return

        if path.startswith("/api/posts/"):
            if not self._require_auth():
                return
            raw_id = path[len("/api/posts/") :].strip("/")
            if not raw_id.isdigit():
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Post ID must be numeric"})
                return
            deleted = db.delete_post(int(raw_id))
            if not deleted:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "文章不存在"})
                return
            self._send_json(HTTPStatus.OK, {"deleted": True})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})

    # -------------------- API Handlers --------------------

    def _handle_api_get(self, path: str, qs: dict[str, list[str]]) -> None:
        if path == "/api/auth/me":
            ok, method = self._check_auth()
            self._send_json(HTTPStatus.OK, {"authenticated": ok, "method": method})
            return

        if path == "/api/settings":
            ok, _ = self._check_auth()
            if ok and qs.get("admin", [""])[0] == "1":
                self._send_json(HTTPStatus.OK, db.get_admin_settings())
            else:
                self._send_json(HTTPStatus.OK, db.get_public_settings())
            return

        if path == "/api/stats":
            self._send_json(HTTPStatus.OK, db.get_stats())
            return

        if path == "/api/tags":
            ok, _ = self._check_auth()
            include_drafts = ok and qs.get("all", [""])[0] == "1"
            self._send_json(HTTPStatus.OK, {"tags": db.list_tags(include_drafts=include_drafts)})
            return

        if path == "/api/posts":
            ok, _ = self._check_auth()
            req_status = qs.get("status", ["published"])[0]
            if req_status != "published" and not ok:
                req_status = "published"
            q = qs.get("q", [""])[0]
            tag = qs.get("tag", [""])[0]
            limit = int(qs.get("limit", ["50"])[0] or "50")
            offset = int(qs.get("offset", ["0"])[0] or "0")
            posts = db.list_posts(status=req_status, tag=tag, q=q, limit=limit, offset=offset)
            self._send_json(HTTPStatus.OK, {"posts": posts})
            return

        if path.startswith("/api/posts/") and path.endswith("/comments"):
            raw_id = path[len("/api/posts/") : -len("/comments")].strip("/")
            if not raw_id.isdigit():
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Post ID must be numeric"})
                return
            self._send_json(HTTPStatus.OK, {"comments": db.list_comments(int(raw_id))})
            return

        if path.startswith("/api/posts/"):
            ok, _ = self._check_auth()
            identifier = path[len("/api/posts/") :].strip("/")
            no_count = qs.get("edit", [""])[0] == "1"
            post = db.get_post(identifier, allow_draft=ok, increment_views=not no_count)
            if not post:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "文章未找到"})
                return
            self._send_json(HTTPStatus.OK, post)
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "API endpoint not found"})

    def _handle_login(self) -> None:
        ip = self._client_ip()
        if not auth.check_login_rate_limit(ip):
            self._send_json(HTTPStatus.TOO_MANY_REQUESTS, {"error": "登录尝试过于频繁，请 5 分钟后再试"})
            return

        payload = self._read_json()
        if payload is None:
            return
        password = str(payload.get("password", ""))
        secret_key, _, stored_hash = db.get_auth_secrets()

        if not auth.verify_password(password, stored_hash):
            auth.record_login_failure(ip)
            self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "密码错误"})
            return

        auth.clear_login_failures(ip)
        token = auth.create_session_token(secret_key)
        is_https = self.headers.get("X-Forwarded-Proto", "").lower() == "https"
        secure_flag = "; Secure" if is_https else ""
        cookie = f"{auth.COOKIE_NAME}={token}; HttpOnly; SameSite=Lax; Path=/; Max-Age={SESSION_TTL_SECONDS}{secure_flag}"
        self._send_json(HTTPStatus.OK, {"authenticated": True}, [("Set-Cookie", cookie)])

    def _handle_upload(self) -> None:
        body = self._read_body(max_bytes=MAX_UPLOAD_BYTES)
        if body is None:
            return
        ctype = self.headers.get("Content-Type", "")
        raw_bytes = extract_multipart_file(ctype, body) if "multipart/form-data" in ctype.lower() else body
        if not raw_bytes:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "未收到有效图片内容"})
            return

        ext = detect_safe_image_ext(raw_bytes)
        if not ext:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "仅支持 PNG / JPG / GIF / WebP 图片格式"})
            return

        filename = f"{secrets.token_hex(12)}{ext}"
        target = (UPLOADS_DIR / filename).resolve()
        if not target.is_relative_to(UPLOADS_DIR.resolve()):
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "非法文件名"})
            return
        target.write_bytes(raw_bytes)
        self._send_json(HTTPStatus.CREATED, {"url": f"/uploads/{filename}", "filename": filename, "size": len(raw_bytes)})

    def _handle_rss(self) -> None:
        settings = db.get_public_settings()
        posts = db.list_posts(status="published", limit=25)
        host = self.headers.get("Host", "localhost:8000")
        proto = self.headers.get("X-Forwarded-Proto", "http")
        base_url = f"{proto}://{host}"

        items_xml = []
        for p in posts:
            link = f"{base_url}/post/{p['slug']}"
            items_xml.append(
                f"""    <item>
      <title>{xml_escape(p['title'])}</title>
      <link>{xml_escape(link)}</link>
      <guid>{xml_escape(link)}</guid>
      <description>{xml_escape(p['summary'])}</description>
      <pubDate>{xml_escape(p['published_at'] or p['created_at'])}</pubDate>
    </item>"""
            )

        rss = f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>{xml_escape(settings['site_title'])}</title>
    <link>{xml_escape(base_url)}</link>
    <description>{xml_escape(settings['site_subtitle'])}</description>
{chr(10).join(items_xml)}
  </channel>
</rss>
"""
        self._send_bytes(HTTPStatus.OK, rss.encode("utf-8"), "application/rss+xml; charset=utf-8", cache_control="public, max-age=300")

    def _serve_file_safe(self, base_dir: Path, rel_path: str, cache: str = "no-cache") -> None:
        clean_rel = rel_path.lstrip("/")
        target = (base_dir / clean_rel).resolve()
        base_resolved = base_dir.resolve()
        if not target.is_relative_to(base_resolved) or not target.is_file():
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "File not found"})
            return
        mime, _ = mimetypes.guess_type(str(target))
        content_type = mime or "application/octet-stream"
        if content_type.startswith("text/") and "charset=" not in content_type:
            content_type += "; charset=utf-8"
        self._send_bytes(HTTPStatus.OK, target.read_bytes(), content_type, cache_control=cache)
