"""Turn the playbook plus the shared Hook Library into the next Reel ideas."""
import json
import random

from . import config as C
from . import db, llm, study

SYSTEM = """You are a Reels strategist for small businesses. You write the NEXT Reels for one account, based on
that account's own playbook first, and the shared Hook Library second (a small, cross-industry sample).
Rules: the hook must work with sound off (text on screen, under 9 words) and have a visual change inside 3 seconds.
Every idea must be specific to this business, filmable by the owner on a phone, and need no fake avatars or
cloned voices. Never promise virality. Confidence must reflect how much evidence supports the hook type.
Reply with a single JSON object, no prose."""


def library():
    try:
        return json.loads(C.LIBRARY_PATH.read_text())
    except Exception:
        return []


def generate(n=7):
    s = db.settings()
    pb = study.latest()
    recent = [p["hook_text"] or study.first_line(p["caption"]) for p in
              db.q("SELECT hook_text,caption FROM posts ORDER BY ts DESC LIMIT 15")]
    notes = [{"id": u["id"], "note": u["note"] or u["filename"]} for u in
             db.q("SELECT * FROM uploads WHERE kind='video' AND used=0")]
    data = llm.ask_json(SYSTEM, f"""Business: {s.get('business') or 'unknown'}
Niche: {s.get('niche') or 'unknown'}
Account playbook: {db.jdump(pb) if pb else 'none yet (new account)'}
Recent hooks already used (do not repeat): {db.jdump(recent)}
Hook Library sample (other accounts): {db.jdump(library())}
Unused clips the owner uploaded (id and note): {db.jdump(notes)}

Write {n} ideas. JSON: {{"ideas":[{{"title","hook_text","hook_type","spoken_line","first_3s_visual",
"script_beats":[...],"caption","hashtags":[...],"clip_id": id of the best-matching uploaded clip or null,
"clip_needed": "what to film if no clip fits","why": "evidence from the playbook or library","confidence":"low|medium|high"}}]}}""",
                        max_tokens=6000)
    items = (data or {}).get("ideas") or fallback(n, pb)
    out = []
    for it in items:
        it["hook_type"] = it.get("hook_type") if it.get("hook_type") in study.TYPES else "Other"
        iid = db.x("INSERT INTO ideas(created,data) VALUES(?,?)", (db.now(), db.jdump(it)))
        it["id"] = iid
        out.append(it)
    return out


def fallback(n, pb):
    lib = library()
    ranked = [t["type"] for t in (pb or {}).get("hook_types_ranked", [])] or ["Story", "Curiosity gap", "Bold claim"]
    items = []
    for i in range(n):
        t = ranked[i % len(ranked)]
        ex = random.choice([h for h in lib if h["type"] == t and len(h["hook"]) <= 60] or [{"hook": "Watch this"}])
        items.append({"title": f"{t} idea {i + 1}", "hook_text": ex["hook"], "hook_type": t,
                      "spoken_line": "", "first_3s_visual": "Change the shot or add a movement before second 3.",
                      "script_beats": ["Hook", "Show the proof", "One clear takeaway"], "caption": "", "hashtags": [],
                      "clip_id": None, "clip_needed": "A clip from your business that fits this hook.",
                      "why": "Template from the Hook Library. Set ANTHROPIC_API_KEY for ideas written for this business.",
                      "confidence": "low"})
    return items
