import { defineConfig } from 'vite';

// base './' keeps every asset path relative, so the same build runs at the site root and on GitHub Pages
// (https://souranyp-stack.github.io/frost-and-fable/).
export default defineConfig({
  base: './',
  server: { port: 5174 },
  build: { chunkSizeWarningLimit: 1200 },
});
