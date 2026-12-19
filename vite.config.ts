import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import vippo from './api/vippo.js'
import bank from './api/bank.js'
const connect = (server: ViteDevServer | PreviewServer) => {
  server.middlewares.use('/api/bank', bank)
  server.middlewares.use('/api/vippo', vippo)
}
export default defineConfig({
  server: { fs: { deny: ['**/.data/**', '**/.env*', '**/.git/**', '**/*.pem', '**/*.crt'] } },
  plugins: [
    react(),
    { name: 'local-bank', configureServer: connect, configurePreviewServer: connect },
    VitePWA({
      injectRegister: 'auto',
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png', 'icon.svg', 'pulso-mic.js'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,webmanifest}'],
        globIgnores: ['presentacion/**'],
        navigateFallbackDenylist: [/^\/api\//, /^\/presentacion(?:\/|$)/],
        clientsClaim: true,
        skipWaiting: true,
      },
      manifest: {
        name: 'Pulso · Pagos sin internet',
        short_name: 'Pulso',
        lang: 'es-VE',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#f7f8f5',
        background_color: '#f7f8f5',
        icons: [192, 512].map((size) => ({
          src: '/icon-' + size + '.png',
          sizes: size + 'x' + size,
          type: 'image/png',
        })),
      },
    }),
  ],
})
