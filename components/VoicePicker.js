"use client";
import { useEffect, useRef, useState } from "react";
import { VOICE_LIST } from "@/lib/recipe";

// Every free Gemini voice, with a ready-made sample in English and Hindi (public/voices) so trying voices costs nothing.
// "Hear it say my words" makes a real sample from the clip's own words (one AI voice request).
export default function VoicePicker({ value, onChange, lang: startLang = "en", myWords = "", makeVoice, disabled }) {
  const player = useRef(null);
  const [lang, setLang] = useState(startLang);
  const [who, setWho] = useState("all");
  const [playing, setPlaying] = useState("");
  const [making, setMaking] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => setLang(startLang), [startLang]);
  useEffect(() => () => player.current?.pause(), []);

  function play(id, url, fallback) {
    player.current?.pause(); setErr("");
    if (playing === id) { setPlaying(""); return; }
    const a = new Audio(url);
    a.onended = () => setPlaying(p => (p === id ? "" : p));
    a.onerror = () => {
      setPlaying("");
      if (fallback) { play(id, fallback); setErr(`No ${lang === "hi" ? "Hindi" : "English"} sample for ${id} yet, so this is the other language. It speaks both.`); }
      else setErr(`No sample for ${id} yet. Pick it and press “Hear it say my words” after planning.`);
    };
    a.play().catch(() => {});
    player.current = a; setPlaying(id);
  }
  async function hearMine() {
    setErr(""); setMaking(true);
    try { play(value + "|mine", await makeVoice({ script: myWords, voice: value })); }
    catch (e) { setErr(e.message); }
    finally { setMaking(false); }
  }
  const list = VOICE_LIST.filter(v => who === "all" || v.gender === who);

  return (
    <div className="vpick">
      <div className="vhead">
        <b>Pick the new voice</b>
        <div className="seg" role="radiogroup" aria-label="Show voices">
          {[["all", "All 30"], ["woman", "Women"], ["man", "Men"]].map(([k, t]) => <button type="button" key={k} className={who === k ? "on" : ""} onClick={() => setWho(k)}>{t}</button>)}
        </div>
        <div className="seg" role="radiogroup" aria-label="Sample language">
          {[["en", "English"], ["hi", "हिंदी"]].map(([k, t]) => <button type="button" key={k} className={lang === k ? "on" : ""} onClick={() => setLang(k)}>{t}</button>)}
        </div>
      </div>
      <p className="hint">Press ▶ to hear a voice, then tap its name to use it. Every voice speaks English and Hindi.</p>
      <div className="vgrid">
        {list.map(v => (
          <div key={v.id} className={"vitem" + (value === v.id ? " on" : "")}>
            <button type="button" className="vplay" aria-label={`Play ${v.id}`} onClick={() => play(v.id, `/voices/${lang}/${v.id}.mp3`, `/voices/${lang === "hi" ? "en" : "hi"}/${v.id}.mp3`)}>{playing === v.id ? "■" : "▶"}</button>
            <button type="button" className="vname" disabled={disabled} aria-pressed={value === v.id} onClick={() => onChange(v.id)}>
              <b>{v.id}</b><small>{v.style} {v.gender}</small>
            </button>
          </div>
        ))}
      </div>
      {myWords && makeVoice && (
        <div className="row">
          <button type="button" className="pbtn" disabled={making || disabled} onClick={hearMine}>
            {making ? "Making a sample..." : playing === value + "|mine" ? "■ Stop" : `▶ Hear ${value} say my words`}
          </button>
          <span className="hint">Uses one free AI voice request.</span>
        </div>
      )}
      {err && <p className="err">{err}</p>}
    </div>
  );
}
