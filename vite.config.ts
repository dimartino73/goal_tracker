import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync("./package.json", "utf8"));
const sha = (process.env.WORKERS_CI_COMMIT_SHA ?? process.env.CF_PAGES_COMMIT_SHA
  ?? (() => { try { return execSync("git rev-parse HEAD").toString(); } catch { return ""; } })()).slice(0, 7);

// `--mode electron` bygger webbappen för Mac-appen (desktop/): relativa sökvägar så att
// den kan laddas som lokala filer, och ingen service worker (file:// stöder den inte,
// och Electron-appen uppdateras genom att byggas om, inte via en cache).
export default defineConfig(({ mode }) => {
  const electron = mode === "electron";
  return {
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      __APP_BUILD__: JSON.stringify(`${sha || "lokal"} · ${new Date().toISOString().slice(0, 10)}`),
    },
    base: electron ? "./" : "/",
    server: { host: "::", port: 8081 },
    test: { include: ["src/**/*.test.ts"] },
    plugins: [
      react(),
      VitePWA({
        disable: electron,
        registerType: "autoUpdate",
        workbox: { globPatterns: ["**/*.{js,css,html,ico,png,svg,webmanifest,mp3}"], cleanupOutdatedCaches: true },
        includeAssets: ["icons/apple-touch-icon.png", "icons/icon.svg"],
        manifest: {
          name: "Dagräknare",
          short_name: "Dagräknare",
          description: "Följ hur många dagar du klarat en vana",
          lang: "sv",
          theme_color: "#f2f2f7",
          background_color: "#f2f2f7",
          display: "standalone",
          orientation: "portrait",
          scope: "/",
          start_url: "/",
          icons: [
            { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
            { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
            { src: "icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
      }),
    ],
  };
});
