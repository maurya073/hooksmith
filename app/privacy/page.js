export const metadata = { title: "Privacy Policy | Hooksmith" };

const wrap = { maxWidth: 760, margin: "0 auto", padding: "56px 24px 96px", lineHeight: 1.65, color: "#e8e8ee" };
const h2 = { fontFamily: "Space Grotesk, sans-serif", fontSize: 22, marginTop: 36 };
const contact = process.env.CONTACT_EMAIL || "mauryapatel70@gmail.com";

export default function Privacy() {
  return (
    <main style={wrap}>
      <h1 style={{ fontFamily: "Space Grotesk, sans-serif", fontSize: 34 }}>Hooksmith Privacy Policy</h1>
      <p>Last updated: December 11, 2026</p>
      <p>Hooksmith helps small businesses plan Instagram Reels. It writes Reel ideas, scripts and shot lists, lets you upload your own footage, and, when you connect an Instagram professional account, uses that account to tailor ideas and to publish Reels that you approve. This page explains what we collect and how we use it.</p>

      <h2 style={h2}>What we collect</h2>
      <p><b>What you type.</b> Your business type, a short description, and any notes you enter in Hooksmith.</p>
      <p><b>Files you upload.</b> Video (MP4) and audio (MP3) files you add under "Your footage".</p>
      <p><b>Instagram data, only if you click Connect Instagram.</b> Your Instagram account ID and username, the permissions you grant, and an access token. When the permissions are granted, we may also read your account's profile details, your recent posts and Reels (captions, dates, and like and comment counts), and Reel performance figures such as views and reach. We never see your Instagram or Facebook password. You enter it only on Instagram's or Facebook's own page.</p>

      <h2 style={h2}>How we use it</h2>
      <p>We use your information to write ideas for your business, to personalise those ideas from how your past Reels performed, to store the footage you upload, and, only after you approve a specific Reel, to publish it to the Instagram account you connected. We do not sell your data. We do not use your Instagram data for advertising, and we do not use it to train AI models.</p>

      <h2 style={h2}>Who processes it for us</h2>
      <p>Hooksmith runs on Vercel (hosting). Uploaded files are stored with Supabase. The text you enter, and where relevant a summary of your Instagram Reel performance, is sent to an AI provider (currently Google Gemini) so that it can write ideas. If you create an AI sample clip, the idea text is sent to a video-generation provider. These providers process data only to provide their service to us.</p>

      <h2 style={h2}>How long we keep it</h2>
      <p>Your Instagram access token is stored in an encrypted cookie in the browser you connected from, and it expires with the token (about 60 days at most). It is removed when you click Disconnect. Uploaded files stay until you delete them in Hooksmith. You can ask us to delete everything at any time (see below).</p>

      <h2 style={h2}>Your choices and deleting your data</h2>
      <p>You can click <b>Disconnect</b> in Hooksmith, or remove Hooksmith in Instagram under Settings, Apps and websites, to stop access at any time. To have your data deleted, follow the steps on our <a href="/data-deletion" style={{ color: "#a78bfa" }}>data deletion page</a>.</p>

      <h2 style={h2}>Children</h2>
      <p>Hooksmith is for businesses and is not intended for anyone under 18.</p>

      <h2 style={h2}>Changes and contact</h2>
      <p>If we change this policy we will update the date above. Questions: <a href={"mailto:" + contact} style={{ color: "#a78bfa" }}>{contact}</a>.</p>
    </main>
  );
}
