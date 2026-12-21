import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
  },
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
        // The Origin header is forwarded as it is, so the CSRF check sees http://localhost:5173.
        // changeOrigin would only change the Host header, and we do not need that.
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
