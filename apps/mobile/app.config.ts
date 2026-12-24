import type { ExpoConfig } from 'expo/config';

// Google Sign-In on iOS needs the reversed iOS client id as a URL scheme; without it Google is hidden on iOS.
const googleIosUrlScheme = process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME;

const config: ExpoConfig = {
  // The launcher label; the full name is web.name.
  name: 'Tra cứu Đường sắt',
  slug: 'nguyen-hai',
  scheme: 'vr',
  version: '0.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'automatic',
  platforms: ['ios', 'android', 'web'],
  ios: {
    bundleIdentifier: 'vn.datn.vr',
    supportsTablet: true,
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      // The demo API is plain http:// on the LAN (ADR-0006).
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
      NSLocalNetworkUsageDescription: 'Ứng dụng kết nối tới máy chủ dữ liệu tàu trong mạng nội bộ khi chạy bản demo.',
    },
  },
  android: {
    package: 'vn.datn.vr',
    adaptiveIcon: {
      backgroundColor: '#0B6B50',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    // The boarding reminder on time with the app closed: Android 13+, then Android 12. Google Play allows
    // USE_EXACT_ALARM only for alarm and calendar apps (ADR-0003); drop it before publishing there.
    permissions: ['android.permission.USE_EXACT_ALARM', 'android.permission.SCHEDULE_EXACT_ALARM'],
  },
  web: {
    output: 'single',
    name: 'Tra cứu thông tin Đường sắt Việt Nam',
    themeColor: '#0B6B50',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-dev-client',
    // The demo API is plain http:// on the LAN, which Android blocks by default.
    ['expo-build-properties', { android: { usesCleartextTraffic: true } }],
    // Native map (MapLibre): raster tiles, no API key.
    '@maplibre/maplibre-react-native',
    // Local notifications for followed runs (channel `train-updates` is created in code).
    'expo-notifications',
    // Needs a native rebuild. Only with the iOS URL scheme set (the plugin refuses an empty one).
    ...(googleIosUrlScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme: googleIosUrlScheme }] as [string, unknown]] : []),
    [
      'expo-splash-screen',
      {
        // bol-soft behind Bol (base pose); black in dark, matching the dark canvas.
        backgroundColor: '#FCE8EE',
        image: './assets/images/splash-icon.png',
        imageWidth: 200,
        dark: { backgroundColor: '#000000' },
      },
    ],
  ],
  owner: 'mesleepingalldays-team',
  // EAS project id (identifier, not a secret).
  extra: { eas: { projectId: 'f2a0bf96-9dc7-4f8a-8c76-9c86d08fb0b9' } },
  experiments: { typedRoutes: true },
};

export default config;
