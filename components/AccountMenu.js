"use client";
import { useEffect, useState } from "react";

export default function AccountMenu() {
  const [me, setMe] = useState(null);
  useEffect(() => { fetch("/api/me").then(r => r.json()).then(setMe).catch(() => {}); }, []);
  if (!me || !me.gate) return null;
  async function out() { await fetch("/api/logout", { method: "POST" }); window.location.href = "/login"; }
  return (
    <span className="acct">
      {me.email && <span className="acct-mail" title={me.email}>{me.email}</span>}
      <button type="button" onClick={out}>Sign out</button>
    </span>
  );
}
