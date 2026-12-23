const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');
const fs = require('fs');
const path = require('path');

// maplibre-gl 6 loads its worker from a URL, and Metro cannot bundle that file (it has a dynamic import()).
// Serve the prebuilt one from public/ (git-ignored); start and export both load this config.
fs.mkdirSync(path.join(__dirname, 'public'), { recursive: true });
fs.copyFileSync(
  path.join(__dirname, 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs'),
  path.join(__dirname, 'public/maplibre-gl-worker.mjs'),
);

// Expo's default config already handles the pnpm monorepo (watchFolders + symlinks).
const config = getDefaultConfig(__dirname);

// @better-auth/expo optionally imports expo-network (a native module we don't ship). Map it to a
// small JS stand-in so the dev client doesn't show the failed optional import as a crash.
const shims = { 'expo-network': path.join(__dirname, 'src/shims/expo-network.ts') };
const upstreamResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (shims[moduleName]) return { type: 'sourceFile', filePath: shims[moduleName] };
  return upstreamResolve ? upstreamResolve(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform);
};

module.exports = withNativeWind(config, { input: path.join(__dirname, 'global.css') });
