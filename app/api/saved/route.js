export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getJson, setJson } from "@/lib/store";
import { whoAmI } from "@/lib/who";

const key = who => `saved_${who}`;
const s = (v, n) => String(v ?? "").slice(0, n);

export async function GET() {
  const items = (await getJson(key(await whoAmI()), [])) || [];
  return NextResponse.json({ items });
}

// Save an idea (with the time we suggested), or update it after posting: status, views, date, notes.
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const who = await whoAmI();
  const items = (await getJson(key(who), [])) || [];
  if (b.idea) {
    const i = b.idea;
    if (items.length >= 200) return NextResponse.json({ error: "You have 200 saved ideas. Delete some first." }, { status: 400 });
    const item = {
      id: "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      savedAt: new Date().toISOString(), kind: s(b.kind, 120), status: "planned",
      title: s(i.title, 160), hookType: s(i.hookType, 40), textHook: s(i.textHook, 200), spoken: s(i.spoken, 300),
      scenes: (Array.isArray(i.scenes) ? i.scenes : []).slice(0, 3).map(x => ({ t: s(x.t, 20), say: s(x.say, 300), show: s(x.show, 300) })),
      rating: Number(i.rating?.total) || null, mood: s(i.mood, 20), sounds: (Array.isArray(i.sounds) ? i.sounds : []).slice(0, 3).map(x => s(x.title, 120)),
      slot: s(b.slot, 80), views: null, postedAt: null, notes: "",
    };
    items.unshift(item);
    await setJson(key(who), items);
    return NextResponse.json({ item });
  }
  if (b.id) {
    const it = items.find(x => x.id === b.id);
    if (!it) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (["planned", "posted"].includes(b.status)) it.status = b.status;
    if (b.views !== undefined) { const v = Number(b.views); it.views = Number.isFinite(v) && v >= 0 ? Math.round(v) : null; }
    if (b.postedAt !== undefined) it.postedAt = /^\d{4}-\d{2}-\d{2}/.test(b.postedAt || "") ? s(b.postedAt, 10) : null;
    if (b.notes !== undefined) it.notes = s(b.notes, 500);
    await setJson(key(who), items);
    return NextResponse.json({ item: it });
  }
  return NextResponse.json({ error: "Nothing to save" }, { status: 400 });
}

export async function DELETE(req) {
  const id = new URL(req.url).searchParams.get("id");
  const who = await whoAmI();
  const items = ((await getJson(key(who), [])) || []).filter(x => x.id !== id);
  await setJson(key(who), items);
  return NextResponse.json({ ok: true });
}
