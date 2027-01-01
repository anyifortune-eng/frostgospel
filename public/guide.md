# FrostGospel guide

How to use every part of FrostGospel, for people and for AI assistants. Site: https://frostgospel.com. Last checked against the app: 1 January 2027.

## What it is

FrostGospel is a gospel music studio that runs in a web browser on a phone or computer. You can make songs from words, record and mix your own voice, build choir harmonies, master a song, and share it. It is free to use. Payments are switched off until the paid plans are tested. The planned prices are under Plans.

## If you are an AI helping someone

- Give the exact button names in this guide. They are written in **bold**.
- When someone asks what to paste, give one block for each box, in the order of the boxes, and stay inside the limits below.
- Write original lyrics. Do not copy another artist's words, melody or voice. Describe a sound (highlife guitar, talking drum, call and response) instead of naming an artist.
- Ask the person to sign in by themselves. Never ask for a password or a key.
- Recommend **Free singer** first. It sings the words, needs no credits and works without Google billing.
- Lyria may be off. Open `/api/state` on the site: `"lyriaOff": true` means it is. `false` means Google has not refused a song so far. It does not prove that Lyria works.
- There is no public API for making songs. Use the screens.
- If something is not in this guide, say you are not sure. Do not invent buttons.

## Start

1. Open the site and sign in with an email address or Google. Guests can use the free tools, but Lyria and sharing need an account.
2. The main places are **Create**, **Studio**, **Explore**, **Library** and **Community**. On a phone they are at the bottom of the screen. **Workspaces** (folders for songs) is in the menu on a computer.
3. In Chrome you may see **Install app**. It puts FrostGospel on the phone like a normal app.

## More free songs a day

Free singer runs on Hugging Face, which gives every visitor a small free amount each day. To get more:

1. On the Create page, press **Connect a free Hugging Face account**.
2. Sign in on Hugging Face's own page, or make an account there. It is free and needs no card.
3. Press the button there that allows FrostGospel. It only lets FrostGospel see your public profile.
4. You come back to FrostGospel with your words still in the boxes. Press **Create Custom Song**.

If it stops after some hours, press the button again. **Disconnect** removes it from this browser.

## The engines

| Engine on the Create page | What it makes | Limits |
|---|---|---|
| **Free singer** (real voice) | A full song with a real-sounding singer, saved as MP3. Uses no credits. Sung by FrostGospel's own engine (built on ACE-Step, on Hugging Face). Every song follows the same band rules: the band plays together from the start, stays behind the voice and builds into each chorus. | Up to 4:00. About two full songs a day without a Hugging Face account, or one with your own voice, shared by people on the same network. Connect a free account for about 4 or 5 a day (see Get more free songs). |
| **Instant** (no singing) | Music only, made quickly on our server, saved as WAV. Good for practice or for singing on yourself. | Up to 4:00. Uses 1 credit. |
| **Lyria 4** (best + vocals) | A full song with real-sounding singing, made by Google. Needs sign-in. | Up to 4:00. Works only when the site owner has paid Google billing switched on. |
| **Quick idea** (30-second clip) | A short clip by Google. Needs sign-in. | 30 seconds, MP3. Same billing rule. |

When the small words under the Lyria buttons say **not on yet**, choose **Free singer**. A song that fails does not use a credit.

### Get more free songs

The singing runs on Hugging Face, a free service for AI. With your own free account you get about 4 or 5 full songs a day instead of 2. No card is needed.

1. Open https://frostgospel.com/connect, or press **Get more free songs** in the side menu.
2. No account yet? Press **Open Hugging Face sign up**, then press the link in the email they send you.
3. Press **Connect Hugging Face**, then **Authorize** on their page. You come back to FrostGospel by yourself.

Hugging Face keeps the connection for a short time only. When it ends, open the same page and press **Connect again**. FrostGospel sees only your public name there, never your password.

Each free account gets 3 song credits a day. They come back at midnight UTC (1 a.m. in Lagos). A song from Instant or Lyria, or a new version, uses 1 credit. Free singer uses none. The tools that work on your own device, marked "no credits" below, use none.

## Ask the AI helper

Press **Ask the AI helper** on a computer or **Ask AI** on a phone. Sign-in is needed. Type, or press the microphone and speak. You can chat about music, songwriting or the app, or tell it what to do:

