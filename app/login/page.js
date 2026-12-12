"use client";
import { useState } from "react";

export default function Login(){
  const [pw,setPw]=useState(""); const [err,setErr]=useState(""); const [busy,setBusy]=useState(false);
  async function go(e){
    e.preventDefault(); setBusy(true); setErr("");
    const r=await fetch("/api/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password:pw})});
    if(r.ok){ window.location.href="/"; } else { setErr("Wrong password."); setBusy(false); }
  }
  return (
    <>
      <div className="bg"><div className="orb a"/><div className="orb b"/></div>
      <div className="login">
        <form className="glass" onSubmit={go}>
          <div className="logo" style={{marginBottom:18}}><img src="/logo.png" alt="" width="34" height="34" />Hooksmith</div>
          <label className="l" htmlFor="pw">Password</label>
          <input id="pw" className="inp" type="password" value={pw} onChange={e=>setPw(e.target.value)} autoFocus />
          {err && <div className="err">{err}</div>}
          <button className="cta" disabled={busy||!pw}>{busy?"Checking...":"Open Hooksmith"}</button>
        </form>
      </div>
    </>
  );
}
