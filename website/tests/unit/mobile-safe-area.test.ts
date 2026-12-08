import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANDROID_DEFAULT_STATUS_BAR_PX,
  isAndroidWebViewUserAgent,
  resolveTopSafeAreaPx,
} from '../../src/lib/mobile-safe-area';

test('resolveTopSafeAreaPx adds top spacer inside Android Capacitor / WebView when env inset is 0', () => {
  assert.equal(
    resolveTopSafeAreaPx({
      isNativeCapacitor: true,
      isAndroidUserAgent: true,
      isAndroidWebView: true,
      isStandalonePwa: false,
      nativeInsetsApplied: false,
      cssSafeAreaTopPx: 0,
    }),
    ANDROID_DEFAULT_STATUS_BAR_PX,
  );

  assert.equal(
    resolveTopSafeAreaPx({
      isNativeCapacitor: false,
      isAndroidUserAgent: true,
      isAndroidWebView: true,
      isStandalonePwa: false,
      nativeInsetsApplied: false,
      cssSafeAreaTopPx: 0,
    }),
    ANDROID_DEFAULT_STATUS_BAR_PX,
  );

  assert.equal(
    resolveTopSafeAreaPx({
      isNativeCapacitor: false,
      isAndroidUserAgent: true,
      isAndroidWebView: false,
      isStandalonePwa: true,
      nativeInsetsApplied: false,
      cssSafeAreaTopPx: 0,
    }),
    ANDROID_DEFAULT_STATUS_BAR_PX,
  );
});

test('resolveTopSafeAreaPx avoids double padding when OS env inset or native padding is already applied', () => {
  assert.equal(
    resolveTopSafeAreaPx({
      isNativeCapacitor: true,
      isAndroidUserAgent: true,
      isAndroidWebView: true,
      isStandalonePwa: false,
      nativeInsetsApplied: true,
      cssSafeAreaTopPx: 0,
    }),
    0,
  );

  assert.equal(
    resolveTopSafeAreaPx({
      isNativeCapacitor: true,
      isAndroidUserAgent: true,
      isAndroidWebView: true,
      isStandalonePwa: false,
      nativeInsetsApplied: false,
      cssSafeAreaTopPx: 32,
    }),
    0,
  );
});

test('resolveTopSafeAreaPx returns 0 for regular desktop and standard mobile browser tabs', () => {
  assert.equal(
    resolveTopSafeAreaPx({
      isNativeCapacitor: false,
      isAndroidUserAgent: false,
      isAndroidWebView: false,
      isStandalonePwa: false,
      nativeInsetsApplied: false,
      cssSafeAreaTopPx: 0,
    }),
    0,
  );

  assert.equal(
    resolveTopSafeAreaPx({
      isNativeCapacitor: false,
      isAndroidUserAgent: true,
      isAndroidWebView: false,
      isStandalonePwa: false,
      nativeInsetsApplied: false,
      cssSafeAreaTopPx: 0,
    }),
    0,
  );
});

test('isAndroidWebViewUserAgent identifies Android WebView and ZoneERP native UAs', () => {
  assert.equal(
    isAndroidWebViewUserAgent(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36',
    ),
    true,
  );
  assert.equal(
    isAndroidWebViewUserAgent(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36 ZoneERP-Android',
    ),
    true,
  );
  assert.equal(
    isAndroidWebViewUserAgent(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36',
    ),
    false,
  );
});
