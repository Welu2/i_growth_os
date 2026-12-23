import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig({
  build: {
    rolldownOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), notFound: fileURLToPath(new URL('./404.html', import.meta.url)) } },
    // Older WebKit retains failed modulepreloads even across reloads (bug 270357).
    // Keep initial HTML preloads; load lazy-page JS through native imports instead.
    // Vite still loads the associated CSS, and the PWA still precaches app assets.
    modulePreload: { resolveDependencies: (_url, dependencies, { hostType }) => hostType === 'js' ? [] : dependencies },
  },
  plugins: [tailwindcss(), react(), VitePWA({
    // Lifecycle starts before onboarding; activation remains controlled by appUpdate.
    injectRegister: false, registerType: 'prompt', includeAssets: ['favicon.svg', 'pwa-192x192.png', 'pwa-512x512.png'],
    manifest: { id: '/', name: 'Growth OS', short_name: 'Growth', description: 'A little progress, together.', theme_color: '#191813', background_color: '#191813', display: 'standalone', start_url: '/', scope: '/', icons: [
      { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
    ] },
    workbox: { globPatterns: ['**/*.{js,css,html,png,svg,woff2}'], navigateFallback: '/index.html', navigateFallbackDenylist: [/^\/api\//], cleanupOutdatedCaches: true, maximumFileSizeToCacheInBytes: 3_000_000 }
  })]
});
