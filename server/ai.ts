/**
 * One place for every short AI job (lyrics, prompts, mixing, Studio assistant, FrostSynth score, admin).
 *
 * Why it exists: gemini-helium thinks at level "high" unless told otherwise, and the Google SDK quietly
 * retries up to 4 times with no time limit. Together that made small jobs very slow.
 * Here every job says how much thinking it needs, has a time limit, and moves to a second free model
 * straight away when the first one is busy.
 */
import type { GoogleGenAI, Interactions } from "@google/genai";

export const MAIN_MODEL = "gemini-helium";
export const BACKUP_MODEL = "gemini-3.5-flash-lite";
/** After "too many requests", leave the main model alone for this long. */
const REST_MS = 45_000;

type CreateParams = Interactions.InteractionCreateParams.CreateModelInteractionParamsNonStreaming;
export interface AiJob extends Omit<CreateParams, "model" | "stream" | "store" | "generation_config"> {
  /** Shown in the server log, for example "lyrics". */
  job: string;
  /** "minimal" for simple jobs, "low" when the words matter or tools are used. */
  thinking: "minimal" | "low";
  /** Time limit for the main model. The backup gets the same. */
  timeoutMs: number;
}

let restUntil = 0;

function statusOf(err: unknown): number {
  const e = err as { status?: number; statusCode?: number; httpMeta?: { response?: { status?: number } } };
  return e?.status ?? e?.statusCode ?? e?.httpMeta?.response?.status ?? 0;
}

/** A wrong key fails the same way on every model, so a second try only wastes time. */
const wrongKey = (status: number) => status === 401 || status === 403;

export async function askAi(ai: GoogleGenAI, { job, thinking, timeoutMs, ...params }: AiJob) {
  const models = Date.now() < restUntil ? [BACKUP_MODEL] : [MAIN_MODEL, BACKUP_MODEL];
  let lastError: unknown;
  // Google's free models are sometimes all "busy" (503) for a moment. One more round after a short wait often works.
  for (const [turn, model] of [...models, ...models].entries()) {
    if (turn === models.length) {
      if (statusOf(lastError) !== 503) break;
      await new Promise((done) => setTimeout(done, 1500));
    }
    const started = Date.now();
    try {
      const answer = await ai.interactions.create(
        {
          ...params,
          model,
          stream: false,
          store: false,
          // The backup model is already set to answer quickly.
          ...(model === MAIN_MODEL ? { generation_config: { thinking_level: thinking } } : {}),
        } as CreateParams,
        { timeout: timeoutMs, maxRetries: 0 }
      );
      console.log(`[AI] ${job}: ${model} answered in ${Date.now() - started} ms`);
      return answer;
    } catch (err) {
      lastError = err;
      const status = statusOf(err);
      console.warn(`[AI] ${job}: ${model} failed after ${Date.now() - started} ms (${status || (err instanceof Error ? err.name : "error")})`);
      if (status === 429 && model === MAIN_MODEL) restUntil = Date.now() + REST_MS;
      if (wrongKey(status)) break;
    }
  }
  throw lastError;
}
