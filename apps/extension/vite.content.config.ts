import { resolve } from "node:path";
import { defineConfig } from "vite";

// Content scripts declared in the manifest can't be ES modules, so this one is a single self-contained file.
export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: false,
    lib: {
      entry: resolve(import.meta.dirname, "src/content.ts"),
      formats: ["iife"],
      name: "BreadcrumbContent",
      fileName: () => "content.js",
    },
  },
});
