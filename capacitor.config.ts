import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'org.aposa.fellowship',
  appName: 'APOCASA',
  webDir: 'dist',
  server: {
    url: 'https://self-service-74ee0.web.app',
    androidScheme: 'https',
    cleartext: false,
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'disable',
      style: 'DARK',
    },
  },
};

export default config;

