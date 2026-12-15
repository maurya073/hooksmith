// Best times to post, from published Instagram best-time studies and typical customer habits.
// It is a starting point, not a promise. When the account is connected, Instagram's own insights beat this.
// days: 0=Sun..6=Sat, times: [hour, minute] in the viewer's own time zone.
const GENERAL = { days:[2,3,4], times:[[11,0],[19,0]] };
const BY_KIND = [
  [/caf|restaurant|bakery|food|coffee/i, { days:[2,3,4,5], times:[[11,30],[18,0]], why:"people choose where to eat around lunch and early evening" }],
  [/gym|yoga|fitness|coach|trainer/i, { days:[1,2,3,4], times:[[6,30],[17,30]], why:"people plan workouts early morning and after work" }],
  [/salon|barber|hair|nail|lash|beauty|clinic|spa/i, { days:[2,3,4,0], times:[[10,0],[19,30]], why:"people book beauty appointments mid-morning and in the evening" }],
  [/boutique|shop|e-?commerce|florist|retail|brand/i, { days:[3,4,5,0], times:[[19,0],[20,30]], why:"shoppers scroll in the evening and on weekends" }],
  [/plumber|electrician|clean|landscap|auto|repair|trade/i, { days:[1,2,3,4], times:[[7,30],[12,0]], why:"home-service customers search early morning and at lunch" }],
  [/real estate|agent|property/i, { days:[2,3,4], times:[[9,30],[18,30]], why:"buyers browse listings in the morning and after work" }],
  [/software|ai|account|lawyer|tutor|agency|photograph|creator/i, { days:[2,3,4], times:[[9,0],[12,30]], why:"professionals scroll Tuesday to Thursday mornings and lunch" }],
];
export function windowFor(kind, own){
  if (own?.days?.length && own?.times?.length) return { days: own.days, times: own.times, why: "this matches the days and times your own Reels did best" };
  const hit = BY_KIND.find(([re]) => re.test(kind || ""));
  return hit ? hit[1] : { ...GENERAL, why:"Tuesday to Thursday mid-day and evening are the safest general slots" };
}
// n-th upcoming slot (0 = the next one) at least 90 minutes from `now`. Returns a Date.
export function nthSlot(kind, n, now=new Date(), own){
  const w = windowFor(kind, own);
  const out = [];
  for (let d=0; d<21 && out.length<=n; d++){
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate()+d);
    if(!w.days.includes(day.getDay())) continue;
    for(const [h,m] of w.times){
      const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
      if(t.getTime() >= now.getTime()+90*60000) out.push(t);
    }
  }
  return out[n] || null;
}
export function fmtSlot(d){
  return d.toLocaleString("en-GB",{weekday:"long",day:"numeric",month:"short",hour:"numeric",minute:"2-digit",hour12:true});
}
