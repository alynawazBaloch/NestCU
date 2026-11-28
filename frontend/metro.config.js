const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');
const http = require('http');

const config = getDefaultConfig(__dirname);

const BACKEND_HOST = '127.0.0.1';
const BACKEND_PORT = Number(process.env.BACKEND_PORT || 5000);
const PROXY_PREFIXES = ['/api', '/uploads', '/socket.io'];

const shouldProxyToBackend = (url = '') =>
  PROXY_PREFIXES.some((prefix) => url === prefix || url.startsWith(`${prefix}/`) || url.startsWith(`${prefix}?`));

const prevEnhanceMiddleware = config.server?.enhanceMiddleware;
config.server = {
  ...config.server,
  enhanceMiddleware: (metroMiddleware, metroServer) => {
    const wrapped = prevEnhanceMiddleware
      ? prevEnhanceMiddleware(metroMiddleware, metroServer)
      : metroMiddleware;

    return (req, res, next) => {
      if (!shouldProxyToBackend(req.url)) {
        return wrapped(req, res, next);
      }

      const origHost = req.headers.host || `localhost:${BACKEND_PORT}`;
      const isTunnelHost = /\.(expo\.app|exp\.direct)$/i.test(origHost.split(':')[0]);
      const proxyReq = http.request(
        {
          hostname: BACKEND_HOST,
          port: BACKEND_PORT,
          path: req.url,
          method: req.method,
          headers: {
            ...req.headers,
            host: origHost,
            'x-forwarded-host': origHost,
            'x-forwarded-proto': req.headers['x-forwarded-proto'] || (isTunnelHost ? 'https' : 'http'),
          },
        },
        (proxyRes) => {
          res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
          proxyRes.pipe(res, { end: true });
        }
      );

      proxyReq.on('error', (err) => {
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Local backend unreachable from Metro proxy', details: err.message }));
        }
      });

      req.pipe(proxyReq, { end: true });
    };
  },
};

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
