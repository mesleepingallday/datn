import type { ExpoConfig } from 'expo/config';

// Google Maps key for the Android map (react-native-maps). Read from the environment, never committed.
// Without it the app still builds and the web map works; only the Android map shows blank tiles.
const googleMapsAndroidKey = process.env.GOOGLE_MAPS_ANDROID_KEY;
if (!googleMapsAndroidKey) {
  console.warn('GOOGLE_MAPS_ANDROID_KEY is not set: the Android map will not load tiles.');
}

const config: ExpoConfig = {
  name: 'Đường sắt Việt Nam',
  slug: 'vr-mobile',
  scheme: 'vr',
  version: '0.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'automatic',
  platforms: ['android', 'web'],
  android: {
    package: 'vn.datn.vr',
    adaptiveIcon: {
      backgroundColor: '#E6F4FE',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
  },
  web: {
    output: 'single',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-dev-client',
    // The demo API is plain http:// on the LAN, which Android blocks by default.
    ['expo-build-properties', { android: { usesCleartextTraffic: true } }],
    ['react-native-maps', { androidGoogleMapsApiKey: googleMapsAndroidKey }],
    [
      'expo-splash-screen',
      {
        backgroundColor: '#208AEF',
        image: './assets/images/splash-icon.png',
        imageWidth: 76,
      },
    ],
  ],
  // After `eas init`, paste the printed block here (and `owner: '<expo-username>'` if the CLI asks):
  // extra: { eas: { projectId: '<id printed by eas init>' } },
  experiments: { typedRoutes: true },
};

export default config;
