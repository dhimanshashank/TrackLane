import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // The API accepts POST only from http://localhost:5173. On another port every sign-in
    // would fail with 403, so stop instead of picking the next free port.
    strictPort: true,
    proxy: {
      "/api": {
        // 127.0.0.1, not localhost: the API listens on IPv4 only.
        target: "http://127.0.0.1:3000",
        // Production does the same in Caddy, so API routes stay /auth/login, not /api/auth/login.
        // No changeOrigin: the Origin header must stay http://localhost:5173 for the CSRF check.
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
