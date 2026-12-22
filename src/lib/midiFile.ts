/**
 * Reads and writes standard MIDI files (.mid), so keyboard parts can move
 * between FrostGospel and other music apps (FL Studio, BandLab, GarageBand...).
 * Only notes and tempo are used; everything else in a file is skipped safely.
 */
import type { RecordedNote } from "./keyboardSynth.ts";

const PPQ = 480; // ticks per quarter note when writing

function readVarLen(d: Uint8Array, pos: number): [number, number] {
  let value = 0;
  let i = pos;
  for (let n = 0; n < 4; n++) {
    const b = d[i++];
    if (b === undefined) throw new Error("This MIDI file is cut off.");
    value = (value << 7) | (b & 0x7f);
    if (!(b & 0x80)) return [value, i];
  }
  throw new Error("This MIDI file is damaged.");
}

function writeVarLen(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

const str = (d: Uint8Array, p: number) => String.fromCharCode(d[p], d[p + 1], d[p + 2], d[p + 3]);
const u32 = (d: Uint8Array, p: number) => ((d[p] << 24) | (d[p + 1] << 16) | (d[p + 2] << 8) | d[p + 3]) >>> 0;
const u16 = (d: Uint8Array, p: number) => (d[p] << 8) | d[p + 1];

export interface ParsedMidi {
  notes: RecordedNote[];
  bpm: number;
}

/** Parses a .mid file into notes (seconds). Drum channel 10 is skipped. */
export function parseMidi(bytes: Uint8Array): ParsedMidi {
  if (bytes.length < 14 || str(bytes, 0) !== "MThd") throw new Error("This is not a MIDI file.");
  const headerLen = u32(bytes, 4);
  const trackCount = u16(bytes, 10);
  const division = u16(bytes, 12);
  if (division & 0x8000) throw new Error("This MIDI timing format (SMPTE) is not supported.");
  const ppq = division || 480;

  type Ev = { tick: number; kind: "on" | "off" | "tempo"; note?: number; vel?: number; ch?: number; usPerQ?: number };
  const events: Ev[] = [];
  let pos = 8 + headerLen;
  for (let t = 0; t < trackCount && pos + 8 <= bytes.length; t++) {
    if (str(bytes, pos) !== "MTrk") break;
    const len = u32(bytes, pos + 4);
    let p = pos + 8;
    const end = Math.min(bytes.length, p + len);
    let tick = 0;
    let running = 0;
    while (p < end) {
      const [delta, np] = readVarLen(bytes, p);
      p = np;
      tick += delta;
      let status = bytes[p];
      if (status < 0x80) status = running;
      else p++;
      if (status === 0xff) {
        const type = bytes[p++];
        const [mlen, mp] = readVarLen(bytes, p);
        if (type === 0x51 && mlen === 3) events.push({ tick, kind: "tempo", usPerQ: (bytes[mp] << 16) | (bytes[mp + 1] << 8) | bytes[mp + 2] });
        p = mp + mlen;
        continue;
      }
      if (status === 0xf0 || status === 0xf7) {
        const [slen, sp] = readVarLen(bytes, p);
        p = sp + slen;
        continue;
      }
      running = status;
      const cmd = status & 0xf0;
      const ch = status & 0x0f;
      const a = bytes[p];
      const twoBytes = cmd !== 0xc0 && cmd !== 0xd0;
      const b = twoBytes ? bytes[p + 1] : 0;
      p += twoBytes ? 2 : 1;
      if (cmd === 0x90 && b > 0) events.push({ tick, kind: "on", note: a, vel: b, ch });
      else if (cmd === 0x80 || (cmd === 0x90 && b === 0)) events.push({ tick, kind: "off", note: a, ch });
    }
    pos = end;
  }

  // Tempo map: ticks -> seconds.
  const tempos = events.filter((e) => e.kind === "tempo").sort((x, y) => x.tick - y.tick);
  const firstUs = tempos[0]?.usPerQ ?? 500000;
  const toSec = (tick: number) => {
    let sec = 0;
    let lastTick = 0;
    let us = 500000;
    for (const tp of tempos) {
      if (tp.tick > tick) break;
      sec += ((tp.tick - lastTick) / ppq) * (us / 1e6);
      lastTick = tp.tick;
      us = tp.usPerQ!;
    }
    return sec + ((tick - lastTick) / ppq) * (us / 1e6);
  };

  const sorted = events.filter((e) => e.kind !== "tempo").sort((x, y) => x.tick - y.tick || (x.kind === "off" ? -1 : 1));
  const open = new Map<string, { tick: number; vel: number }[]>();
  const notes: RecordedNote[] = [];
  for (const e of sorted) {
    if (e.ch === 9) continue; // General MIDI drums
    const key = `${e.ch}:${e.note}`;
    if (e.kind === "on") {
      const list = open.get(key) || [];
      list.push({ tick: e.tick, vel: e.vel! });
      open.set(key, list);
    } else {
      const list = open.get(key);
      const start = list?.shift();
      if (!start) continue;
      const s = toSec(start.tick);
      notes.push({ midi: e.note!, start: s, duration: Math.max(0.03, toSec(e.tick) - s), velocity: start.vel / 127 });
    }
  }
  notes.sort((x, y) => x.start - y.start || x.midi - y.midi);
  return { notes, bpm: Math.round(60e6 / firstUs) };
}

/** Writes notes as a type-0 MIDI file at the given tempo. */
export function writeMidi(notes: RecordedNote[], bpm: number): Uint8Array {
  const safeBpm = Math.max(20, Math.min(300, bpm || 90));
  const secToTick = (s: number) => Math.round((s * safeBpm * PPQ) / 60);
  type Ev = { tick: number; bytes: number[]; order: number };
  const evs: Ev[] = [];
  for (const n of notes) {
    const midi = Math.max(0, Math.min(127, Math.round(n.midi)));
    const vel = Math.max(1, Math.min(127, Math.round(n.velocity * 127)));
    const on = secToTick(n.start);
    const off = Math.max(on + 1, secToTick(n.start + n.duration));
    evs.push({ tick: on, bytes: [0x90, midi, vel], order: 1 });
    evs.push({ tick: off, bytes: [0x80, midi, 0], order: 0 });
  }
  evs.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const usPerQ = Math.round(60e6 / safeBpm);
  const track: number[] = [0x00, 0xff, 0x51, 0x03, (usPerQ >> 16) & 0xff, (usPerQ >> 8) & 0xff, usPerQ & 0xff];
  let last = 0;
  for (const e of evs) {
    track.push(...writeVarLen(e.tick - last), ...e.bytes);
    last = e.tick;
  }
  track.push(0x00, 0xff, 0x2f, 0x00);
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, (PPQ >> 8) & 0xff, PPQ & 0xff];
  const len = track.length;
  return new Uint8Array([...header, 0x4d, 0x54, 0x72, 0x6b, (len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff, ...track]);
}
