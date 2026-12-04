import { defineConfig, mergeConfig, type ConfigEnv, type UserConfig } from "vite";
import baseConfig from "./vite.config";

// ใช้ทดสอบในเครื่องผ่านเบราว์เซอร์ที่ไม่เชื่อใบรับรอง self-signed: รันแบบ http ธรรมดา
// npx vite --config vite.http.config.ts --mode http --port 8090
export default defineConfig((env: ConfigEnv) => {
  const base = typeof baseConfig === "function" ? (baseConfig as (e: ConfigEnv) => UserConfig)(env) : baseConfig;
  return mergeConfig({ ...base, server: { ...base.server, https: undefined } }, { server: { host: "localhost" } });
});
