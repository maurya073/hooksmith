"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import EditPanel from "./EditPanel";
import BrandKit, { loadBrand } from "./BrandKit";

const mb = n => (n / 1048576).toFixed(n > 10485760 ? 0 : 1) + " MB";

export function send(file, sign, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", sign.uploadUrl);
    x.upload.onprogress = e => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error("The upload was refused (" + x.status + ").")));
    x.onerror = () => reject(new Error("The upload failed. Check your connection."));
    if (sign.mode === "supabase") {
      const fd = new FormData();
      fd.append("cacheControl", "3600");
      fd.append("", file);
      x.send(fd);
    } else {
      x.setRequestHeader("Content-Type", file.type || "application/octet-stream");
      x.send(file);
    }
  });
}

export default function Footage({ ideas }) {
  const [files, setFiles] = useState([]);
  const [storage, setStorage] = useState("");
  const [ups, setUps] = useState([]);
  const [msg, setMsg] = useState("");
  const [drag, setDrag] = useState(false);
  const [editing, setEditing] = useState(null);
  const [joinPick, setJoinPick] = useState([]);     // names of clips to join, in the order picked
  const [joined, setJoined] = useState(null);       // the joined "file" being edited
  const [brand, setBrand] = useState(null);
  useEffect(() => { setBrand(loadBrand()); }, []);
  const input = useRef(null);

  const load = useCallback(async () => {
    try {
      const j = await (await fetch("/api/files")).json();
      if (j.error) setMsg(j.error); else { setFiles(j.files); setStorage(j.storage); }
    } catch { setMsg("Could not load your files."); }
  }, []);
  useEffect(() => { load(); }, [load]);
  // A Reel made on the Ideas page is saved straight into the footage: show it.
  useEffect(() => { window.addEventListener("hooksmith:files", load); return () => window.removeEventListener("hooksmith:files", load); }, [load]);

  // Signs, uploads and reports progress for one file. Used for drops and for saving edits.
  async function upload(file, onProgress = () => {}) {
    const r = await fetch("/api/files/sign", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, size: file.size, type: file.type }) });
    const sign = await r.json();
    if (!r.ok) throw new Error(sign.error || "Could not start the upload.");
    await send(file, sign, onProgress);
    await load();
  }

  async function add(list) {
    setMsg("");
    for (const file of Array.from(list)) {
      const id = Math.random().toString(36).slice(2);
      setUps(u => [...u, { id, name: file.name, p: 0 }]);
      try {
        await upload(file, p => setUps(u => u.map(x => x.id === id ? { ...x, p } : x)));
      } catch (e) { setMsg(e.message); }
      setUps(u => u.filter(x => x.id !== id));
    }
  }
  async function del(name) {
    const r = await fetch("/api/files?name=" + encodeURIComponent(name), { method: "DELETE" });
    if (r.ok) { setFiles(f => f.filter(x => x.name !== name)); setJoinPick(p => p.filter(x => x !== name)); if (editing === name) setEditing(null); } else setMsg("Could not delete the file.");
  }
  const togglePick = name => setJoinPick(p => (p.includes(name) ? p.filter(x => x !== name) : p.length >= 6 ? p : [...p, name]));
  function editJoined() {
    const list = joinPick.map(n => files.find(f => f.name === n)).filter(f => f?.url);
    if (list.length < 2) return;
    const title = list.map(f => f.title).join(" + ");
    setJoined({ name: `Joined ${list.length} clips (${title.slice(0, 60)})`, title, kind: "video", size: list.reduce((n, f) => n + f.size, 0), clips: list.map(f => f.url), key: list.map(f => f.name).join("|") });
    setEditing("__joined");
  }
  const current = editing === "__joined" ? joined : files.find(f => f.name === editing && f.url);
  const videos = files.filter(f => f.kind === "video" && f.url);

  return (
    <section className="sec">
      <h2>Your footage</h2>
      <p>Upload your own MP4 videos and MP3 audio. They stay private to you. Press Edit and say how you want it edited, like you would tell an editor: cut the boring bits, captions, zooms, colour, new words with an AI voice, music. MP3s can become captioned videos.</p>
      {storage === "none" && <div className="demo">Storage is not set up yet. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your hosting settings, then reload.</div>}
      {storage === "local" && <div className="demo">Local test mode: files are saved on this computer only. Add Supabase keys before you put the app online.</div>}
      <div className={"drop" + (drag ? " on" : "")} role="button" tabIndex={0}
        onClick={() => input.current?.click()} onKeyDown={e => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}>
        <b>Drop MP4 or MP3 files here</b>
        <span>or click to choose. Up to 50 MB each on the free plan.</span>
        <input ref={input} type="file" accept=".mp4,.mp3,video/mp4,audio/mpeg" multiple hidden onChange={e => { add(e.target.files); e.target.value = ""; }} />
      </div>
      <BrandKit value={brand} onChange={setBrand} />
      {videos.length > 1 && (
        <div className="joinbar">
          {joinPick.length < 2
            ? <span className="hint">Filmed it in several takes? Tick <b>Join</b> on 2 to 6 clips, in the order they should play, then edit them as one video.{joinPick.length === 1 ? " 1 picked." : ""}</span>
            : <><span><b>{joinPick.length} clips picked</b>, in this order: {joinPick.map((n, i) => `${i + 1}. ${files.find(f => f.name === n)?.title || n}`).join("  ")}</span>
              <button type="button" className="pbtn go" onClick={editJoined}>Edit them together</button></>}
          {joinPick.length > 0 && <button type="button" className="pbtn" onClick={() => setJoinPick([])}>Clear</button>}
        </div>
      )}
      {msg && <div className="err">{msg}</div>}
      <AnimatePresence>
        {ups.map(u => (
          <motion.div key={u.id} className="up" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
            <span>{u.name}</span><span className="pb"><i style={{ width: `${u.p * 100}%` }} /></span><span>{Math.round(u.p * 100)}%</span>
          </motion.div>
        ))}
      </AnimatePresence>
      <AnimatePresence>
        {editing && current && (
          <EditPanel key={current.key || current.name} file={current} files={files} ideas={ideas} brand={brand}
            upload={upload} onSaved={() => {}} onClose={() => setEditing(null)} />
        )}
      </AnimatePresence>
      <div className="files">
        <AnimatePresence>
          {files.map((f, i) => (
            <motion.div key={f.name} className="file" layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: .95 }} transition={{ delay: i * .04 }}>
              {f.url && (f.kind === "video" ? <video src={f.url} controls preload="metadata" playsInline /> : <audio src={f.url} controls preload="metadata" />)}
              <div className="fmeta"><b title={f.title}>{f.title}</b><span>{f.kind === "video" ? "MP4" : "MP3"} · {mb(f.size)}</span></div>
              <div className="row" style={{ marginTop: 0 }}>
                {f.url && <button className="pbtn go" type="button" onClick={() => setEditing(f.name)}>Edit</button>}
                {f.url && f.kind === "video" && videos.length > 1 && (
                  <label className={"pbtn jpick" + (joinPick.includes(f.name) ? " on" : "")}>
                    <input type="checkbox" checked={joinPick.includes(f.name)} onChange={() => togglePick(f.name)} />
                    {joinPick.includes(f.name) ? `Join #${joinPick.indexOf(f.name) + 1}` : "Join"}
                  </label>
                )}
                <button className="pbtn" type="button" onClick={() => del(f.name)}>Delete</button>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        {!files.length && storage && storage !== "none" && <div className="empty" style={{ gridColumn: "1/-1" }}><b>No files yet</b>Your uploads will show up here.</div>}
      </div>
    </section>
  );
}
