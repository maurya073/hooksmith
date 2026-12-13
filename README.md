# Hooksmith

A hosted studio that writes six Reel scripts for any small business, shows a 25 second storyboard preview, and makes a real AI clip on request.

## What works in this version
- Animated studio: type any business, get 6 rated scripts (say this / show this, hook type, evidence from the Hook Library).
- Ideas written by Claude through your Anthropic key. Without a key it runs in demo mode with sample ideas.
- "Make AI clip" through fal.ai, polled until the video is ready. Without a key it stays off.
- Password gate so strangers cannot spend your money.
- Library charts built from lib/library.js (50 Reels, views as of 4 Dec 2026).

## What is NOT in this version
- Reading your Reels' views and posting to Instagram. Connecting an account is in (see below); other people's accounts need Meta App Review.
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



## Editing your footage with a prompt (free)

Press **Edit** on any uploaded video or MP3 and say what you want, like you would tell an editor:
*Edit it like a pro*, or *cut the boring bits, punchy colours, zooms, bold pink captions*, or *change the words: a funny voiceover by a woman about this kitchen hack*.

First Hooksmith **listens to the clip** (what is said and when) and **looks at it** (for example text already burned in). Then it shows a plain-words plan. Press **Looks good, edit it**; afterwards you get a **What changed** list, a **Compare with the original** view, Download and Save. Type a follow-up ("cooler colours", "change the music") to adjust it.

What it can do:
- Cuts: pauses (from silence and from gaps between spoken words, so it works with music underneath), "um/uh" and stutters, and parts the AI picks from the transcript (bad takes, repeats, rambling). Trim, maximum length, speed.
- Picture: vertical 9:16 or square (crop or blurred background), punch-in zooms on new sentences, colour looks (warm, cool, bright, punchy, cinematic, black and white, vintage, moody), blurring old burned-in captions.
- Words: captions in 3 styles with colour, size and position; hook text; **a new AI voiceover** (6 free Gemini voices) that replaces the words, with captions that follow it.
- Sound: music from your uploaded MP3s (quieter while someone talks), Instagram loudness.
- Editor touches: start with the strongest moment (cold open), camera moves (punch-ins, slow push-ins, shake on key words), whip, flash or zoom transitions, key words highlighted in the captions, sound effects (whoosh, pop, bass hit, made for Hooksmith in `public/sfx`), end card, progress bar, stock B-roll from Pixabay, and face tracking when turning a wide video vertical (free in-browser face detector).
- The AI watches the video first (a tiny silent copy goes to the free Gemini API) and writes shot notes: what happens when, where the important thing is, the payoff moment. The edit uses them: zooms aim at what matters, a build-up (riser, music drop, hit, zoom) lands on the payoff, red circles point at things, pop-up emoji react to moments (Noto Emoji art, Apache 2.0), speed ramps rush boring stretches or slow down the payoff.
- Built-in music in `public/music` (upbeat, chill, dramatic), composed in code for Hooksmith, so free to use. Cuts and zooms snap to its beat. Your own MP3s are only used when you ask for them.
- Studio voice (noise removal, EQ, compression), kinetic captions (words pop in one by one), and a cap on sound effects so it doesn't feel overdone.
- Several takes into one Reel: tick **Join** on 2 to 6 clips in the order they should play, then **Edit them together**. Each clip is fitted to the first clip's shape (a different shape sits on a blurred copy of itself), each is listened to on its own (so one can be Hindi and one English), and the edit keeps part of every clip.
- **Your brand**: a business name, brand colour and logo, saved in the browser. Every edit puts the logo small in the corner and big on the end card, and uses the colour for captions, hook text and the progress bar (unless the prompt names another colour; "no logo" leaves it out).
- Hindi: captions as spoken, in Hindi letters (Devanagari), or Hinglish (Hindi in English letters, how most Indian Reels caption). Ask for "Hinglish captions" or "captions in Hindi". A voiceover can be written in Hindi too.
- When a free AI limit runs out, the next free service takes over: planning moves from Gemini to Groq, and the AI voice to Groq's Orpheus voice. Orpheus needs the Groq account's admin to accept its terms once at console.groq.com/playground?model=canopylabs%2Forpheus-v1-english; until then the voice falls back to a "try again in a minute" message.
- **Make 3 versions**: the same edit as Calm and clean, Energetic and Playful, to pick from.
- MP3s: turn them into a captioned vertical video with a sound wave, or get back a cleaned-up MP3.

Not possible for free: replacing the person or their face, changing the scene, generating new footage. The plan says so when asked.

How it stays free:
- The editing runs **inside the browser** with ffmpeg.wasm (FFmpeg compiled for the web). No render server. A 30 to 60 second clip takes well under a minute on a laptop; phones may be slow.
- `GEMINI_API_KEY` (free, aistudio.google.com/apikey) plans the edit, looks at 3 small stills, and makes the AI voiceover. The AI can only fill in the fields in `lib/recipe.js`; it never writes FFmpeg commands. Without a key, simple keyword rules read the request.
- `PIXABAY_API_KEY` (free, pixabay.com/api/docs) finds stock B-roll clips. Optional. `PEXELS_API_KEY` also works if you have one (Pexels paused new keys).
- `GROQ_API_KEY` (free, console.groq.com/keys) turns speech into words with timings for captions and smart cuts. Only a small audio file is sent, not the video.
- Data note: free AI tiers may use what you send to improve their models. Demo with your own or sample footage, not private client videos.

Files: `components/EditPanel.js` (the panel), `lib/recipe.js` (the menu of allowed edits), `lib/editor.js` (the in-browser editor), `app/api/edits/plan`, `transcribe`, `voice` and `broll`. Fonts in `public/fonts` are Anton and Poppins (SIL Open Font License). `public/ffmpeg` holds an unchanged copy of the ffmpeg.wasm worker (MIT); copy it again if you upgrade `@ffmpeg/ffmpeg`.

## Connecting an Instagram account

The Instagram page has a Connect Instagram button. It uses Meta's "Instagram API with Instagram Login": people sign in on Instagram itself, so no Facebook Page or business portfolio is needed. The account must be a professional (Business or Creator) account.

1. Go to developers.facebook.com, open the app, and add the Instagram use case (manage messaging and content on Instagram).
2. Open Use cases > Instagram > Customize > "API setup with Instagram login". Copy the Instagram app ID and Instagram app secret shown there (they are not the main app ID and secret).
3. On the same page, under Business login settings, add this OAuth redirect URI, exactly: `https://YOUR-SITE.vercel.app/api/instagram/callback` (for local testing also `http://localhost:3000/api/instagram/callback`).
4. In Permissions and features, add instagram_business_basic, instagram_business_manage_insights and instagram_business_content_publish.
5. In App roles > Roles, add the Instagram account as an Instagram Tester, then accept the invite in the Instagram app (Settings > Apps and websites > Tester invites). While the app is in development mode, only accounts with a role can connect.
6. In Vercel (Settings > Environment Variables) add `IG_APP_ID` and `IG_APP_SECRET`. Never put the secret in the browser or in chat. Redeploy.
7. Open the site, go to Instagram, click Connect Instagram, and approve on Instagram.

Notes:
- The login token lasts about 60 days. With accounts on, it is kept encrypted on the signed-in person's account; otherwise in an encrypted cookie in that browser.
- After connecting, the Instagram page shows the latest Reels with their numbers and has Post a Reel. Posting needs Supabase storage, so Instagram can download the video.
- Connecting accounts you do not own needs Meta app review.
- Not tested against a real Meta app yet. The login flow was checked locally up to the redirect to Instagram.
