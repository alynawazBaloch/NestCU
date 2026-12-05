import axios from 'axios';
import Constants from 'expo-constants';
import { Platform, NativeModules } from 'react-native';
import { getToken, saveToken } from './secureStore';
import { useAuthStore } from '../store/authStore';
import { navigationRef, resetTo } from './navigationRef';

// Current host machine IP on local Wi-Fi network (fallback)
const LOCAL_WIFI_IP = '192.168.100.12';
const DEFAULT_RENDER_URL = 'https://nestcu.onrender.com/api';

const isExpoTunnelHost = (host) => Boolean(host && /\.(expo\.app|exp\.direct)$/i.test(host));

const isUsableLanHost = (host) => {
  if (!host || host === 'localhost' || host === '127.0.0.1') return false;
  return !/\.(expo\.app|exp\.direct|ngrok\.io|ngrok-free\.app|trycloudflare\.com|loca\.lt)$/i.test(host);
};

const normalizeApiUrl = (rawUrl) => {
  const trimmed = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
};

// Detect host dynamically: prioritize EXPO_PUBLIC_API_URL, Render in non-dev builds, and Metro/LAN in __DEV__
const getBaseUrl = () => {
  // 1. Prioritize explicit environment variable (required for production/preview release builds)
  if (process.env.EXPO_PUBLIC_API_URL) {
    return normalizeApiUrl(process.env.EXPO_PUBLIC_API_URL);
  }

  // 2. Non-dev builds must always use the configured Render URL (never localhost or a LAN IP)
  if (!__DEV__) {
    const configApiUrl = Constants.expoConfig?.extra?.apiUrl;
    return normalizeApiUrl(configApiUrl || DEFAULT_RENDER_URL);
  }

  // 3. Web local dev
  if (Platform.OS === 'web') {
    return 'http://localhost:5000/api';
  }

  // 4. Dynamic host detection ONLY when running in local development mode (__DEV__)
  try {
    const hostUri = Constants.expoConfig?.hostUri || Constants.manifest2?.extra?.expoGo?.debuggerHost || Constants.manifest?.debuggerHost;
    if (hostUri) {
      const host = hostUri.split(':')[0];
      if (isExpoTunnelHost(host)) {
        return `https://${host}/api`;
      }
      if (isUsableLanHost(host)) {
        return `http://${host}:5000/api`;
      }
    }
  } catch (e) {
    // ignore
  }

  try {
    const scriptURL = NativeModules.SourceCode?.scriptURL;
    if (scriptURL) {
      const host = scriptURL.split('://')[1]?.split(':')[0];
      if (isExpoTunnelHost(host)) {
        return `https://${host}/api`;
      }
      if (isUsableLanHost(host)) {
        return `http://${host}:5000/api`;
      }
    }
  } catch (e) {
    // Fallback if NativeModules is unreadable
  }

  return `http://${LOCAL_WIFI_IP}:5000/api`;
};

const API_URL = getBaseUrl();
const API_ORIGIN = API_URL.replace(/\/api\/?$/, '');

const resolveMediaUrl = (url) => {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.includes('/mock_')) return null;
  if (trimmed.startsWith('http://res.cloudinary.com/')) {
    return trimmed.replace(/^http:\/\//i, 'https://');
  }
  if (trimmed.startsWith('/uploads/')) {
    return `${API_ORIGIN}${trimmed}`;
  }
  if (trimmed.startsWith('uploads/')) {
    return `${API_ORIGIN}/${trimmed}`;
  }
  const uploadsMatch = trimmed.match(/^https?:\/\/[^/]+(\/uploads\/.+)$/i);
  if (uploadsMatch) {
    return `${API_ORIGIN}${uploadsMatch[1]}`;
  }
  return trimmed;
};

