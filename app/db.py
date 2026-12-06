import json
import sqlite3
import threading
import time

from .config import DB_PATH

_lock = threading.Lock()

SCHEMA = """
CREATE TABLE IF NOT EXISTS account(id INTEGER PRIMARY KEY CHECK(id=1), ig_user_id TEXT, username TEXT,
  token TEXT, token_expires INTEGER, demo INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS posts(media_id TEXT PRIMARY KEY, caption TEXT, permalink TEXT, ts TEXT,
  views REAL, reach REAL, saves REAL, shares REAL, interactions REAL, avg_watch REAL,
  hook_text TEXT, hook_type TEXT, source TEXT DEFAULT 'imported');
CREATE TABLE IF NOT EXISTS playbook(id INTEGER PRIMARY KEY AUTOINCREMENT, created INTEGER, data TEXT);
CREATE TABLE IF NOT EXISTS ideas(id INTEGER PRIMARY KEY AUTOINCREMENT, created INTEGER, data TEXT, status TEXT DEFAULT 'new');
CREATE TABLE IF NOT EXISTS uploads(id INTEGER PRIMARY KEY AUTOINCREMENT, filename TEXT, path TEXT, kind TEXT,
  note TEXT, used INTEGER DEFAULT 0, created INTEGER);
CREATE TABLE IF NOT EXISTS queue(id INTEGER PRIMARY KEY AUTOINCREMENT, idea_id INTEGER, upload_id INTEGER,
  audio_id INTEGER, hook_text TEXT, hook_type TEXT, caption TEXT, status TEXT DEFAULT 'draft', scheduled_for TEXT,
  output_path TEXT, media_id TEXT, error TEXT, created INTEGER, posted_at INTEGER);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
"""

DEFAULTS = {
    "posts_per_day": "1",
    "post_time": "18:30",
    "timezone": "Asia/Kolkata",
    "auto_approve": "0",
    "business": "",
    "niche": "",
}


def _conn():
    c = sqlite3.connect(DB_PATH, check_same_thread=False)
    c.row_factory = sqlite3.Row
    return c


def init():
    with _lock, _conn() as c:
        c.executescript(SCHEMA)
        for k, v in DEFAULTS.items():
            c.execute("INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)", (k, v))


def q(sql, args=(), one=False):
    with _lock, _conn() as c:
        rows = [dict(r) for r in c.execute(sql, args).fetchall()]
    return (rows[0] if rows else None) if one else rows


def x(sql, args=()):
    with _lock, _conn() as c:
        cur = c.execute(sql, args)
        return cur.lastrowid


def settings():
    return {r["key"]: r["value"] for r in q("SELECT key,value FROM settings")}


def set_setting(k, v):
    x("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (k, str(v)))


def now():
    return int(time.time())


def jdump(o):
    return json.dumps(o, ensure_ascii=False)
