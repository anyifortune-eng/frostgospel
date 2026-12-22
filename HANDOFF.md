# FrostGospel handoff

Read `AGENTS.md` first (the rules), then this file. Read this first if you are an AI (or a person) picking the project up. It says where work stopped, what is left, how to check things, and the rules from the owner.

Last updated: 2026-12-22 (Lagos). Owner: Fortune Anyi (GitHub `anyifortune-eng`). Live site: frostgospel.ai.studio (built in Google AI Studio).

## Goal
Make FrostGospel an AI music studio that matches **Suno** and **BandLab**, built on free tools only (Firebase free plan, Cloudinary free plan, Gemini free tier, browser Web Audio, free hosting). Paid plans stay switched off until **February 2, 2027**.

## Owner's rules (always follow)
1. Build one step at a time. Verify each step (typecheck, build, tests, real browser check) before starting the next.
2. **Push every finished step to GitHub (`main`) straight away.** Do not leave work unpushed.
3. Free tools only. No paid services, no card required.
4. Keep this file current: update "Done", "Next" and "Not verified" at the end of every session.
5. Be honest about what was and was not tested. Do not claim something works if it was not run.
6. Chat style: short, plain words, one question at a time, one clear recommendation.

## How to run and check
```
npm install
npm run dev          # tsx server.ts, serves app + API (default port 3000, set PORT)
npx tsc --noEmit     # typecheck (must print nothing)
npx vite build       # production build
npm test             # all test suites below
```
Tests: `test:social`, `test:personas`, `test:master`, `test:launch` (each is a plain `tsx` script that throws on failure).
Without `FIREBASE_SERVICE_ACCOUNT` the server stores data in `./data` (git-ignored, wiped on free hosts). Without `GEMINI_API_KEY` AI calls fail with "API key should be set" (expected in a sandbox).
`.env.example` lists every setting (Gemini, Paystack, Flutterwave, Monnify, OPay, Cloudinary, Firebase, `PAYMENTS_START_DATE`).

## Architecture in one minute
- `server.ts` (about 4,500 lines): Express API. Per-request identity comes from a Firebase ID token (`u_<uid>`) or guest id (`g_<id>`). Songs, credits, plan live in one record per user. Route list: `grep -n "app\.\(get\|post\|put\|patch\|delete\)(" server.ts`.
- `server/store.ts`: storage (Firestore if configured, else local JSON). Cache in memory; `saveUser`/`loadUser`/`getCachedUser`.
- `server/social.ts`: community (feed, likes, comments, follows, playlists). Keys start `s_`.
- `server/personas.ts`: saved voice/style identities, stored inside the user's record.
- `server/launch.ts`: payments gate and launch date.
- `server/editPrompts.ts`: prompts for extend, replace section, stems, lyrics, cover.
- `server/payments.ts`, `server/mediaHost.ts` (Cloudinary), `server/synthEngine.ts` (FrostSynth free engine).
- `src/App.tsx` main shell and navigation. `src/components/*` screens. `src/lib/studioAudio.ts` Web Audio (mixing, mastering, WAV export).
- `src/data/presets.ts` style presets, metatags, Explore templates. **Do not let `.gitignore` hide `src/data/`** (the rule is `/data/` for runtime data only).
- `public/` holds the PWA files (`manifest.webmanifest`, `sw.js`, `icons/`). The service worker never caches `/api` or audio.

