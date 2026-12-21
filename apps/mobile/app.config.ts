import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  // The launcher label; the full name is web.name.
  name: 'Tra cứu Đường sắt',
  slug: 'nguyen-hai',
  scheme: 'vr',
  version: '0.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'automatic',
  platforms: ['android', 'web'],
  android: {
    package: 'vn.datn.vr',
    adaptiveIcon: {
      backgroundColor: '#0B6B50',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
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
