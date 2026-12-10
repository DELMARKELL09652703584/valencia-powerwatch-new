import { fileURLToPath, URL } from "node:url"
import process from "node:process"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { VitePWA } from "vite-plugin-pwa"

export default defineConfig({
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
          source: JSON.stringify({
            commit: process.env.RENDER_GIT_COMMIT || process.env.GITHUB_SHA || null,
            builtAt: new Date().toISOString(),
          }),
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
        globPatterns: ["**/*.{js,css,html,svg,png,jpg,json,webmanifest}"],
        navigateFallback: "/index.html",
        navigateFallbackAllowlist: [/^\/.*$/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  optimizeDeps: {
    include: ["recharts", "react-is"],
  },
})
