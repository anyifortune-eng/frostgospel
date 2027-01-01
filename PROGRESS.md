# PROGRESS.md: live log (newest entries at the top of the log)

**Read this first.** Fortune/Tonia asked for a running note so work can continue on another phone or with another AI without re-checking everything. Every finished step is written here and pushed to GitHub `main` straight away. Rules for working are in `AGENTS.md` and `HANDOFF.md`. This file only says where the current job stands.

## The job (asked 31 Dec 2026, Lagos)
1. **Your own voice in songs.** Today "Generate Song from My Voice" only lets the AI listen to a clip (`ai-ear`) or lays the raw recording over the band (`blend-recording`). Nothing makes the AI singer sound like the person.
2. **An AI that learns**: song ratings, helper memory (like Claude's memory), learning from Teach songs.
3. **Helper shows its steps** (what it is searching, remembering, writing) and **can search the web for free**.
4. **Helper feels like starting over each time** (fix with memory).
5. **Songs sound too basic**: instruments and beats do not follow each other (fix the music engine).
Everything must be free tools. Be honest about what was and was not tested.

## Status

| # | Step | State |
|---|------|-------|
| 0 | This progress note | done (31 Dec 12:30) |
| 1 | Research: free web search for the helper | done (31 Dec) |
| 2 | Research and measure: why songs sound basic and off the beat | partly: one cause found and fixed, a real song still has to be heard |
| 3 | Helper memory across chats (see, delete, switch off) | done (31 Dec) |
| 4 | Helper shows steps, including web search and sources | done (31 Dec) |
| 5 | Helper web search (free) | done (31 Dec) |
| 6 | Song fixes: beat and instruments | done (31 Dec): own engine connected, fixed band rules for every song |
| 7 | Rate every song, save what works | done (31 Dec) |
| 8 | My voice (Seed-VC) and own engine | done (31 Dec), both pages live on Hugging Face |

## What I found (31 Dec 2026)
- **Helper** is `POST /api/assistant` in `server.ts` (about line 4063); instructions are `helperInstruction()` in `server/assistant.ts`; chats are saved per member by `server/helperChats.ts` (`s_help_<pid>`); screen is `src/components/HelperChat.tsx`. Each request sends only the last 20 messages of the CURRENT chat, the screen state, the newest 40 songs and the app guide. A new chat starts blank, and nothing is remembered between chats. That is why it feels like starting over. The server already streams `step` events ("Looking at this page", "Reading our chat and thinking", "Writing the words"), so the steps display exists and can be extended.
- (Solved, see the log) **My voice**: `OWN_SINGER` in `src/lib/freeSinger.ts` was empty. The Hugging Face Space in `singer-space/` has not been created, so the quality engine and any voice conversion cannot run yet. Seed-VC (zero-shot, 1 to 30 s of the voice, singing model at 44.1 kHz) is the free route; its README states no licence, so check before shipping. Real step zero is the owner making the Space (see HANDOFF "Our own singing engine").
- **No song rating buttons exist** (nothing is recorded about which songs people like).
- **Teach our AI** is built (sing in app, daily streak, owner reward desk). Approved songs can later train a LoRA (needs 16 GB or more of graphics memory).

## Log
- 1 Jan 2027, 17:40: the owner approved all 8 points of the review (see top of `ROADMAP.md`). Built and tested: four safety fixes, Free/Pro/Max with a price safety check and real orders, Admin "Money and people", **Chords for the band**, **Choir parts**. Payments are CLOSED until the paid singer is tested. Next: 1) ask the owner before paying about 9 dollars for Hugging Face PRO, and ask Hugging Face if one PRO account may sing for paying customers; 2) build the paid singer (server calls the page, takes from `songsLeft`, daily stop); 3) one real Paystack test. Waiting for the owner: 2-step verification on his Google account, connect Hugging Face, My voice, his 2 recordings, Paystack account.
- 1 Jan 2027, 15:00: built and tested: **Church service** list with projector, **Play without internet**, **song pages** (/song/<id>) for WhatsApp links, **Made with AI** note, clearer voice permission, roomier song cards on phones. Details in HANDOFF. Roadmap now done: 2.1, most of 2.2, service list from 2.4. Next: band chord chart and choir part trainer (2.4), release kit (2.3). Waiting for the owner: try these on a real phone, connect Hugging Face, My voice, his 2 recordings, Paystack.
- 1 Jan 2027, 14:00: built and tested: **/connect page** (more free songs with a Hugging Face account), **Song data** setting (small sound on mobile data) and **Share on WhatsApp** (small file, 30-second Status video). Roadmap 2.1 is done except offline songs and the data meter. Details in HANDOFF. Waiting for the owner: connect his own account once, try WhatsApp sharing and My voice on his phone. Next in the roadmap: 2.2 trust and consent.
- 31 Dec 21:40: **Research and plan for new features is written in `ROADMAP.md` (nothing built from it yet).** First recommended build: 2.1 Lite audio and WhatsApp share. Before growth: test whose ZeroGPU minutes a song uses (owner account or the visitor), and watch Cloudinary bandwidth (25 credits a month) and Firestore writes (20,000 a day). Open question for the owner: start with 2.1?
- 31 Dec 17:20: **LIVE on frostgospel.com (commit b4bf021). Own engine connected, band rules, and "Sing it with my voice" built and tested on the real engines.** Numbers and file names are in HANDOFF (rows "Our own singing engine", "Band rules", "My voice"). Both pages were made in the owner's Hugging Face account in the cloud browser; a Space file is changed at `/spaces/Fortune-Anyi/<page>/edit/main/<file>`, typing over one line there loses its leading spaces, so type them too, and compare with the repo after saving. Tested: all `npm test` suites, phone-size Chromium (record, tick, sing, retry on a finished song, voice page refusing), real songs and real voice changes. Not tested: a real phone, and Fortune's own voice.
  Waiting for the owner: try My voice with his own voice; approve his 2 recordings (Admin Panel > Admin AI); open his Paystack business account himself; optional free Tavily key.
