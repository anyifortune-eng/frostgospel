/**
 * Permanent media storage on Cloudinary's free plan (no card needed).
 *
 * Free hosts (Render free, AI Studio / Cloud Run) wipe the server's disk when
 * they restart, so songs and covers saved only to ./data disappear. When the
 * three CLOUDINARY_* variables are set, every new song and cover is uploaded
 * to Cloudinary right after it is made, and the app plays it from there.
 *
 * Uploads are signed on the server, so the API secret never reaches the browser
 * and strangers cannot upload to your account.
 */
import crypto from "crypto";

const CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME?.trim() || "";
const API_KEY = process.env.CLOUDINARY_API_KEY?.trim() || "";
const API_SECRET = process.env.CLOUDINARY_API_SECRET?.trim() || "";

export function isMediaHostConfigured(): boolean {
  return Boolean(CLOUD_NAME && API_KEY && API_SECRET);
}

function sign(params: Record<string, string>): string {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return crypto.createHash("sha1").update(toSign + API_SECRET).digest("hex");
}

export interface HostedMedia {
  url: string;
  publicId: string;
  resourceType: "image" | "video";
}

export async function uploadMedia(params: {
  buffer: Buffer;
  mime: string;
  folder: string;
  publicId: string;
}): Promise<HostedMedia> {
  if (!isMediaHostConfigured()) throw new Error("Cloudinary is not configured.");
  // Cloudinary keeps audio under the "video" resource type.
  const resourceType: "image" | "video" = params.mime.startsWith("image/") ? "image" : "video";
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signed: Record<string, string> = {
    folder: params.folder.replace(/[^a-zA-Z0-9/_-]/g, "_").slice(0, 120),
    public_id: params.publicId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120),
    timestamp,
  };
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(params.buffer)], { type: params.mime }), params.publicId);
  for (const [k, v] of Object.entries(signed)) form.append(k, v);
  form.append("api_key", API_KEY);
  form.append("signature", sign(signed));

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUD_NAME)}/${resourceType}/upload`,
    { method: "POST", body: form, signal: AbortSignal.timeout(180_000) }
  );
  const body = (await res.json().catch(() => ({}))) as {
    secure_url?: string;
    public_id?: string;
    error?: { message?: string };
  };
  if (!res.ok || !body.secure_url || !body.public_id) {
    throw new Error(body.error?.message || `Cloudinary upload failed (${res.status})`);
  }
  return { url: body.secure_url, publicId: body.public_id, resourceType };
}

export async function deleteMedia(publicId: string, resourceType: "image" | "video"): Promise<void> {
  if (!isMediaHostConfigured() || !publicId) return;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signed = { public_id: publicId, timestamp };
  const form = new FormData();
  for (const [k, v] of Object.entries(signed)) form.append(k, v);
  form.append("api_key", API_KEY);
  form.append("signature", sign(signed));
  try {
    await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUD_NAME)}/${resourceType}/destroy`,
      { method: "POST", body: form, signal: AbortSignal.timeout(30_000) }
    );
  } catch {
    // Best effort: a leftover file only uses a little free storage.
  }
}

/** Cloudinary link that makes the browser download the file instead of playing it. */
export function downloadUrl(url: string): string {
  return url.replace(/\/(image|video)\/upload\//, (_m, kind) => `/${kind}/upload/fl_attachment/`);
}

export function isHostedUrl(url: string | undefined | null): boolean {
  return Boolean(url && /^https:\/\/res\.cloudinary\.com\//.test(url));
}
