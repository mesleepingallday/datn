const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

// Expo's default config already handles the pnpm monorepo (watchFolders + symlinks).
const config = getDefaultConfig(__dirname);

module.exports = withNativeWind(config, { input: './global.css' });
