"use client";
import { useState } from "react";

// Used only when accounts are not set up yet: the original shared-password page.
export default function TeamOnly() {
  const [pw, setPw] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function go(e) {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.ok) window.location.href = "/"; else { setErr("Wrong password."); setBusy(false); }
  }
  return (
    <>
      <div className="bg"><div className="orb a" /><div className="orb b" /></div>
      <div className="login">
        <form onSubmit={go} className="glass" style={{ width: "min(420px,92vw)" }}>
          <div className="logo" style={{ marginBottom: 6 }}><img src="/logo.png" alt="" width="34" height="34" />Hooksmith</div>
          <p style={{ margin: "0 0 18px", color: "var(--muted)" }}>Enter the team password to open Hooksmith.</p>
          <label className="l" htmlFor="pw">Team password</label>
          <input id="pw" className="inp" type="password" value={pw} onChange={e => setPw(e.target.value)} />
          {err && <div className="err" style={{ marginTop: 10 }}>{err}</div>}
          <button className="cta" disabled={busy || !pw} style={{ position: "static", marginTop: 12 }}>Open Hooksmith</button>
        </form>
      </div>
    </>
  );
}
