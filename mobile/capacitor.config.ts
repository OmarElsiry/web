/**
 * Capacitor Android Packaging Configuration for ZONE ERP.
 *
 * Points the Android APK shell directly at the live production ZONE ERP
 * deployment over HTTPS, with a bundled offline fallback screen.
 */
const serverUrl = process.env.CAPACITOR_SERVER_URL || 'https://web-mobile-sepia-tau.vercel.app/ar/m';

const config = {
  appId: 'com.zone.erp.mobile',
  appName: 'ZONE ERP Mobile',
  webDir: 'public',
  bundledWebRuntime: false,
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith('http://'),
    androidScheme: 'https',
    errorPath: 'offline.html',
    allowNavigation: [
      'stash-re.vercel.app',
      '*.vercel.app',
      '*.supabase.co',
    ],
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    backgroundColor: '#F8F9FA',
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'disable',
      style: 'LIGHT',
      hidden: false,
    },
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#FFFFFF',
    },
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#FFFFFF',
      androidScaleType: 'CENTER_INSIDE',
      showSpinner: false,
    },
  },
};

export default config;
