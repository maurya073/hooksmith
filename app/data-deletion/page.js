export const metadata = { title: "Data deletion | Hooksmith" };

const wrap = { maxWidth: 760, margin: "0 auto", padding: "56px 24px 96px", lineHeight: 1.65, color: "#e8e8ee" };
const h2 = { fontFamily: "Space Grotesk, sans-serif", fontSize: 22, marginTop: 36 };
const contact = process.env.CONTACT_EMAIL || "mauryapatel70@gmail.com";

export default function DataDeletion() {
  return (
    <main style={wrap}>
      <h1 style={{ fontFamily: "Space Grotesk, sans-serif", fontSize: 34 }}>Delete your Hooksmith data</h1>
      <p>You can stop Hooksmith's access and have your data deleted at any time.</p>

      <h2 style={h2}>1. Stop access to Instagram</h2>
      <p>Open Hooksmith and click <b>Disconnect</b> in the "Your Instagram" section. This removes the saved access token. You can also open Instagram, go to Settings, Apps and websites, and remove Hooksmith.</p>

      <h2 style={h2}>2. Delete your data</h2>
      <p>Email <a href={"mailto:" + contact + "?subject=Hooksmith%20data%20deletion"} style={{ color: "#a78bfa" }}>{contact}</a> with the subject "Hooksmith data deletion" and the Instagram username you connected. We will delete your uploaded files and any information we hold about you, and confirm by email within 30 days.</p>

      <h2 style={h2}>What gets deleted</h2>
      <p>Your uploaded MP4 and MP3 files, saved ideas and notes, and any Instagram account details we stored. Reels already published to your Instagram account remain there, because they belong to your account. You can delete them in Instagram.</p>
    </main>
  );
}
