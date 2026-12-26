import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: { assetsInlineLimit: 100_000_000, cssCodeSplit: false, modulePreload: false,
    // the Worker serves one HTML file, so a lazily loaded chunk would never arrive
    rolldownOptions: { output: { codeSplitting: false } } },
  server: { proxy: { '/api': { target: 'https://karbala-transport.tmoosabhoy6.workers.dev', changeOrigin: true } } },
});
