import os
import pathlib

BASE = pathlib.Path(__file__).resolve().parent.parent


def _load_env():
    p = BASE / ".env"
    if p.exists():
        for line in p.read_text().splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_env()

META_APP_ID = os.getenv("META_APP_ID", "")
META_APP_SECRET = os.getenv("META_APP_SECRET", "")
PUBLIC_URL = os.getenv("PUBLIC_URL", "http://localhost:8000").rstrip("/")
GRAPH_VERSION = os.getenv("GRAPH_VERSION", "v21.0")
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
CLAUDE_MODEL = os.getenv("CLAUDE_MODEL", "claude-sonnet-5-5")
APP_USER = os.getenv("APP_USER", "admin")
APP_PASSWORD = os.getenv("APP_PASSWORD", "")
DEMO = os.getenv("DEMO_MODE", "").lower() in ("1", "true", "yes") or not (META_APP_ID and META_APP_SECRET)

DATA = BASE / "data"
UPLOADS = BASE / "uploads"
OUTPUT = BASE / "output"
DB_PATH = DATA / "hooksmith.db"
LIBRARY_PATH = DATA / "hook_library.json"
FONT = os.getenv("FONT_PATH", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")
for d in (DATA, UPLOADS, OUTPUT):
    d.mkdir(exist_ok=True)
