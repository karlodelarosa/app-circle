import { defineConfig, loadEnv, type ViteDevServer, type PreviewServer } from "vite";
import { handleDevotionals } from "./worker/devotionals";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const supabaseUrl = mode === "e2e" ? "" : env.VITE_SUPABASE_URL || "";
  const supabaseKey = mode === "e2e" ? "" : env.VITE_SUPABASE_PUBLISHABLE_OR_ANON_KEY || "";
  const turnstileSiteKey = mode === "e2e" ? "" : env.VITE_TURNSTILE_SITE_KEY || "";

  // The same server-only endpoint is available in local development and preview.
  const devotionalMiddleware = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use(async (req, res, next) => {
      if (req.url?.split("?")[0] !== "/api/devotionals") return next();
      const response = await handleDevotionals(new Request(new URL(req.url, "http://localhost"), { method: req.method }), {
        SANITY_API_READ_TOKEN: env.SANITY_API_READ_TOKEN,
      });
      res.statusCode = response.status;
      response.headers.forEach((value, key) => res.setHeader(key, value));
      res.end(await response.text());
    });
  };
  return {
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(supabaseUrl),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_OR_ANON_KEY":
        JSON.stringify(supabaseKey),
      "import.meta.env.VITE_TURNSTILE_SITE_KEY": JSON.stringify(turnstileSiteKey),
    },
    plugins: [
      { name: "devotional-api", configureServer: devotionalMiddleware, configurePreviewServer: devotionalMiddleware },
      react(),
      VitePWA({
        registerType: "prompt",
        includeAssets: [
          "assets/devotional-table.webp",
          "assets/welcome-table.webp",
          "assets/gathering-placeholder-1.webp",
          "assets/gathering-placeholder-2.webp",
          "circles-icon-192.png",
          "circles-icon-512.png",
        ],
        manifest: {
          name: "Circles — Cell Group",
          short_name: "Circles",
          description: "Gather, pray, and grow together. Internet connection required for current data.",
          theme_color: "#596047",
          background_color: "#F3EFE5",
          display: "standalone",
          start_url: "/?source=pwa",
          icons: [
            {
              src: "/circles-icon-192.png?v=2",
              sizes: "192x192",
              type: "image/png",
            },
            {
              src: "/circles-icon-512.png?v=2",
              sizes: "512x512",
              type: "image/png",
            },
          ],
        },
        workbox: {
          navigateFallback: "/index.html",
          // Daily navigation must fetch current HTML rather than a precached app shell.
          navigateFallbackDenylist: [/^\/api\//, /^\/devotion\/today(?:[/?]|$)/],
          globPatterns: ["**/*.{js,css,html,svg,png,webp,woff2}"],
        },
      }),
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.endsWith("/src/data/demo.ts")) return "demo-data";
            if (!id.includes("node_modules")) return;
            if (id.includes("@supabase")) return "supabase";
            if (id.includes("react") || id.includes("scheduler")) return "react";
            if (id.includes("qrcode")) return "qrcode";
            if (id.includes("lucide-react")) return "icons";
            return "vendor";
          },
        },
      },
    },
  };
});
