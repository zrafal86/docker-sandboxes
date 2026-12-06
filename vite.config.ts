/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  base: './',
  // Older phones: iOS Safari 14+, Chrome 87+
  build: { target: ['es2020', 'safari14', 'chrome87', 'firefox78'] },
  plugins: [react(), viteSingleFile()],
  test: { globals: true, environment: 'node' },
});
