"""Sync, render, publish and the daily scheduler."""
import shutil
import time
import traceback
from datetime import datetime
from zoneinfo import ZoneInfo

from . import config as C
from . import db, editor, meta, study


def account():
    return db.q("SELECT * FROM account WHERE id=1", one=True)


def sync():
    acc = account()
    if not acc:
        raise ValueError("No account connected.")
    if acc["demo"]:
        return db.q("SELECT COUNT(*) n FROM posts", one=True)["n"]
    n = 0
    for m in meta.fetch_reels(acc["ig_user_id"], acc["token"]):
        ins = meta.insights(m["id"], acc["token"])
        old = db.q("SELECT hook_text,hook_type,source FROM posts WHERE media_id=?", (m["id"],), one=True) or {}
        db.x("INSERT OR REPLACE INTO posts(media_id,caption,permalink,ts,views,reach,saves,shares,interactions,avg_watch,hook_text,hook_type,source) "
             "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
             (m["id"], m.get("caption", ""), m.get("permalink", ""), m.get("timestamp", ""),
              ins.get("views", ins.get("plays")), ins.get("reach"), ins.get("saved"), ins.get("shares"),
              ins.get("total_interactions"), (ins.get("ig_reels_avg_watch_time") or 0) / 1000 or None,
              old.get("hook_text"), old.get("hook_type"), old.get("source", "imported")))
        n += 1
    return n


def render_item(qid):
    it = db.q("SELECT * FROM queue WHERE id=?", (qid,), one=True)
    up = db.q("SELECT * FROM uploads WHERE id=?", (it["upload_id"],), one=True)
    if not up:
        raise ValueError("Attach a video clip first.")
    audio = db.q("SELECT * FROM uploads WHERE id=?", (it["audio_id"],), one=True) if it["audio_id"] else None
    out = C.OUTPUT / f"reel_{qid}.mp4"
    editor.render(up["path"], it["hook_text"] or "", out, audio=audio["path"] if audio else None)
    db.x("UPDATE queue SET output_path=?, error=NULL WHERE id=?", (str(out), qid))
    return out


def post_item(qid):
    it = db.q("SELECT * FROM queue WHERE id=?", (qid,), one=True)
    try:
        path = it["output_path"] or str(render_item(qid))
        acc = account()
        if not acc:
            raise ValueError("No account connected.")
        if acc["demo"]:
            media_id = f"demo_posted_{qid}"
            time.sleep(1)
        else:
            media_id = meta.publish_reel(acc["ig_user_id"], acc["token"], path, it["caption"] or "")
        db.x("UPDATE queue SET status='posted', media_id=?, posted_at=?, error=NULL WHERE id=?", (media_id, db.now(), qid))
        db.x("INSERT OR REPLACE INTO posts(media_id,caption,permalink,ts,source,hook_text,hook_type) VALUES(?,?,?,?, 'engine',?,?)",
             (media_id, it["caption"], "", datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%S+0000"), it["hook_text"], it["hook_type"]))
        if it["upload_id"]:
            db.x("UPDATE uploads SET used=1 WHERE id=?", (it["upload_id"],))
        return media_id
    except Exception as e:
        traceback.print_exc()
        db.x("UPDATE queue SET status='failed', error=? WHERE id=?", (str(e)[:500], qid))
        raise


def tick():
    """Runs every minute. Posts the next approved item once the daily time has passed."""
    s = db.settings()
    tz = ZoneInfo(s.get("timezone") or "UTC")
    now = datetime.now(tz)
    hh, mm = (s.get("post_time") or "18:30").split(":")
    if (now.hour, now.minute) < (int(hh), int(mm)):
        return
    start = now.replace(hour=0, minute=0, second=0, microsecond=0).timestamp()
    done = db.q("SELECT COUNT(*) n FROM queue WHERE status='posted' AND posted_at>=?", (start,), one=True)["n"]
    if done >= int(s.get("posts_per_day") or 1):
        return
    statuses = "('approved','draft')" if s.get("auto_approve") == "1" else "('approved')"
    it = db.q(f"SELECT id FROM queue WHERE status IN {statuses} AND upload_id IS NOT NULL ORDER BY id LIMIT 1", one=True)
    if it:
        try:
            post_item(it["id"])
        except Exception:
            pass


def nightly():
    """Re-read results, then refresh the playbook so tomorrow's ideas learn from today's posts."""
    try:
        if account():
            sync()
            study.build(db.settings().get("business", ""))
    except Exception:
        traceback.print_exc()
