import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the API runs in `wrangler dev` (port 8787); Vite proxies to it.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": "http://127.0.0.1:8787",
      "/media": "http://127.0.0.1:8787",
    },
  },
});
