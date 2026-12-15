export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import crypto from "crypto";
import { getJson, setJson } from "@/lib/store";

// The shared team password can be switched off with HOOKSMITH_TEAM_LOGIN=off (then only personal accounts sign in).
const teamOn = () => !!process.env.HOOKSMITH_PASSWORD && process.env.HOOKSMITH_TEAM_LOGIN !== "off";
const same = (a, b) => { const x = crypto.createHash("sha256").update(a).digest(), y = crypto.createHash("sha256").update(b).digest(); return crypto.timingSafeEqual(x, y); };

export async function GET(){ return NextResponse.json({team:teamOn()}); }

export async function POST(req){
  const pw=process.env.HOOKSMITH_PASSWORD;
  if(!pw) return NextResponse.json({ok:true});
  if(!teamOn()) return NextResponse.json({error:"Team password sign-in is turned off. Use your own account."},{status:403});
  // Lock an address out for 15 minutes after 5 wrong tries.
  const ip=(req.headers.get("x-forwarded-for")||"unknown").split(",")[0].trim().slice(0,60);
  const key="loginfail_"+ip;
  const st=(await getJson(key,{n:0,until:0}))||{n:0,until:0};
  if(st.until>Date.now()) return NextResponse.json({error:"Too many wrong tries. Wait 15 minutes and try again."},{status:429});
  const body=await req.json().catch(()=>({}));
  if(typeof body.password!=="string" || !same(body.password,pw)){
    const n=(st.until&&st.until<=Date.now()?0:st.n)+1;
    try{ await setJson(key,{n: n>=5?0:n, until: n>=5?Date.now()+15*60000:0}); }catch{}
    return NextResponse.json({error:"Wrong password"},{status:401});
  }
  try{ if(st.n) await setJson(key,{n:0,until:0}); }catch{}
  const token=crypto.createHash("sha256").update(pw+"|hooksmith").digest("hex");
  const res=NextResponse.json({ok:true});
  res.cookies.set("hs_auth",token,{httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",path:"/",maxAge:60*60*24*30});
  return res;
}
