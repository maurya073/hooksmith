import Anthropic from "@anthropic-ai/sdk";

// Every AI Hooksmith can write with. Each free key gives one or more models, and each model has its
// own free limit, so when one is busy (503) or used up (429), the next one answers.
const KEYS = {
  gemini: "GEMINI_API_KEY", groq: "GROQ_API_KEY", cerebras: "CEREBRAS_API_KEY",
  mistral: "MISTRAL_API_KEY", openrouter: "OPENROUTER_API_KEY", anthropic: "ANTHROPIC_API_KEY",
};
const ORDER = ["gemini", "groq", "cerebras", "mistral", "openrouter", "anthropic"];

// Picks a provider: LLM_PROVIDER if set, otherwise the first key found.
export function provider() {
  const p = (process.env.LLM_PROVIDER || "").toLowerCase();
  if (KEYS[p]) return p;
  return ORDER.find(hasKey) || null;
}
export const hasKey = p => !!(p && process.env[KEYS[p]]);

// The chosen provider first, then every other provider that has a key.
export function providers() {
  return [...new Set([provider(), ...ORDER])].filter(hasKey);
}

// The models to try for one provider, best first ("X_MODEL" in the settings goes first).
const list = (env, ...models) => [...new Set([process.env[env], ...models].filter(Boolean))];
function models(p) {
  if (p === "gemini") return list("GEMINI_MODEL", "gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-flash-latest");
  if (p === "groq") return list("GROQ_MODEL", "openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b");
  if (p === "cerebras") return list("CEREBRAS_MODEL", "gpt-oss-120b", "llama-3.3-70b");
  if (p === "mistral") return list("MISTRAL_MODEL", "mistral-small-latest");
  if (p === "openrouter") return list("OPENROUTER_MODEL", "meta-llama/llama-3.3-70b-instruct:free");
  return [process.env.CLAUDE_MODEL || "claude-sonnet-5-5"];
}

const URLS = {
  groq: "https://api.groq.com/openai/v1/chat/completions",
  cerebras: "https://api.cerebras.ai/v1/chat/completions",
  mistral: "https://api.mistral.ai/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
};

class Fail extends Error {
  constructor(msg, status) { super(msg); this.status = status; }
}

async function ask(p, model, prompt, ms) {
  const signal = AbortSignal.timeout(ms);   // a busy free model can hang: move on to the next one
  if (p === "anthropic") {
    const msg = await new Anthropic().messages.create({ model, max_tokens: 8000, messages: [{ role: "user", content: prompt }] }, { signal });
    return msg.content.filter(c => c.type === "text").map(c => c.text).join("");
  }
  const gemini = p === "gemini";
  const r = await fetch(gemini ? `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent` : URLS[p], {
    method: "POST",
    headers: gemini
      ? { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY }
      : { "Content-Type": "application/json", Authorization: "Bearer " + process.env[KEYS[p]] },
    body: JSON.stringify(gemini
      ? { contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 8000 } }
      // gpt-oss thinks before it answers, and its thinking counts against max_tokens: keep it short.
      : { model, max_tokens: 8000, messages: [{ role: "user", content: prompt }], ...(/gpt-oss/.test(model) ? { reasoning_effort: "low" } : {}) }),
    signal,
  }).catch(e => { throw new Fail(String(e.message || e), 503); });
  if (!r.ok) throw new Fail("HTTP " + r.status + " " + (await r.text()).slice(0, 200), r.status);
  const j = await r.json();
  const text = gemini ? (j.candidates?.[0]?.content?.parts || []).map(x => x.text || "").join("") : j.choices?.[0]?.message?.content || "";
  return text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();   // Qwen can write its thinking into the answer
}

// Asks each model in turn until one answers. `check` (optional) throws if an answer is unusable, such
// as JSON cut off half way; then the next model is asked too. Everything stays within the hosting
// limit of 60 seconds a request (`budget`).
export async function generate(prompt, { check, budget = 52000 } = {}) {
  const ps = providers();
  if (!ps.length) throw new Error("No API key for provider " + provider());
  const until = Date.now() + budget;
  let last;
  for (const p of ps) {
    // Gemini's three models together get at most 22 s, so a busy Google still leaves time for the others.
    const stop = p === "gemini" && ps.length > 1 ? Math.min(until, Date.now() + 22000) : until;
    for (const model of models(p)) {
      const left = stop - Date.now();
      if (left < 4000) break;
      try {
        const text = await ask(p, model, prompt, Math.min(p === "gemini" ? 15000 : 25000, left));
        if (!text) throw new Fail("Empty answer", 502);
        if (check) check(text);
        return text;
      } catch (e) {
        last = e;
        console.warn(`[llm] ${p} ${model} failed, trying the next one: ${String(e.message).slice(0, 120)}`);
        if ([401, 403].includes(e.status)) break;   // a bad key will not work on this provider's other models
      }
    }
  }
  throw last || new Error("The AI took too long.");
}

// Checks for `generate`: the answer must hold a complete JSON array or object.
const between = (t, a, b) => JSON.parse(t.slice(t.indexOf(a), t.lastIndexOf(b) + 1));
export const isJsonArray = t => { if (!Array.isArray(between(t, "[", "]"))) throw new Error("No JSON array in the answer"); };
export const isJsonObject = t => { const j = between(t, "{", "}"); if (!j || typeof j !== "object") throw new Error("No JSON object in the answer"); };
