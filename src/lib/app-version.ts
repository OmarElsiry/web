export interface AppReleaseManifest {
  appId: string;
  versionCode: number;
  versionName: string;
  minSupportedVersionCode: number;
  apkUrl: string;
  releaseNotes: {
    ar: string;
    en: string;
  };
  releasedAt: string;
}

/**
 * Single source of truth for the latest packaged Android APK release.
 * Keep versionCode and versionName synchronized with mobile/android/app/build.gradle.
 */
export const CURRENT_ANDROID_RELEASE: AppReleaseManifest = {
  appId: 'com.zone.erp.android',
  versionCode: 3,
  versionName: '1.2.0',
  minSupportedVersionCode: 1,
  apkUrl: '/api/download-apk',
  releaseNotes: {
    ar: 'إضافة مساحة بيضاء آمنة أعلى الشاشة لمنع تداخل الساعة والواي فاي مع زر القائمة، وإضافة نظام التحديث التلقائي من داخل التطبيق.',
    en: 'Added a clean white safe top bar to prevent status bar overlap with the menu button, plus built-in in-app auto-updates.',
  },
  releasedAt: '2026-11-30T22:25:00.000Z',
};
