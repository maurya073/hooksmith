"use client";
import { useEffect, useState } from "react";

export default function Typed({ text, speed = 22, start = true }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!start) return;
    setN(0);
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setN(text.length); return; }
    const id = setInterval(() => setN(v => { if (v >= text.length) { clearInterval(id); return v; } return v + 1; }), speed);
    return () => clearInterval(id);
  }, [text, speed, start]);
  return <>{text.slice(0, n)}{n < text.length && <span className="caret" />}</>;
}
