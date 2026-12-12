import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// `--mode electron` bygger webbappen för Mac-appen (desktop/): relativa sökvägar så att
// den kan laddas som lokala filer, och ingen service worker (file:// stöder den inte,
// och Electron-appen uppdateras genom att byggas om, inte via en cache).
export default defineConfig(({ mode }) => {
  const electron = mode === "electron";
  return {
    base: electron ? "./" : "/",
    server: { host: "::", port: 8081 },
    test: { include: ["src/**/*.test.ts"] },
    plugins: [
      react(),
      VitePWA({
        disable: electron,
        registerType: "autoUpdate",
        includeAssets: ["icons/apple-touch-icon.png", "icons/icon.svg"],
        manifest: {
          name: "Dagräknare",
          short_name: "Dagräknare",
          description: "Följ hur många dagar du klarat en vana",
          lang: "sv",
          theme_color: "#1c7c5d",
          background_color: "#e9eeeb",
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
