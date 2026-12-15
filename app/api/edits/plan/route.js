import { NextResponse } from "next/server";
import { provider, hasKey, generate } from "@/lib/llm";
import { takeOne } from "@/lib/limits";
import { sanitize, describe, fromKeywords, defaults, COLORS, SCRIPTS, CAPTION_STYLES, LOOKS, VOICES, HIDE_BANDS, CAMERA, TRANSITIONS, STYLES, BUILTIN_MUSIC } from "@/lib/recipe";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Groups word timings into timed lines, so the AI can see what is said and when.
function transcriptLines(words) {
  const out = []; let cur = [];
  for (const w of words) {
    cur.push(w);
    if (/[.!?]$/.test(w.w) || cur.length >= 14) { out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out.map(g => `[${g[0].s.toFixed(1)}-${g[g.length - 1].e.toFixed(1)}] ${g.map(x => x.w).join(" ")}`).join("\n").slice(0, 6000);
}

function readFacts(f) {
  if (!f || typeof f !== "object") return null;
  const words = (Array.isArray(f.words) ? f.words : []).slice(0, 2500)
    .map(w => ({ w: String(w.w || "").slice(0, 40), s: Number(w.s) || 0, e: Number(w.e) || 0 }));
  return {
    duration: Number(f.duration) || 0, w: Number(f.w) || 0, h: Number(f.h) || 0,
    hasVideo: !!f.hasVideo, hasAudio: !!f.hasAudio, quietSeconds: Number(f.quietSeconds) || 0, words,
    language: typeof f.language === "string" ? f.language.slice(0, 20) : null,
    clips: Math.min(10, Math.max(1, Number(f.clips) || 1)),
    clipStarts: (Array.isArray(f.clipStarts) ? f.clipStarts : []).map(Number).filter(Number.isFinite).slice(0, 10),
    brand: f.brand && typeof f.brand === "object" ? { color: /^#[0-9a-f]{6}$/i.test(f.brand.color) ? f.brand.color : null, logo: !!f.brand.logo, name: String(f.brand.name || "").slice(0, 60) } : null,
    frames: (Array.isArray(f.frames) ? f.frames : []).filter(x => typeof x === "string" && x.length < 200000).slice(0, 6),
    watch: f.watch && Array.isArray(f.watch.moments) ? {
      summary: String(f.watch.summary || "").slice(0, 200),
      moments: f.watch.moments.slice(0, 60).map(m => ({ start: +m.start || 0, end: +m.end || 0, kind: String(m.kind || "").slice(0, 12), what: String(m.what || "").slice(0, 80), focus: { x: +m.focus?.x || 0.5, y: +m.focus?.y || 0.5 }, energy: +m.energy || 3 })),
    } : null,
    seen: f.seen && typeof f.seen === "object" ? { oldText: ["none", "lower", "middle", "upper"].includes(f.seen.oldText) ? f.seen.oldText : "none", scene: String(f.seen.scene || "").slice(0, 300), ...(Array.isArray(f.seen.textClips) ? { textClips: f.seen.textClips.map(Number).filter(n => n >= 0 && n < 10) } : {}) } : null,
  };
}

// Free Gemini vision: looks at 3 stills for text already burned into the video, and what is shown.
async function look(frames, joined = false) {
  const key = process.env.GEMINI_API_KEY;
  if (!key || !frames.length) return null;
  for (const model of [process.env.GEMINI_MODEL, "gemini-3.5-flash-lite", "gemini-flash-lite-latest"].filter(Boolean)) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [
          ...frames.map(data => ({ inlineData: { mimeType: "image/jpeg", data } })),
          { text: joined
            ? `These are ${frames.length} stills, one from each clip of a video joined from ${frames.length} clips (still 0 is clip 0, and so on). 1) Which clips have caption or subtitle text burned into the picture (spoken words shown as text)? Ignore logos and small watermarks. 2) Where is that text: "lower" (lower half), "middle" or "upper"? 3) Describe what is shown in at most 15 words. Return ONLY JSON: {"textClips": [clip numbers], "oldText": "none"|"lower"|"middle"|"upper", "scene": "..."}`
            : 'These are 3 stills from one video. 1) Is there caption or subtitle text burned into the picture (spoken words shown as text)? If yes, where: "lower" (lower half), "middle" or "upper". Ignore logos and small watermarks. 2) Describe what is shown in at most 15 words. Return ONLY JSON: {"oldText": "none"|"lower"|"middle"|"upper", "scene": "..."}' },
        ] }],
        generationConfig: { maxOutputTokens: 300 },
      }),
      signal: AbortSignal.timeout(12000),
    }).catch(() => null);
    if (!r?.ok) continue;
    try {
      const t = ((await r.json()).candidates?.[0]?.content?.parts || []).map(x => x.text || "").join("");
      const j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
      const tc = joined && Array.isArray(j.textClips) ? j.textClips.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n < frames.length) : null;
      return { oldText: tc && !tc.length ? "none" : ["lower", "middle", "upper"].includes(j.oldText) ? j.oldText : "none", scene: String(j.scene || "").slice(0, 300), ...(tc ? { textClips: tc } : {}) };
    } catch { return null; }
  }
  return null;
}

