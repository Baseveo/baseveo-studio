// Builds the @baseveo/studio package (decision 0032): the project screens as an ES module, for a
// host to mount. Their stylesheet ships as src/styles.css. React and zod are not bundled; the
// image itself is built by vite.config.ts.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist-package',
    emptyOutDir: true,
    copyPublicDir: false,
    lib: {
      entry: 'src/index.ts',
      formats: ['es'],
      fileName: 'index',
    },
    rolldownOptions: {
      external: ['react', 'react-dom', 'react/jsx-runtime', 'zod'],
    },
  },
});
