import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Variables d'environnement du build (sans dépendre de @types/node).
declare const process: { env: Record<string, string | undefined> };

/**
 * URL absolue du site pour les balises Open Graph (og:image doit être absolue) :
 * VITE_SITE_URL si elle est définie, sinon le domaine de production fourni par Vercel au build.
 */
const SITE_URL = (
  process.env.VITE_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')
).replace(/\/+$/, '');

export default defineConfig({
  plugins: [
    react(),
    { name: 'site-url', transformIndexHtml: (html: string) => html.replaceAll('__SITE_URL__', SITE_URL) },
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