- write a song, fill in the Create page and start making it: "Write a highlife praise song about answered prayer and make it"
- change a song: "Make my newest song slower, with a woman singing"
- play, pause, skip, open, download, rename, like, pin or move a song, or draw a new cover for it
- open the chords or the choir parts of a song: "Show me the chords of my newest song"
- open a song in the Studio, or tell the Studio what to set up: "96 BPM worship beat in G with organ"
- make a workspace, or open any page

It shows each step while it works. When it changes your Create boxes or a song's name, press **Undo** to go back. It asks before it deletes a song or puts one in the Community: nothing happens until you press the button. It cannot pay, record or change your account.

Your chats are kept in your account. Press the clock button (on a computer they are on the left) to open, rename or delete an old chat, or press **New chat**. It keeps your newest 40 chats. On a computer the chat can move to the side, so you see the app next to it. It is an AI, so check what it writes.

## Use FrostGospel from Claude

If you use Claude (claude.ai), you can add FrostGospel to it. Then you chat about the song you want, and Claude writes it and sends it into FrostGospel. It is free, and Claude's free plan has room for one added connector.

1. Press [Add to Claude](https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=FrostGospel&connectorUrl=https%3A%2F%2Ffrostgospel.com%2Fmcp). It opens Claude with the name and address filled in.
2. Press **Continue** or **Add**. If it asks about sign-in, choose **No sign-in**.
3. If the link does not open that window, go to **Customize**, then **Connectors**, press **Add custom connector** and type the name `FrostGospel` and the address `https://frostgospel.com/mcp`.
4. Other apps that take MCP connections can use the same address.
5. In a new chat, type for example: "Use FrostGospel to write a highlife song thanking God for my mother."
6. Claude gives you a link. Open it and press **Create Custom Song**.

Claude cannot see your FrostGospel account, songs or recordings. Anyone who has a song link can read the words, and the link works for 30 days. If the first try is slow, the free server was asleep: try again after a minute.

## Get better singing

- Choose **Free singer**. **Instant** has no singer.
- Leave **Song length** on **Auto**. The app gives every line enough time, brings the chorus back after each verse and after the bridge, and ends on the chorus. A full song is about three minutes. If you choose a short length, only some of the words are sung.
- Writing your own words? Use [Verse 1], [Pre-Chorus], [Chorus], [Verse 2], [Bridge] and [Outro], each alone on its own line. To repeat the chorus, write [Chorus] with nothing under it.
- Keep each line short: one breath, about 5 to 9 syllables.
- Write the style with 4 or 5 instruments, the singer, the speed and the key: "modern Nigerian highlife praise, talking drum, bright clean guitars, warm bass, male singer, 108 BPM, G major". If you leave out the speed or key, the app chooses the usual one.
- If a song is not good, make it again. Each try is different.

## Create a song

At the top, choose how you want to work:

- **Simple**: describe the song in one box, then press **Create Song**.
- **Custom**: your own lyrics and style. Best when you know what you want. Press **Create Custom Song** at the end.
- **Image**: music from a picture (JPG, PNG or WebP). Needs Lyria.
- **Reference**: music that follows an instrumental MP3 or WAV of your own. Needs Lyria.

### What to put in each box (Custom)

| Box | What goes in it | Most letters |
|---|---|---|
| **Lyrics & metatags** | Your words, with section tags | 6000 |
| **Style of music** | Genre, instruments, voice, speed, mood | 1200 |
| **Song length** | Minutes and seconds, or **Auto** | 0:15 to 4:00 |
| **More options** > **Title** | The name of the song | 80 |
| **Exclude styles** | What you do not want, for example: autotune, heavy drums | 500 |
| **Vocal gender** | Auto, female, male or choir | choose one |
| **Weirdness** | Low = normal, high = unusual | 0 to 100 |
| **Style influence** | How closely to follow your style words | 0 to 100 |
| **Structure** | Low = free-flowing, high = clear verse and chorus | 0 to 100 |
| **Format** | MP3 or WAV (Lyria 4 only; Free singer is always MP3, Instant always WAV) | choose one |
| **Generate custom album cover** | With Free singer, AI reads your words and draws a picture that fits the meaning. If the free pictures for the day are finished, you get a ready-made cover. | on or off |

Good starting numbers: Weirdness 40, Style influence 75, Structure 60.

### Tags for lyrics

Put a tag on its own line, in square brackets.

