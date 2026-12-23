// DVHIDEOUT Service Worker v1.2.17
const PAGES_CACHE = 'd4rkv3nom-pages-v20';
const STATIC_CACHE = 'd4rkv3nom-static-v19';
const MEDIA_CACHE = 'd4rkv3nom-media-v8';

const PRECACHE_URLS = ['/library', '/pwa-192x192.png', '/pwa-192x192.png?v=1.2.3', '/badge-72x72.png'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(PAGES_CACHE).then((cache) => {
      return Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          fetch(url, { credentials: 'same-origin' }).then((res) => {
            if (res && res.ok) {
              return cache.put(url, res);
            }
          }).catch(() => {})
        )
      );
    })
  );
});

self.addEventListener('activate', (event) => {
  const validCaches = new Set([PAGES_CACHE, STATIC_CACHE, MEDIA_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (!validCaches.has(key)) {
              return caches.delete(key);
            }
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

function isFirebaseOrApiRequest(url) {
  const host = url.hostname;
  return (
    host.includes('googleapis.com') ||
    host.includes('firebaseio.com') ||
    host.includes('firebaseapp.com') ||
    host.includes('cloudfunctions.net') ||
    host.includes('api.cloudinary.com') ||
    host.includes('itunes.apple.com') ||
    host.includes('lrclib.net') ||
    host.includes('api.lyrics.ovh') ||
    host.includes('mzstatic.com') ||
    host.includes('soundhelix.com') ||
    url.pathname.startsWith('/api/')
  );
}

async function findAnyReaderShell(cache) {
  const keys = await cache.keys();
  for (const req of keys) {
    try {
      const u = new URL(req.url);
      if (/^\/stories\/[^/]+\/read\/[^/]+$/.test(u.pathname) && !u.searchParams.has('_rsc')) {
        const match = await cache.match(req);
        if (match) return match;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

async function warmRouteInBackground(route) {
  try {
    const pagesCache = await caches.open(PAGES_CACHE);
    const response = await fetch(route, { credentials: 'same-origin' });
    if (!response || !response.ok) return;

    await pagesCache.put(route, response.clone());

    const html = await response.text();
    const assetMatches = html.match(/\/_next\/static\/[^"'\s<>)]+/g) || [];
    const uniqueAssets = Array.from(new Set(assetMatches));
    if (uniqueAssets.length > 0) {
      const staticCache = await caches.open(STATIC_CACHE);
      await Promise.allSettled(
        uniqueAssets.map(async (assetUrl) => {
          const existing = await staticCache.match(assetUrl);
          if (existing) return;
          const assetRes = await fetch(assetUrl, { credentials: 'same-origin' });
          if (assetRes && assetRes.ok) {
            await staticCache.put(assetUrl, assetRes);
          }
        })
      );
    }
  } catch {
    // Best-effort background precaching
  }
}

async function warmMediaInBackground(mediaUrl) {
  if (!mediaUrl) return;
  try {
    const cache = await caches.open(MEDIA_CACHE);
    const existing = await cache.match(mediaUrl);
    if (existing) return;
    const response = await fetch(mediaUrl, { mode: 'no-cors' });
    if (response) {
      await cache.put(mediaUrl, response);
    }
  } catch {
    // Ignore CORS or transient errors
  }
}

async function showSafeNotification(title, options) {
  try {
    await self.registration.showNotification(title, options);
    return;
  } catch {
    // Retry with guaranteed local icon
  }
  try {
    await self.registration.showNotification(title, {
      ...options,
      icon: '/pwa-192x192.png',
      badge: '/badge-72x72.png',
    });
    return;
  } catch {
    // Final minimal fallback without external assets so OS pop-up never gets dropped
  }
  await self.registration.showNotification(title, {
    body: options.body || '',
    tag: options.tag || `dvhideout-push-${Date.now()}`,
    renotify: true,
    data: options.data || { url: '/notifications' },
  });
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;

  if (data.type === 'SHOW_NOTIFICATION' && data.payload) {
    const p = data.payload;
    const opts = {
      body: p.body || '',
      icon: p.icon || '/pwa-192x192.png',
      badge: '/badge-72x72.png',
      tag: p.tag || `dvhideout-alert-${Date.now()}`,
      renotify: true,
      silent: false,
      timestamp: Date.now(),
      vibrate: [160, 60, 160],
      data: { url: p.url || '/notifications' },
    };
    event.waitUntil(showSafeNotification(p.title || 'DVHIDEOUT', opts));
    return;
  }

  if (data.type !== 'PRECACHE_NEXT_CHAPTERS') return;

  const routes = Array.isArray(data.routes) ? data.routes : [];
  const mediaUrls = Array.isArray(data.mediaUrls) ? data.mediaUrls : [];

  if (routes.length === 0 && mediaUrls.length === 0) return;

  event.waitUntil(
    Promise.allSettled([
      ...routes.map((route) => warmRouteInBackground(route)),
      ...mediaUrls.map((url) => warmMediaInBackground(url)),
    ])
  );
});

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

self.addEventListener('push', (event) => {
  let payload = {
    title: 'DVHIDEOUT',
    body: 'You have a new update.',
    icon: '/pwa-192x192.png',
    badge: '/badge-72x72.png',
    url: '/notifications',
    tag: `dvhideout-push-${Date.now()}`,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        ...payload,
        ...(parsed.notification || {}),
        ...(parsed.data || {}),
        ...parsed,
        url: parsed.url || parsed.data?.url || parsed.fcmOptions?.link || '/notifications',
      };
    } catch {
      try {
        payload.body = event.data.text() || payload.body;
      } catch {
        // ignore parse fallback
      }
    }
  }

  const options = {
    body: payload.body,
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/badge-72x72.png',
    tag: payload.tag || `dvhideout-push-${Date.now()}`,
    renotify: true,
    silent: false,
    requireInteraction: false,
    timestamp: Date.now(),
    vibrate: [180, 70, 180],
    data: {
      url: payload.url || '/notifications',
    },
  };

  event.waitUntil(
    Promise.allSettled([
      showSafeNotification(payload.title || 'DVHIDEOUT', options),
      typeof payload.badgeCount === 'number' && self.navigator?.setAppBadge
        ? self.navigator.setAppBadge(payload.badgeCount)
        : Promise.resolve(),
    ])
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        let applicationServerKey = event.oldSubscription?.options?.applicationServerKey || null;
        if (!applicationServerKey) {
          const res = await fetch('/api/push/config', { cache: 'no-store' });
          if (res.ok) {
            const cfg = await res.json();
            if (cfg?.vapidPublicKey && cfg?.vapidKeyPairValid !== false) {
              applicationServerKey = urlBase64ToUint8Array(cfg.vapidPublicKey);
            }
          }
        }
        if (applicationServerKey) {
          const newSub = await self.registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey,
          });
          const windowClients = await clients.matchAll({ type: 'window', includeUncontrolled: true });
          const jsonSub = newSub.toJSON();
          for (const client of windowClients) {
            client.postMessage({ type: 'PUSH_SUBSCRIPTION_ROTATED', subscription: jsonSub });
          }
        }
      } catch {
        // Client app re-syncs subscription on next open
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = event.notification?.data?.url || '/notifications';
  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          await client.focus();
          if ('navigate' in client && client.url !== targetUrl) {
            try {
              await client.navigate(targetUrl);
            } catch {
              // ignore navigation restrictions on some platforms
            }
          }
          return;
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept local or live preview hosts so updates always show immediately
  if (
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    url.hostname.startsWith('ais-dev-') ||
    url.hostname.startsWith('ais-pre-')
  ) {
    return;
  }

  // Never intercept external Firebase/API calls
  if (isFirebaseOrApiRequest(url)) {
    return;
  }

  // Handle cross-origin images (Cloudinary, Picsum, etc.) with CacheFirst
  if (url.origin !== self.location.origin) {
    if (
      request.destination === 'image' ||
      url.hostname.includes('res.cloudinary.com') ||
      url.hostname.includes('picsum.photos') ||
      url.hostname.includes('placehold.co') ||
      url.hostname.includes('fonts.gstatic.com')
    ) {
      event.respondWith(
        caches.open(MEDIA_CACHE).then(async (cache) => {
          const cached = await cache.match(request);
          if (cached) return cached;
          try {
            const response = await fetch(request);
            if (response && (response.ok || response.type === 'opaque')) {
              cache.put(request, response.clone()).catch(() => {});
            }
            return response;
          } catch {
            return cached || Response.error();
          }
        })
      );
    }
    return;
  }

  // Never intercept Next.js dev/HMR/query-versioned runtime scripts (prevents ChunkLoadError in dev)
  if (
    url.pathname.startsWith('/_next/webpack') ||
    url.pathname.includes('hot-update') ||
    url.searchParams.has('v') ||
    url.pathname === '/_next/static/chunks/webpack.js' ||
    url.pathname === '/_next/static/chunks/app-pages-internals.js'
  ) {
    return;
  }

  // Next.js static assets (JS/CSS/fonts/media): NetworkFirst with cache fallback so dev/updated bundles are never stale
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/_next/image') ||
    request.destination === 'script' ||
    request.destination === 'style' ||
    request.destination === 'font'
  ) {
    // Only cache production content-hashed or static font/asset URLs; let browser load unhashed dev chunks directly
    const isHashedProductionAsset = /\.[0-9a-f]{8,}\./i.test(url.pathname) || request.destination === 'font';
    if (!isHashedProductionAsset && url.pathname.startsWith('/_next/static/')) {
      return;
    }

    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        try {
          const response = await fetch(request);
          if (response && response.ok && isHashedProductionAsset) {
            cache.put(request, response.clone()).catch(() => {});
          }
          return response;
        } catch {
          const cached = await cache.match(request);
          return cached || Response.error();
        }
      })
    );
    return;
  }

  // Full page navigations & route warm-ups: NetworkFirst with intelligent offline fallback
  const isPageRoute =
    url.pathname === '/library' ||
    /^\/stories\/[^/]+\/read\/[^/]+$/.test(url.pathname);
  const isRscRequest = url.searchParams.has('_rsc') || request.headers.get('RSC') === '1';

  if (request.mode === 'navigate' || (isPageRoute && !isRscRequest)) {
    event.respondWith(
      caches.open(PAGES_CACHE).then(async (cache) => {
        try {
          const response = await fetch(request);
          if (response && response.ok) {
            cache.put(request, response.clone()).catch(() => {});
          }
          return response;
        } catch {
          // 1. Exact URL match in cache
          const exactMatch = await cache.match(request);
          if (exactMatch) return exactMatch;

          // 2. If navigating to a reader page offline, reuse any cached reader HTML shell
          //    (ChapterReaderClient reads actual storyId/chapterId from window.location.pathname)
          if (/^\/stories\/[^/]+\/read\/[^/]+/.test(url.pathname)) {
            const readerShell = await findAnyReaderShell(cache);
            if (readerShell) return readerShell;
          }

          // 3. Fallback to cached Library page
          const libraryMatch = await cache.match('/library');
          if (libraryMatch) return libraryMatch;

          return Response.error();
        }
      })
    );
    return;
  }

  // Next.js RSC / App Router client transitions
  if (isRscRequest) {
    event.respondWith(
      caches.open(PAGES_CACHE).then(async (cache) => {
        try {
          const response = await fetch(request);
          if (response && response.ok) {
            cache.put(request, response.clone()).catch(() => {});
          }
          return response;
        } catch {
          const cached = await cache.match(request);
          if (cached) return cached;
          // Rejecting forces Next.js router to fall back to window.location navigation,
          // which hits the 'navigate' handler above and loads the cached shell seamlessly.
          return Response.error();
        }
      })
    );
  }
});
