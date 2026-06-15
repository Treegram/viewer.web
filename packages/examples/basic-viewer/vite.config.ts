import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@treegram/viewer-core": path.resolve(__dirname, "../../viewer-core/src"),
      "@treegram/loaders-ifc": path.resolve(__dirname, "../../loaders/ifc-loader/src"),
      "@treegram/loaders-3drtgm": path.resolve(__dirname, "../../loaders/3drtgm-loader/src"),
      "@treegram/loaders-3dtgm": path.resolve(__dirname, "../../loaders/3dtgm-loader/src"),
      "@treegram/loaders-fragment": path.resolve(__dirname, "../../loaders/fragment-loader/src"),
      "@treegram/loaders-pdf": path.resolve(__dirname, "../../loaders/pdf-loader/src"),
      "@treegram/tools-draw-polygon": path.resolve(__dirname, "../../tools/draw-polygon/src"),
    },
  },
  server: {
    port: 5174
  },
  build: {
    outDir: "dist",
    sourcemap: true,
  },
});