import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";

const ONLINE_API = "https://naoshang.chen1413.com.cn";
const LOCAL_API = "http://localhost:3000";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  // HQ_API_TARGET: online | local（与 React 版保持同一套环境变量）
  const apiTarget =
    (env.HQ_API_TARGET || "online").trim().toLowerCase() === "local"
      ? LOCAL_API
      : ONLINE_API;
  const businessTarget = env.BUSINESS_API_PROXY_TARGET || apiTarget;

  return {
    plugins: [vue()],
    base: "./",
    server: {
      // 与 React 版并行运行，端口错开避免冲突
      port: 5175,
      host: true,
      proxy: {
        "/api/hq": {
          target: apiTarget,
          changeOrigin: true,
        },
        "/agency": {
          target: businessTarget,
          changeOrigin: true,
        },
        "/stores": {
          target: businessTarget,
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: "dist",
      chunkSizeWarningLimit: 1500,
    },
  };
});
