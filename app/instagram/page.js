import Link from "next/link";
import InstagramPanel from "@/components/InstagramPanel";
import AccountMenu from "@/components/AccountMenu";

export const metadata = { title: "Instagram | Hooksmith" };

export default function InstagramPage() {
  return (
    <>
      <div className="bg"><div className="orb a" /><div className="orb b" /></div>
      <main className="wrap">
        <div className="top">
          <Link href="/" className="logo" style={{ textDecoration: "none", color: "inherit" }}><img src="/logo.png" alt="" width="34" height="34" />Hooksmith</Link>
          <nav className="nav"><Link href="/">Ideas</Link><Link href="/instagram" className="on">Instagram</Link><AccountMenu /></nav>
        </div>
        <InstagramPanel />
        <section className="sec">
          <h2 style={{ fontSize: 22 }}>What happens when you connect</h2>
          <p>Hooksmith reads your account name now. Later it will read your posts and Reel results to tailor ideas, and publish a Reel only after you approve that exact Reel. It never sees your Instagram password, and you can disconnect any time.</p>
        </section>
      </main>
    </>
  );
}
