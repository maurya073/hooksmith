import Link from "next/link";
import SavedList from "@/components/SavedList";
import AccountMenu from "@/components/AccountMenu";

export const metadata = { title: "Saved ideas | Hooksmith" };

export default function SavedPage() {
  return (
    <>
      <div className="bg"><div className="orb a" /><div className="orb b" /></div>
      <main className="wrap">
        <div className="top">
          <Link href="/" className="logo" style={{ textDecoration: "none", color: "inherit" }}><img src="/logo.png" alt="" width="34" height="34" />Hooksmith</Link>
          <nav className="nav"><Link href="/">Ideas</Link><Link href="/saved" className="on">Saved</Link><Link href="/instagram">Instagram</Link><AccountMenu /></nav>
        </div>
        <section className="sec">
          <h2 style={{ fontSize: 22 }}>Saved ideas</h2>
          <p>Track each idea from plan to posted, and log its views. After a few posts, Hooksmith checks whether its ratings match real results.</p>
        </section>
        <SavedList />
      </main>
    </>
  );
}
