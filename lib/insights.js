import { REELS } from "./library";

export const HOOKS = ["Story","Curiosity gap","Bold claim","Question","Warning / mistake","Result first","Direct callout","Demo first","Relatable situation"];

export function med(a){
  const s=[...a].sort((x,y)=>x-y), n=s.length;
  if(!n) return null;
  return n%2 ? s[(n-1)/2] : (s[n/2-1]+s[n/2])/2;
}
export function fmt(v){
  if(v==null) return "n/a";
  if(v>=1e6) return (v/1e6).toFixed(v>=1e7?0:1).replace(".0","")+"M";
  if(v>=1e4) return Math.round(v/1e3)+"K";
  return Math.round(v).toLocaleString("en-US");
}
export function pool(includeBrands=false){
  return REELS.filter(r=>r[4]!=null && (includeBrands || r[5]!=="b"));
}
export function groupMedians(index, includeBrands=false, min=2){
  const m={};
  pool(includeBrands).forEach(r=>{(m[r[index]]=m[r[index]]||[]).push(r[4])});
  return Object.keys(m).filter(k=>m[k].length>=min)
    .map(k=>({key:k, median:med(m[k]), n:m[k].length}))
    .sort((a,b)=>b.median-a.median);
}
export function libraryLine(){
  return groupMedians(2).map(g=>`${g.key}: median ${fmt(g.median)} views (n=${g.n})`).join("; ");
}
// Library industries that count as "close" to a typed business kind.
const MAP=[
 [/restaurant|cafe|coffee|bakery|food|pizza|bar\b/i,["Restaurants & cafes"]],
 [/salon|beauty|hair|barber|spa|nail|lash|aesthetic/i,["Beauty & aesthetics"]],
 [/gym|fitness|yoga|pilates|personal train/i,["Fitness"]],
 [/plumb|electric|roof|landscap|clean|hvac|trade|repair|contractor|home/i,["Home services & trades"]],
 [/real estate|property|realtor|agent/i,["Real estate"]],
 [/shop|retail|store|e-?commerce|boutique|brand/i,["Retail & e-commerce"]],
 [/ai\b|software|saas|app\b|tech/i,["AI tools"]],
 [/agency|design|video|photo|creative/i,["Creative agency","AI tools"]],
];
export function closeIndustries(kind){
  for(const [re,list] of MAP) if(re.test(kind)) return list;
  return ["General small business"];
}
export function evidenceFor(hookType, kind){
  const inds=closeIndustries(kind||"");
  const p=pool();
  const same=p.filter(r=>r[2]===hookType && inds.includes(r[3])).sort((a,b)=>b[4]-a[4]);
  if(same.length){
    const r=same[0];
    return {kind:"match", text:`${r[0]} (${r[1]}) used a ${hookType} hook in this area and got ${fmt(r[4])} views. ${same.length} similar Reel${same.length>1?"s":""} so far.`};
  }
  const all=p.filter(r=>r[2]===hookType);
  if(all.length) return {kind:"general", text:`No Reel in this industry yet. Across all industries, ${hookType} hooks have a median of ${fmt(med(all.map(r=>r[4])))} views (n=${all.length}).`};
  return {kind:"none", text:"No Library Reel uses this hook type yet. Treat it as untested."};
}
// Rating out of 10: an estimate from rules and a small Library, not a view prediction.
export function rate(idea, hasAud, cam){
  const p=pool();
  const base=med(p.map(r=>r[4]))||1;
  const arr=p.filter(r=>r[2]===idea.hookType).map(r=>r[4]);
  let ev=2, evNote="Too few Library Reels for this hook type, so a neutral score";
  if(arr.length>=2){
    const ratio=med(arr)/base;
    ev=ratio>=2?4:ratio>=1?3:ratio>=.5?2:1;
    evNote=`${idea.hookType} hooks: median ${fmt(med(arr))} vs ${fmt(base)} overall (${arr.length} Reels)`;
  }
  const aud=hasAud?2:1;
  const easyBase={"Demo first":2,"Relatable situation":2,"Story":1.5,"Direct callout":1.5,"Result first":1.5,"Question":1.5,"Curiosity gap":1,"Bold claim":1.5,"Warning / mistake":1.5};
  let easy=easyBase[idea.hookType]??1;
  if(cam==="none" && ["Story","Direct callout","Bold claim"].includes(idea.hookType)) easy-=.5;
  const words=(idea.textHook||"").split(/\s+/).filter(Boolean).length;
  const hs=(words>0&&words<=12?1:0)+(idea.scenes?.[0]?.show?1:0);
  let total=Math.max(1,Math.min(9.5,(ev+aud+easy+hs)*0.92));
  total=Math.round(total*2)/2;
  return {total, parts:[
    {label:"Hook-type evidence",score:ev,max:4,note:evNote},
    {label:"Fits your audience",score:aud,max:2,note:hasAud?"Audience named in the script":"Add who it is for to raise this"},
    {label:"Easy to film",score:easy,max:2,note:"Phone-only"},
    {label:"Hook strength",score:hs,max:2,note:`${words} words on screen, visual change in 3s`},
  ]};
}
