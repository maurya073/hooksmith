import { NextResponse } from "next/server";

async function token(pw){
  const data=new TextEncoder().encode(pw+"|hooksmith");
  const buf=await crypto.subtle.digest("SHA-256",data);
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,"0")).join("");
}

export async function middleware(req){
  const pw=process.env.HOOKSMITH_PASSWORD;
  if(!pw) return NextResponse.next();           // no password set: open (fine for local use only)
  const { pathname } = req.nextUrl;
  // Public pages Meta must be able to open for app review.
  if(pathname==="/login" || pathname==="/api/login" || pathname==="/privacy" || pathname==="/terms" || pathname==="/data-deletion" || pathname==="/logo.png" || pathname==="/icon.png" || pathname==="/apple-icon.png") return NextResponse.next();
  const ok = req.cookies.get("hs_auth")?.value === await token(pw);
  if(ok) return NextResponse.next();
  if(pathname.startsWith("/api/")) return NextResponse.json({error:"Not signed in"},{status:401});
  const url=req.nextUrl.clone(); url.pathname="/login"; return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
