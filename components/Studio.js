"use client";
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import IdeaCard from "./IdeaCard";
import Bars from "./Bars";
import Footage from "./Footage";
import InstagramPanel from "./InstagramPanel";

const KINDS = ["Café or restaurant","Hair salon or barber","Gym or yoga studio","Plumber or electrician","Real estate agent","Boutique or online shop","E-commerce brand","Dentist or clinic","Accountant or lawyer","Coach or tutor","Photographer or agency","Auto repair","Pet groomer","Florist","Bakery","Cleaning company","Landscaper","Beauty clinic","Wedding planner","Nail or lash studio","Software or AI tool","Content creator"];
const GOALS = [["bookings","Bookings"],["walk-ins","Walk-ins"],["sales","Sales"],["followers","Followers"]];
const CAMS = [["owner","Owner"],["staff","Staff"],["none","Nobody (hands/product)"]];
const MODELS = [["wan","Wan 2.7"],["pixverse","PixVerse V6"],["veo","Veo 3.1"]];

export default function Studio({ stats }) {
  const [kind, setKind] = useState("");
  const [other, setOther] = useState(false);
  const kindRef = useRef(null);
  const [biz, setBiz] = useState("");
  const [aud, setAud] = useState("");
  const [goal, setGoal] = useState("bookings");
  const [cam, setCam] = useState("owner");
  const [model, setModel] = useState("wan");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [res, setRes] = useState(null);
  const [stamp, setStamp] = useState(0);

  async function run(e) {
    e?.preventDefault();
    if (!kind.trim()) { setErr("Tell me what kind of business it is."); return; }
    setBusy(true); setErr(""); setRes(null);
    try {
      const r = await fetch("/api/ideas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, biz, aud, goal, cam }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Something went wrong.");
      setRes(j); setStamp(s => s + 1);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <>
      <div className="bg"><div className="orb a" /><div className="orb b" /><div className="orb c" /></div>
      <main className="wrap">
        <div className="top">
          <div className="logo"><i>H</i>Hooksmith</div>
          <span className="badge">Studio · {stats.reels} Reels in the Library</span>
        </div>

        <motion.section className="hero" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .7 }}>
          <h1>Reels that <span className="shim">hook in 3 seconds</span>, for any small business.</h1>
          <p>Tell Hooksmith what the business does. Get six ready-to-film scripts with the words, the shots and a sample clip, backed by what the Hook Library has seen work.</p>
        </motion.section>

        <div className="layout">
          <form className="glass rail" onSubmit={run}>
            <label className="l" htmlFor="kind">Type of business</label>
            <input id="kind" ref={kindRef} className="inp" value={kind} onChange={e => { setKind(e.target.value); setOther(false); }} placeholder={other ? "Type your business here, for example: mobile car wash" : "Type any business, or pick one"} />
            <div className="chips small" style={{ marginTop: 8 }}>
              {KINDS.map(k => <button type="button" key={k} className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{k}</button>)}
              <button type="button" className="chip" aria-pressed={other} onClick={() => { setKind(""); setOther(true); setTimeout(() => kindRef.current?.focus(), 0); }}>Other</button>
            </div>
            <label className="l" htmlFor="biz">Business name (optional)</label>
            <input id="biz" className="inp" value={biz} onChange={e => setBiz(e.target.value)} placeholder="e.g. Maple Street Bakery" />
            <label className="l" htmlFor="aud">Who is it for?</label>
            <input id="aud" className="inp" value={aud} onChange={e => setAud(e.target.value)} placeholder="e.g. busy parents in Pune" />
            <label className="l">Main goal</label>
            <div className="chips">{GOALS.map(([v, l]) => <button type="button" key={v} className="chip" aria-pressed={goal === v} onClick={() => setGoal(v)}>{l}</button>)}</div>
            <label className="l">Who is on camera</label>
            <div className="chips">{CAMS.map(([v, l]) => <button type="button" key={v} className="chip" aria-pressed={cam === v} onClick={() => setCam(v)}>{l}</button>)}</div>
            <label className="l">AI clip model</label>
            <div className="chips">{MODELS.map(([v, l]) => <button type="button" key={v} className="chip" aria-pressed={model === v} onClick={() => setModel(v)}>{l}</button>)}</div>
            <button className="cta" disabled={busy}>{busy ? "Writing six ideas..." : "Write my ideas"}</button>
            {err && <div className="err">{err}</div>}
            <p className="note">Clips cost money per second. Start with the cheaper models and make clips only for scripts you like.</p>
          </form>

          <section aria-live="polite">
            {res?.demo && <div className="demo">Demo mode: no AI key is set, so these are sample ideas. Add a free GEMINI_API_KEY (or GROQ_API_KEY) to get ideas written for your business.</div>}
            <AnimatePresence mode="wait">
              {busy && (
                <motion.div key="load" className="cards" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  {[0, 1, 2].map(i => <div className="skel" key={i} style={{ animationDelay: `${i * .15}s` }} />)}
                </motion.div>
              )}
              {!busy && res && (
                <motion.div key={"r" + stamp} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <div className="rhead"><h2>Six ideas for {kind}</h2><span>Best rated first</span></div>
                  <div className="cards">{res.ideas.map((idea, i) => <IdeaCard key={idea.id} idea={idea} index={i} model={model} />)}</div>
                </motion.div>
              )}
              {!busy && !res && (
                <motion.div key="empty" className="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <b>Your ideas will show up here</b>
                  Pick a business on the left and press Write my ideas.
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        </div>

        <InstagramPanel />

        <Footage ideas={res?.ideas} />

        <section className="sec">
          <h2>What the Hook Library says</h2>
          <p>Median views from {stats.counted} Reels with view counts (big-brand accounts left out). Views as of 4 Dec 2026, rounded by Instagram above 10K. Small samples: read these as hints.</p>
          <div className="two">
            <div className="glass"><b>By hook type</b><Bars items={stats.byHook} /></div>
            <div className="glass"><b>By industry</b><Bars items={stats.byInd} /></div>
          </div>
        </section>
      </main>
    </>
  );
}
