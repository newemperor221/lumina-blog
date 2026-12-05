FROM docker.io/library/python:3.12-alpine

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    BLOG_HOST=0.0.0.0 \
    BLOG_PORT=8000 \
    BLOG_DATA_DIR=/data

WORKDIR /app

COPY server.py ./
COPY app ./app
COPY static ./static

RUN mkdir -p /data/uploads

VOLUME ["/data"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)" || exit 1

CMD ["python", "server.py"]
