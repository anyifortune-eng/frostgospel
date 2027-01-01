# ROADMAP.md: new features plan (researched 31 Dec 2026)

**Approved by the owner on 1 Jan 2027 (16:54):** security fixes first; chords and choir trainer; one song per request with Another take; Pro 1,500 / 4,500 / 49,500 naira with 20 songs a month; Max 2,200 / 6,500 / 71,500 with 30 songs a month (13 months for a year); test paid singing at about 9 dollars a month (ASK HIM before any payment); payments open only after that test, even if it is later than 2 February. He also said prices must never make him lose money. Not decided yet: new menu layout, updates page, cloud projects.

Made from three research passes (rivals, Nigerian church needs, free technology). Nothing here is built yet. Every item is free to run. Items marked (unverified) were not confirmed from a primary page; check before building. The build rules are in `AGENTS.md`; the live log is `PROGRESS.md`.

## 1. Fix first (the free limits that break as people arrive)
| Limit | Number | Why it matters | Cheapest step |
|---|---|---|---|
| Hugging Face ZeroGPU (our singer and voice pages) | free account 5 GPU-minutes a day, not signed in 2 minutes a day, PRO 40 (price unverified). A song costs about 1 to 3 GPU-minutes | Breaks first: about 1 to 5 songs a day per account. The quota belongs to an ACCOUNT. If our server calls the page with the owner's token, every visitor shares the owner's 5 minutes; if the visitor's browser calls it, each visitor spends their own. The code design says browser (AGENTS.md "Free engines"). **Test and write down which one really happens** | Per-person daily cap with a plain message; a "connect your Hugging Face account for more" button; fewer steps for drafts |
| Cloudinary free | 25 credits a month shared by storage, bandwidth and changes (1 GB = 1 credit) | Songs played by many people use bandwidth: about 25 GB a month in total, roughly 6,000 plays of a 4 MB song. Community listening will hit it | Serve small previews (64 to 96 kbps); keep full quality for download only; look at Cloudflare R2 free tier (unverified) |
| Firestore free | 50,000 reads, 20,000 writes, 20,000 deletes a day; 1 GiB stored | Likes, comments, ratings, helper memory and streaks all write | Batch writes, cache lists, add an Admin "today's writes" meter |
| Render free | sleeps after 15 minutes idle, about 1 minute to wake; 750 hours a month | First visit after quiet time is slow | Keep audio off Render (send links only); a free pinger is possible (unverified) |
| Gemini free | no published daily numbers; a Dec 2026 blog says about 5 requests a minute for Flash and 15 for Flash-Lite (unverified) | Helper with memory and search under load | Check real limits in AI Studio; use Flash-Lite; cache answers; the helper already caps searches |

## 2. Build order (single recommendation: start at 2.1)
Small = about one session. Medium = two to three sessions. Each: tests, phone-size browser check, HANDOFF and PROGRESS update, push, then press Manual Deploy on Render.

### 2.1 Lite audio and WhatsApp share (small, do first)
- Data costs are the biggest barrier: NCC average about 800 naira a GB, daily bundles 3 to 5 times dearer per MB (BusinessDay). It also protects the Cloudinary credits above.
- Play small previews by default; "Full quality" only on download. Data-use meter ("this page used 3 MB"). Cache lyrics and the last songs offline (service worker, IndexedDB).
- One-tap WhatsApp share pack: a small audio file plus a lyric card image, or a 30-second status clip (Web Share API with files, canvas). The need is inferred, not surveyed.

### 2.2 Trust and consent (small, do early because "Sing it with my voice" is live)
- Voice consent vault: who agreed to what, delete my voice, withdraw consent as easy as giving it. "AI-assisted" badge on AI songs. NDPA (Nigeria Data Protection Act 2023): voice used to identify a person is sensitive data; consent must be specific; under 18 needs a parent or guardian; AI tools may need a privacy impact assessment first; ministry registration thresholds exist. Ask a Nigerian lawyer (research read only secondary summaries).
- Song permission controls: who may remix or extend a song (Udio Pro has this). A database flag.

### 2.3 Competitive openings (small each)
- Unlimited free downloads and a plain "you may use it in church and for ministry" rights statement. Suno cut downloads from 3 Sep 2026 (Pro 20 a month, Premier 60); Udio disabled downloads; free tiers of rivals are personal or non-commercial only. Check the rights wording per engine: our own ACE-Step engine is MIT with commercial use of outputs allowed; Lyria songs follow Google's terms (unverified).
- Taste memory: remember favourite styles and moods and pre-fill Create (Suno "My Taste" is free for everyone). Reuse the helper memory (`server/helperMemory.ts`).
- Release kit: metadata sheet, 3000 by 3000 cover, checklist, AI-disclosure line, steps for RouteNote Free (free, keeps 85%). Amuse has no free plan; TuneCore ended its free plan in 2025. RouteNote's and Amuse's AI-music policy are unverified: check before promising anything.

