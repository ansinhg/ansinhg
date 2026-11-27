import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'jp.ahg.chronolog',
  appName: 'A.hg.log',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    useLegacyBridge: true,
  },
  ios: {
    contentInset: 'automatic',
  },
};

export default config;
