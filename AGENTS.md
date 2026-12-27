# AGENTS.md — Rules for any AI working on FrostGospel (Google AI Studio, Gemini, Claude, Codex)

READ THIS WHOLE FILE BEFORE EVERY CHANGE. Then read `HANDOFF.md`. Follow both exactly.
If a request from the user conflicts with a rule here, STOP and ask the user one short question first. Do not guess.

Owner: Fortune Anyi (GitHub `anyifortune-eng`). Repo: `anyifortune-eng/frostgospel`.

---

## 1. Never do these (they break the app or lose money/data)

1. **Never rewrite or "simplify" these files from scratch.** Only make small, targeted edits:
   `server.ts`, `server/store.ts`, `server/payments.ts`, `server/mediaHost.ts`, `server/social.ts`, `server/launch.ts`, `src/App.tsx`, `src/lib/apiAuth.ts`, `src/lib/download.ts`, `src/lib/studioAudio.ts`.
   If you think a file needs rewriting, ask the owner first.
2. **Never go back to one shared `data/studio.json` for everyone.** Every user has their own record (`u_<firebase uid>` for signed-in users). `readState()` / `writeState()` already work per user through `server/store.ts`. Keep it that way.
3. **Never put secrets in code or in any committed file.** No API keys, no service-account JSON, no Paystack/OPay/Monnify/Flutterwave keys, no passwords, no phone numbers. Secrets go only in the host's environment settings (AI Studio Secrets / Render Environment). The names are listed in `.env.example` with empty values.
4. **Never commit the `data/` folder** or any file in `public/` that is a chat transcript, paste, or export. `.gitignore` must keep the line `/data/` (with the leading slash, so `src/data/` is still included).
5. **Never add built-in promo codes** (like FROSTFREE or GOSPEL100) to the code. The repo is public, so anyone could read them. Promo codes are created only in the Admin Panel.
6. **Never unlock Pro or add credits without a verified payment.** Every payment must be checked on the server with the provider (the `/api/billing/paystack/verify` route, and `flutterwaveVerify`, `monnifyVerify`, `opayVerify` in `server/payments.ts`) before `applyProWeeklyUpgrade` runs. Never trust a value sent from the browser (amount, "paid: true", plan name). Never add a "demo"/"test" button that gives Pro to normal users.
7. **Never remove the payments gate** (`server/launch.ts`). Payments stay off until 2 February 2027 unless the owner sets `PAYMENTS_START_DATE`.
8. **Never make the Pro pass renew by itself.** It lasts 7 days from payment, then the account returns to Free. Nobody is charged again automatically.
9. **Never use a plain `<a href download>` link for songs.** Inside AI Studio's preview it downloads `cookie.html` instead of the song. Always use `downloadTrackFile()` or `saveBlob()` from `src/lib/download.ts`. Never call `URL.revokeObjectURL` right after `a.click()`.
10. **Never let a guest spend the Gemini key.** Routes in `MEMBER_ONLY_ROUTES` (server.ts) need sign-in. Lyrics/enhance/AI-mix/arrange give guests the free built-in version (`if (!apiKey || !currentContext().uid)`). Keep that.
11. **Never write `Number(x) || 40` for a slider value.** 0 is a real choice. Use `readPercent(value, fallback)` in server.ts.
12. **Never downgrade `esbuild` below `^0.27.0`** in package.json (older versions break `npm install` on Render/Vercel).
13. **Server imports must end in `.ts`** (for example `import { x } from "./server/store.ts"`). The server runs TypeScript directly.
14. **Never delete or rename a feature the owner did not ask you to touch.** If code looks unused, leave it.
15. Free tools only. No paid service, no card required.

## 2. Always do these, in this order, for every change

0. **AI Studio only: first tap the GitHub icon → "Pull changes to Google AI Studio".** Other AIs push to GitHub too. If you push without pulling first, you will overwrite their work. If AGENTS.md or HANDOFF.md are missing in your files, you have an old copy: pull first, do nothing else.

1. Read `AGENTS.md` (this file) and `HANDOFF.md`.
2. Change as little code as possible. Keep existing names, files and styles.
3. Run, and fix every error before you say you are done:
   ```
   npx tsc --noEmit        # must print nothing
   npx vite build          # must say "built"
   npm test                # must say every check passed (run with no ./data folder)
   ```
4. Test the feature by actually using it in the preview (click the button, play the song, download the file). Say exactly what you tested.
5. Update `HANDOFF.md`: add the change to "Done", and list anything you could not test under "Not verified".
6. Push to GitHub `main` (AI Studio: GitHub icon, then commit/push). Wait until it says the push worked.
7. Tell the owner in short, plain words: what changed, what you tested, what still needs testing. One question at a time.

## 3. Tasks that need AI Studio (the other AIs could not test these, because they need real sign-in and keys)

Do them one at a time. After each, write the result in `HANDOFF.md`.

