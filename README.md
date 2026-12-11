# Hooksmith

A hosted studio that writes six Reel scripts for any small business, shows a 25 second storyboard preview, and makes a real AI clip on request.

## What works in this version
- Animated studio: type any business, get 6 rated scripts (say this / show this, hook type, evidence from the Hook Library).
- Ideas written by Claude through your Anthropic key. Without a key it runs in demo mode with sample ideas.
- "Make AI clip" through fal.ai, polled until the video is ready. Without a key it stays off.
- Password gate so strangers cannot spend your money.
- Library charts built from lib/library.js (50 Reels, views as of 4 Dec 2026).

## What is NOT in this version
- Instagram login, reading your Reels' views, and posting (needs a Meta developer app and Meta App Review for other accounts).
- Editing your own MP4 and MP3 (needs a server with FFmpeg, not Vercel). Uploading them works: see "Uploading your MP4 and MP3 files" below.
- A spending cap. Set a budget limit in your fal.ai account, and keep the password on.
- A database. Nothing is saved between visits. Add Supabase when you want saved scripts and clips.

## Run it on your computer
1. Install Node 18 or newer.
2. In this folder run `npm install`, then copy `.env.example` to `.env.local` and fill it in.
3. Run `npm run dev` and open http://localhost:3000.

## Put it online (about 20 minutes)
1. Create a free GitHub account and a new private repository. Upload this folder (without `node_modules` and `.next`).
2. Create a free Vercel account and choose "Add New Project", then pick that repository.
3. In Vercel's project settings, open Environment Variables and add:
   - One AI key. Free, no card: `GEMINI_API_KEY` (aistudio.google.com/apikey), `GROQ_API_KEY` (console.groq.com) or `OPENROUTER_API_KEY`. Paid: `ANTHROPIC_API_KEY`. Set `LLM_PROVIDER` to choose one. Free tiers have daily limits and may use your prompts, so do not send private client data.
   - `FAL_KEY` from fal.ai (make a key and set a spending limit there first)
   - `HOOKSMITH_PASSWORD` (a long password you choose)
   - optional: `CLAUDE_MODEL` (default claude-sonnet-5-5) and `FAL_DURATION` (see the model's page on fal.ai)
4. Deploy. Vercel gives you a web address. Open it and sign in with your password.
Never paste keys into chat or into files in the repository.

## Things to check yourself (I could not test these without your keys)
- Each fal model's exact input fields and price. The model IDs are in `lib/models.js`: `fal-ai/wan/v2.7/text-to-video`, `fal-ai/pixverse/v6/text-to-video`, `fal-ai/veo3.1`. If a model rejects a request, open its page on fal.ai and adjust the `input` in `app/api/clips/route.js`.
- Most video models make 5 to 20 seconds per clip. A 25 to 30 second clip needs two clips joined, which needs the FFmpeg server step.
- Vercel's free plan limits how long a request can run. Ideas can take up to about a minute.

## Files
- `app/page.js`, `components/Studio.js` the screen
- `components/IdeaCard.js`, `Phone.js`, `Ring.js`, `Bars.js`, `Typed.js` the animated pieces
- `app/api/ideas` Claude writes the scripts
- `app/api/clips` and `app/api/clips/status` start and check AI clips
- `middleware.js` the password gate
- `lib/library.js` the Hook Library data; `lib/insights.js` the charts, evidence and rating rules


## Uploading your MP4 and MP3 files

The "Your footage" section lets you drag in MP4 videos and MP3 audio. Files go straight from your browser to private storage (Supabase), so they are not limited by Vercel.

1. Create a free project at supabase.com.
2. Copy the Project URL from Project Settings > Data API, and the service_role key from Project Settings > API Keys > "Legacy API Keys" (or a new Secret key, `sb_secret_...`). Do not use the anon / publishable key.
3. Add them in Vercel (Settings > Environment Variables) as `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, ticked for Production and Preview. Never put the service_role key in the browser, in a `NEXT_PUBLIC_` variable, or in chat. For your computer, put the same two lines in `.env.local`.
4. Redeploy (Deployments > the latest one > ... > Redeploy). Vercel only reads new variables on a new deployment. The private bucket `hooksmith-media` is created automatically; to create it by hand instead, run `supabase/setup.sql` in Supabase's SQL Editor.
5. Keep `HOOKSMITH_PASSWORD` set. Without it anyone with the link can list, play and delete your files.

Notes:
- The free Supabase plan limits each file (about 50 MB). Check your current limit in Supabase under Storage settings, and set `MAX_UPLOAD_MB` to match.
- Without Supabase keys, `npm run dev` saves files in a local `uploads` folder for testing. Production shows a setup message instead.
- Tested locally (upload, list, play, delete, size and type checks). The Supabase path has not been tested against a real project yet.

## Connecting an Instagram account

The "Your Instagram" section has a Connect Instagram button. It uses Meta's "Instagram API with Unified Login", so no Facebook Page is needed. The account must be a professional (Business or Creator) account.

1. Go to developers.facebook.com, create an app, and add the Instagram product (use case: manage messaging and content on Instagram).
2. In the app's Instagram settings, open "API setup with Unified login" (the app needs a business portfolio), click Create new configuration, then Use this configuration. The app ID and secret are the main ones from App settings > Basic.
3. Under Redirect URL on the same page, save this, exactly: `https://YOUR-SITE.vercel.app/api/instagram/callback` (for local testing also `http://localhost:3000/api/instagram/callback`).
4. In App roles, add the Instagram account as an Instagram Tester (or give the person a role on the app), then accept the invite in the Instagram app (Settings > Apps and websites > Tester invites). While the app is in development mode, only accounts with a role can connect.
5. In Vercel (Settings > Environment Variables) add `META_APP_ID`, `META_APP_SECRET` and `IG_CONFIG_ID` (the number after `config_id=` in the Login URL). Never put the secret in the browser or in chat. Redeploy with a new commit.
6. Open the site and click Connect Instagram, then approve on Instagram.

Notes:
- The login token lasts about 60 days and is kept in an encrypted cookie in the browser that connected. It is not shared with teammates and there is no database yet. Another browser must connect again.
- Posting, scheduling and refreshing the token are not built yet. Posting needs a public video link, so file storage comes first.
- Connecting accounts you do not own needs Meta app review.
- Not tested against a real Meta app yet. The login flow was checked locally up to the redirect to Instagram.
