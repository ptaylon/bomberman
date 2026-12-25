import { defineConfig } from "vite";

// "npm run build:offline" gera a versão de teste que roda só no navegador (sem servidor).
export default defineConfig(({ mode }) => ({
  base: "./",
  define: { __OFFLINE__: JSON.stringify(mode === "offline") },
  server: { port: 5173 },
  build: { chunkSizeWarningLimit: 2000 },
}));
