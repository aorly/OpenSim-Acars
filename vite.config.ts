import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  optimizeDeps: {
    exclude: ["maplibre-gl"],
  },
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/target/**"] },
    proxy: {
      "/awc-weather": {target:"https://aviationweather.gov",changeOrigin:true,rewrite:path=>path.replace(/^\/awc-weather/,"")},
      "/jgo-live": {
        target: "https://www.jetsgoportugal.pt",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/jgo-live/, ""),
      },
    },
  },
});
