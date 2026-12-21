import type { VocalGender } from "../types";

export interface Persona {
  id: string;
  name: string;
  description: string;
  stylePrompt: string;
  excludeStyles: string;
  vocalGender: VocalGender;
  createdAt: string;
}

/** What a persona changes in the composer when someone taps it. */
export function personaToComposerPatch(p: Persona): {
  stylePrompt: string;
  excludeStyles: string;
  vocalGender: VocalGender;
  instrumental: boolean;
} {
  const style = [p.stylePrompt, p.description].map((s) => s.trim()).filter(Boolean).join(", ");
  return {
    stylePrompt: style.slice(0, 1000),
    excludeStyles: p.excludeStyles,
    vocalGender: p.vocalGender,
    instrumental: false,
  };
}
