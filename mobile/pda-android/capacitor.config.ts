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
  plugins: {
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"]
    },
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 30000,
      backgroundColor: '#f33f50',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      spinnerColor: '#ffffff',
      splashFullScreen: true,
      splashImmersive: true
    }
  },
  android: {
    allowMixedContent: false
  }
};

export default config;