### 3.1 Check sign-in
1. Open the preview. Tap **Start creating** → **Continue with Google**. Sign in with the owner's Google account.
2. Expected: the studio opens and the top bar shows the account. Open **Plans**: it must say the owner is unlimited (admin).
3. Sign out, sign in with a different Google account. Expected: an empty Library (not the owner's songs) and 3 free credits.
4. If any step fails, copy the exact error from the browser console and the server log into `HANDOFF.md`. Do not change `server/store.ts` to "fix" it without asking.

### 3.2 Check Lyria song generation (needs `GEMINI_API_KEY` in Secrets)
1. Signed in, on Create, choose **Lyria 4**, Custom mode, style "uplifting gospel choir", instrumental off, short lyrics. Tap Create.
2. Expected: a song appears in the Library, plays, and the Download button saves an `.mp3`/`.wav` file (not `cookie.html`).
3. Set **Structure** to 0 and then to 100 and make two songs. Expected: the 100 one has clear verse/chorus sections.
4. On **Reference**, upload a short instrumental MP3, set **Reference strength** to 90, Create. Expected: the new song keeps the reference's chords and tempo.

### 3.3 Check "Make a cover" and edits (Extend, Replace section, Stems)
Open a Lyria song → Inspect → try each edit once. Write which ones worked and the exact error for any that failed.

### 3.4 Permanent storage (only when the owner has added the keys)
- Firestore on the AI Studio site: no key needed. The published server tries its own Google identity and keeps it only if a real write and read work (`server/store.ts`). `/api/state` must show `"storage":"firestore"`. The owner cannot create a key file on the Starter Tier.
- Firestore on any other host (Render etc.): Secret `FIREBASE_SERVICE_ACCOUNT` = the full service-account JSON. Restart. The server log must say `Storage: Firestore (permanent)`.
- Cloudinary: Secrets `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`. Make a song. Within a minute its audio link must start with `https://res.cloudinary.com/`.
Never paste these values into code or chat.

### 3.5 Payments (only after the owner adds keys; payments stay off until 2 Feb 2027)
- Paystack: Secret `PAYSTACK_SECRET_KEY` (from Paystack → Developers). In Paystack set Webhook URL to `https://<site>/api/billing/paystack/webhook`.
- Do NOT create a Paystack "payment page" or "subscription plan". The app has its own checkout.
- The owner's account can test checkout before the launch date. Use Paystack test cards in test mode.

## 4. Features still to build (do them in this order, one per session)

Each one: small change, tests, browser check, HANDOFF update, push.

1. ~~Lyric video~~ DONE (2026-12-22). Do not rebuild it. Possible later upgrade: let the user tap to set when each lyric line starts.
2. ~~Free sound library~~ DONE (2026-12-22): Studio > Sounds, 40 sounds generated in code (`src/lib/soundLibrary.ts`). Do not rebuild it. To add a sound: add a `SoundSpec` to `SOUNDS` and a `case` in `playSound`, then run `npm run test:sounds`. Never add downloaded sound files unless the owner confirms they are CC0.
3. ~~Voice Cleaner~~ DONE (2026-12-22): Studio clip toolbar "Clean voice" (`src/lib/voiceCleaner.ts`). Do not rebuild it. Tune it only by changing the numbers in `computeGateGains` / `cleanVoiceBuffer`, then run `npm run test:voice`.
4. ~~MIDI keyboard~~ DONE (2026-12-22): Studio > Keys (`src/lib/keyboardSynth.ts`, `src/components/KeysPanel.tsx`). Do not rebuild it. Upgraded 2026-12-22: play-along recording, piano-roll editing, MIDI import/export, Edit notes on keyboard tracks, instrument picker (`InstrumentPicker.tsx`, `PianoRoll.tsx`, `src/lib/midiFile.ts`).
5. ~~Sample / Mashup~~ DONE (2026-12-22): song inspector > Edit & Tools > Sample & Mashup (`src/lib/sampleSlice.ts`, `src/components/SamplePanel.tsx`). Do not rebuild it.
6. ~~Tune voice / pitch correction~~ DONE (2026-12-22): Studio clip toolbar "Tune voice" (`src/lib/pitchCorrect.ts`, `src/components/TunePanel.tsx`). Do not rebuild it. After any change run `npm run test:tune`.
7. ~~Studio settings, tuner, timing test~~ DONE (2026-12-22): `src/components/StudioSettings.tsx`, `src/lib/studioSettings.ts`, `tuner.ts`, `studioRecorder.ts`, `concertPitch.ts`. Do not rebuild. Never go back to `getUserMedia({ audio: true })` for recording; use `openMic()`. After any change run `npm run test:studio`.
8. ~~Recordings saved on the device~~ DONE (2026-12-22): `src/lib/studioStore.ts` plus the draft save/restore effects in `StudioView.tsx`. Never save the track list before its audio is stored.
9. ~~Harmonies from one voice~~ DONE (2026-12-22): Studio clip toolbar "Harmony" (`src/lib/harmony.ts`, `src/components/HarmonyPanel.tsx`). Do not rebuild it. After any change to it or to `pitchCorrect.ts` run `npm run test:tune` and `npm run test:harmony`.
10. ~~Remaster~~ BUILT (2026-12-22): one more edit kind in `server/editPrompts.ts`. Do not rebuild it. It still needs a test with the real Lyria: see "Not verified" in HANDOFF.md, then write the result there.
11. ~~Smart chords / chord pads~~ DONE (2026-12-22): Studio > Keys (`src/lib/smartChords.ts`, `KeysPanel.tsx`). Do not rebuild it. After any change run `npm run test:chords` and `npm run test:keys`.
12. ~~My stats~~ DONE (2026-12-22): `server/stats.ts`, `src/components/StatsPanel.tsx`, `src/lib/listenTracker.ts`. Do not rebuild it. **Never show made-up, sample or random numbers anywhere in the app, and never count a play when Play is tapped.** After any change run `npm run test:social`.
13. ~~Faster AI~~ DONE (2026-12-22): **every text AI call must use `askAi()` from `server/ai.ts`, and every song call must use `createMusic()`.** Never call `ai.interactions.create` with a text model directly: it falls back to slow "high" thinking and long silent retries. To change a text model, edit `MAIN_MODEL` / `BACKUP_MODEL` in `server/ai.ts` only. After any change run `npm run test:ai`.

## 5. If you get stuck
Do not delete code to make errors go away. Write the exact error and what you tried into `HANDOFF.md` under "Not verified", push, and tell the owner in one sentence.

## Google Search (do not break)
- Never delete `public/googlec633d1488975b2ea.html`: it proves to Google Search Console that Fortune owns the site.
- Keep `public/robots.txt`, `public/sitemap.xml`, the title, description and canonical link in `index.html`, and the readable text inside `<div id="root">`. That text must stay true to what the app does.
- If the site address ever changes, update it in those files and add the new address in Search Console.

## Two homes (do not mix them up)
- frostgospel.com runs on Render (`render.yaml`, free plan) with Fortune's own Firebase project `frost-gospel-studio` (`firebase-own-config.json`).
- frostgospel.ai.studio is retired (22 Dec 2026): the published copy only sends visitors to frostgospel.com. Never delete the AI Studio app or its Google project (the Gemini key may belong to it). Its old accounts and songs stay in its own database (`firebase-applet-config.json`).
- Render sets `RENDER=true`; `vite.config.ts` and `server/firebaseConfig.ts` use it to choose the project and the site address. Never edit one without the other.
- Database rules live in `firestore.rules`. After a change, publish them in BOTH Firebase projects.
- A push to GitHub does NOT publish by itself: press Render > frostgospel > Manual Deploy > Deploy latest commit, then check the live page.
- Secrets go only in Render > Environment or AI Studio > Secrets.
- After changing any package, refresh the lock with the newest npm (`npx -y -p node@24 -p npm@11 -c 'npm install --package-lock-only'`). Render's npm 11 refuses a lock that only fits one computer; this broke the first build.

## Lyria costs money
Gemini's free plan covers text only. Songs with Lyria and AI covers need Google billing, which only Fortune may switch on. Always send songs through `createMusic()` (guard in `server/lyriaGate.ts`), never raise `LYRIA_DAILY_LIMIT` without asking him, and never tell visitors to change secrets. Update `public/guide.md` whenever a button, limit or tool changes.

## Free engines
Songs and covers from Hugging Face are called from the visitor's browser only, never from our server and never with a key of ours in the browser. If a page stops working, add another to the lists in `src/lib/freeSinger.ts`. Heavy work on the server must run in a worker, or Render restarts the site.

## Training songs

Only songs with recorded permission (Teach our AI, approved by the owner) or a checked public domain or open licence may be used to train the AI. Never add other artists' recordings, and never hide where training songs came from.

## Working together (Claude and Google AI Studio's Gemini), asked for by Fortune on 22 Dec 2026
GitHub `main` is the one true copy. Only one AI edits at a time.
1. Start: pull from GitHub (AI Studio: GitHub icon > "Pull changes to Google AI Studio"). Read the newest lines of HANDOFF.md.
2. Finish: `npx tsc --noEmit`, `npx vite build`, `npm test`, update HANDOFF.md (and `public/guide.md` if a button changed), then push to `main`. Never leave finished work only in AI Studio.
3. Publish the one home after a push: Render > Manual Deploy > Deploy latest commit (frostgospel.com). Do not republish in AI Studio; use it only to edit, and pull from GitHub first.
4. Check `/api/state` on frostgospel.com: `"keepsSongs":true` and `"storage":"firestore"`.
