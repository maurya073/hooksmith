"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";

const ClerkSignOut = dynamic(() => import("./ClerkSignOut"), { ssr: false });
const ITEMS = [["/", "Ideas"], ["/saved", "Saved"], ["/instagram", "Instagram"]];

export default function NavMenu({ current = "/" }) {
  const [open, setOpen] = useState(false);
  const [me, setMe] = useState(null);
  const box = useRef(null);
  useEffect(() => { fetch("/api/me").then(r => r.json()).then(setMe).catch(() => {}); }, []);
  useEffect(() => {
    if (!open) return;
    const down = e => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const key = e => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  async function out() { await fetch("/api/logout", { method: "POST" }); window.location.href = "/login"; }
  const label = (ITEMS.find(i => i[0] === current) || ITEMS[0])[1];
  return (
    <div className="navmenu" ref={box}>
      <button type="button" className="navmenu-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <span>{label}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
      </button>
      {open && (
        <div className="navmenu-pop" role="menu">
          {ITEMS.map(([href, name]) => (
            <Link key={href} href={href} role="menuitem" className={href === current ? "on" : ""} onClick={() => setOpen(false)}>{name}</Link>
          ))}
          {me && me.gate && (
            <div className="navmenu-foot">
              {me.email && <span className="navmenu-mail" title={me.email}>{me.email}</span>}
              {me.clerk && me.email ? <ClerkSignOut /> : <button type="button" onClick={out}>Sign out</button>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