### 2.4 Church workflow (small to medium)
- Service order and song-list builder: build the order, send a link, open it in the lyrics projector (small).
- Band pack: chord chart, click track, count-in and tempo map for live church bands (small to medium).
- Choir part trainer: play one voice part loud over the others, show tonic sol-fa (medium). A survey of 367 Abeokuta choristers found part leaders teach their sections and some long-time members cannot sing simple melodies (JASS paper). Draw sol-fa ourselves as SVG from the notes (abcjs sol-fa support is unverified).
- Hum a tune, get notes: Basic Pitch (`@spotify/basic-pitch`, Apache-2.0) in the browser turns a sung melody into MIDI, then chords and sheet (medium). Do NOT use Essentia.js: library is AGPL and its models are non-commercial.
- Offline hymnal with key transposer: public-domain and user-owned songs only (medium). Hymnal copyright in Nigeria is unverified.

### 2.5 Singing engine additions (medium)
- ACE-Step repaint is the same page, small. Lego (add a track: drums, organ, bass), Extract and Complete need the base models loaded as a second model (medium, slower start). This gives "AI session players" like Moises and BandLab.
- Genre switch inside one song by stitching sections with our inpaint.
- Longer songs by chaining Extend (Stable Audio 3.0 makes 6 minutes; its open licence is free under 1 million dollars a year revenue).

### 2.6 Language help (medium, honest about quality)
- Lyric translation and diacritic helper for Yoruba, Igbo, Hausa, Pidgin using Gemini free tier. Always shown as a draft for a human to check (best model scored COMET Hausa 69, Igbo 56, Yoruba 66 in NaijaS2ST).
- Voice dictation of lyrics: later. NaijaVox-2.0 (Apache-2.0, free Space) word error rate 14.7 Pidgin, 22.3 Yoruba, 25.8 Hausa, 30.5 Igbo on 50 samples each. Poor on singing: separate the vocal first. Whisper is NOT usable for these languages (very high error).
- Yoruba, Igbo, Hausa text-to-speech: YarnGPT2b page contradicts itself on languages; do not promise until tested. Meta MMS TTS is probably non-commercial (unverified).

### 2.7 Later or never (and why)
- Train a Custom Model per user (LoRA): needs 16 GB or more of graphics memory; not possible on ZeroGPU. Keep collecting Teach songs; revisit on a free Kaggle or Colab GPU (not checked).
- Browser stem split on the phone (htdemucs WebGPU, about 336 MB, MIT): works on WebGPU phones only and the download is huge, which fights Lite mode. Offer it only on Wi-Fi.
- Real-time collaborative studio (Moises Studio, Sep 2026): audio sync is heavy; maybe project-JSON sync on Firebase later.
- Direct distribution, plugin export (VST3/AU), paid features: no free route.
- Do not promise COSON registration: the Court of Appeal ruled on 9 Jul 2026 that COSON has had no valid licence since May 2019, and MCSN is the only NCC-approved collecting body (single secondary source). Point people to the NCC.
- YuE2 and Mureka-style models with non-commercial licences: do not use.

## 3. Before payments open on 2 Feb 2027
Decide the Pro price (Admin settings); Paystack business account opened by the owner; keys in Render Environment only; switch Lyria on only if Google billing is on; run the lawyer check on voice data and rewards; test one real payment in test mode; press Manual Deploy; check `/api/state`.

## 4. Where rivals are weak (use in the story)
Paywalled or removed downloads; quality drops after model changes (Suno v6 called muffled by some users); non-commercial free tiers; strict blocks on imitation; no worship tools at all (no church projection or choir tools found in any rival). I found no 2026 AI launch from MultiTracks, Planning Center, Proclaim, SongSelect or Praise Charts (unverified that none exist).

## Sources read
Rivals: suno.com/release-notes, help.suno.com, the-decoder.com (ElevenLabs Music), blog.bandlab.com/bandlab-membership, moises.ai newsroom, eesel.ai/blog/udio-pricing, 9to5google.com (Lyria 3 in Gemini), churchtrac.com/blog/worship-updates-2026.
Nigeria: businessday.ng (data cost), nigerianjournalsonline.com JASS paper (choir survey), routenote.com, orphiq.com (Amuse), unchainedmusic.io (TuneCore), interspacemusic.com (COSON ruling), dlapiperdataprotection.com (NDPA), religionunplugged.com, arxiv.org 2604.16287 and 2605.17710 (Nigerian language AI).
Technology: huggingface.co/docs/hub/spaces-zerogpu, render.com/docs/free, firebase.google.com/docs/firestore/quotas, cloudinary.com/pricing, github.com/spotify/basic-pitch-ts, huggingface.co/monteslu/htdemucs-ft-webgpu, huggingface.co/Axiveri/NaijaVox-2.0, huggingface.co/saheedniyi/YarnGPT2b, github.com/ACE-Step/ACE-Step-1.5, essentia.upf.edu/licensing_information.html.
