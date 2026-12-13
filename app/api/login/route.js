export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import crypto from "crypto";

export async function GET(){ return NextResponse.json({team:!!process.env.HOOKSMITH_PASSWORD}); }

export async function POST(req){
  const pw=process.env.HOOKSMITH_PASSWORD;
  if(!pw) return NextResponse.json({ok:true});
  const body=await req.json().catch(()=>({}));
  if(typeof body.password!=="string" || body.password!==pw)
    return NextResponse.json({error:"Wrong password"},{status:401});
  const token=crypto.createHash("sha256").update(pw+"|hooksmith").digest("hex");
  const res=NextResponse.json({ok:true});
  res.cookies.set("hs_auth",token,{httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",path:"/",maxAge:60*60*24*30});
  return res;
}