// Notes about requested steps that will barely change anything on this clip.
function factNotes(r, facts) {
  const n = [];
  if (!facts) return n;
  if (r.removePauses && facts.hasAudio && facts.quietSeconds < 1 && !facts.words.length) n.push("Heads-up: this clip has almost no silent pauses (there may be music under the talking), so cutting pauses changes little.");
  return n;
}

// Turns a plain-words edit request into a recipe from the fixed menu in lib/recipe.js.
// The AI never writes FFmpeg commands: it can only fill in the recipe's fields.
export async function POST(req) {
  const lim = await takeOne("edits");
  if (!lim.ok) return NextResponse.json({ error: lim.message }, { status: 429 });
  const b = await req.json().catch(() => ({}));
  const prompt = String(b.prompt || "").trim().slice(0, 1500);
  if (prompt.length < 3) return NextResponse.json({ error: "Tell me what kind of edit you want." }, { status: 400 });
  const musicFiles = (Array.isArray(b.musicFiles) ? b.musicFiles : []).map(String).filter(n => /\.mp3$/.test(n)).slice(0, 30);
  const prev = b.prev ? sanitize(b.prev, musicFiles) : null;
  const facts = readFacts(b.facts);
  const output = b.output === "audio" ? "audio" : "video";
  const idea = b.idea && typeof b.idea === "object" ? { title: String(b.idea.title || "").slice(0, 120), textHook: String(b.idea.textHook || "").slice(0, 120) } : null;
  const seen = facts ? facts.seen || (await look(facts.frames, facts.clips > 1).catch(() => null)) : null;
  const brollOn = !!(process.env.PIXABAY_API_KEY || process.env.PEXELS_API_KEY);
  const finish = (r, notes, extra = {}) => {
    if (facts && !facts.hasVideo) r = sanitize({ ...r, output }, musicFiles);
    // A cleaned-up MP3 only gets music when the creator asks for it.
    if (facts && !facts.hasVideo && output === "audio" && r.music && !/\b(music|song|track|beat|background)\b/i.test(prompt) && !(prev && prev.music)) r = sanitize({ ...r, music: null }, musicFiles);
    // "Better voice, same words": re-voice the exact transcript (in the language that was spoken) instead of writing a new script.
    const sameWords = /\b(same words|same script|same text|better voice|nicer voice|redo the voice|re-?voice|voice (is|sounds) (robotic|bad|weird|fake)|(replace|change|swap|fix) (the |my )?voice)\b/i.test(prompt) && !/["“”]/.test(prompt) && !/\b(new words|new script|change the words|funny|different words)\b/i.test(prompt);
    const heard = (facts?.words || []).map(w => w.w).join(" ").replace(/\s+/g, " ").trim();
    if (sameWords && heard.length >= 3 && facts?.hasVideo !== false) {
      const voice = r.voiceover?.voice || (/\b(woman|female|girl|lady|aurat|ladki)\b/i.test(prompt) ? "Kore" : "Puck");
      r = sanitize({ ...r, voiceover: { script: heard.slice(0, 900), voice }, captions: { ...r.captions, on: true } }, musicFiles);
      notes = [...notes, "The same words, read again by a new AI voice."];
    }
    if (r.broll.length && !brollOn) { r = sanitize({ ...r, broll: [] }, musicFiles); notes = [...notes, "Stock B-roll needs a free PIXABAY_API_KEY in the settings (pixabay.com/api/docs)."]; }
    // "Keep the old captions": no new captions on top and no blur (fits a new voice reading the same words).
    const keepOld = /\bkeep (the |my )?(old|original|existing) (captions|subtitles|text)\b/i.test(prompt);
    if (keepOld) r = sanitize({ ...r, hideOldText: "none", captions: { ...r.captions, on: false } }, musicFiles);
    // New captions on top of old burned-in ones look broken: blur the old ones.
    else if (seen?.oldText && seen.oldText !== "none" && r.hideOldText === "none" && (r.captions.on || r.voiceover) && !(prev && prev.hideOldText === "none" && prev.captions.on)) {
      r = sanitize({ ...r, hideOldText: seen.oldText }, musicFiles);
    }
    if (r.hideOldText !== "none" && !(prev && prev.hideOldText !== "none")) {
      notes = [...notes, "This video already has captions burned into the picture. They can only be blurred, not erased, because nothing knows what was behind them. For a clean result, upload a version without captions, or ask to keep the old captions."];
    }
    // Joined clips: the creator picked every clip, so the edit keeps part of each one.
    if (facts?.clips > 1 && facts.clipStarts.length > 1) {
      const ranges = facts.clipStarts.map((a, i) => [a, facts.clipStarts[i + 1] ?? facts.duration]);
      const lost = ([a, b], cuts) => cuts.reduce((n, c) => n + Math.max(0, Math.min(b, c.end) - Math.max(a, c.start)), 0) / Math.max(0.1, b - a);
      const cuts = r.cuts.filter(c => ranges.every(rg => lost(rg, [c]) < 0.6));
      const trimOk = ranges.every(([a, b]) => r.trim.start <= a + (b - a) * 0.6 && (r.trim.end == null || r.trim.end >= a + (b - a) * 0.4));
      if (cuts.length !== r.cuts.length || !trimOk) r = sanitize({ ...r, cuts, trim: trimOk ? r.trim : { start: 0, end: null } }, musicFiles);
    }
    // A saved brand colour is the default caption colour, unless the creator named another colour.
    const named = new RegExp(`\\b(${Object.keys(COLORS).join("|")})\\b`, "i").test(prompt);
    if (facts?.brand?.color && !prev && !named && r.captions.color !== "brand") r = sanitize({ ...r, captions: { ...r.captions, color: "brand" } }, musicFiles);
    if (!facts?.brand?.color && r.captions.color === "brand") r = sanitize({ ...r, captions: { ...r.captions, color: "yellow" } }, musicFiles);
    // "Make 3 versions": the same edit in three styles.
    const versions = b.versions && (!facts || facts.hasVideo) ? Object.entries(STYLES).map(([key, st]) => {
      const rv = sanitize(st.apply(r), musicFiles);
      return { key, name: st.name, recipe: rv, steps: describe(rv, facts) };
    }) : null;
    return NextResponse.json({ seen, versions, recipe: r, steps: describe(r, facts), notes: [...notes, ...factNotes(r, facts)], captions: !!process.env.GROQ_API_KEY, voice: !!(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY), ...extra });
  };

  if (!hasKey(provider())) {
    const { recipe, notes } = fromKeywords(prompt, musicFiles, prev);
    let r = recipe;
    if (idea?.textHook && !r.hook && /\b(hook|text|title|headline)\b/i.test(prompt)) r = sanitize({ ...r, hook: { text: idea.textHook, seconds: 3, position: "top" } }, musicFiles);
    if (!r.hook && /\bhook\b/i.test(prompt)) notes.push('For hook text, put the words in quotes, like "3 mistakes every café makes", or pick a script idea.');
    return finish(r, notes, { demo: true });
  }

  const menu = {
    trim: "{start, end (or null)} seconds of the ORIGINAL clip to keep",
    maxLength: "seconds or null: cut the end so the final video is no longer than this",
    removePauses: "true/false: jump-cut the silent gaps between sentences",
    cutFillers: 'true/false: cut "um", "uh" and stuttered repeated words',
    cuts: "[{start, end, why}] parts of the ORIGINAL clip to remove (bad takes, repeats, rambling, off-topic), using the transcript times. why = 2-6 words",
    speed: "0.5-2 (1 = normal)",
    aspect: '"9:16" | "1:1" | "original"',
    fit: '"crop" (fill the frame) | "blur" (whole picture on a blurred background)',
    ramps: "[{start, end, speed}] up to 4 speed ramps in ORIGINAL clip seconds: speed 1.5-3 to rush through boring action with no important talking, 0.5-0.7 for slow motion on a short visual payoff (no talking during it). Never ramp over speech",
    reveal: "{at: ORIGINAL clip second of the payoff moment (the lid pops, the result, the punchline)} or null: a riser builds up, the music drops out for a beat, then a hit lands exactly there",
    stickers: "[{emoji: one emoji, at: ORIGINAL clip second, seconds: 0.8-2}] up to 5 pop-up emoji reacting to the moment (😂 at a joke, 🤯 at a surprise, ✅ at a result, 💰 at a price)",
    circles: "[{at, seconds, x: 0-1, y: 0-1}] up to 3 hand-drawn red circles pointing at the important thing on screen (use the focus points from the shot notes)",
    voiceEnhance: "true/false: studio voice (remove background noise and hum, warmer clearer voice). Use it whenever the original speech is kept",
    zoom: `camera moves on new sentences: ${Object.entries(CAMERA).map(([k, v]) => `"${k}" (${v})`).join(" | ")}`,
    shake: "true/false: a quick camera shake on the key words",
    transition: `between sections (cold open, big cuts, B-roll): ${Object.entries(TRANSITIONS).map(([k, v]) => `"${k}" (${v})`).join(" | ")}`,
    sfx: "true/false: sound effects (whoosh on cuts and zooms, pop on key words, bass hit on the hook)",
    emphasis: "[up to 8 single words from the transcript or voiceover that matter most: numbers, prices, promises, punchlines]; captions make them bigger and in another colour",
    coldOpen: "{start, end} 2-6 seconds of the ORIGINAL clip with the most gripping line, shown first as a teaser before the video plays from the start; or null. Only use a moment from the middle or end",
    ...(brollOn ? { broll: "[{query: 1-3 English words for a free stock video (concrete things: \"coffee pouring\", \"city traffic\"), at: second of the ORIGINAL clip where the line about it is said, seconds: 1.5-4}] up to 4: stock footage shown full-screen while the voice keeps playing" } : {}),
    endCard: '{text: at most 40 characters, e.g. "Follow for more"} shown at the end, or null',
    progressBar: "true/false: a thin progress bar along the top",
    look: `colour look: ${Object.keys(LOOKS).map(s => `"${s}"`).join(" | ")}`,
    hideOldText: `${Object.keys(HIDE_BANDS).map(s => `"${s}"`).join(" | ")}: blur a band where text is already burned into the video (most videos with old captions: "lower")`,
    captions: `{on, style: ${Object.keys(CAPTION_STYLES).map(s => `"${s}"`).join(" | ")}, position: "bottom" | "middle", size: "small" | "medium" | "large", color: ${[...Object.keys(COLORS), ...(facts?.brand?.color ? ["brand"] : [])].map(s => `"${s}"`).join(" | ")}, script: ${Object.entries(SCRIPTS).map(([k, v]) => `"${k}" (${v})`).join(" | ")}}`,
    ...(facts?.brand?.logo ? { brand: "true/false: put the creator's saved logo in the corner and on the end card (default true; false only if they ask for no logo)" } : {}),
    hook: '{text: at most 80 characters shown on screen at the start, seconds: 1-10, position: "top" | "middle"} or null',
    voiceover: `{script: the new words to be spoken (at most 900 characters), voice: ${Object.keys(VOICES).map(v => `"${v}" (${VOICES[v]})`).join(" | ")}} or null. Replaces the original speech with a free AI voice; captions then follow the new words`,
    keepVoice: "true/false: keep the original sound (false mutes it)",
    music: `{file: one of ${JSON.stringify([...Object.keys(BUILTIN_MUSIC), ...musicFiles])} (the builtin: ones are royalty-free tracks: ${Object.entries(BUILTIN_MUSIC).map(([k, v]) => `${k} = ${v.name}`).join(", ")}; cuts land on their beat), volume: 0.05-1 (0.15-0.25 is background), duck: true/false (quieter while speaking)} or null`,
    loudness: "true/false: level the sound to Instagram loudness",
    ...(facts && !facts.hasVideo ? { background: `colour behind the sound wave when the audio becomes a video: ${Object.keys(COLORS).map(s => `"${s}"`).join(" | ")}` } : {}),
  };
  const clip = facts
    ? `Clip: ${facts.duration.toFixed(1)} s, ${facts.hasVideo ? `video ${facts.w}x${facts.h} (${facts.w < facts.h ? "already vertical" : facts.w === facts.h ? "already square" : "landscape"})${seen ? `; shows: ${seen.scene}; ${seen.oldText === "none" ? "no text burned in" : `ALREADY HAS CAPTIONS burned into the ${seen.oldText} part`}` : ""}` : `AUDIO ONLY (an MP3); the result will be ${output === "audio" ? "a cleaned-up MP3" : "a vertical video with captions and a sound wave"}`}, ${facts.hasAudio ? `silent pauses total ${facts.quietSeconds.toFixed(1)} s` : "no sound"}.
${facts.language ? `Spoken language: ${facts.language}.\n` : ""}${facts.clips > 1 ? `This is ${facts.clips} clips joined in order; each new clip starts at ${facts.clipStarts.map(t => t.toFixed(1) + " s").join(", ")}. Treat each join as a section change.\n` : ""}${facts.brand ? `The creator saved a brand kit: ${[facts.brand.name && `business "${facts.brand.name}"`, facts.brand.color && `brand colour ${facts.brand.color} (captions color "brand")`, facts.brand.logo && "a logo"].filter(Boolean).join(", ")}.\n` : ""}${facts.watch?.moments?.length ? `Shot notes (the AI watched the clip; focus = where the important thing is, 0-1 of width/height):
${facts.watch.summary}
${facts.watch.moments.map(m => `[${m.start.toFixed(1)}-${m.end.toFixed(1)}] ${m.kind}, energy ${m.energy}: ${m.what} (focus ${m.focus.x.toFixed(2)},${m.focus.y.toFixed(2)})`).join("\n")}
` : ""}Transcript with times in seconds of the original clip:
${facts.words.length ? transcriptLines(facts.words) : "(not available)"}`
    : "Clip: unknown.";
  const ask = `You are a top short-form video editor (Reels, TikTok, Shorts). Turn the creator's request into an edit recipe. You can ONLY use these fields:
${JSON.stringify(menu, null, 1)}

${clip}
Current recipe (for a follow-up, change only what the request asks for; keep the rest): ${JSON.stringify(prev || defaults())}${idea ? `\nChosen script idea: "${idea.title}", on-screen hook: "${idea.textHook}". Use that hook text if the request asks for a hook or text without giving one.` : ""}
Request: """${prompt}"""

How to edit well:
- Do what the request says, fully. Read the transcript and use it: pick cuts by meaning, write hooks from the strongest line, keep the story making sense.
- Vague requests ("edit it nicely", "make it better", "make it viral", "like a pro", "like a human editor") mean a complete, polished edit like a top human editor: removePauses, cutFillers, cuts for weak or repeated parts, a coldOpen if a later line is clearly the most gripping, zoom "mixed" with shake, transition "whip", sfx, 3-6 emphasis words, bold captions, a fitting look (usually "punchy"), loudness, aspect "9:16", a short hook from the best line, endCard "Follow for more", voiceEnhance, music "builtin:upbeat" at 0.12-0.16 with duck (or "builtin:chill"/"builtin:dramatic" to match the mood) unless the clip already has music under it or the request says no music, a reveal at the payoff moment from the shot notes, 1-3 stickers on reactions or jokes, a circle on the key object if something on screen needs pointing at, and ramps only where nothing is said${brollOn ? ", and 1-3 broll clips where the speaker mentions concrete things" : ""}. Keep the current music choice.
- "Change the words", "new script", "say something else", "voiceover" means voiceover: use the creator's exact words if quoted. Otherwise WRITE NEW WORDS in the tone they ask for (funny, dramatic, salesy...): a fresh script that matches what is shown, never a copy of the transcript. Start with a strong hook line. Do not set removePauses or cutFillers with a voiceover (the old speech is replaced). Aim for about ${facts?.duration ? Math.round(facts.duration * 2.5) : 60} words so it fits the clip. Turn captions on. If the video already shows old captions, set hideOldText.
- Never pick an uploaded MP3 as music unless the creator names it or asks for their own music (uploaded MP3s may be voice recordings, not songs). The builtin: tracks are real music and fine for a complete edit. Keep music quiet (0.12-0.18) under a voiceover.
- Use the shot notes: zoom and circle where the focus is, put the reveal on the "reveal" moment, ramp "boring" stretches with no talking, put stickers on "reaction" moments.
- Joined clips: the creator picked every clip on purpose. Keep part of each one; never trim or cut away a whole clip.
- Hindi or Hinglish speech: captions.script "hinglish" when they ask for Hinglish or English letters, "hindi" for Hindi letters, otherwise "auto". A voiceover is written in the language that was spoken (Hindi speech: write it in Hindi, Devanagari) unless they ask for another language; "Hinglish voiceover" means Hindi words in English letters.
- A saved brand colour: use captions color "brand" unless the request names another colour. Use the business name in the end card when it fits (e.g. "Follow ${facts?.brand?.name ? facts.brand.name : "us"} for more").
- "Change the music" means a different file from the list than the current one.
- "Captions"/"subtitles" means captions.on=true. "Reel", "TikTok", "Shorts" or "vertical" means aspect "9:16".
- Things you cannot do (replacing the person or their face, changing the background scene, generating new footage${brollOn ? "" : ", B-roll"}): list each in "unsupported", in plain words with a short reason (for example "Changing the person needs paid AI video generation").
- "summary": one friendly sentence telling the creator what this edit will do to their clip.
Return ONLY JSON: {"recipe": {...all fields...}, "summary": "...", "unsupported": [strings]}`;
  // AI answers sometimes have small JSON slips (comments, trailing commas): fix those.
  const parse = out => {
    const t = out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1);
    try { return JSON.parse(t); }
    catch { return JSON.parse(t.replace(/\/\/[^\n"]*$/gm, "").replace(/,\s*([}\]])/g, "$1")); }
  };
  try {
    // An answer that still won't parse goes to the next AI model.
    const j = parse(await generate(ask, { check: parse }));
    const recipe = sanitize(j.recipe || j, musicFiles);
    const notes = (Array.isArray(j.unsupported) ? j.unsupported : []).map(x => String(x).slice(0, 200)).slice(0, 6);
    // A cleaned-up MP3 has no picture: the AI's one-line summary sometimes still promises zooms and captions.
    const audioOnly = facts && !facts.hasVideo && output === "audio";
    return finish(recipe, notes, { summary: audioOnly ? "I'll clean up your MP3 and give it back as audio, ready to use." : String(j.summary || "").slice(0, 300) });
  } catch (e) {
    console.error("edit plan error", e?.message);
    const { recipe, notes } = fromKeywords(prompt, musicFiles, prev);
    return finish(recipe, ["The AI did not answer, so I read your request with simple keyword rules.", ...notes]);
  }
}