- Sections: `[Intro]` `[Verse]` `[Verse 1]` `[Verse 2]` `[Pre-Chorus]` `[Chorus]` `[Bridge]` `[Hook]` `[Instrumental]` `[Guitar Solo]` `[Drum Break]` `[Breakdown]` `[Outro]` `[End]`
- Singing: `[Whisper]` `[Soft vocal]` `[Belted vocal]` `[Spoken word]` `[Choir]` `[Call and response]` `[Harmonies]` `[Ad-libs]` `[Female vocal]` `[Male vocal]` `[Crescendo]` `[Fade out]`

### An example to copy

Style of music:

```
Highlife praise, bright horns, bouncy bass, talking drum, shekere, joyful lead singer, answering choir, 112 BPM
```

Lyrics:

```
[Verse 1]
You woke me up this morning
You put a new song in my mouth

[Chorus]
[Call and response]
Who has done it? Jesus has done it
Who will do more? Jesus will do more
```

### Help inside the box

- **Write lyrics** writes words from a theme you type.
- **Insert tag** adds a tag for you.
- **Surprise** fills the box with an idea.
- **Save current as persona** keeps your style, voice type and exclusions so the next song sounds related. Up to 20, sign-in needed.
- **My voice**: your song, sung with your own voice. See below.

### Sing a song with your own voice

1. On **Create**, find **My voice**. Press **Record Voice** and sing any song alone for about 20 seconds in a quiet place, with no music playing. Or press **Upload Voice**.
2. Read the line under the recording. It says if the recording is good.
3. Tick **This is my own voice, or its owner said yes**. The recording is then kept on this device for your next songs. **X** deletes it.
4. Write your words or your idea, then press **Sing It with My Voice**. Leave both empty and the AI writes a song from what you sang.

First the free singer makes the song, then your voice takes the singer's place on the same tune and band. It adds about half a minute. If the voice step fails, the normal song is still saved: open it and press **Sing this with my voice** to try again. That button works on any finished song with singing, up to 4 minutes.

The other choices: **Take my idea** makes a song from your tune with an AI singer, **Use raw clip** puts your recording itself in the song, **Not this time** makes the song without your voice. Only use your own voice, or a voice whose owner said yes.

## Work on a song you made

- **Share on WhatsApp**: open a song. **Whole song, small file** makes a file that costs less data to send. **30-second Status video** makes a tall video of the chorus with the words lighting up. When it says **Ready**, press it and choose WhatsApp.
- **Just the link** (only for songs you shared to the Community): sends a page such as frostgospel.com/song/... Anybody can open it and play the song, without an account. Make the song private and the page stops working.
- **Play without internet**: keeps the song on this phone. It then plays with no internet and uses no data. Press **On this phone. Remove** to take it off. It stays in your Library.
- **Made with AI**: songs made by the free singer or Lyria carry this note in the Community and on their page. If your voice or song was used without your yes, open the song in the Community and press the report button.
- **Song data** in the side menu: **Auto** plays a smaller version on mobile data and full quality on Wi-Fi. Downloads are always full quality.

Open **Library** and tap a song. Three buttons matter most: **Share**, **Download** and **Open in Multitrack Studio**.

### Chords for the band

Open a song and press **Chords for the band**. FrostGospel listens to the song on your device and writes the chords over the words.

- The minus and plus buttons change the key for your band. The song itself still plays in its own key.
- **1 4 5** shows the chords as numbers.
- Press Play: the big chord at the bottom is the one sounding now, and the next one stands beside it.
- **Send** shares the chords on WhatsApp. The copy button copies them.

It is done by ear, so play through the chords once before the service. One or two can be wrong.

### Choir parts

Open a song with singing and press **Choir parts**. The first time takes about a minute and uses a little of your free singing time. After that the song opens quickly.

1. Choose **Soprano**, **Alto**, **Tenor** or **Bass**. The tonic sol-fa of that part stands under the words (d r m f s l t).
2. **Learn my part** makes your part loud. **I sing it** takes your part out, so you sing it with the others. **All four** is the whole choir. **Band only** has no voices.
3. **Speed** slows it down. **Repeat** plays one part of the song again and again. **Helping tone** plays the notes of your part softly.
4. **Make MP3**, then **Send it**, shares what you hear with your choir on WhatsApp.

FrostGospel writes the parts from the tune and the chords. Your choir master can still change a note.

## Plans

Nobody can pay yet. Pro and Max open after their singing has been tested. These are the planned prices:

| | 1 week | 1 month | 13 months | Sung songs |
|---|---|---|---|---|
| **Pro** | ₦1,500 | ₦4,500 | ₦49,500 | 6 a week or 20 a month |
| **Max** | ₦2,200 | ₦6,500 | ₦71,500 | 8 a week or 30 a month |

