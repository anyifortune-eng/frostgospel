/**
 * Personas: a saved "voice and style identity" a creator can apply to any new
 * song in one tap (vocal type, singing character, style, things to avoid).
 * Stored privately inside the owner's own studio record, so they follow the
 * account and cost nothing extra on the free Firestore plan.
 */
import crypto from "crypto";
import type { Express, Request, Response } from "express";
import { currentContext, getCachedUser, saveUser } from "./store.ts";

export const PERSONA_LIMIT = 20;
const VOCALS = ["auto", "female", "male", "choir"] as const;

export interface Persona {
  id: string;
  name: string;
  description: string;
  stylePrompt: string;
  excludeStyles: string;
  vocalGender: (typeof VOCALS)[number];
  createdAt: string;
}

function clean(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);
}

function readPersonas(userKey: string): Persona[] {
  const d = getCachedUser(userKey) as { personas?: Persona[] } | null;
  return Array.isArray(d?.personas) ? d!.personas! : [];
}

function writePersonas(userKey: string, personas: Persona[]): void {
  const prev = (getCachedUser(userKey) || {}) as Record<string, unknown>;
  saveUser(userKey, { ...prev, personas });
}

export function registerPersonaRoutes(app: Express): void {
  app.get("/api/personas", (_req: Request, res: Response) => {
    const ctx = currentContext();
    res.json({ personas: ctx.uid ? readPersonas(ctx.userKey) : [], limit: PERSONA_LIMIT });
  });

  app.post("/api/personas", (req: Request, res: Response) => {
    const ctx = currentContext();
    if (!ctx.uid) {
      res.status(401).json({ code: "SIGN_IN_REQUIRED", error: "Please sign in to save personas." });
      return;
    }
    const name = clean(req.body?.name, 40);
    const stylePrompt = clean(req.body?.stylePrompt, 600);
    const description = clean(req.body?.description, 300);
    if (!name) {
      res.status(400).json({ error: "Give your persona a name." });
      return;
    }
    if (!stylePrompt && !description) {
      res.status(400).json({ error: "Add a style or a voice description first." });
      return;
    }
    const list = readPersonas(ctx.userKey);
    if (list.length >= PERSONA_LIMIT) {
      res.status(400).json({ error: `You can keep up to ${PERSONA_LIMIT} personas. Delete one first.` });
      return;
    }
    if (list.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      res.status(409).json({ error: "You already have a persona with that name." });
      return;
    }
    const vocal = VOCALS.includes(req.body?.vocalGender) ? req.body.vocalGender : "auto";
    const persona: Persona = {
      id: `per_${crypto.randomBytes(5).toString("hex")}`,
      name,
      description,
      stylePrompt,
      excludeStyles: clean(req.body?.excludeStyles, 300),
      vocalGender: vocal,
      createdAt: new Date().toISOString(),
    };
    writePersonas(ctx.userKey, [...list, persona]);
    res.status(201).json({ persona });
  });

  app.delete("/api/personas/:id", (req: Request, res: Response) => {
    const ctx = currentContext();
    if (!ctx.uid) {
      res.status(401).json({ code: "SIGN_IN_REQUIRED", error: "Please sign in." });
      return;
    }
    const list = readPersonas(ctx.userKey);
    const next = list.filter((p) => p.id !== String(req.params.id));
    if (next.length === list.length) {
      res.status(404).json({ error: "Persona not found." });
      return;
    }
    writePersonas(ctx.userKey, next);
    res.json({ ok: true });
  });
}
