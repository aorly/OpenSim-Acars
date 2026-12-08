import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

const outDir = process.argv[2];
if (!outDir) throw new Error('Provide the tablet output directory');
await build({
  configFile: false,
  plugins: [react()],
  publicDir: false,
  worker: {rollupOptions: {output: {entryFileNames: 'map-worker.js'}}},
  build: {
    outDir: resolve(outDir),
    emptyOutDir: false,
    assetsInlineLimit: 100000,
    cssCodeSplit: false,
    rollupOptions: {
      input: 'src/tablet.tsx',
      output: {inlineDynamicImports:true, entryFileNames:'tablet.js', assetFileNames:'tablet.[ext]'}
    }
  }
});
