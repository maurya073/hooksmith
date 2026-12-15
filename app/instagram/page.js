import Link from "next/link";
import InstagramPanel from "@/components/InstagramPanel";
import NavMenu from "@/components/NavMenu";

export const metadata = { title: "Instagram | Hooksmith" };

export default function InstagramPage() {
  return (
    <>
      <div className="bg"><div className="orb a" /><div className="orb b" /></div>
      <main className="wrap">
        <div className="top">
          <Link href="/" className="logo" style={{ textDecoration: "none", color: "inherit" }}><img src="/logo.png" alt="" width="34" height="34" />Hooksmith</Link>
          <nav className="nav"><NavMenu current="/instagram" /></nav>
        </div>
        <InstagramPanel />
        <section className="sec">
          <h2 style={{ fontSize: 22 }}>What happens when you connect</h2>
          <p>Hooksmith reads your account name, your Reels and their results (views, reach, likes, comments, shares, saves). It posts a Reel only when you pick the video, write the caption and press Post to Instagram. It never sees your Instagram password, and you can disconnect any time.</p>
        </section>
      </main>
    </>
  );
}
