import api from './api';
import { setCached } from './queryCache';
import { useAuthStore } from '../store/authStore';

let prefetchInFlight = null;

/**
 * Prefetches core feeds, conversations, and profile data in parallel
 * while the startup animation runs so tabs render instantly from cache.
 */
export function prefetchAppData() {
  if (prefetchInFlight) return prefetchInFlight;

  const currentUser = useAuthStore.getState().user;
  const userId = currentUser?._id || currentUser?.id;

  prefetchInFlight = Promise.allSettled([
    api
      .get('/home/recent-listings', {
        timeout: 10000,
        headers: { 'X-Skip-Auth-Redirect': 'true', 'X-Skip-Cold-Start-Retry': 'true' },
      })
      .then((res) => {
        if (Array.isArray(res.data?.listings)) {
          setCached('home:recent-listings', res.data.listings);
        }
      }),
    api
      .get('/home/feed?limit=20', {
        timeout: 10000,
        headers: { 'X-Skip-Auth-Redirect': 'true', 'X-Skip-Cold-Start-Retry': 'true' },
      })
      .then((res) => {
        if (res.data?.items) {
          setCached('explore:all', {
            items: res.data.items,
            nextCursor: res.data.nextCursor || null,
            hasMore: Boolean(res.data.hasMore),
          });
        }
      }),
    api
      .get('/conversations', {
        timeout: 10000,
        headers: { 'X-Skip-Auth-Redirect': 'true', 'X-Skip-Cold-Start-Retry': 'true' },
      })
      .then((res) => {
        if (Array.isArray(res.data?.conversations)) {
          setCached('conversations:list', res.data.conversations);
        }
      }),
    useAuthStore.getState().fetchMe(),
    api
      .get('/profile/activity', {
        timeout: 10000,
        headers: { 'X-Skip-Auth-Redirect': 'true', 'X-Skip-Cold-Start-Retry': 'true' },
      })
      .then((res) => {
        if (Array.isArray(res.data?.activity)) {
          setCached('profile:activity', res.data.activity);
        }
      }),
    userId
      ? api
          .get('/profile/listings', {
            timeout: 10000,
            headers: { 'X-Skip-Auth-Redirect': 'true', 'X-Skip-Cold-Start-Retry': 'true' },
          })
          .then((res) => {
            if (Array.isArray(res.data?.listings)) {
              setCached('profile:listings', res.data.listings);
            }
          })
      : Promise.resolve(),
  ]).finally(() => {
    prefetchInFlight = null;
  });

  return prefetchInFlight;
}
