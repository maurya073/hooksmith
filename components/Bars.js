"use client";
import { motion } from "framer-motion";

export default function Bars({ items }) {
  const max = Math.max(...items.map(i => i.median), 1);
  return (
    <div>
      {items.map((it, i) => (
        <div className="bar" key={it.key}>
          <span className="n" title={it.key}>{it.key}</span>
          <span className="t"><motion.i style={{ display: "block", height: "100%" }} initial={{ width: 0 }} whileInView={{ width: `${Math.max(2, it.median / max * 100)}%` }}
            viewport={{ once: true }} transition={{ duration: .9, delay: i * .06, ease: "easeOut" }} /></span>
          <span className="v">{it.label} <small>n={it.n}</small></span>
        </div>
      ))}
    </div>
  );
}
