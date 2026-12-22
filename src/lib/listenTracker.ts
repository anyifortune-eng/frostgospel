/**
 * Decides when somebody has really listened to a song, so a play is worth counting:
 * 10 seconds of actual sound, or half of a song shorter than 20 seconds.
 * Skipping ahead does not count as listening.
 */
export const LISTEN_SEC = 10;

export class ListenTracker {
  private heard = 0;
  private last = 0;
  private reported = false;

  /** A new song, or the same song again from the start. */
  start(): void {
    this.heard = 0;
    this.last = 0;
    this.reported = false;
  }

  /** Call on every time update. Returns true once, at the moment the play should be counted. */
  update(currentSec: number, durationSec: number): boolean {
    const step = currentSec - this.last;
    this.last = currentSec;
    // Time updates come a few times a second. Anything bigger (or backwards) is a jump, not listening.
    if (step > 0 && step < 1.5) this.heard += step;
    const needed = Number.isFinite(durationSec) && durationSec > 0 ? Math.min(LISTEN_SEC, durationSec / 2) : LISTEN_SEC;
    if (this.reported || this.heard < needed) return false;
    this.reported = true;
    return true;
  }
}