## Done (all pushed to `main`)
| Area | What exists | Checked how |
|---|---|---|
| Build fix | Restored `src/data/presets.ts`; `.gitignore` fixed | tsc, build, server boots |
| Community | Share button in song inspector; Community tab with New/Top/Following, search, play, like, comment, report, profiles, follow, playlists; admin takedown; 5 reports hide a song; public audio link `/api/social/audio/:id` (never exposes account ids) | `npm run test:social` (full flow), browser screenshot of feed and song drawer |
| Phone app (PWA) | Manifest, icons, service worker, Install button, iPhone hint | Production build in Chromium: worker active, page opens offline, `/api` not cached |
| Personas | Save/apply/delete style+voice presets (20 per account, sign-in needed) | `npm run test:personas`, browser screenshot |
| Make a cover | New edit type "Make a cover" (Lyria 4 prompt) | Prompt text unit-tested only. **Live Lyria call not run** |
| Mastering | "Master this song" panel: 4 styles, in-page preview, download WAV, save to Library | Real Chromium run: all 4 styles give valid WAV, peak exactly -1 dB |
| Daily Song Challenge | One theme a day (31 rotating, same for everyone, Lagos day). Community card with "Make a song for it" (loads the composer) and "Enter with a song"; Challenge tab ranks today's entries by likes. Code: `server/challenge.ts`, `/api/social/challenge`, `publish` with `challenge:true` | `npm run test:social` (rotation, entry, board ranking), browser screenshot |
| Mastering strength | 11-level Strength slider in "Master this song" (6 = preset as designed), like BandLab intensity | `npm run test:master` (scaling, clamping), real Chromium render at 1/6/11: valid WAV, peak -1 dB, RMS -9.2/-8.5/-7.9 dB |
| Creative sliders | Structure slider (free-flowing to clear verse/chorus) on Create; Reference strength slider in Reference mode; slider value 0 no longer ignored (`readPercent`) | Create panel mounted in Chromium: sliders set state (0 and 90); `readPercent` unit checks. **Effect on real Lyria output not run** |
| Lyric video | "Lyric video" panel in the song inspector: records a 720x1280 (9:16) video with cover, moving waveform, current + next lyric line, progress bar, "Made with FrostGospel"; real-time recording with progress and Cancel; WebM length fixed with `fix-webm-duration` (MIT). Code: `src/lib/lyricVideo.ts`, `src/components/LyricVideoPanel.tsx` | `npm run test:lyricvideo` (lyric cleanup, timing, wrapping); real Chromium: recorded file plays, 720x1280, correct length, frame checked by eye, Cancel works, button saves `<title>_lyric_video.webm` |
| Sound library | Studio "Sounds" tab: 40 original sounds synthesized on the device (13 drums, 8 percussion incl. talking drum, highlife bell, log drum; 8 keys & bass that follow the Studio key; 5 FX; 6 tempo-synced grooves: Afro percussion, praise break, highlife bell, amapiano log drum, shaker, tambourine). Search, category filter, preview/stop, add to session, download WAV. No files, no licenses: all made from code with fixed seeds. Code: `src/lib/soundLibrary.ts`, `src/components/SoundsBrowser.tsx` | `npm run test:sounds`; real Chromium: all 40 render, non-silent, peak -1 dB, right length, repeatable, loops follow BPM, keyed sounds follow key; tab tested (filter, search, preview/stop, add, download `FrostGospel_<name>_<bpm>BPM.wav`) |
| Voice Cleaner | Studio clip toolbar "Clean voice" (highlighted on mic/upload clips): 80 Hz high-pass, de-esser (-4 dB at 6.5 kHz), smooth noise gate that measures the clip's own noise floor (opens 8 dB above it, turns gaps down 18 dB, 120 ms hold, 5/80 ms attack/release). Undo restores. Code: `src/lib/voiceCleaner.ts` | `npm run test:voice` (noise floor, gate open/closed, hold, smoothness, soft singing not gated); real Chromium on a synthetic noisy vocal: rumble -11 dB, voice +0.5 dB, harsh "s" -4 dB, noise in gaps -29 dB; full StudioView mounted: button, toast and Undo work |
| Keys (MIDI keyboard) | Studio "Keys" tab: 2-octave on-screen piano (multi-touch), computer keys (A W S E D F T G Y H U J K..., Z/X octave), real MIDI keyboards via Web MIDI (Chrome desktop/Android); 6 sounds (Piano, Organ, Electric Piano, Pad, Bass, Lead); Record notes / Stop recording, piano roll, Snap to beat (1/16 at Studio BPM), Clear, Add to session (rendered offline into a track). Code: `src/lib/keyboardSynth.ts`, `src/components/KeysPanel.tsx` | `npm run test:keys` (names, Hz, key map, recorder incl. chords and held notes, quantize, length); full StudioView in Chromium: 25 keys, on-screen taps + computer-key chord + simulated MIDI device all recorded (5 notes), snap, added as a 2.1 s track |
| Sample & Mashup | Song inspector > "Edit & Tools" (renamed from "Extend & Edit") > Sample & Mashup: waveform, Start/End sliders (3-60 s), optional second song, Blend (layered, shorter loops) or Back to back (0.5 s crossfade), Preview, "Make a new song from this" opens Create > Reference with the WAV preloaded. Code: `src/lib/sampleSlice.ts`, `src/components/SamplePanel.tsx`, `pendingReference` in App.tsx | `npm run test:sample` (slice limits, fades, blend no-clip, crossfade); real app in Chromium (fake sign-in): two FrostSynth songs, mashup previewed and sent to Create with `mashup_<title>.wav` attached. **Generation from the sample not run (needs Lyria + sign-in).** |
| Studio instruments | BandLab-style "What do you want to add?" instrument picker (Voice/Mic, Keyboard, Drum machine, Sounds, Loops, Import audio, Import MIDI) on the empty Studio and in "Add track" (bottom sheet on phones, no longer runs off screen). Keys: "Play along with the song" (recording starts the song from the playhead; the take lands where it was played), piano-roll editor (tap empty space = add note, drag = move, drag right edge = resize, Delete note, Snap edits to grid, Fix timing), Import/Export MIDI (.mid), keyboard tracks keep their notes (`keysNotes`) so "Edit notes" in the clip toolbar re-opens them and "Update track" re-renders. Code: `InstrumentPicker.tsx`, `PianoRoll.tsx`, `KeysPanel.tsx`, `src/lib/midiFile.ts` | `npm run test:midi` (round trip, tempo, running status, drums skipped, velocity-0 note-off); full StudioView in Chromium: picker > Keyboard, record 3 notes, add/drag/delete in roll, export .mid, add as track, Edit notes > Update track, Import MIDI from the Add track menu (3 notes back), phone sheet fits 390px |
| Tune voice (pitch correction, like AutoPitch) | Studio clip toolbar "Tune voice" opens a panel: Song key (12 keys), Scale (major, minor, any note), "Find my key" (guesses the key from the singing), Style (Natural keeps vibrato, Robot effect snaps), Strength 0-100, "Tune this clip". Undo restores. Refuses clips with no clear single voice. YIN pitch detection + PSOLA, no library. Code: `src/lib/pitchCorrect.ts`, `src/components/TunePanel.tsx`, `handleTuneVoiceSelected` in StudioView. Also: Studio clip buttons and the Export row now wrap on phones (they ran off the screen) | `npm run test:tune` (detection within 5 cents from low male to high female, sharp and flat notes fixed to within 8 cents, loudness, half strength, strength 0 unchanged, vibrato, noise ignored, key finding); full StudioView in Chromium at 1366x768 and 390x844 with a made-up off-key voice WAV: key found, tuned (34% of a semitone off before, 8% after, the rest is kept vibrato), Undo, noise clip refused |
| My stats (real numbers) | Community > My stats (signed in, your own only): plays, listeners, likes, comments, followers; day by day bars for 7/28/90 days with comparison to the period before, table, each song, latest comments. Counting made honest: a play counts after 10 s of real sound (or half of a song under 20 s), once per listener per song per 5 minutes; own plays, own likes and own replies do not count; callers without an identity do not count; community changes run one at a time so nothing is lost. Per-day history starts 2026-12-22, older days show "–". Listener codes are one-way and never sent out. Code: `server/stats.ts`, `server/social.ts`, `src/lib/listenTracker.ts`, `src/components/StatsPanel.tsx` | `npm run test:social` (40 people playing at the same moment = 40 plays, fixed-date checks, Lagos days); Chromium on a throwaway copy of the real server: a listener played (0 at 6 s, 1 at 11 s), liked, commented, followed; the artist's page showed exactly that at 390x844 and 1200x800 |
| Smart chords (chord pads) | Studio > Keys > "Chord pads": 8 pads (chords 1-7 of the key plus "sus"), 12 keys, major/minor (chord 5 is major in minor keys), sound Simple / Rich (7th) / Gospel (9th), patterns All together / Strum / Every beat / One by one, up / Up and down (in the Studio tempo), bass note on/off. Follows the Studio key. Sustain button for pads and piano. Computer keys A S D F G H J K; a real MIDI keyboard plays the chord on the key pressed. Records, edits, saves and exports MIDI like normal keys. The Keys panel is taller, and on phones the clip buttons and zoom row are hidden while it is open. Code: `src/lib/smartChords.ts`, `KeysPanel.tsx` | `npm run test:chords` (names, notes, all 24 keys x 3 sounds); Chromium 1366x700 and 390x730: two chords, pattern timing exact to 1 ms, strum + sustain, computer keys, piano mode still works, no stuck notes, loudest level 0.41 |
| Remaster (new version of an old Lyria 4 song) | Song inspector > Edit & Tools > Remaster. "How different should it be?" slider 0-100 (four levels, 0 = only better sound), optional note. New song is saved as "(Remaster)", the original stays. 1 credit, sign-in needed. Uses the same `/api/tracks/:id/edit` route with `editType: "remaster"`, `different`. Code: `server/editPrompts.ts`, `TrackInspector.tsx`. Also fixed: covers were named "(New Lyrics)", now "(Cover)" | `npm run test:personas`; full server + screen on a throwaway copy with a stand-in for Gemini: right instruction and parent song sent, slider 0 kept as 0, 3 credits used for 3 versions, 4th refused before calling Gemini, guest refused |
| Harmonies from one voice (duet, trio, small choir) | Studio clip toolbar "Harmony": Duet higher (third above), Duet lower (third below), Trio (third above + fourth below), Small choir (those two + bass an octave down, two singers each, left and right). Song key, major/minor, Find my key. Every part is its own track under the lead, panned, with the lead's effects; saved on the device; Undo removes them all. Breaths are turned down in the parts. Parts follow the key, not the chords, so an odd note may need the part muted there. Code: `src/lib/harmony.ts`, `src/components/HarmonyPanel.tsx`, `handleAddHarmony` in StudioView; `KeyPicker` in TunePanel is shared. Also fixed: Tune voice could leave big downward moves an octave too high (`shiftPitch` loudness step); Export and Save now lower a too-loud mix instead of clipping it | `npm run test:harmony` (every part within 20 cents of the right note, low and high singer, loudness within 4 dB, all 24 keys); Chromium 1366x768 and 390x844: key found, choir added, refresh keeps 4 tracks, noise refused, export has no clipping |
| Studio settings (tuner, metronome, microphone, timing) | Studio > Settings (or T key). **Tuner**: needle, any note/voice, guitar, bass, ukulele, violin, reference notes, concert pitch 415-466 Hz (`src/lib/concertPitch.ts`; also moves Tune voice, Keys, new loops and sounds). **Metronome**: on/off, count-in 0/1/2 bars with big numbers, beats in a bar 2/3/4/6 (also bar lines and bar snap; drum machine stays 4/4), 4 click sounds, volume, follow playhead. **Microphone**: level check with advice, choose mic, Studio (natural) or Noisy room, hear myself. **Timing**: measures recording delay with six beeps; manual slider; automatic guess when not tested. Mic now opens WITHOUT echo/noise processing. Takes are cut to line up with the song. Code: `src/components/StudioSettings.tsx`, `src/lib/studioSettings.ts`, `tuner.ts`, `studioRecorder.ts` | `npm run test:studio`; Chromium at 1366x768 and 390x844 with the app's own sound looped back as a fake mic (120 ms delay): test measured 188 ms (delay + recorder), then recorded clicks landed 10-13 ms from the song, also mid-song in 3/4 with a 2-bar count-in; blocked mic, silent mic, stop during count-in all give clear messages |
| Recordings are safe after a refresh | Voice takes, imports, keyboard parts (with notes) and edited clips are stored on the device (IndexedDB, `src/lib/studioStore.ts`) and come back after refresh or closing. Unchanged library songs reload from their link; if offline they are kept and tried again. Unused audio is removed. Warning when storage is full, and when closing the page while recording. Leaving the Studio tab while recording keeps the take | `npm run test:studio` (audio copy); Chromium: refresh restores tracks and settings, clear empties storage, undo stores again, keyboard part keeps 3 notes |
| Ease of use (Suno/BandLab style) | Phone bottom tab bar (Create, Studio, Explore, Library, Community); new users start in Simple mode ("describe your song"); plain engine labels (Free = instant music, Lyria 4 = best + vocals, Quick idea = 30-second clip) and plain mode descriptions; Create Song button pinned on phones; "Admin Console" link only for the verified owner; Pro reminder waits until the user has made a song and sits above the phone tab bar; Studio empty screen = "What do you want to add?" instrument picker, starts at the top on phones; song inspector tab renamed "Edit & Tools" | Real app in Chromium with a fake signed-in user (phone 390x844): tab bar navigates, no admin link, no popup on first visit, Create button on screen, Studio picker visible |
| Payments off | Checkout/verify/activate routes return 403 until 2027-02-02 00:00 Lagos; auto-open on that date; owner admin exempt; "free for now" Plans screen; once-a-day reminder card (Lagos day) listing the date, days left, Pro benefits; landing page says free until Feb 2 | `npm run test:launch` (exact cutover, env override, reminder rule, route gate), screenshots |

