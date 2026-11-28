const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Enable package exports for modern node modules resolving
config.resolver.unstable_enablePackageExports = true;

const WEB_SHIMS = {
  'react-native-maps': path.resolve(__dirname, 'src/web/MapViewStub.jsx'),
  'react-native-webview': path.resolve(__dirname, 'src/web/WebViewStub.jsx'),
  'lottie-react-native': path.resolve(__dirname, 'src/web/LottieStub.jsx'),
};

const HAS_GOOGLE_MAPS_KEY = Boolean(
  process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY
);

const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && WEB_SHIMS[moduleName]) {
    return {
      filePath: WEB_SHIMS[moduleName],
      type: 'sourceFile',
    };
  }
  if (
    moduleName === 'react-native-maps' &&
    platform === 'android' &&
    !HAS_GOOGLE_MAPS_KEY
  ) {
    return {
      filePath: WEB_SHIMS['react-native-maps'],
      type: 'sourceFile',
    };
  }
  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
