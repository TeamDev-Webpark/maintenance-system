import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import basicSsl from "@vitejs/plugin-basic-ssl";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { pmAlertEmail } from "./server/pmAlertEmail";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: mode === "trial-api" ? {
      "/api": { target: `http://127.0.0.1:${process.env.MAINTENANCE_API_PORT || 8088}`, changeOrigin: true },
    } : undefined,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    mode === "https-local" && basicSsl(),
    (mode === "development" || mode === "https-local") && componentTagger(),
    pmAlertEmail({ ...process.env, ...loadEnv(mode, process.cwd(), "PM_EMAIL_") }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
}));