Already in the app before this work (do not rebuild): lyrics with metatags, image-to-music, audio reference, extend/inpaint/stems, AI mix, multitrack Studio (recording, drum machine, loops, per-track EQ/compressor/reverb/delay, master profiles, WAV mixdown), Explore templates, workspaces, credits and promo codes, four Nigerian payment gateways, admin panel.

## Not verified (needs a real signed-in session and keys)
- **Remaster with the real Lyria** (needs sign-in and Gemini key): make one at 0% and one at 80% from the same song. Is the melody and singer kept at 0%? Is the length the same? If not, change the wording in `remasterText` in `server/editPrompts.ts`.
- **My stats needs permanent storage.** Without the `FIREBASE_SERVICE_ACCOUNT` secret (AGENTS.md 3.4) all likes, plays and followers are lost when the server restarts. Check the server log says `Storage: Firestore (permanent)`.
- My stats with real accounts. A determined person could still fake plays with scripts and new guest ids; if it happens, count only signed-in listeners in `server/social.ts`.
- Chord pads on a real phone (touch delay, two fingers) and with a real MIDI keyboard.
- Harmonies with a real human singer (tested only on a computer-made voice): does the bass sound natural, is Small choir pleasant, speed on cheap phones with a full 3-minute take.
- Studio settings on real phones: tuner with a real guitar, timing test through a real speaker and mic, Bluetooth headphones, "Hear myself", iPhone Safari.
- Saved recordings live on one device and browser only, not in the account. Two people sharing a phone see the same Studio session.
- Tune voice on a real human singer (tested only on a computer-made voice): listen for clicks, buzz or a wrong octave, and speed on cheap phones.
- Play-along timing on real phones: the keyboard and the song use separate audio clocks, so a take can sit a few milliseconds late on slow phones (use Fix timing).
- Keys with a real MIDI keyboard on a phone (tested with a simulated MIDI device). Web MIDI does not exist on iPhone Safari; on-screen keys still work there. Live-play latency on cheap Android phones.
- How the generated sounds and Voice Cleaner sound on real recordings, to a musician's ear (tested on synthetic audio and in the full StudioView mounted in Chromium, not on a phone).
- Lyric video on a real phone: whether WhatsApp/TikTok accept the WebM file (Chrome on Android may record MP4 instead, which the code prefers when available). Lyrics are spread evenly over the song (no word timing), so lines can drift from the singing.
- Sign-in flow (Firebase) and every signed-in screen end to end. Server logic was tested with simulated users; screens were tested mounted on their own.
- Lyria song generation (needs sign-in and `GEMINI_API_KEY`). **FrostSynth (free engine) was verified end to end**: a visitor with no account posted to `/api/tracks/generate-stream` and got a real 20 s stereo WAV, saved and played back (`/api/tracks/:id/audio`). The non-streaming `/api/tracks/generate` and other member routes require sign-in.
- "Make a cover" against real Lyria. Cloudinary upload. Real payments after Feb 2 (Paystack/Flutterwave/Monnify/OPay keys).

