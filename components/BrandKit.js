"use client";
import { useEffect, useState } from "react";

const KEY = "hooksmith-brand";
export function loadBrand() {
  try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; }
}

// A logo is shrunk to at most 600 px and kept as a PNG, so it fits in the browser's storage.
async function shrink(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 600 / Math.max(img.width, img.height));
  const cv = document.createElement("canvas");
  cv.width = Math.max(2, Math.round(img.width * k)); cv.height = Math.max(2, Math.round(img.height * k));
  cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
  img.close();
  return cv.toDataURL("image/png");
}

// The creator's brand kit: business name, brand colour and logo. Saved in this browser only (no database yet).
export default function BrandKit({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const b = value || {};
  useEffect(() => { if (!value) setOpen(false); }, [value]);

  function save(next) {
    const v = { ...b, ...next };
    const empty = !v.name && !v.color && !v.logo;
    try { empty ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, JSON.stringify(v)); setMsg(""); }
    catch { setMsg("This logo is too big to save in the browser. Try a smaller image."); return; }
    onChange(empty ? null : v);
  }
  async function pickLogo(e) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    if (!/^image\//.test(f.type)) { setMsg("Pick an image file (PNG, JPG, SVG or WebP)."); return; }
    try { save({ logo: await shrink(f) }); } catch { setMsg("Could not read that image."); }
  }

  return (
    <div className="brand">
      <button type="button" className="brandhead" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        {b.logo ? <img src={b.logo} alt="" /> : <span className="bdot" style={{ background: b.color || "transparent" }} />}
        <span><b>Your brand</b>{value ? ` · ${[b.name, b.color && "colour", b.logo && "logo"].filter(Boolean).join(", ")} saved: every edit uses it` : " · add your logo and colour once, every edit uses them"}</span>
        <span className="hint">{open ? "Close" : value ? "Change" : "Set up"}</span>
      </button>
      {open && (
        <div className="brandbody">
          <label>Business name<input className="inp" value={b.name || ""} maxLength={60} placeholder="e.g. Sunrise Café" onChange={e => save({ name: e.target.value })} /></label>
          <label>Brand colour<span className="brandcol"><input type="color" value={b.color || "#ff4d8d"} onChange={e => save({ color: e.target.value })} />{b.color ? <button type="button" className="pbtn" onClick={() => save({ color: null })}>Remove</button> : <span className="hint">not set</span>}</span></label>
          <label>Logo<span className="brandcol"><input type="file" accept="image/*" onChange={pickLogo} />{b.logo && <button type="button" className="pbtn" onClick={() => save({ logo: null })}>Remove</button>}</span></label>
          <span className="hint">Saved in this browser only. Captions use your colour unless you ask for another one; say “no logo” in a prompt to leave it out.</span>
          {msg && <div className="err">{msg}</div>}
        </div>
      )}
    </div>
  );
}
