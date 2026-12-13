"use client";
import { useEffect, useState } from "react";
import { SignIn, SignUp } from "@clerk/nextjs";

const look = {
  variables: { colorPrimary: "#3b82f6", colorBackground: "#10141e", colorText: "#eef1f6", colorTextSecondary: "#b3bccb", colorInputBackground: "#0a0d14", colorInputText: "#eef1f6", colorNeutral: "#eef1f6", borderRadius: "12px", fontFamily: "Inter, system-ui, sans-serif" },
  elements: { card: { boxShadow: "none", border: "1px solid rgba(255,255,255,.1)", background: "rgba(16,20,30,.9)" }, footer: { background: "transparent" } },
};

// Sign-in / sign-up screen. Clerk shows Google and the email code; the team password stays as a small fallback.
export default function AuthCard({ mode }) {
  const [team, setTeam] = useState(false);
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { fetch("/api/login").then(r => r.json()).then(j => setTeam(!!j.team)).catch(() => {}); }, []);
  async function teamLogin(e) {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.ok) window.location.href = "/"; else { setErr("Wrong password."); setBusy(false); }
  }
  const props = { routing: "hash", appearance: look, signInUrl: "/login", signUpUrl: "/sign-up", fallbackRedirectUrl: "/" };
  return (
    <>
      <div className="bg"><div className="orb a" /><div className="orb b" /></div>
      <div className="login" style={{ alignContent: "center", gap: 14 }}>
        <div className="logo"><img src="/logo.png" alt="" width="34" height="34" />Hooksmith</div>
        {mode === "up" ? <SignUp {...props} /> : <SignIn {...props} />}
        {team && (
          <div style={{ width: "min(400px,92vw)", textAlign: "center" }}>
            {!open ? <button type="button" className="linkbtn" onClick={() => setOpen(true)}>Use the team password instead</button> : (
              <form onSubmit={teamLogin} className="glass" style={{ textAlign: "left" }}>
                <label className="l" htmlFor="pw">Team password</label>
                <input id="pw" className="inp" type="password" value={pw} onChange={e => setPw(e.target.value)} />
                {err && <div className="err" style={{ marginTop: 10 }}>{err}</div>}
                <button className="cta ghost" disabled={busy || !pw} style={{ position: "static" }}>Open Hooksmith</button>
              </form>
            )}
          </div>
        )}
      </div>
    </>
  );
}
