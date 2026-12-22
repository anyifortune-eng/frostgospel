/**
 * Which Firebase project this server belongs to. These settings are public.
 *  - Render sets RENDER=true  -> Fortune's own project (frostgospel.com)
 *  - anywhere else            -> the project AI Studio made (frostgospel.ai.studio)
 * vite.config.ts makes the same choice for the browser, so both always match.
 */
export const firebaseConfigFile = (): string =>
  process.env.RENDER === "true" ? "firebase-own-config.json" : "firebase-applet-config.json";
