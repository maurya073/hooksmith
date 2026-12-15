import { NextResponse } from "next/server";
import { clerkMiddleware } from "@clerk/nextjs/server";

async function token(pw){
  const data=new TextEncoder().encode(pw+"|hooksmith");
  const buf=await crypto.subtle.digest("SHA-256",data);
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,"0")).join("");
}
// Pages that stay open: sign-in, and the three pages Meta must open for app review, plus icons.
const PUBLIC = ["/login","/sign-up","/api/login","/api/instagram/callback","/api/cron/publish-due","/privacy","/terms","/data-deletion","/logo.png","/icon.png","/apple-icon.png"];
const isPublic = (p) => PUBLIC.includes(p) || p.startsWith("/login/") || p.startsWith("/sign-up/");

const accounts = !!(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);

async function gate(req, signedIn){
  const pw=process.env.HOOKSMITH_PASSWORD;
  if(!pw && !accounts) return NextResponse.next();          // nothing set: open (local use only)
  const { pathname } = req.nextUrl;
  if(isPublic(pathname)) return NextResponse.next();
  if(signedIn) return NextResponse.next();                  // signed in with Google or an email code
  if(pw && process.env.HOOKSMITH_TEAM_LOGIN !== "off" && req.cookies.get("hs_auth")?.value === await token(pw)) return NextResponse.next();  // team password
  if(pathname.startsWith("/api/")) return NextResponse.json({error:"Not signed in"},{status:401});
  const url=req.nextUrl.clone(); url.pathname="/login"; url.search=""; return NextResponse.redirect(url);
}

const withClerk = clerkMiddleware(async (auth, req) => {
  const { userId } = await auth();
  return gate(req, !!userId);
});
const plain = (req) => gate(req, false);

export default accounts ? withClerk : plain;

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