The first monthly purchase gets extra days: 7 on Pro, 14 on Max. Extra days add time, not songs. You pay once and it never renews by itself. Guests can keep 3 songs, then sign-in is needed. A free account has room for 50 songs for now, and 20 after paid plans open. Songs already saved stay.

### Lyrics & Style

Read or copy the words, save them as a text file, or press **Show on projector**. The projector fills the screen with up to four lines at a time. Use the arrow keys, the space bar, a church clicker or a tap to move. Press B for a black screen and Esc to close.

### A new cover

Press the small round arrow on the cover picture. AI reads the title and words and draws a new picture that fits them. It is free, with a small daily amount for each internet connection.

### Edit & Tools

The tools in this table make a new version and keep the old song. They work only on songs made with Lyria 4, need Lyria to be on, and use 1 credit.

| Tool | What it does |
|---|---|
| **Change it up** | Tap a new style, singer, language, instrument, mood or speed. Languages: English, Pidgin, Yoruba, Igbo, Hausa, French, Swahili. |
| **Extend** | Adds more at the end, or an intro at the start |
| **Replace section** | Makes one part again. Give the start and end time. |
| **Stems / remix** | Asks for one part (such as the voice or the drums) or a remix |
| **Edit lyrics** | Changes the words |
| **Make a cover** | The same song in another style |
| **Remaster** | A better-sounding version. The slider says how different it may be. |

These work on every song, on your own device, with no credits:

| Tool | What it does |
|---|---|
| **Choir practice** | Speed from 50 to 125%, key up or down 6 steps, repeat one part. **Save for choir** gives you a file to send to singers. |
| **Master this song** | Makes the song loud and clear, with 4 styles and a strength slider. **Download WAV** when done. |
| **Thumb up or down** (song details) | Tell the app if a song is good and why. The next songs learn from it |
| **Another take** (song details) | Sings the same words again with a new tune, saved beside the first one. Uses free singing time like a new song |
| **Lyric video** | Makes a tall video with the cover and the words lighting up as they are sung, for WhatsApp status or TikTok. It is made on your device, usually much faster than the length of the song |
| **Words** (the microphone in the player) | Full-screen words that light up as they are sung. Press a line to jump to it. Press **Fix the timing**, then press once as each line starts, to set the timing yourself |
| **Sample & Mashup** | Cut a part or blend two songs. Making a new song from the result needs Lyria. |


## Church service

Open https://frostgospel.com/service, or press **Church service** in the side menu.

1. Give the service a name.
2. Add parts: **Add a song** (from your Library), **Bible reading** (write Psalm 23:1-6; King James or World English), or **My own words** (notices, a hymn, an offering title).
3. Use the arrows to change the order.
4. Press **Start on the projector**. Press a part to start from it. Tap the screen or use the arrow keys or a clicker for the next slide. **Black screen** hides the words.

**Send the order** sends the list to your choir or media team on WhatsApp. Services are kept on this device only, and work without internet once made. On a song, **Add to church service** puts it in the service at the top of your list.

## Studio

The Studio records and mixes many tracks. Press **Add track** and pick one: voice or mic, keyboard, drum machine, sounds, loops, import audio, or import MIDI.

### Record your voice

1. Use headphones, so the music does not go into the microphone.
2. Press **Settings** (or the T key). In **Microphone**, check your level. In **Timing**, run the test if your voice lands late.
3. In **Metronome**, set a **Count-in before recording** if you want clicks first.
4. Press the round microphone button at the top (or the R key), sing, then press it again to stop.

### Fix and grow a voice

Tap your recording, then use the buttons above it. **Undo** takes any of them back.

- **Clean voice** lowers rumble, sharp "s" sounds and room noise.
- **Tune voice** moves wrong notes to the right ones. **Find my key** guesses the key. **Natural** keeps the feeling; **Robot effect** snaps hard. It works on one voice at a time, not on a choir or a finished song.
- **Harmony** makes a duet, a trio or a small choir from one voice.
- **Split**, **Duplicate**, **Normalize**, **Reverse**, **Fade In** and **Fade Out** edit the clip.

### Other parts of the Studio

- **Keys**: a piano on the screen. **Chord pads** play full chords with one touch. **Record notes**, edit them, and import or export MIDI.
- **Drums**, **Loops** and **Sounds**: a drum machine and 40 ready sounds, including talking drum, log drum and highlife bell.
- **Mixer**: volume, pan, tone, compressor, reverb and delay for each track. **Auto Balance** does a first mix for you.
- **Lyrics**: words that stay open while you record.
- **Tuner**: in **Settings**, for voice, guitar, bass, ukulele and violin.
- **Assistant**: type what you want in plain words, for example "set up a slow worship session in G".

