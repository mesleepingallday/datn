const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');
const path = require('path');

// Expo's default config already handles the pnpm monorepo (watchFolders + symlinks).
const config = getDefaultConfig(__dirname);

module.exports = withNativeWind(config, { input: path.join(__dirname, 'global.css') });
