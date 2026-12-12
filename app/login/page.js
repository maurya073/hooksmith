"use client";
import { useEffect, useState } from "react";
import { browserClient } from "@/lib/supabase/browser";
import { authConfigured } from "@/lib/supabase/config";

export default function Login() {
  const accounts = authConfigured();
  const [team, setTeam] = useState(false);
  const [showTeam, setShowTeam] = useState(!accounts);
  const [email, setEmail] = useState(""); const [code, setCode] = useState(""); const [sent, setSent] = useState(false);
  const [pw, setPw] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/login").then(r => r.json()).then(j => setTeam(!!j.team)).catch(() => {});
    if (new URLSearchParams(window.location.search).get("error")) setErr("That sign-in did not work. Please try again.");
  }, []);

  async function google() {
    setErr(""); setBusy(true);
    const { error } = await browserClient().auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin + "/auth/callback" } });
    if (error) { setErr("Google sign-in is not available right now."); setBusy(false); }
  }
  async function sendCode(e) {
    e.preventDefault(); setErr(""); setBusy(true);
    const { error } = await browserClient().auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
    setBusy(false);
    if (error) setErr("We could not send the code. Check the email and try again in a minute."); else setSent(true);
  }
  async function verify(e) {
    e.preventDefault(); setErr(""); setBusy(true);
    const { error } = await browserClient().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    if (error) { setErr("That code is wrong or has expired."); setBusy(false); } else window.location.href = "/";
  }
  async function teamLogin(e) {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.ok) window.location.href = "/"; else { setErr("Wrong password."); setBusy(false); }
  }

  return (
    <>
      <div className="bg"><div className="orb a" /><div className="orb b" /></div>
      <div className="login">
        <div className="glass" style={{ width: "min(420px,92vw)" }}>
          <div className="logo" style={{ marginBottom: 6 }}><img src="/logo.png" alt="" width="34" height="34" />Hooksmith</div>
          <p style={{ margin: "0 0 18px", color: "var(--muted)" }}>Sign in to write Reel ideas and connect your Instagram.</p>

          {accounts && (
            <>
              <button className="cta" type="button" onClick={google} disabled={busy} style={{ position: "static" }}>Continue with Google</button>
              <div className="or"><span>or use your email</span></div>
              {!sent ? (
                <form onSubmit={sendCode}>
                  <label className="l" htmlFor="em">Email</label>
                  <input id="em" className="inp" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
                  <button className="cta ghost" disabled={busy || !email.includes("@")} style={{ position: "static" }}>{busy ? "Sending..." : "Email me a code"}</button>
                </form>
              ) : (
                <form onSubmit={verify}>
                  <label className="l" htmlFor="cd">Code sent to {email}</label>
                  <input id="cd" className="inp" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} placeholder="6-digit code" autoFocus />
                  <button className="cta" disabled={busy || code.length < 6} style={{ position: "static" }}>{busy ? "Checking..." : "Sign in"}</button>
                  <button type="button" className="linkbtn" onClick={() => { setSent(false); setCode(""); setErr(""); }}>Use a different email</button>
                </form>
              )}
            </>
          )}

          {err && <div className="err" style={{ marginTop: 12 }}>{err}</div>}

          {(team || !accounts) && (
            <div style={{ marginTop: 18 }}>
              {accounts && !showTeam && <button type="button" className="linkbtn" onClick={() => setShowTeam(true)}>Use the team password instead</button>}
              {showTeam && (
                <form onSubmit={teamLogin}>
                  <label className="l" htmlFor="pw">Team password</label>
                  <input id="pw" className="inp" type="password" value={pw} onChange={e => setPw(e.target.value)} />
                  <button className="cta ghost" disabled={busy || !pw} style={{ position: "static" }}>Open Hooksmith</button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