### Finish

- **Save** puts the mix in your Library.
- **Export WAV** downloads it.
- Your recordings stay on this device after a refresh, but they are not in your account. Use **Save** or **Export WAV** before you change phones or clear the browser.

### Keys on a computer

| Key | Action |
|---|---|
| Space | Play or pause |
| R | Record |
| X | Split the clip |
| D | Duplicate |
| 0 | Go to the start |
| M / S | Mute / solo |
| T | Settings and tuner |
| Ctrl+Z / Ctrl+Y | Undo / redo |

## Bring in a song made somewhere else

1. Open **Studio** and press **Add track**.
2. Choose **Import audio** and pick the file.
3. Press **Save**. The song is now in your Library, and all the "on your own device" tools work on it.

Only bring in songs you have the right to use.

## Explore, Community and Workspaces

- **Explore** has five starter songs: Frost Gospel Rise, Midnight Prayer, Cinematic Glory, Neon Altar and Still Waters. **Compose Song** fills in the Create page. **Arrange in Studio** opens the tempo and mood in the Studio.
- **Community** has shared songs, likes, comments, follows and playlists, and a new song challenge every day. **My stats** shows real plays of your own shared songs.
- **Share** on a song makes it public. Press it again to make the song private.
- **Workspaces** are folders for choirs, albums or services.

## When something goes wrong

| What you see | What it means | What to do |
|---|---|---|
| "Today's free singing time is finished" | Hugging Face's free amount for you is used up | Press **Connect Hugging Face for more songs (free)**, wait for the time shown, or press **Make instant music now (no singing)** |
| "The free singer is not answering" | The free engine is busy or closed for a while | Try again in a few minutes, or press **Make instant music now (no singing)** |
| "Lyria ... is not switched on yet" | Google does not give Lyria for free and the owner has not switched billing on | Press **Sing it with Free singer now** |
| "All of today's Lyria songs have been used" | The site's daily limit is reached | Use **Free singer**, or come back tomorrow |
| "The AI is very busy right now" | Too many people at once | Wait a minute and try again |
| No credits left | The 3 for today are used | Wait for midnight UTC, or use the no-credit tools |
| The first page takes about a minute | The free server was asleep | Wait. It is quick after that. |
| The microphone is silent | The browser has no permission | Allow the microphone for the site, then check **Settings** > **Microphone** |
| The song came out with no singing | **Instant** was chosen, or **Instrumental** was on | Choose **Free singer** and turn **Instrumental** off, or sing it yourself in the Studio |

## Contact

FrostGospel is made by Anyi Fortune. Email: anyifortune33@gmail.com

## Teach our AI

You can give FrostGospel a song to help its own music AI learn our gospel sound.

1. Press **Teach our AI** in the side menu, or **Give a song** on the front page. Sign in if it asks.
2. To sing, press **Sing now**, then **Start singing**. Allow the microphone, sing or hum for as long as you like (up to 3 minutes), press **Stop**, listen back, and sing again if you want. To give a song you already have, press **Give a song file** and choose it instead.
3. Check your name. You can open **Add a title, language or words** if you have them, or skip it: a hum, or a song with no written words, is welcome.
4. Read the three statements and tick the one box to agree. Only your own songs or old hymns are accepted, and everyone who sang must agree.
5. Press **Give this song**. A person listens to it before it is used.
6. To remove a song, open **Teach our AI** again and press **Take back**.

**Daily singing.** A recording made with **Sing now** counts for the day when it is at least 30 seconds long and has real singing in it. One song counts per day, and a song you take back stops counting. The top of the page shows your days in a row.

**Rewards.** When the owner has switched rewards on, singing the set number of days in a row earns a small airtime gift for people aged 18 or over. A person at FrostGospel listens to your recordings first. Only after approval does the page ask for your phone number, and the airtime is sent after that. Copied songs, recordings played from a speaker, and many accounts for one person are refused.

## What the AI helper remembers and searches
- It keeps short notes about you between chats (your choir, your language, the sound you like). Say "remember that..." to add one. To read, delete or switch them off: open the helper, open **your chats**, press **What I remember about you**.
- It can search the web and open Bible verses. Just ask, for example "search for the story behind Amazing Grace". Under the answer you see the pages it read, and **What I did** shows its steps.
