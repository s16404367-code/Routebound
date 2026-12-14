import { defineConfig } from 'vite';

// Base path is configurable for GitHub Pages project sites.
// In the provided GitHub Actions workflow we set BASE_PATH=/<repo-name>/.
// Locally and on CrazyGames the default '/' is correct.
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  base,
  publicDir: 'public',
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: false,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: false,
    allowedHosts: true,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    assetsInlineLimit: 0, // keep assets as files for clearer size accounting
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    restoreMocks: true,
  },
});