## Next (in order, recommended)
1. ~~Sound library~~ DONE 2026-12-22 (Studio > Sounds, 40 generated sounds). Later: more sounds, favourites.
2. **Remaster**: re-run an old song through Lyria with a "how different" slider (Suno Remaster).
3. **Trending/featured row** and challenge winners history in Community (the daily challenge itself is done).
4. **Distribution helper**: export package (WAV, cover 3000x3000, metadata) for Spotify/Apple distributors (BandLab distribution without paying a distributor API).
5. **Voice recording to persona** (record or upload a short vocal, attach as a reference). Needs real-model testing.
6. **Real-time collaboration**: shared workspaces first (Suno shared workspaces), live editing later.
7. **Multi-track Studio upgrades** vs BandLab: more instruments, MIDI keyboard input (Web MIDI API is free), per-track effect presets.
8. **Moderation**: report review screen in the Admin panel (reports are stored in `s_t_<id>.reports`).
9. **Split `server.ts`** into route modules (it is hard to change safely at 4,500 lines). Do it in small, tested moves.
10. **Free analytics**: plays, likes, followers per creator in a "My stats" page, from data already stored.

## Gotchas
- Free Firestore plan allows about 20,000 writes per day. Every like/comment/play rewrites the small `s_feed` document. If the community grows, batch the counters.
- `server/social.ts` keeps the newest 500 public songs in one document (under Firestore's 1 MB limit). Raise the cap only with that limit in mind.
- Server imports must end in `.ts` (the app runs with `tsx`/native TypeScript).
- `package.json` still has the AI Studio default name `react-example`. Safe to rename.
- To open payments earlier or later, set `PAYMENTS_START_DATE` (ISO date with offset, for example `2027-02-02T00:00:00+01:00`) in the host's settings.
- `npm test` must run with no `./data` folder: leftover data from a dev server makes `test:social` fail ("publishing twice does not duplicate").
- If you sandbox-test in a cloud container, Google hosts (Firebase, fonts) may be blocked, so the studio sits behind the sign-in wall. Mount a component on its own in Playwright (see how earlier checks imported `/src/components/*.tsx` through the Vite dev server).

## Research: what Suno and BandLab offer now (checked 2026-12-22)
Suno: v6 models (Sep 2026) with natural-language song editing and combining parts from several songs; Sample + Mashup (Jan 2026); Voices (sing in your own voice), Custom Models, My Taste (v5.5, Mar 2026); Studio 2.0 (Aug 2026): MIDI record/edit, wavetable synth, automation, take lanes, stem export; Creative Sliders (weirdness, structure, reference strength); Visuals (song to video / lyric video, Nov 2026); Daily Song Challenge; shareable workspaces and Personas; MCP.
BandLab: 250K+ royalty-free Sounds with weekly claims; Sampler and Looper; SongStarter (AI ideas) and Palette (AI loop matching); 4-stem Splitter free; Voice Cleaner, AutoMix, Audio-to-MIDI, AI voice changer (17 voices); Retune note-level vocal tuning (Aug 2026) and AutoPitch; Mastering with 11-level intensity and extra presets (Sep 2026); global Distribution; social feed.

### Gaps that can be built free (recommended order)
(Done 2026-12-22: mastering strength slider; Structure and Reference strength sliders; lyric video; sound library; Voice Cleaner; Keys/MIDI; Sample & Mashup.)
5. ~~Simple pitch correction~~ DONE 2026-12-22 (Studio > Tune voice).
Next: Redo, lyrics/notes panel and track menu in the Studio (item 7 of "New build order" below).
Not possible on free tools: Custom Models (training), true voice cloning, paid distribution APIs.

## Signed-in walk through Suno and BandLab (2026-12-22, free accounts, looked only, nothing created)
Seen in Suno: models v6.1, v6.1-wild, v6, v6-wild (paid) and v6-mini (free). Create has three tabs: Songs, Speech (beta: spoken voice, male/female, background music on/off) and Visuals (images and 5-second video clips, separate credits). Songs > More options: Duration (auto/custom), Max Mode, Weirdness, Style Influence, Variety, Personalize (My Taste). Add Audio, Voice (record or upload your voice, paid) or Inspo (from a playlist, paid). "Help me write lyrics" cowriter beside the lyrics box. Studio 2.1 (Premier plan only; preview on free): text box that adds parts ("add a mellow piano part"), Video, automation, effects, own plugins, Learn hints. Free plan: 50 credits a day, NO song downloads, no commercial use, no stems, no crop/fade, no replace section. Earn credits: rate songs, invite friends (250 credits each after the friend makes 10 songs). Labs: Genre Wheel, Listen and Rank, MILO-1080 step sequencer.
Seen in BandLab: Studio tracks: Voice/Audio, Virtual instruments, Drum Machine, Sampler (any sound becomes an instrument), Guitar (amps), Bass. AutoPitch: Classic, Duet, Big Harmony free; Natural, Third, Chip paid; AutoDetect Key. Keys: Smart Keys, Smart Chords, Arpeggiator, Sustain, scale lock. Effects: "Generate With Prompt" (AI), effect chain with Blend. Mastering: 8 presets (Universal, Fire, Clarity, Tape, Natural, Spatial, Cinematic, Punch), Intensity, Reference Matching (paid). Tools: Tuner, Latency Test. Project: Version History, Collaborators, Record Video, demo projects. Lyrics/Notes panel, redo, automation. Artist side: plays/followers dashboard, bio pages, press kit, song links, distribution, opportunities, licensing, boost, chat.
Second pass (same night): BandLab Settings menu (snap, link zoom, metronome, count-in, multitrack recording, automation recording, follow playhead, MIDI overdub, quantize MIDI). Metronome box (tap tempo, sound, volume, count-in off/1/2 bars). Tuner (needle, Hz, cents). Latency test (speaker to mic). View menu (grid size, lyrics/notes, samples, MIDI mappings, chat, full screen). Effects by type: One Knobs, Polish, Amps & Cabs, Pitch Shift, Compressor, Limiter, Rhythmic, EQ, Delay, Modulation (chorus, phaser, tremolo), Distortion, Saturation, Reverb, Utility. Drum machine: beat starters with tempo, patterns A-H, length, swing, velocity editing. Sampler: Pads or Keyboard. Track menu: rename, group, freeze, colour, move up/down, import, export as audio, duplicate. Beats store. Suno Studio: Plugins, Automation (also tempo), Clip editor, Playable keyboard, Video, Follow Track tempo, Undo/Redo, Learn hints.
Not opened: BandLab guitar amp screen, BandLab phone app, anything behind payment.

### New build order from this walk (all free to build)
1. ~~Keep recordings safe~~ DONE 2026-12-22.
2. ~~Better singing takes~~ DONE 2026-12-22 (Studio settings: count-in, timing test, natural mic).
3. ~~Harmonies from one voice~~ DONE 2026-12-22 (Studio > Harmony).
4. ~~Remaster~~ BUILT 2026-12-22, still to be tested with the real Lyria.
5. ~~Smart chords~~, sustain, arpeggiator: DONE 2026-12-22 (Studio > Keys > Chord pads).
6. ~~My stats page~~ DONE 2026-12-22. Still open: a shareable artist page (public link).
7. **Redo**, lyrics/notes panel inside Studio, track menu (rename, colour, move up/down). (Tuner done.)
7b. **More effects**: chorus, phaser, tremolo, distortion, guitar amps. **Drum machine**: swing and patterns A-H.
8. **More mastering presets** (4 now, BandLab has 8) and reference matching.
9. **Sampler**: play any recorded sound on the keys.
10. **Invite a friend for credits** (check abuse and Gemini cost first).
Already ahead of Suno's free plan: downloads, crop/fade, replace section, stems, Studio.

## Parity checklist vs the two apps
AI Studio sync: AI Studio keeps its own copy. Before working in AI Studio, tap GitHub icon > "Pull changes to Google AI Studio". Never push from an AI Studio copy that has not pulled first, or it overwrites newer work on GitHub.

Suno: create from prompt/lyrics Y, extend Y, stems Y, covers Y (new), personas Y (style-based, not voice cloning), remaster NO, sounds NO, voices (own-voice singing) NO, workspaces Y, shared workspaces NO, mobile app Y (PWA), daily challenge Y (new), custom models NO.
BandLab: multitrack studio Y, instruments partial, drum machine Y, effects Y, mastering Y (new), splitter Y (AI stems), sound library NO, social feed Y (new), follow/comment/playlists Y (new), collaboration NO, distribution NO, mobile Y (PWA).