const api = axios.create({
  baseURL: API_URL,
  timeout: 25000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to add access token and handle FormData cleanly
api.interceptors.request.use(
  async (config) => {
    const accessToken = await getToken('nestcu_access_token');
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }

    const isFormData =
      (typeof FormData !== 'undefined' && config.data instanceof FormData) ||
      Array.isArray(config.data?._parts);
    if (isFormData) {
      if (typeof config.headers?.delete === 'function') {
        config.headers.delete('Content-Type');
      } else if (config.headers) {
        delete config.headers['Content-Type'];
        delete config.headers['content-type'];
      }
      config.transformRequest = [(data) => data];
      if (!config.timeout || config.timeout < 60000) {
        config.timeout = 60000;
      }
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor to handle auto token refresh
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

const AUTH_ENDPOINTS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh-token',
  '/auth/verify-otp',
  '/auth/verify-reset-otp',
  '/auth/resend-otp',
  '/auth/forgot-password',
  '/auth/reset-password',
];

const handleInvalidSession = async (originalRequest) => {
  const { clearAuth } = useAuthStore.getState();
  await clearAuth();

  const skipRedirect = Boolean(originalRequest?.headers?.['X-Skip-Auth-Redirect']);
  const currentRoute = navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : null;
  if (!skipRedirect && currentRoute !== 'Splash' && currentRoute !== 'Login') {
    resetTo('Login');
  }
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config || {};
    const requestUrl = originalRequest.url || '';
    const isAuthEndpoint = AUTH_ENDPOINTS.some((endpoint) => requestUrl.includes(endpoint));

    // Fast single retry for transient wakeup/network issues on standard requests (never retry multipart uploads blindly)
    const status = error.response?.status;
    const isTransientWakeupError =
      !error.response ||
      error.code === 'ECONNABORTED' ||
      status === 502 ||
      status === 503 ||
      status === 504;
    const isFormDataRequest =
      (typeof FormData !== 'undefined' && originalRequest.data instanceof FormData) ||
      Array.isArray(originalRequest.data?._parts);
    const skipColdStartRetry = Boolean(originalRequest?.headers?.['X-Skip-Cold-Start-Retry']);
    const retryCount = originalRequest._coldStartRetryCount || 0;

    if (isTransientWakeupError && !isFormDataRequest && !skipColdStartRetry && retryCount < 1 && originalRequest.url) {
      originalRequest._coldStartRetryCount = retryCount + 1;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return api(originalRequest);
    }

    if (error.response && error.response.status === 401 && !isAuthEndpoint) {
      const errorCode = error.response.data?.code;

      // Attempt single-flight refresh before ever logging the user out (unless explicitly revoked)
      if (errorCode !== 'TOKEN_REVOKED' && !originalRequest._retry) {
        if (isRefreshing) {
          return new Promise((resolve, reject) => {
            failedQueue.push({ resolve, reject });
          })
            .then((token) => {
              originalRequest.headers.Authorization = `Bearer ${token}`;
              return api(originalRequest);
            })
            .catch((err) => Promise.reject(err));
        }

        originalRequest._retry = true;
        isRefreshing = true;

        try {
          const refreshToken = await getToken('nestcu_refresh_token');
          if (!refreshToken) {
            const noTokenErr = new Error('No refresh token available');
            noTokenErr.isMissingRefreshToken = true;
            throw noTokenErr;
          }

          // Call the refresh endpoint directly from axios to avoid interceptor loop
          const response = await axios.post(
            `${API_URL}/auth/refresh-token`,
            { token: refreshToken },
            { timeout: 60000 }
          );

          const { accessToken, refreshToken: newRefreshToken, user: refreshedUser } = response.data;

          await saveToken('nestcu_access_token', accessToken);
          await saveToken('nestcu_refresh_token', newRefreshToken);
          await useAuthStore.getState().updateTokens(accessToken, newRefreshToken);
          if (refreshedUser) {
            useAuthStore.getState().syncUserSnapshot(refreshedUser);
          }

          api.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
          originalRequest.headers['Authorization'] = `Bearer ${accessToken}`;

          processQueue(null, accessToken);
          isRefreshing = false;

          return api(originalRequest);
        } catch (refreshError) {
          processQueue(refreshError, null);
          isRefreshing = false;

          // Never log out on network errors, timeouts, or 5xx Render cold-starts
          const isAuthRejection =
            refreshError.isMissingRefreshToken ||
            (refreshError.response && (refreshError.response.status === 401 || refreshError.response.status === 403));

          if (isAuthRejection) {
            await handleInvalidSession(originalRequest);
          }

          return Promise.reject(refreshError);
        }
      }

      // Only clear session if already retried or explicitly revoked
      if (errorCode === 'TOKEN_REVOKED' || originalRequest._retry) {
        await handleInvalidSession(originalRequest);
      }
    }

    return Promise.reject(error);
  }
);

const isRequestCanceled = (error) => {
  if (!error) return false;
  if (typeof axios.isCancel === 'function' && axios.isCancel(error)) return true;
  const code = error.code || '';
  const name = error.name || '';
  const msg = String(error.message || '').toLowerCase();
  return (
    code === 'ERR_CANCELED' ||
    name === 'AbortError' ||
    name === 'CanceledError' ||
    msg === 'canceled' ||
    msg.includes('aborted')
  );
};

const retryOnNetworkError = async (fn, { retries = 1, delayMs = 800, signal } = {}) => {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) {
      const abortErr = new Error('canceled');
      abortErr.name = 'AbortError';
      abortErr.code = 'ERR_CANCELED';
      throw abortErr;
    }
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (isRequestCanceled(err)) throw err;
      const status = err?.response?.status;
      const isTransient = !status || status >= 500 || err?.code === 'ECONNABORTED';
      if (!isTransient || attempt >= retries) throw err;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
};

export default api;
export { API_URL, getBaseUrl, resolveMediaUrl, isRequestCanceled, retryOnNetworkError };
