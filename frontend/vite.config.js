import { fileURLToPath, URL } from "node:url"
import process from "node:process"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { VitePWA } from "vite-plugin-pwa"

export default defineConfig(() => {
  const buildInfo = {
    commit: process.env.RENDER_GIT_COMMIT || process.env.GITHUB_SHA || null,
    builtAt: new Date().toISOString(),
  }

  return {
    define: {
      __APP_BUILD_INFO__: JSON.stringify(buildInfo),
    },
    server: {
      watch: {
        usePolling: true,
        interval: 100,
      },
      hmr: {
        overlay: true,
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'app-build-version',
        apply: 'build',
        generateBundle() {
          // A fresh precache revision lets installed apps detect every deployment,
          // even when the frontend assets themselves did not change.
          this.emitFile({
            type: 'asset',
            fileName: 'app-version.json',
            source: JSON.stringify(buildInfo),
          })
        },
      },
    VitePWA({
      registerType: "prompt",
      devOptions: {
        enabled: false,
      },
      manifest: false,
      workbox: {
        importScripts: ["/push-sw.js"],
        globPatterns: ["**/*.{js,css,html,svg,png,jpg,woff2,json,webmanifest}"],
        clientsClaim: true,
        navigateFallback: "/index.html",
        navigateFallbackAllowlist: [/^\/.*$/],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin &&
              (/\.(?:png|jpg|jpeg|svg|webp|woff2?)$/i.test(url.pathname) ||
                url.pathname.startsWith("/assets/") ||
                url.pathname.startsWith("/icons/")),
            handler: "CacheFirst",
            options: {
              cacheName: "powerwatch-static-assets",
              expiration: { maxEntries: 160, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
          {
            urlPattern: ({ url }) => /^[abc]\.tile\.openstreetmap\.org$/.test(url.hostname),
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "powerwatch-osm-tiles",
              expiration: { maxEntries: 300, maxAgeSeconds: 14 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
    optimizeDeps: {
      include: ["recharts", "react-is"],
    },
  }
})
