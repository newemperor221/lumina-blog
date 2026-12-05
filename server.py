"""Lumina Notes Blog — Production-ready threaded HTTP server entrypoint."""

from http.server import ThreadingHTTPServer

from app.config import DATA_DIR, HOST, PORT
from app.db import init_db
from app.handlers import BlogRequestHandler


def main() -> None:
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), BlogRequestHandler)
    print(f"Lumina Notes running at http://{HOST}:{PORT}  (data: {DATA_DIR})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down Lumina Notes…")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
