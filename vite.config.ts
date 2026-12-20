import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import vippo from './api/vippo.js'
import bank from './api/bank.js'
import mcp from './api/mcp.js'
import bcv from './api/bcv.js'
const connect = (server: ViteDevServer | PreviewServer) => {
  server.middlewares.use('/api/bank', bank)
  server.middlewares.use('/api/vippo', vippo)
  server.middlewares.use('/api/mcp', mcp)
  server.middlewares.use('/api/bcv', bcv)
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
        id: '/',
        name: 'Pulso · Pagos sin internet',
        short_name: 'Pulso',
        description:
          'Paga y cobra sin internet en Venezuela mediante QR o sonido con firmas verificadas en tu dispositivo.',
        lang: 'es-VE',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        categories: ['finance', 'utilities'],
        theme_color: '#f7f8f5',
        background_color: '#f7f8f5',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
        shortcuts: [
          {
            name: 'Pagar por sonido',
            short_name: 'Sonido',
            description: 'Cobro diferido o vale por tonos sin señal',
            url: '/#/sonido',
            icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Vales sin señal',
            short_name: 'Vales',
            description: 'Saldo prepago firmado entre cliente y comercio',
            url: '/#/vales',
            icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Actividad',
            short_name: 'Actividad',
            description: 'Consulta recibos y pagos por liquidar',
            url: '/#/actividad',
            icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
      },
    }),
  ],
})
