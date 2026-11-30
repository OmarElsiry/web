/**
 * Capacitor Android Packaging Configuration for ZONE ERP.
 *
 * Points the Android APK shell directly at the dedicated Material 3 mobile
 * experience (`/ar/m`) hosted on your production deployment URL.
 */
// eslint-disable-next-line sonarjs/no-clear-text-protocols -- Android emulator loopback URL for local dev
const serverUrl = process.env.CAPACITOR_SERVER_URL || 'http://10.0.2.2:3000/ar/m';

const config = {
  appId: 'com.zone.erp.android',
  appName: 'ZONE ERP',
  webDir: 'public',
  bundledWebRuntime: false,
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith('http://'),
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    backgroundColor: '#F8F9FA',
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#F8F9FA',
    },
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#F8F9FA',
      androidScaleType: 'CENTER_INSIDE',
      showSpinner: false,
    },
  },
};

export default config;
