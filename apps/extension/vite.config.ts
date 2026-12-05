import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Side panel (React) and background worker. The content script is built separately as a classic script.
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: { port: 5174 },
  // The analysis worker is an ES module, like the panel.
  worker: { format: "es" },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        sidepanel: resolve(import.meta.dirname, "sidepanel.html"),
        report: resolve(import.meta.dirname, "report.html"),
        background: resolve(import.meta.dirname, "src/background.ts"),
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === "background" ? "background.js" : "assets/[name]-[hash].js"),
      },
    },
  },
});
