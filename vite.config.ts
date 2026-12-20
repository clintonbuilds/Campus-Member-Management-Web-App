import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** Stamp dist/sw.js with a fresh build timestamp on every production build so SW updates always trigger. */
function stampServiceWorkerPlugin(): Plugin {
  let outDir = 'dist';
  return {
    name: 'apocasa-stamp-sw',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir || 'dist';
    },
    closeBundle() {
      const swPath = path.resolve(outDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;
      const version = String(Date.now());
      const content = fs.readFileSync(swPath, 'utf8');
      fs.writeFileSync(swPath, content.replace(/__BUILD_VERSION__/g, version), 'utf8');
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), stampServiceWorkerPlugin()],
  server: {
    host: true,
    allowedHosts: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          firebase: ['firebase/app', 'firebase/auth'],
          firestore: ['firebase/firestore'],
          charts: ['recharts'],
          xlsx: ['xlsx'],
          pdf: ['jspdf', 'jspdf-autotable'],
          qr: ['qrcode.react'],
        },
      },
    },
  },
});

