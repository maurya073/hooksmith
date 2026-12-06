import json
import secrets
import shutil
from contextlib import asynccontextmanager
from pathlib import Path

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import Body, Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from fastapi.staticfiles import StaticFiles

from . import config as C
from . import db, demo, ideas, jobs, meta, study

security = HTTPBasic(auto_error=False)
sched = BackgroundScheduler()
_states = set()


def guard(cred: HTTPBasicCredentials = Depends(security)):
    if not C.APP_PASSWORD:
        return
    ok = cred and secrets.compare_digest(cred.username, C.APP_USER) and secrets.compare_digest(cred.password, C.APP_PASSWORD)
    if not ok:
        raise HTTPException(401, "Login required", headers={"WWW-Authenticate": "Basic"})


@asynccontextmanager
async def lifespan(app):
    db.init()
    sched.add_job(jobs.tick, "interval", minutes=1, id="tick", max_instances=1)
    sched.add_job(jobs.nightly, "cron", hour=3, id="nightly")
    sched.start()
    yield
    sched.shutdown(wait=False)


app = FastAPI(title="Hooksmith", lifespan=lifespan, dependencies=[Depends(guard)])


def run(fn, *a):
    try:
        return fn(*a)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(400, str(e))


@app.get("/api/status")
def status():
    acc = jobs.account()
    return {
        "demo_mode": C.DEMO, "claude_ready": bool(C.ANTHROPIC_API_KEY),
        "account": {"username": acc["username"], "demo": bool(acc["demo"])} if acc else None,
        "counts": {"posts": db.q("SELECT COUNT(*) n FROM posts", one=True)["n"],
                   "queue": db.q("SELECT COUNT(*) n FROM queue WHERE status IN ('draft','approved')", one=True)["n"],
                   "posted": db.q("SELECT COUNT(*) n FROM queue WHERE status='posted'", one=True)["n"],
                   "uploads": db.q("SELECT COUNT(*) n FROM uploads WHERE used=0", one=True)["n"]},
        "settings": db.settings(),
    }


# ---- account ----
@app.get("/auth/login")
def login():
    if C.DEMO:
        raise HTTPException(400, "Meta keys are not set. Use demo mode, or fill in META_APP_ID and META_APP_SECRET.")
    state = secrets.token_urlsafe(16)
    _states.add(state)
    return RedirectResponse(meta.login_url(state))


@app.get("/auth/callback")
def callback(code: str = "", state: str = "", error: str = ""):
    if error or state not in _states:
        raise HTTPException(400, "Login was cancelled or the state did not match.")
    _states.discard(state)
    token, exp = run(meta.exchange_code, code)
    ig_id, name = run(meta.find_instagram, token)
    db.x("INSERT OR REPLACE INTO account(id,ig_user_id,username,token,token_expires,demo) VALUES(1,?,?,?,?,0)", (ig_id, name, token, exp))
    return RedirectResponse("/")


@app.post("/api/demo/connect")
def demo_connect():
    demo.connect()
    return {"ok": True}


@app.post("/api/disconnect")
def disconnect():
    db.x("DELETE FROM account")
    return {"ok": True}


@app.post("/api/sync")
def sync():
    return {"synced": run(jobs.sync)}


# ---- study and ideas ----
@app.post("/api/study")
def do_study():
    return run(study.build, db.settings().get("business", ""))


@app.get("/api/playbook")
def playbook():
    return study.latest() or {}


@app.post("/api/ideas/generate")
def gen(n: int = Body(7, embed=True)):
    return {"ideas": run(ideas.generate, max(1, min(n, 12)))}


@app.get("/api/ideas")
def list_ideas():
    return [{**json.loads(r["data"]), "id": r["id"], "status": r["status"]}
            for r in db.q("SELECT * FROM ideas ORDER BY id DESC LIMIT 60")]


# ---- uploads ----
@app.post("/api/uploads")
async def upload(file: UploadFile = File(...), note: str = Form("")):
    ext = Path(file.filename).suffix.lower()
    kind = "video" if ext in (".mp4", ".mov", ".m4v", ".webm") else "audio" if ext in (".mp3", ".wav", ".m4a", ".aac") else None
    if not kind:
        raise HTTPException(400, "Upload an MP4, MOV, MP3, WAV or M4A file.")
    path = C.UPLOADS / f"{secrets.token_hex(6)}{ext}"
    with open(path, "wb") as f:
        shutil.copyfileobj(file.file, f)
    uid = db.x("INSERT INTO uploads(filename,path,kind,note,created) VALUES(?,?,?,?,?)", (file.filename, str(path), kind, note, db.now()))
    return {"id": uid, "kind": kind}


@app.get("/api/uploads")
def uploads():
    return db.q("SELECT id,filename,kind,note,used FROM uploads ORDER BY id DESC")


# ---- queue ----
@app.post("/api/queue")
def queue_add(idea_id: int = Body(None), upload_id: int = Body(None), audio_id: int = Body(None)):
    idea = db.q("SELECT * FROM ideas WHERE id=?", (idea_id,), one=True)
    if not idea:
        raise HTTPException(404, "Idea not found")
    d = json.loads(idea["data"])
    upload_id = upload_id or d.get("clip_id")
    cap = (d.get("caption") or "") + ("\n\n" + " ".join(d.get("hashtags") or []) if d.get("hashtags") else "")
    qid = db.x("INSERT INTO queue(idea_id,upload_id,audio_id,hook_text,hook_type,caption,created) VALUES(?,?,?,?,?,?,?)",
               (idea_id, upload_id, audio_id, d.get("hook_text"), d.get("hook_type"), cap.strip(), db.now()))
    db.x("UPDATE ideas SET status='queued' WHERE id=?", (idea_id,))
    return {"id": qid}


@app.get("/api/queue")
def queue_list():
    return db.q("SELECT q.*, u.filename clip FROM queue q LEFT JOIN uploads u ON u.id=q.upload_id ORDER BY q.id DESC LIMIT 60")


@app.patch("/api/queue/{qid}")
def queue_edit(qid: int, body: dict = Body(...)):
    allowed = {"hook_text", "caption", "status", "upload_id", "audio_id"}
    sets = {k: v for k, v in body.items() if k in allowed}
    if "status" in sets and sets["status"] not in ("draft", "approved", "cancelled"):
        raise HTTPException(400, "Bad status")
    if sets:
        db.x(f"UPDATE queue SET {','.join(k + '=?' for k in sets)}, output_path=NULL WHERE id=?", (*sets.values(), qid))
    return {"ok": True}


@app.post("/api/queue/{qid}/render")
def queue_render(qid: int):
    run(jobs.render_item, qid)
    return {"ok": True}


@app.post("/api/queue/{qid}/post")
def queue_post(qid: int):
    return {"media_id": run(jobs.post_item, qid)}


@app.get("/api/queue/{qid}/video")
def queue_video(qid: int):
    it = db.q("SELECT output_path FROM queue WHERE id=?", (qid,), one=True)
    if not it or not it["output_path"] or not Path(it["output_path"]).exists():
        raise HTTPException(404, "Not rendered yet")
    return FileResponse(it["output_path"], media_type="video/mp4")


@app.get("/api/posts")
def posts():
    return db.q("SELECT media_id,caption,ts,views,reach,saves,shares,source,hook_text,hook_type FROM posts ORDER BY ts DESC LIMIT 100")


@app.post("/api/settings")
def save_settings(body: dict = Body(...)):
    for k in db.DEFAULTS:
        if k in body:
            db.set_setting(k, body[k])
    return db.settings()


app.mount("/", StaticFiles(directory=C.BASE / "static", html=True), name="static")
