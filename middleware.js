import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

async function token(pw){
  const data=new TextEncoder().encode(pw+"|hooksmith");
  const buf=await crypto.subtle.digest("SHA-256",data);
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,"0")).join("");
}
const PUBLIC = ["/login","/api/login","/auth/callback","/privacy","/terms","/data-deletion","/logo.png","/icon.png","/apple-icon.png"];

export async function middleware(req){
  const pw=process.env.HOOKSMITH_PASSWORD;
  const sbUrl=process.env.NEXT_PUBLIC_SUPABASE_URL, sbKey=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const accounts=!!(sbUrl && sbKey);
  if(!pw && !accounts) return NextResponse.next();   // nothing set: open (fine for local use only)
  const { pathname } = req.nextUrl;
  // Public pages Meta must be able to open for app review, plus the sign-in pages.
  if(PUBLIC.includes(pathname)) return NextResponse.next();

  let res=NextResponse.next({request:req});
  // 1. Signed in with Google or an email code
  if(accounts){
    const sb=createServerClient(sbUrl,sbKey,{cookies:{
      getAll(){ return req.cookies.getAll(); },
      setAll(list){ list.forEach(({name,value})=>req.cookies.set(name,value)); res=NextResponse.next({request:req}); list.forEach(({name,value,options})=>res.cookies.set(name,value,options)); },
    }});
    const { data } = await sb.auth.getUser();
    if(data?.user) return res;
  }
  // 2. The shared team password still works
  if(pw && req.cookies.get("hs_auth")?.value === await token(pw)) return res;

  if(pathname.startsWith("/api/")) return NextResponse.json({error:"Not signed in"},{status:401});
  const url=req.nextUrl.clone(); url.pathname="/login"; url.search=""; return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
