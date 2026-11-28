/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // Tailwind CSS v4 の動作条件（Safari 16.4+ など）に合わせる。対応 OS の下限は U-07。
    target: ['es2022', 'safari16.4', 'chrome111', 'firefox128', 'edge111'],
  },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    environment: 'node',
  },
});
