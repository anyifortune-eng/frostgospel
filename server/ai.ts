/**
 * One place for every short AI job (lyrics, prompts, mixing, Studio assistant, helper, FrostSynth score, admin).
 *
 * The two free models RACE. The main one starts first; when it has not answered after a short head start, the second
 * one starts too, and the first good answer wins while the other is stopped. When the main one fails, the second
 * starts at once. The head start keeps the daily free amount from being used twice for every question.
 *
 * gemini-helium thinks at level "high" unless told otherwise and the Google SDK quietly retries up to 4 times with no
 * time limit, so every job here says how much thinking it needs and has a time limit.
 */
import type { GoogleGenAI, Interactions } from "@google/genai";

export const MAIN_MODEL = "gemini-helium";
export const BACKUP_MODEL = "gemini-3.5-flash-lite";
/** After "too many requests", leave the main model alone for this long. */
const REST_MS = 45_000;
const HEAD_START_MS = 2500;

type CreateParams = Interactions.InteractionCreateParams.CreateModelInteractionParamsNonStreaming;
type StreamParams = Interactions.InteractionCreateParams.CreateModelInteractionParamsStreaming;
export interface AiJob extends Omit<CreateParams, "model" | "stream" | "store" | "generation_config"> {
  /** Shown in the server log, for example "lyrics". */
  job: string;
  /** "minimal" for simple jobs, "low" when the words matter or tools are used. */
  thinking: "minimal" | "low";
  /** Time limit for each model. */
  timeoutMs: number;
  /** How long the main model runs alone before the second one joins the race. */
  headStartMs?: number;
}

let restUntil = 0;

function statusOf(err: unknown): number {
  const e = err as { status?: number; statusCode?: number; httpMeta?: { response?: { status?: number } } };
  return e?.status ?? e?.statusCode ?? e?.httpMeta?.response?.status ?? 0;
}

/** A wrong key fails the same way on every model, so a second try only wastes time. */
const wrongKey = (err: unknown) => [401, 403].includes(statusOf(err));

type Try<T> = (model: string, signal: AbortSignal) => Promise<T>;

/** First good answer wins and the others are stopped. */
function race<T>(job: string, models: string[], headStartMs: number, attempt: Try<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const stops: AbortController[] = [];
    let next = 0;
    let running = 0;
    let over = false;
    let timer: NodeJS.Timeout | undefined;
    const start = () => {
      clearTimeout(timer);
      if (over || next >= models.length) return;
      const model = models[next++];
      const stop = new AbortController();
      stops.push(stop);
      running++;
      const began = Date.now();
      if (next < models.length) timer = setTimeout(start, headStartMs);
      attempt(model, stop.signal).then(
        (answer) => {
          if (over) return;
          over = true;
          clearTimeout(timer);
          stops.forEach((s) => s !== stop && s.abort());
          console.log(`[AI] ${job}: ${model} answered in ${Date.now() - began} ms`);
          resolve(answer);
        },
        (err) => {
          running--;
          if (over) return;
          const status = statusOf(err);
          console.warn(`[AI] ${job}: ${model} failed after ${Date.now() - began} ms (${status || (err instanceof Error ? err.name : "error")})`);
          if (status === 429 && model === MAIN_MODEL) restUntil = Date.now() + REST_MS;
          if (!wrongKey(err) && next < models.length) start();
          else if (!running || wrongKey(err)) {
            over = true;
            clearTimeout(timer);
            stops.forEach((s) => s.abort());
            reject(err);
          }
        }
      );
    };
    start();
  });
}

async function run<T>(job: string, headStartMs: number, attempt: Try<T>): Promise<T> {
  const models = Date.now() < restUntil ? [BACKUP_MODEL] : [MAIN_MODEL, BACKUP_MODEL];
  try {
    return await race(job, models, headStartMs, attempt);
  } catch (err) {
    // Google's free models are sometimes all "busy" (503) for a moment. One more round after a short wait often works.
    if (statusOf(err) !== 503) throw err;
    await new Promise((done) => setTimeout(done, 1500));
    return race(job, models, headStartMs, attempt);
  }
}

const settings = (model: string, thinking: AiJob["thinking"]) => ({
  model,
  store: false,
  // The second model is already set to answer quickly.
  ...(model === MAIN_MODEL ? { generation_config: { thinking_level: thinking } } : {}),
});
const limits = (timeoutMs: number, signal: AbortSignal) => ({ signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]), maxRetries: 0 });

export function askAi(ai: GoogleGenAI, { job, thinking, timeoutMs, headStartMs = HEAD_START_MS, ...params }: AiJob) {
  return run(job, headStartMs, (model, signal) =>
    ai.interactions.create({ ...params, ...settings(model, thinking), stream: false } as CreateParams, limits(timeoutMs, signal))
  );
}

/**
 * The same race, but the words are shown while they are being written. The first model to write something wins.
 * `onText` gets everything written so far, or "" when the winner broke off and another model starts again.
 */
export async function streamAi(ai: GoogleGenAI, { job, thinking, timeoutMs, headStartMs = HEAD_START_MS, ...params }: AiJob, onText: (soFar: string) => void): Promise<string> {
  const open: Try<{ first: string; rest: AsyncIterator<Interactions.InteractionSSEEvent> }> = async (model, signal) => {
    const stream = await ai.interactions.create({ ...params, ...settings(model, thinking), stream: true } as StreamParams, limits(timeoutMs, signal));
    const rest = stream[Symbol.asyncIterator]();
    for (;;) {
      const { value, done } = await rest.next();
      if (done) throw new Error("The model wrote nothing.");
      const text = textOf(value);
      if (text) return { first: text, rest };
    }
  };
  for (let turn = 0; ; turn++) {
    const { first, rest } = await run(job, headStartMs, open);
    let soFar = first;
    try {
      onText(soFar);
      for (let next = await rest.next(); !next.done; next = await rest.next()) {
        const text = textOf(next.value);
        if (text) onText((soFar += text));
      }
      return soFar;
    } catch (err) {
      if (turn) throw err;
      onText("");
    }
  }
}

function textOf(event: Interactions.InteractionSSEEvent): string {
  if (event.event_type === "error") throw Object.assign(new Error("The model stopped."), { status: Number((event as { error?: { code?: unknown } }).error?.code) || 0 });
  return event.event_type === "step.delta" && event.delta?.type === "text" ? event.delta.text : "";
}
