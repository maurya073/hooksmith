// Trending Instagram Reels sounds. Update this list every week (change SOUNDS_AS_OF too).
// Sources: Virlo, CreatorDB, SocialPilot, Later, NewEngen (week of 9 to 13 Dec 2026).
// mood: festive | calm | emotional | energetic | funny. heat: higher = more used this week.
// until: hide the sound after this date (holiday songs fade after Christmas). own: original audio (safer for business accounts).
export const SOUNDS_AS_OF = "13 Dec 2026";
export const SOUNDS = [
  { id:"deck", title:"Deck the Halls (Jazz)", artist:"Global Genius", mood:"festive", heat:95, use:"Festive build or decor reveal", until:"2026-12-28" },
  { id:"decmagic", title:"December Magic", artist:"Peaceful Reveries", mood:"calm", heat:90, use:"Cosy behind-the-scenes, slow shots", until:"2026-12-31" },
  { id:"whitexmas", title:"White Xmas", artist:"Sabrina Carpenter", mood:"festive", heat:80, use:"Holiday sale or giveaway reveal", until:"2026-12-28" },
  { id:"mariah", title:"All I Want for Christmas Is You", artist:"Mariah Carey", mood:"festive", heat:78, use:"Gift guides, last-minute orders", until:"2026-12-28" },
  { id:"lastxmas", title:"Last Christmas (mixes)", artist:"Wham!", mood:"funny", heat:70, use:"Funny morning or skit Reels", until:"2026-12-28" },
  { id:"vogue", title:"Vogue", artist:"Madonna", mood:"energetic", heat:66, use:"Outfit, product or team rotation" },
  { id:"altego", title:"DROP IT LIKE IT'S HOT x STAYIN' ALIVE (Altégo Mix)", artist:"altego_music", mood:"energetic", heat:62, use:"Fast cuts, team intro, results" },
  { id:"letmethink", title:"Let Me Think About It (Club Mix)", artist:"Fedde Le Grand, Ida Corr", mood:"energetic", heat:55, use:"Quick-fire list or 'what we do' Reels" },
  { id:"flower", title:"Flower In A Hurricane", artist:"Justice, Tame Impala, SZA, King Gizzard & the Lizard Wizard", mood:"energetic", heat:54, use:"Bold, cinematic montage" },
  { id:"time", title:"Time", artist:"Pink Floyd", mood:"emotional", heat:52, use:"Then-and-now or origin story ('The sun is the same')" },
  { id:"nightwemet", title:"The Night We Met (slowed acoustic)", artist:"Lord Huron (slowed acoustic edits)", mood:"emotional", heat:50, use:"Year-end recap, what we learned" },
  { id:"godsplan", title:"God's Plan x Love Me", artist:"arti.djs", mood:"funny", heat:48, use:"AI or 'Wrapped' recap trend" },
  { id:"huss", title:"Huss Huss Huss", artist:"Original audio (meme)", mood:"funny", heat:40, own:true, use:"Relatable skit with a text caption" },
  { id:"shareit", title:"Who You Share It With", artist:"Layup", mood:"calm", heat:46, use:"Feel-good product or service moment" },
  { id:"yellow", title:"Yellow", artist:"Coldplay", mood:"calm", heat:44, use:"Warm customer or place story" },
  { id:"themchanges", title:"Them Changes", artist:"Thundercat", mood:"calm", heat:38, use:"Smooth, aesthetic edit" },
];
export const MOODS = ["festive","calm","emotional","energetic","funny"];
const BY_TYPE = {
  "Story":"emotional","Curiosity gap":"calm","Bold claim":"energetic","Question":"calm","Warning / mistake":"energetic",
  "Result first":"energetic","Direct callout":"energetic","Demo first":"energetic","Relatable situation":"funny",
};
export function moodFor(hookType, mood){ return MOODS.includes(mood) ? mood : (BY_TYPE[hookType] || "calm"); }
// Top 3 live sounds for a mood (falls back to the hottest others). `today` is a Date.
export function soundsFor(mood, today=new Date(), list=SOUNDS){
  const day = today.toISOString().slice(0,10);
  const live = list.filter(s => !s.until || s.until >= day);
  const pick = [...live.filter(s=>s.mood===mood)].sort((a,b)=>b.heat-a.heat);
  const rest = live.filter(s=>s.mood!==mood).sort((a,b)=>b.heat-a.heat);
  return [...pick, ...rest].slice(0,3).map(s=>({ title:s.title, artist:s.artist, use:s.use, own:!!s.own, mood:s.mood }));
}
