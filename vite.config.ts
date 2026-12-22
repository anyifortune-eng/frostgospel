import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {guideHtml} from './scripts/guideHtml.ts';

// Render sets RENDER=true. There the site is frostgospel.com with Fortune's own Firebase project.
const OWN_HOST = process.env.RENDER === 'true';
const STUDIO_URL = 'https://frostgospel.ai.studio';
const OWN_URL = 'https://frostgospel.com';

export default defineConfig(() => {
  return {
    define: {__OWN_HOST__: JSON.stringify(OWN_HOST)},
    plugins: [
      // Search engines and shared links must see the address of the host being built.
      {
        name: 'own-site-address',
        transformIndexHtml: (html: string) => (OWN_HOST ? html.replaceAll(STUDIO_URL, OWN_URL) : html),
        closeBundle(error?: Error): void {
          if (error) return;
          const guide = path.resolve(import.meta.dirname, 'dist', 'guide.md');
          if (fs.existsSync(guide)) {
            fs.writeFileSync(guide.replace(/md$/, 'html'), guideHtml(fs.readFileSync(guide, 'utf-8')));
          }
          if (!OWN_HOST) return;
          for (const name of ['robots.txt', 'sitemap.xml', 'llms.txt', 'guide.md', 'guide.html', 'privacy.html', 'terms.html']) {
            const file = path.resolve(import.meta.dirname, 'dist', name);
            if (fs.existsSync(file)) {
              fs.writeFileSync(file, fs.readFileSync(file, 'utf-8').replaceAll(STUDIO_URL.slice(8), OWN_URL.slice(8)));
            }
          }
        },
      },
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
