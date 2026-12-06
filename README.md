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
- Uploading and editing your own MP4 and MP3 (needs a server with FFmpeg, not Vercel).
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
2. In Project Settings > API, copy the Project URL and the service_role key.
3. Add them in Vercel (Settings > Environment Variables) as `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Never put the service_role key in the browser or in chat.
4. Redeploy. The private bucket `hooksmith-media` is created automatically.

Notes:
- The free Supabase plan limits each file (about 50 MB). Check your current limit in Supabase under Storage settings, and set `MAX_UPLOAD_MB` to match.
- Without Supabase keys, `npm run dev` saves files in a local `uploads` folder for testing. Production shows a setup message instead.
- Tested locally (upload, list, play, delete, size and type checks). The Supabase path has not been tested against a real project yet.
