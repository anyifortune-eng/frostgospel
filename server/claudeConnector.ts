// FrostGospel connector for Claude (address: /mcp, no sign-in, no cost to us: people use their own Claude).
// Claude writes the song and hands it over; the person opens the link and presses one button to make it.
// It never sees or touches anybody's account, songs or credits.
import crypto from "node:crypto";
import fs from "node:fs";
import type { Express, Request, Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { challengeForDay, lagosDayOf } from "./challenge.ts";
import { loadUser, saveUser } from "./store.ts";

const ID_RE = /^[a-z0-9]{12}$/;
const KEEP_DAYS = 30;
/** Every hand-over is one small database write, and the free database has a daily limit. */
const DAY_LIMIT = 1000;
let today = { day: "", count: 0 };

export const songShape = {
  title: z.string().trim().min(1).max(80).describe("Short song title"),
  style: z.string().trim().min(3).max(500).describe("Genre, instruments, singer, speed and mood on one line. Example: Nigerian highlife praise, joyful male lead, answering choir, talking drum, bright guitar, 112 BPM"),
  lyrics: z.string().max(4000).default("").describe("The full original words. Put section tags on their own lines: [Verse 1], [Pre-Chorus], [Chorus], [Bridge], [Outro]. Singing tags such as [Choir] or [Call and response] may follow. Leave empty only for an instrumental"),
  singer: z.enum(["auto", "female", "male", "choir"]).default("auto"),
  instrumental: z.boolean().default(false).describe("True for music with no singing"),
  seconds: z.number().int().min(15).max(240).default(150).describe("Length in seconds, 240 at most"),
  avoid: z.string().max(300).default("").describe("Sounds the person does not want"),
};
export type SharedSong = z.infer<z.ZodObject<typeof songShape>>;

export async function saveSharedSong(song: SharedSong): Promise<string> {
  const day = lagosDayOf();
  if (today.day !== day) today = { day, count: 0 };
  if (today.count >= DAY_LIMIT) throw new Error("FrostGospel has received very many songs today. Please try again tomorrow, or paste the words on frostgospel.com.");
  today.count += 1;
  const id = Array.from(crypto.randomBytes(12), (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
  saveUser(`s_d_${id}`, { ...song, savedAt: Date.now() });
  return id;
}

export async function readSharedSong(id: string): Promise<SharedSong | null> {
  if (!ID_RE.test(id)) return null;
  const d = (await loadUser(`s_d_${id}`)) as (SharedSong & { savedAt?: number }) | null;
  if (!d || Date.now() - (d.savedAt ?? 0) > KEEP_DAYS * 86_400_000) return null;
  return d;
}

function guideSections(): Array<{ name: string; text: string }> {
  const file = ["dist/guide.md", "public/guide.md"].find((f) => fs.existsSync(f));
  if (!file) return [];
  return fs.readFileSync(file, "utf8").split(/\n(?=## )/).slice(1).map((s) => ({ name: s.slice(3, s.indexOf("\n")).trim(), text: s.trim() }));
}

function buildServer(site: string): McpServer {
  const server = new McpServer(
    { name: "FrostGospel", version: "1.0.0", websiteUrl: site, icons: [{ src: `${site}/icons/icon-512.png`, mimeType: "image/png", sizes: ["512x512"] }] },
    {
      instructions:
        "FrostGospel is a free gospel music studio in the browser. When a person wants a gospel song, talk it over briefly if they want, write complete original words and a style line, then call send_song_to_frostgospel and give them the link. The song is sung on the FrostGospel page after they press the button there; it is not made yet when the tool answers. Never copy a real artist's words, tune or voice: describe the sound instead. For questions about the app, use frostgospel_guide.",
    }
  );
  const say = (text: string) => ({ content: [{ type: "text" as const, text }] });

  server.registerTool(
    "send_song_to_frostgospel",
    {
      title: "Send a song to FrostGospel",
      description:
        "Puts a finished song (title, style, words, singer, length) into FrostGospel and returns a private link. The link opens FrostGospel with every box filled in, and the person presses one button to have it sung. Use it after writing or agreeing the words. To change a song, call it again with the whole new version.",
      inputSchema: songShape,
      annotations: { title: "Send a song to FrostGospel", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (song) => {
      if (!song.instrumental && song.lyrics.trim().length < 20) return { ...say("The words are missing. Write the full lyrics first, or set instrumental to true."), isError: true };
      try {
        const link = `${site}/?song=${await saveSharedSong(song)}`;
        return say(
          `Ready: ${link}\n\nTell the person: open this link, then press Create Custom Song. FrostGospel sings it and draws a cover, often in under a minute. If they are new, they sign in first and the song is still there. The link works for ${KEEP_DAYS} days and anyone who has it can see the words.`
        );
      } catch (err) {
        return { ...say(err instanceof Error ? err.message : "The song could not be sent. Please try again."), isError: true };
      }
    }
  );

  server.registerTool(
    "frostgospel_guide",
    {
      title: "Read the FrostGospel guide",
      description: "How to use FrostGospel: exact button names, limits, recording, tuning a voice, building a choir, mastering, and what error messages mean. Call it with no topic to see the sections, then with one section name.",
      inputSchema: { topic: z.string().max(80).optional().describe("A section name, such as Studio") },
      annotations: { title: "Read the FrostGospel guide", readOnlyHint: true, openWorldHint: false },
    },
    async ({ topic }) => {
      const sections = guideSections();
      const want = topic?.trim().toLowerCase();
      const hit = want ? sections.find((s) => s.name.toLowerCase() === want) ?? sections.find((s) => s.name.toLowerCase().includes(want)) ?? sections.find((s) => s.text.toLowerCase().includes(want)) : undefined;
      return say(hit ? hit.text : `Sections: ${sections.map((s) => s.name).join("; ")}\nWhole guide: ${site}/guide.html`);
    }
  );

  server.registerTool(
    "todays_song_challenge",
    {
      title: "Today's song challenge",
      description: "The theme of today's FrostGospel song challenge. Good when a person has no idea what to write about.",
      annotations: { title: "Today's song challenge", readOnlyHint: true, openWorldHint: false },
    },
    async () => say(`Today's FrostGospel challenge: ${JSON.stringify(challengeForDay(lagosDayOf()))}\nSongs are entered on ${site} under Community.`)
  );
  return server;
}

export function registerClaudeConnector(app: Express, site: string): void {
  app.post("/mcp", async (req: Request, res: Response) => {
    // A fresh, memory-free server for each message, so restarts of the free host do no harm.
    const server = buildServer(site);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.warn("Claude connector:", err instanceof Error ? err.message : err);
      if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Something went wrong. Please try again." }, id: null });
    }
  });
  app.all("/mcp", (req: Request, res: Response) => {
    // People who open the address in a browser get a page that explains it.
    if (req.method === "GET" && String(req.headers.accept || "").includes("text/html")) return res.redirect("/guide.html#use-frostgospel-from-claude");
    return res.status(405).set("Allow", "POST").json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null });
  });
  app.get("/api/shared-song/:id", async (req: Request, res: Response) => {
    const song = await readSharedSong(String(req.params.id)).catch(() => null);
    if (!song) return res.status(404).json({ error: "This song link has ended or is not complete. Ask Claude to send the song again." });
    return res.json(song);
  });
}
