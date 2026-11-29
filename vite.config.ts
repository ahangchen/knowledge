import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages 发布在 https://ahangchen.github.io/knowledge/ 子路径下，构建时带 GITHUB_PAGES=1
const base = process.env.GITHUB_PAGES ? '/knowledge/' : '/';

export default defineConfig({
  base,
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1500,
  },
});
