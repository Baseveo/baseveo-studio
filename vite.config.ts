import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  // In development, /api/ goes to the Studio of a stack started by baseveo start, whose server
  // adds the service_role key; STUDIO_DEV_API points elsewhere.
  const developmentAPI = loadEnv(mode, '.', 'STUDIO_').STUDIO_DEV_API ?? 'http://127.0.0.1:54402';
  return {
    plugins: [react()],
    build: {
      // Licenses of the bundled packages, which the published image must carry.
      license: { fileName: 'licenses.md' },
      // Fonts stay files: inlined as data: URLs, the image's Content Security Policy
      // (font-src falls back to 'self') would block them.
      assetsInlineLimit: (file: string) => (/\.woff2?$/.test(file) ? false : undefined),
    },
    server: {
      proxy: { '/api': { target: developmentAPI, changeOrigin: true } },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      include: ['src/**/*.test.{ts,tsx}'],
    },
  };
});
