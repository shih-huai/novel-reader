/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // 相對路徑：放在 GitHub Pages 的任何 repo 名稱底下都能用
  base: './',
  // 簡繁字典本來就有約 1MB，而且只在需要時才載入
  build: { chunkSizeWarningLimit: 1200 },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: '小說閱讀器',
        short_name: '閱讀器',
        lang: 'zh-Hant',
        display: 'standalone',
        start_url: './',
        scope: './',
        background_color: '#f7f3ea',
        theme_color: '#f7f3ea',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png}'],
        // 簡繁轉換字典約 1MB，也要預先快取，離線才能用
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  test: {
    environment: 'node',
  },
});
