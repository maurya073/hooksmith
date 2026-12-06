"use client";
import { motion } from "framer-motion";

export default function Ring({ value, size = 54 }) {
  const r = size / 2 - 5, c = 2 * Math.PI * r, frac = Math.min(1, value / 10);
  const color = value >= 7 ? "var(--accent-3)" : value >= 5 ? "var(--accent-2)" : "var(--warn)";
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={`Rating ${value} out of 10`}>
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="5" />
      <motion.circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round"
        strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - frac) }}
        transition={{ duration: 1.1, ease: "easeOut", delay: .25 }} transform={`rotate(-90 ${size/2} ${size/2})`} />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fill="currentColor" fontFamily="var(--display)" fontWeight="700" fontSize={size*0.3}>{value}</text>
    </svg>
  );
}
