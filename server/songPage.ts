// frostgospel.com/song/<id>: a small page for every song shared in the Community, so a link sent on WhatsApp shows the
// song's own picture and name, and anybody can play it without an account. It needs no JavaScript files.
import type { Express, Request, Response } from "express";
import { publicSong, type PublicSong } from "./social.ts";

const SITE = "https://frostgospel.com";
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The cover at the size link previews want. Covers that are not kept online for good use the site's own picture. */
export function previewPicture(cover: string): string {
  const m = /^(https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/)([\w./-]+)$/.exec(cover);
  return m ? `${m[1]}c_fill,w_600,h_600,f_jpg,q_auto/${m[2]}` : `${SITE}/share.jpg`;
}
export function howMade(song: Pick<PublicSong, "model" | "ownVoice">): string {
  if (!/^(ace-step|lyria)/.test(song.model)) return "";
  return song.ownVoice ? "Made with AI, sung in the maker's own voice" : "Made with AI";
}

const STYLE = `*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#0B1636;color:#E6ECFA;font:16px/1.6 "DM Sans",system-ui,sans-serif}
main{max-width:30rem;margin:0 auto;padding:1.5rem 1.25rem 3rem}a{color:#FFD67A}header a{color:#fff;font-weight:700;font-size:1.15rem;text-decoration:none}
img{display:block;width:100%;aspect-ratio:1;object-fit:cover;border-radius:1rem;margin:1.25rem 0;background:#0F1D45}h1{font-size:1.75rem;line-height:1.2;margin:0;color:#fff;overflow-wrap:anywhere}
.by{margin:.35rem 0 1rem;color:#C9D5EC}audio{width:100%}.btn{display:block;margin:1.5rem 0 0;padding:.9rem;border-radius:99px;background:#FFD67A;color:#0B1636;font-weight:700;text-align:center;text-decoration:none}
pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;margin:.5rem 0 0}h2{font-size:1.1rem;margin:2rem 0 0;color:#fff}.note{margin-top:2rem;font-size:.85rem;color:#A9B8DA}a:focus-visible{outline:3px solid #fff;outline-offset:2px}`;

export function songHtml(id: string, song: PublicSong | null): string {
  const url = `${SITE}/song/${id}`;
  const title = song ? `${song.title} by ${song.by}` : "This song is not public";
  const made = song ? howMade(song) : "";
  const picture = song ? previewPicture(song.coverUrl) : "";
  const about = song ? `Listen to ${song.title} on FrostGospel, the gospel music studio.` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0B1636"><title>${esc(title)} | FrostGospel</title><link rel="icon" href="/favicon.ico">${
    song
      ? `<link rel="canonical" href="${url}"><meta name="description" content="${esc(about)}"><meta property="og:site_name" content="FrostGospel"><meta property="og:type" content="music.song"><meta property="og:url" content="${url}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(about)}"><meta property="og:image" content="${esc(picture)}"><meta property="og:audio" content="${SITE}/api/social/audio/${id}"><meta name="twitter:card" content="summary">`
      : `<meta name="robots" content="noindex">`
  }<style>${STYLE}</style></head><body><main><header><a href="/">FrostGospel</a></header>${
    song
      ? `<img src="${esc(picture)}" alt="Cover of ${esc(song.title)}" width="600" height="600"><h1>${esc(song.title)}</h1><p class="by">by ${esc(song.by)}${made ? `<br>${made}` : ""}</p><audio id="a" controls preload="none" src="/api/social/audio/${id}"></audio><a class="btn" href="/">Make your own gospel song, free</a>${
          song.lyrics ? `<h2>Words</h2><pre>${esc(song.lyrics)}</pre>` : ""
        }<p class="note">Is this your song or your voice, used without your yes? Open FrostGospel, go to Community, open the song and press the report button.</p><script>(function(){var a=document.getElementById("a"),t=0,l=0,s=0;a.ontimeupdate=function(){var n=a.currentTime;if(n>l&&n-l<2)t+=n-l;l=n;if(t>10&&!s){s=1;fetch("/api/social/tracks/${id}/play",{method:"POST"})}}})()</script>`
      : `<h1 style="margin-top:3rem">This song is not public</h1><p class="by">Its maker made it private or deleted it.</p><a class="btn" href="/">Open FrostGospel</a>`
  }</main></body></html>`;
}

export function registerSongPages(app: Express): void {
  app.get("/song/:id", async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const song = await publicSong(id).catch(() => null);
    // The id goes into the page, so only a real one is ever printed.
    res
      .status(song ? 200 : 404)
      .set("Cache-Control", "public, max-age=300")
      .type("html")
      .send(songHtml(song ? id : "", song));
  });
}
