import { resolve } from "node:path";
import { defineConfig } from "vite";

// The script that runs in the Docs page itself ("world": "MAIN"). Like content.js, it must be one classic script.
export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: false,
    lib: {
      entry: resolve(import.meta.dirname, "src/painted.ts"),
      formats: ["iife"],
      name: "BreadcrumbPainted",
      fileName: () => "painted.js",
    },
  },
});
