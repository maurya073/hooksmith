"use client";
import AccountReport from "./AccountReport";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import IgReels from "./IgReels";
import IgPost from "./IgPost";

const NOTE = {
  connected: ["ok", "Instagram connected."],
  denied: ["err", "You cancelled the Instagram login."],
  failed: ["err", "Instagram could not connect. Check the app ID, secret and redirect address, then try again."],
  teamonly: ["err", "Instagram connecting is limited to the team password login for now."],
  notconfigured: ["err", "Instagram is not set up on this site yet."],
};

export default function InstagramPanel() {
  const [s, setS] = useState(null);
  const [note, setNote] = useState(null);
  const [posted, setPosted] = useState(0);

  async function load() {
    try { setS(await (await fetch("/api/instagram/status")).json()); } catch { setS({ configured: false, connected: false }); }
  }
  useEffect(() => {
    load();
    const q = new URLSearchParams(window.location.search).get("ig");
    if (q && NOTE[q]) { setNote(NOTE[q]); window.history.replaceState({}, "", window.location.pathname); }
  }, []);

  async function disconnect() {
    await fetch("/api/instagram/status", { method: "DELETE" });
    setNote(null); load();
  }

  return (
    <>
    <section className="sec">
      <h2>Your Instagram</h2>
      <p>Connect a professional (Business or Creator) Instagram account. Then you can see how your Reels did and post new ones from Hooksmith.</p>
      {note && <div className={note[0] === "ok" ? "demo" : "err"}>{note[1]}</div>}
      {s && (
        <motion.div className="file" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} style={{ maxWidth: 460 }}>
          {s.connected ? (
            <>
              <div className="fmeta"><b style={{ textTransform: "none" }}>@{s.username}</b><span>Instagram account · connected until {new Date(s.expires).toLocaleDateString()}</span></div>
              <button className="pbtn" type="button" onClick={disconnect}>Disconnect</button>
            </>
          ) : s.allowed === false ? (
            <div className="fmeta"><b>Team login only for now</b><span>Instagram connecting is limited to the team password login while Meta reviews the app. Sign out, then choose "Use the team password instead".</span></div>
          ) : s.configured ? (
            <>
              <div className="fmeta"><b>No account connected</b><span>You will sign in on Instagram and approve Hooksmith.</span></div>
              <a className="pbtn" href="/api/instagram/login" style={{ textAlign: "center", textDecoration: "none" }}>Connect Instagram</a>
            </>
          ) : (
            <div className="fmeta"><b>Not set up yet</b><span>Add META_APP_ID, META_APP_SECRET and IG_CONFIG_ID in your hosting settings (see the README), then reload.</span></div>
          )}
        </motion.div>
      )}
    </section>
    {s?.connected && <><IgPost username={s.username} onPosted={() => setPosted(x => x + 1)} /><IgReels refresh={posted} username={s.username} /><AccountReport connected /></>}
    </>
  );
}
