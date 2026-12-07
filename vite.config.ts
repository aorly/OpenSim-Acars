import { defineConfig,type ProxyOptions } from "vite";
import react from "@vitejs/plugin-react";

// Public weather proxies send app-identifying headers, never browser credentials/cookies.
const weatherProxyHeaders:NonNullable<ProxyOptions['configure']>=(proxy)=>proxy.on('proxyReq',(request)=>{
  for(const name of request.getHeaderNames())if(!['host','accept','accept-encoding','connection','user-agent'].includes(String(name).toLowerCase()))request.removeHeader(name);
  request.setHeader('User-Agent','OpenSim-ACARS weather client (+https://github.com/aorly/OpenSim-Acars)');
});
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
      "/faa-weather": {target:"https://tfr.faa.gov",changeOrigin:true,configure:weatherProxyHeaders,rewrite:path=>path.replace(/^\/faa-weather/,"")},
      "/awc-weather": {target:"https://aviationweather.gov",changeOrigin:true,configure:weatherProxyHeaders,rewrite:path=>path.replace(/^\/awc-weather/,"")},
      "/jgo-live": {
        target: "https://www.jetsgoportugal.pt",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/jgo-live/, ""),
      },
    },
  },
});
