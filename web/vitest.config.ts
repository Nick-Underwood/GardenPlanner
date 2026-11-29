import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [sveltekit()],
  resolve: {
    // Prefer the browser (client) Svelte build so component tests can mount().
    conditions: ['browser'],
  },
  test: {
    exclude: ['e2e/**', 'tests/**', 'node_modules/**'],
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: true },
    },
  },
});
