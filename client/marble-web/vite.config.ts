import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [react(), tailwindcss(), tsconfigPaths()],
  optimizeDeps: {
    include: ["sql.js"],
  },
  server: {
    port: 5173,
    // same-origin API/WS in production; in dev Vite proxies to the Go server
    proxy: {
      "/auth": "http://localhost:6280",
      "/account": "http://localhost:6280",
      "/actv": { target: "http://localhost:6280", ws: true },
    },
  },
});
