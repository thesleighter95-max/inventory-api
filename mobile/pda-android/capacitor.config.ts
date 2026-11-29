import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.dsh.mobile',
  appName: 'DSH Mobile',
  webDir: 'www',
  server: {
    // Loads the existing production web app; no duplicate frontend is created.
    url: 'https://pda-mini-mataram.vercel.app',
    cleartext: false,
    allowNavigation: ['pda-mini-mataram.vercel.app']
  },
  android: {
    allowMixedContent: false
  }
};

export default config;
