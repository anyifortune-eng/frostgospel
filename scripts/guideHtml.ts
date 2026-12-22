// Turns public/guide.md into the web page /guide.html at build time, so the guide is written in one place only.
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Text inside backticks is copied by people, so it is never turned into a link.
const inline = (s: string) =>
  s
    .split(/`([^`]+)`/)
    .map((part, i) => (i % 2 ? `<code>${esc(part)}</code>` : words(part)))
    .join("");
const words = (s: string): string =>
  s
    .split(/(\[[^\]]+\]\(https:[^)\s]+\))/)
    .map((part) => {
      const link = part.match(/^\[([^\]]+)\]\((https:[^)\s]+)\)$/);
      return link ? `<a href="${esc(link[2])}">${esc(link[1])}</a>` : plain(part);
    })
    .join("");
const plain = (s: string) =>
  esc(s)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/https:\/\/[a-z.]+[a-z]/g, (u) => `<a href="${u}/">${u.slice(8)}</a>`)
    .replace(/[\w.]+@[\w.]+\w/g, (m) => `<a href="mailto:${m}">${m}</a>`);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function guideHtml(md: string): string {
  const out: string[] = [];
  const nav: string[] = [];
  const lines = md.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const block = (test: RegExp) => {
      const got: string[] = [];
      while (i < lines.length && test.test(lines[i])) got.push(lines[i++]);
      i--;
      return got;
    };
    if (line.startsWith("```")) {
      const code: string[] = [];
      while (!lines[++i].startsWith("```")) code.push(lines[i]);
      out.push(`<pre tabindex="0">${esc(code.join("\n"))}</pre>`);
    } else if (/^#{1,3} /.test(line)) {
      const level = line.indexOf(" ");
      const text = line.slice(level + 1);
      if (level === 2) nav.push(`<a href="#${slug(text)}">${esc(text)}</a>`);
      out.push(`<h${level} id="${slug(text)}">${inline(text)}</h${level}>`);
    } else if (line.startsWith("|")) {
      const rows = block(/^\|/).map((r) => r.slice(1, -1).split("|").map((c) => inline(c.trim())));
      const head = rows[0].map((c) => `<th scope="col">${c}</th>`).join("");
      const body = rows.slice(2).map((r) => `<tr>${r.map((c, n) => `<td data-h="${rows[0][n]}">${c}</td>`).join("")}</tr>`).join("");
      out.push(`<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`);
    } else if (/^- /.test(line)) {
      out.push(`<ul>${block(/^- /).map((l) => `<li>${inline(l.slice(2))}</li>`).join("")}</ul>`);
    } else if (/^\d+\. /.test(line)) {
      out.push(`<ol>${block(/^\d+\. /).map((l) => `<li>${inline(l.replace(/^\d+\. /, ""))}</li>`).join("")}</ol>`);
    } else if (line.trim()) {
      out.push(`<p>${inline(line)}</p>`);
    }
  }
  const [title, ...rest] = out;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>FrostGospel guide: how to make, record and share gospel songs</title>
<meta name="description" content="How to use FrostGospel: what to type in each box, how to record and tune your voice, build a choir, and fix common problems.">
<link rel="canonical" href="https://frostgospel.ai.studio/guide.html"><link rel="icon" type="image/png" sizes="96x96" href="/icons/favicon-96.png">
<link rel="alternate" type="text/markdown" href="/guide.md">
<style>
@font-face{font-family:Caprasimo;src:url(/fonts/caprasimo.woff2) format("woff2");font-display:swap}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:1rem}
body{margin:0;background:#0B1636;color:#E6ECFA;font:17px/1.6 "DM Sans",system-ui,sans-serif}
.wrap{max-width:46rem;margin:0 auto;padding:1.5rem 1.25rem 5rem}
a{color:#FFD27A;text-underline-offset:3px}a:focus-visible,pre:focus-visible{outline:3px solid #FFD27A;outline-offset:3px}
h1,h2{font-family:Caprasimo,Georgia,serif;font-weight:400;line-height:1.15;color:#fff}
h1{font-size:clamp(2.4rem,9vw,3.6rem);margin:2.5rem 0 1rem}h2{font-size:1.9rem;margin:3.5rem 0 .8rem}h3{font-size:1.15rem;color:#fff;margin:2rem 0 .5rem}
nav{display:flex;flex-wrap:wrap;gap:.4rem 1.2rem;margin:1.5rem 0 0;padding:1rem 0;border-block:1px solid #33467F}
strong{color:#fff}li{margin:.35rem 0}code,pre{font-family:ui-monospace,Menlo,monospace;font-size:.88em}
code{background:#1A2A5C;padding:.1em .35em;border-radius:4px}pre{background:#071026;padding:1rem;white-space:pre-wrap;border-radius:6px}
table{border-collapse:collapse;width:100%;margin:1rem 0}th,td{text-align:left;vertical-align:top;padding:.6rem .8rem .6rem 0;border-bottom:1px solid #33467F}th{color:#B9C7E4;font-weight:600}
@media(max-width:600px){thead{display:none}tr{display:block;padding:.7rem 0;border-bottom:1px solid #33467F}td{display:block;border:0;padding:.15rem 0}td+td::before{content:attr(data-h) ": ";color:#B9C7E4}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
</style></head><body><div class="wrap"><a href="/">Open FrostGospel</a>
${title}
<nav aria-label="In this guide">${nav.join("")}</nav>
<main>${rest.join("\n")}</main></div></body></html>`;
}
