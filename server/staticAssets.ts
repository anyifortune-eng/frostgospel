/**
 * Serves the built site quickly and without any extra package:
 *  - text files (scripts, styles, pages) are sent compressed (Brotli, else gzip),
 *    about 3 to 4 times smaller, which is the biggest help on a phone connection;
 *  - files in /assets/ have a hash in their name, so browsers may keep them for a year;
 *  - the page itself, the service worker and the manifest are always re-checked,
 *    so a new version reaches people at once.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import express, { type Express, type NextFunction, type Request, type Response } from "express";

const COMPRESSIBLE = new Set([".js", ".css", ".html", ".svg", ".json", ".webmanifest", ".txt", ".xml", ".md", ".map"]);
const MAX_COMPRESS_BYTES = 6 * 1024 * 1024;
const cache = new Map<string, Buffer>();
let cachedBytes = 0;

function cacheControlFor(urlPath: string): string {
  if (urlPath.startsWith("/assets/")) return "public, max-age=31536000, immutable";
  if (urlPath === "/" || urlPath.endsWith(".html") || urlPath === "/sw.js" || urlPath === "/manifest.webmanifest") {
    return "public, max-age=0, must-revalidate";
  }
  return "public, max-age=3600";
}

function pickEncoding(header: string | undefined): "br" | "gzip" | null {
  const h = (header || "").toLowerCase();
  if (/\bbr\b/.test(h)) return "br";
  if (/\bgzip\b/.test(h)) return "gzip";
  return null;
}

function compressed(file: string, stat: fs.Stats, enc: "br" | "gzip"): Buffer {
  const key = `${enc}:${file}:${stat.mtimeMs}:${stat.size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const raw = fs.readFileSync(file);
  const out =
    enc === "br"
      ? zlib.brotliCompressSync(raw, {
          params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length },
        })
      : zlib.gzipSync(raw, { level: 6 });
  if (cachedBytes + out.length > 64 * 1024 * 1024) {
    cache.clear();
    cachedBytes = 0;
  }
  cache.set(key, out);
  cachedBytes += out.length;
  return out;
}

export function builtSiteMiddleware(distDir: string) {
  const root = path.resolve(distDir);
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    let urlPath: string;
    try {
      urlPath = decodeURIComponent(req.path);
    } catch {
      return next();
    }
    if (urlPath.endsWith("/")) urlPath += "index.html";
    const file = path.resolve(root, "." + path.posix.normalize("/" + urlPath));
    if (file !== root && !file.startsWith(root + path.sep)) return next();
    const ext = path.extname(file).toLowerCase();
    if (!COMPRESSIBLE.has(ext)) return next();
    let stat: fs.Stats;
    try {
      stat = fs.statSync(file);
    } catch {
      return next();
    }
    if (!stat.isFile() || stat.size > MAX_COMPRESS_BYTES || res.getHeader("Content-Encoding")) return next();
    const enc = pickEncoding(req.headers["accept-encoding"] as string | undefined);
    res.setHeader("Vary", "Accept-Encoding");
    res.setHeader("Cache-Control", cacheControlFor(urlPath));
    res.type(ext === ".webmanifest" ? "application/manifest+json" : ext);
    res.setHeader("Last-Modified", stat.mtime.toUTCString());
    if (!enc) return res.sendFile(file, { headers: { Vary: "Accept-Encoding" }, cacheControl: false });
    const body = compressed(file, stat, enc);
    res.setHeader("Content-Encoding", enc);
    res.setHeader("Content-Length", String(body.length));
    return res.end(req.method === "HEAD" ? undefined : body);
  };
}

/** Wires the built site into the app. Anything not found here falls through to the normal static folder. */
export function serveBuiltSite(app: Express, distDir: string, srcAssetsDir: string): void {
  app.use("/src/assets", express.static(srcAssetsDir, { maxAge: "7d" }));
  app.use(builtSiteMiddleware(distDir));
  app.use(
    express.static(distDir, {
      setHeaders(res, filePath) {
        const rel = "/" + path.relative(distDir, filePath).split(path.sep).join("/");
        res.setHeader("Cache-Control", cacheControlFor(rel));
      },
    })
  );
  app.get("*", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    res.sendFile(path.join(distDir, "index.html"));
  });
}
