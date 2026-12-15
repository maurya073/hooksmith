# Meta App Review and going live: checklist

Hooksmith can only be used by people with a role on the Meta app until Meta approves it (App Review, "Advanced access").
Facts below are from Meta's usual process. Menu names move around, so follow the closest match.

## Decide first (this is the blocker)
- [ ] One person owns the Meta app AND the Meta business portfolio (business.facebook.com). Reviewers contact that owner.
- [ ] That business is verified (Business verification: legal name, address, a document). Advanced access needs it. Allow several days.

## Already done in the app
- [x] Privacy policy: /privacy   - [x] Terms: /terms   - [x] Data deletion instructions: /data-deletion
- [x] Instagram login with the Unified (Instagram) login flow
- [x] Per-account sign-in, tokens stored encrypted, not in the browser

## Permissions to request
| Permission | What Hooksmith does with it | Why it is needed |
|---|---|---|
| instagram_business_basic | Shows the connected account name and its Reels | Identify the account the person connected |
| instagram_business_manage_insights | Reads views, reach, likes, comments, shares, saves; "Read my account" report | Writes ideas from what already worked for that business |
| instagram_business_content_publish | Posts a Reel the person picked, with the caption they approved | One-click posting after the person presses Post |

Ask only for what the screencast shows. Do not request comments or messaging permissions.

## Text to paste (edit to match what you show)
**instagram_business_basic:** "After the owner connects their Instagram professional account, Hooksmith shows the account name and recent Reels so the owner knows which account is linked."
**instagram_business_manage_insights:** "Hooksmith reads the owner's Reel numbers (views, reach, likes, comments, shares, saves) to show which past Reels did best and to write new Reel ideas and posting times from that. Data is shown only to the owner and is not sold or shared."
**instagram_business_content_publish:** "The owner picks a finished video, edits the caption, and presses Post. Hooksmith publishes that Reel to the owner's own account. Nothing posts without that button press."

## Screencast (one per permission, 1 to 2 minutes, English captions help)
1. Open the live site, sign in (Google).  2. Instagram page, press Connect Instagram, show the Instagram approval screen.
3. Back in Hooksmith: show the connected account name (basic).  4. Press Read my account, show the report (insights).
5. Pick a video from Your footage, edit the caption, press Post, show the Reel on Instagram (publish).
Use a test account owned by the app owner. Hide any private message or email on screen.

## Submit
- [ ] App Settings, Basic: icon (1024x1024), privacy URL, terms URL, data deletion URL, category
- [ ] Add a test user or reviewer instructions: how to sign in (give a throwaway account; send the password in the form field only, never in chat)
- [ ] App Review, Permissions and features: request the three above, upload screencasts, paste text
- [ ] Switch the app from Development to Live after approval

## Custom domain and Clerk production
- [ ] Buy a domain (GitHub Student Pack gives a free one). Add it in Vercel, Settings, Domains.
- [ ] Clerk: create the Production instance, add the domain, copy the live keys into Vercel (pk_live and sk_live), redeploy with the build cache off.
- [ ] Meta: add the new domain to Valid OAuth Redirect URIs and update INSTAGRAM redirect settings; keep the old URL until it works.
