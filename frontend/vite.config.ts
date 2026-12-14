import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Locally, run `VITE_API_URL=/api npm run dev` to reach the API the way
  // Caddy does on khanalchess.com: /api on the page's own address, with /api
  // removed.
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        ws: true, // the live socket at /api/ws
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
  test: {
    environment: "jsdom",
  },
});