- 31 Dec 16:35: the own singing engine EXISTS and runs: https://huggingface.co/spaces/Fortune-Anyi/frostgospel-singer (free ZeroGPU, files identical to `singer-space/`, singer xl-sft and planner both loaded). Owner's account is Fortune-Anyi, email confirmed, signed in in Claude's cloud browser. NOT connected to the app yet: no song has been made on it, because this computer's free time was used up and the page does not draw in the cloud browser. Next: the owner presses "Sing it" once; read the line "Times:" in the Space log (Logs > Container) and check that a 3 minute song fits in `time_needed` (at most 115 s); then set `OWN_SINGER = "Fortune-Anyi/frostgospel-singer"` in `src/lib/freeSinger.ts`, test, publish. After that: his own voice (Seed-VC licence must be checked first).
- 31 Dec 15:10 (Claude, the longer chat): steps 1, 3, 4, 5 and 7 built and tested. **Memory:** `server/helperMemory.ts` (`s_mem_<pid>`, at most 40 notes, never numbers, contacts or passwords), panel `src/components/HelperMemoryPanel.tsx`; a new chat also sees the end of the last 3 chats. **Web search:** `server/webSearch.ts`: Bible verses from bible-api.com, then Tavily with no key (light use), then Wikipedia. Google Search is NOT in the free Gemini plan. For more searches the owner can add a free `TAVILY_API_KEY` (1,000 a month, no card) in Render > Environment. The helper writes `look_up` first, the server searches, then asks the AI again; notes are never taken from web pages. **Steps:** stay under each answer as "What I did", with links to the pages read. **Ratings:** `server/ratings.ts`, `src/components/SongRating.tsx`; `tasteOf` goes to the songwriter and helper; Admin AI has `get_song_ratings`; each song now stores which `engine` made it. **Beat:** `victor/ace-step-jam` and the first ACE-Step were removed from `freeSinger.ts`: they answered when the good pages were used up, and drift off the beat. Now the person sees when free time comes back.
  Tested: all `npm test` suites, phone-size Chromium with a stand-in for Gemini and the singer, and a REAL Wikipedia search. Not tested: real Gemini choosing to search or remember, and a real song (this computer's free singing time and Tavily keyless were both used up).
- 31 Dec 12:30: created this file. Started the helper and music-engine research.
