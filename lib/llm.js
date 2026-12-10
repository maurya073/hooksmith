import Anthropic from "@anthropic-ai/sdk";

// Picks a provider: LLM_PROVIDER if set, otherwise the first key found.
export function provider() {
  const p = (process.env.LLM_PROVIDER || "").toLowerCase();
  if (["anthropic", "gemini", "groq", "openrouter"].includes(p)) return p;
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.GROQ_API_KEY) return "groq";
  if (process.env.OPENROUTER_API_KEY) return "openrouter";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  return null;
}

const KEYS = { anthropic: "ANTHROPIC_API_KEY", gemini: "GEMINI_API_KEY", groq: "GROQ_API_KEY", openrouter: "OPENROUTER_API_KEY" };
export const hasKey = p => !!(p && process.env[KEYS[p]]);

async function openAiStyle(url, key, model, prompt, extra = {}) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key, ...extra },
    body: JSON.stringify({ model, max_tokens: 4000, messages: [{ role: "user", content: prompt }] }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error("HTTP " + r.status + " " + (await r.text()).slice(0, 200));
  const j = await r.json();
  return j.choices?.[0]?.message?.content || "";
}

async function once(p, prompt) {
  if (p === "anthropic") {
    const msg = await new Anthropic().messages.create({
      model: process.env.CLAUDE_MODEL || "claude-sonnet-5-5",
      max_tokens: 4000,
      messages: [{ role: "user", content: prompt }],
    });
    return msg.content.filter(c => c.type === "text").map(c => c.text).join("");
  }
  if (p === "gemini") {
    // Google retires model names for new keys (gemini-2.5-flash now answers 404), and free models
    // are sometimes busy (503). Try GEMINI_MODEL first, then current free models in order.
    const models = [...new Set([process.env.GEMINI_MODEL, "gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-flash-latest"].filter(Boolean))];
    let last = "";
    const until = Date.now() + 25000;   // all Gemini models together, so Groq still gets its turn within the hosting limit
    for (const model of models) {
      const left = until - Date.now();
      if (left < 3000) break;
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 4000 } }),
        signal: AbortSignal.timeout(Math.min(15000, left)),   // a busy free model can hang: move on to the next one
      }).catch(e => ({ ok: false, status: 503, text: async () => String(e.message || e) }));
      if (r.ok) {
        const j = await r.json();
        return (j.candidates?.[0]?.content?.parts || []).map(x => x.text || "").join("");
      }
      last = "HTTP " + r.status + " " + (await r.text()).slice(0, 200);
      if (![404, 429, 500, 503].includes(r.status)) break;   // a bad key will not work on another model either
    }
    throw new Error(last || "Gemini took too long");
  }
  if (p === "groq")
    return openAiStyle("https://api.groq.com/openai/v1/chat/completions", process.env.GROQ_API_KEY, process.env.GROQ_MODEL || "openai/gpt-oss-120b", prompt);
  return openAiStyle("https://openrouter.ai/api/v1/chat/completions", process.env.OPENROUTER_API_KEY, process.env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct:free", prompt);
}

// The chosen provider first, then every other provider that has a key. Free tiers run out
// (Gemini answers 429 for the rest of the minute or day), so one empty quota never stops an edit.
export function providers() {
  const first = provider();
  return [...new Set([first, "gemini", "groq", "openrouter", "anthropic"])].filter(hasKey);
}

export async function generate(prompt) {
  const list = providers();
  if (!list.length) throw new Error("No API key for provider " + provider());
  let last;
  for (const p of list) {
    try { return await once(p, prompt); }
    catch (e) { last = e; console.warn(`[llm] ${p} failed, trying the next one: ${String(e.message).slice(0, 120)}`); }
  }
  throw last;
}
