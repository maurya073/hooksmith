"""Study the linked account: local statistics, then Claude turns them into a playbook."""
import re
import statistics
from datetime import datetime

from . import db, llm

TYPES = ["Story", "Curiosity gap", "Bold claim", "Question", "Warning / mistake", "Result first",
         "Direct callout", "Demo first", "Relatable situation", "Other"]


def classify(text):
    t = (text or "").strip()
    low = t.lower()
    if "?" in t[:120]:
        return "Question"
    if re.search(r"\b(stop|mistake|never|don'?t|wrong|avoid|warning)\b", low):
        return "Warning / mistake"
    if re.search(r"\b(pov|when you|when the|that moment)\b", low):
        return "Relatable situation"
    if re.search(r"\b(how|why|secret|nobody|no one|truth)\b", low):
        return "Curiosity gap"
    if re.search(r"\$\s?\d|\b\d+(k|m|x|%)\b|\bfrom .* to\b", low):
        return "Result first"
    if re.search(r"\b(if you|for (all )?(the )?\w+ owners)\b", low):
        return "Direct callout"
    if re.search(r"\b(i |we |last week|yesterday|story)\b", low):
        return "Story"
    return "Bold claim"


def first_line(caption):
    return (caption or "").strip().split("\n")[0][:140]


def local_stats(posts):
    posts = [p for p in posts if p.get("views") is not None]
    if not posts:
        return {}
    views = [p["views"] for p in posts]
    med = statistics.median(views)
    by_type, by_day, by_hour = {}, {}, {}
    for p in posts:
        ht = p.get("hook_type") or classify(first_line(p["caption"]))
        by_type.setdefault(ht, []).append(p["views"])
        try:
            d = datetime.fromisoformat((p["ts"] or "").replace("Z", "+00:00").replace("+0000", "+00:00"))
            by_day.setdefault(d.strftime("%A"), []).append(p["views"])
            by_hour.setdefault(d.hour, []).append(p["views"])
        except Exception:
            pass
    rank = lambda m: sorted(({"key": k, "median_views": statistics.median(v), "n": len(v)} for k, v in m.items()),
                            key=lambda r: -r["median_views"])
    reach = sum(p.get("reach") or 0 for p in posts) or 1
    return {
        "n_reels": len(posts), "median_views": med, "best_views": max(views),
        "save_rate": round(sum(p.get("saves") or 0 for p in posts) / reach, 4),
        "share_rate": round(sum(p.get("shares") or 0 for p in posts) / reach, 4),
        "by_hook_type": rank(by_type), "by_weekday": rank(by_day), "by_hour_utc": rank(by_hour),
    }


SYSTEM = """You are a short-form video analyst for small businesses. You study ONE Instagram account's Reels and
write a practical playbook. Use only the data given. Be specific, and say when a sample is too small to conclude
anything. Never promise virality or give view predictions. Reply with a single JSON object, no prose."""


def build(business=""):
    posts = db.q("SELECT * FROM posts WHERE views IS NOT NULL ORDER BY ts DESC LIMIT 80")
    for p in posts:
        p["hook_line"] = p.get("hook_text") or first_line(p["caption"])
        p["hook_type"] = p.get("hook_type") or classify(p["hook_line"])
    stats = local_stats(posts)
    if not posts:
        raise ValueError("No Reels with view data yet. Sync the account first.")
    compact = [{"hook": p["hook_line"], "type": p["hook_type"], "views": p["views"], "reach": p["reach"],
                "saves": p["saves"], "shares": p["shares"], "avg_watch_s": p["avg_watch"], "posted": p["ts"]}
               for p in posts]
    data = llm.ask_json(SYSTEM, f"""Business: {business or 'unknown'}
Local statistics: {db.jdump(stats)}
Reels (newest first): {db.jdump(compact)}

Return JSON with keys:
summary (2-3 sentences), winning_patterns (list of {{pattern, evidence}}), losing_patterns (same shape),
hook_types_ranked (list of {{type, why, n}}), best_posting_times (list of strings),
topics_to_repeat (list), topics_to_drop (list), rules (5 short do/avoid rules for the next 30 days),
confidence ("low"|"medium"|"high") and confidence_reason.""")
    if data is None:
        top = stats["by_hook_type"][:3]
        data = {
            "summary": f"{stats['n_reels']} Reels studied. Median views {int(stats['median_views'])}. "
                       "No Claude key is set, so this playbook uses statistics only.",
            "winning_patterns": [{"pattern": f"{t['key']} hooks", "evidence": f"median {int(t['median_views'])} views over {t['n']} Reels"} for t in top],
            "losing_patterns": [], "hook_types_ranked": [{"type": t["key"], "why": "highest median views", "n": t["n"]} for t in top],
            "best_posting_times": [f"{d['key']}" for d in stats["by_weekday"][:2]],
            "topics_to_repeat": [], "topics_to_drop": [],
            "rules": ["Lead with your best-performing hook type.", "Put text on screen in the first second."],
            "confidence": "low", "confidence_reason": "Statistics only, no language analysis.",
        }
    data["stats"] = stats
    db.x("INSERT INTO playbook(created,data) VALUES(?,?)", (db.now(), db.jdump(data)))
    return data


def latest():
    r = db.q("SELECT data FROM playbook ORDER BY id DESC LIMIT 1", one=True)
    import json
    return json.loads(r["data"]) if r else None
