"use client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

const GRADS = [
  "linear-gradient(160deg,#12305c,#3b82f6)",
  "linear-gradient(160deg,#0f3a4a,#34d399)",
  "linear-gradient(160deg,#0e3b52,#22d3ee)",
];

// Plays a 30 second storyboard preview, or the real video when videoUrl is set.
export default function Phone({ scenes, videoUrl, onScene }) {
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const timer = useRef(null);
  const total = 30;
  const k = t >= 18 ? 2 : t >= 3 ? 1 : 0;

  useEffect(() => { onScene?.(playing ? k : -1); }, [k, playing]); // eslint-disable-line
  useEffect(() => () => clearInterval(timer.current), []);

  function toggle() {
    if (playing) { clearInterval(timer.current); setPlaying(false); setT(0); return; }
    const t0 = Date.now(); setPlaying(true); setT(0);
    timer.current = setInterval(() => {
      const s = (Date.now() - t0) / 1000;
      if (s >= total) { clearInterval(timer.current); setPlaying(false); setT(0); return; }
      setT(s);
    }, 100);
  }
  const sc = scenes[k] || {};
  return (
    <div className="phonewrap">
      <div className="phone">
        {videoUrl ? (
          <video src={videoUrl} controls playsInline loop muted autoPlay />
        ) : (
          <div className="stage">
            <div className="grad" style={{ background: GRADS[k] }} />
            <AnimatePresence mode="wait">
              <motion.p key={playing ? k : "idle"} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: .3 }}>
                {playing ? sc.show : "Press play for the 30 second storyboard preview."}
              </motion.p>
            </AnimatePresence>
            <div className="cap">{playing ? sc.say : ""}</div>
            <div className="pbar"><i style={{ width: playing ? `${t / total * 100}%` : 0 }} /></div>
          </div>
        )}
      </div>
      {!videoUrl && <button className="pbtn" type="button" onClick={toggle}>{playing ? "Stop" : "Play preview"}</button>}
    </div>
  );
}
