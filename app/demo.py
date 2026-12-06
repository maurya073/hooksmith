"""Demo mode: fake account and Reels so every screen can be tried without Meta credentials."""
import random
from datetime import datetime, timedelta

from . import db

SAMPLES = [
    ("POV: the client who finally books the full set", "Relatable situation", 18000), ("Stop doing this to your lashes", "Warning / mistake", 9200),
    ("What a $120 service really costs us", "Curiosity gap", 12500), ("Day in the life, Saturday rush", "Story", 3100),
    ("Why we never discount on Fridays", "Bold claim", 5400), ("Are you booking too early?", "Question", 2100),
    ("Before and after in 30 seconds", "Result first", 7600), ("If you have thin hair, watch this", "Direct callout", 4300),
    ("How we fully booked in a week", "Story", 6900), ("Our biggest mistake this year", "Warning / mistake", 10400),
    ("Product restock Monday", "Other", 900), ("POV: your stylist says 'just a trim'", "Relatable situation", 21000),
    ("Why does colour fade so fast?", "Question", 2600), ("Watch this transformation", "Demo first", 4800),
    ("Nobody tells you this about balayage", "Curiosity gap", 8800), ("New menu out now", "Other", 700),
]


def connect():
    db.x("INSERT OR REPLACE INTO account(id,ig_user_id,username,token,token_expires,demo) VALUES(1,'demo','demo_account','',0,1)")
    rnd = random.Random(7)
    base = datetime.utcnow() - timedelta(days=60)
    for i, (hook, typ, v) in enumerate(SAMPLES * 2):
        v = int(v * rnd.uniform(0.7, 1.3))
        ts = (base + timedelta(days=i * 1.8, hours=rnd.choice([9, 12, 18, 19, 20]))).strftime("%Y-%m-%dT%H:%M:%S+0000")
        db.x("INSERT OR REPLACE INTO posts(media_id,caption,permalink,ts,views,reach,saves,shares,interactions,avg_watch,source) "
             "VALUES(?,?,?,?,?,?,?,?,?,?, 'imported')",
             (f"demo{i}", hook + "\nDemo caption text.", f"https://instagram.com/reel/demo{i}", ts, v,
              int(v * 0.8), int(v * rnd.uniform(.01, .05)), int(v * rnd.uniform(.005, .03)), int(v * .06), round(rnd.uniform(3, 11), 1)))
