// This service worker is required for Firebase Cloud Messaging.
// It must be placed in the public directory.

// Since service workers run in a different context, we can't use process.env.
// The Firebase config is passed as URL search parameters when this worker is registered.
const params = new URL(self.location).searchParams;
const firebaseConfig = {
    apiKey: params.get("apiKey"),
    authDomain: params.get("authDomain"),
    projectId: params.get("projectId"),
    storageBucket: params.get("storageBucket"),
    messagingSenderId: params.get("messagingSenderId"),
    appId: params.get("appId"),
    measurementId: params.get("measurementId"),
};


// Only initialize if the config is not empty
if (firebaseConfig.apiKey) {
  // We need to import the scripts manually in the service worker context
  // Using the modular SDK with importScripts
  importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
  importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");

  // Initialize Firebase
  firebase.initializeApp(firebaseConfig);
  
  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    const notificationTitle = payload.notification?.title || payload.data?.title || 'DVHIDEOUT';
    const notificationOptions = {
      body: payload.notification?.body || payload.data?.body || 'You have a new update.',
      icon: payload.notification?.icon || payload.data?.icon || '/pwa-192x192.png',
      badge: '/badge-72x72.png',
      tag: payload.data?.tag || 'dvhideout-fcm',
      renotify: true,
      vibrate: [120, 60, 120],
      data: {
        url: payload.data?.url || payload.fcmOptions?.link || '/notifications',
      },
    };

    self.registration.showNotification(notificationTitle, notificationOptions);
  });

  self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const rawUrl = event.notification.data?.url || '/notifications';
    const targetUrl = new URL(rawUrl, self.location.origin).href;
    event.waitUntil(
      clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            await client.focus();
            if ('navigate' in client && client.url !== targetUrl) {
              try {
                await client.navigate(targetUrl);
              } catch {}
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

} else {
    console.log("Firebase config not found in service worker. Push notifications will not work in the background.");
}
