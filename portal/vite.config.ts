import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    outDir: "..",
    emptyOutDir: false,
    assetsDir: "assets/portal",
    sourcemap: false,
    rollupOptions: {
      output: {
        entryFileNames: "assets/portal/app-[hash].js",
        chunkFileNames: "assets/portal/chunk-[hash].js",
        assetFileNames: "assets/portal/style-[hash][extname]",
      },
    },
  },
});
