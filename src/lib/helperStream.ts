import type { HelperAction } from "../../server/assistant";

export interface HelperAnswer {
  reply: string;
  actions: HelperAction[];
  suggestions: string[];
  sources?: Array<{ title: string; url: string }>;
  noted?: { added: string[]; removed: string[] };
  chat: { id: string; title: string };
}
export interface HelperStep {
  id?: string;
  text: string;
  detail?: string;
}

/** Sends a message and reports the steps and the words while the helper is still writing. */
export async function askHelper(body: unknown, on: { step: (s: HelperStep) => void; reply: (text: string) => void }): Promise<HelperAnswer> {
  const sorry = "The helper could not answer. Please try again.";
  const res = await fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok || !res.body || !res.headers.get("content-type")?.includes("event-stream")) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || sorry);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let waiting = "";
  let answer: HelperAnswer | null = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    waiting += value;
    const parts = waiting.split("\n\n");
    waiting = parts.pop() || "";
    for (const part of parts) {
      const name = part.match(/^event: (\w+)/)?.[1];
      const raw = part.match(/^data: (.*)$/m)?.[1];
      if (!name || !raw) continue;
      const data = JSON.parse(raw);
      if (name === "step") on.step(data as HelperStep);
      else if (name === "reply") on.reply((data as { text: string }).text);
      else if (name === "done") answer = data as HelperAnswer;
      else if (name === "error") throw new Error((data as { error?: string }).error || sorry);
    }
  }
  if (!answer) throw new Error("The connection was cut. Please try again.");
  return answer;
}
