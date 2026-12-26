// Household Coordination Service Worker
// Handles background push notifications and interactive notification action clicks

self.addEventListener('install', () => {
  // Activate worker immediately
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Become active on open clients
  event.waitUntil(self.clients.claim());
});

async function openOrFocusClient(targetUrl) {
  const windowClients = await self.clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  });
  for (const client of windowClients) {
    if ('focus' in client) {
      if ('navigate' in client && targetUrl !== '/') {
        try {
          await client.navigate(targetUrl);
        } catch (err) {
          console.error('Failed to navigate client:', err);
        }
      }
      return client.focus();
    }
  }
  if (self.clients.openWindow) {
    return self.clients.openWindow(targetUrl);
  }
}

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = {
        title: 'Household Update',
        body: event.data.text(),
      };
    }
  }

  const data = payload.data || { url: '/' };
  const applianceId = data.appliance_id || data.applianceId;
  const title = payload.title || 'Household Update';
  const options = {
    body: payload.body || 'New activity in your household.',
    icon: payload.icon || '/icon-192.png',
    badge: payload.badge || '/icon-192.png',
    tag: payload.tag || 'household-notification',
    data,
    renotify: true,
    actions:
      payload.actions ||
      (applianceId
        ? [
            { action: 'empty', title: 'Mark Emptied' },
            { action: 'open', title: 'Open App' },
          ]
        : []),
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = event.notification.data || {};
  const applianceId = data.appliance_id || data.applianceId;
  const toState = data.to_state || 'empty';
  const targetUrl = data.url || '/';

  // Handle direct appliance action from notification
  if ((event.action === 'empty' || event.action === 'empty_appliance') && applianceId) {
    const deepLinkUrl = `/?action=empty&applianceId=${encodeURIComponent(applianceId)}`;
    const authHeader = data.authHeader || null;

    if (authHeader) {
      event.waitUntil(
        fetch(`/api/v1/appliances/${encodeURIComponent(applianceId)}/state`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
          },
          body: JSON.stringify({ to_state: toState }),
        })
          .then((res) => {
            if (!res.ok) {
              console.error('Push action state update failed:', res.status);
              return openOrFocusClient(deepLinkUrl);
            }
          })
          .catch((err) => {
            console.error('Push action state update error:', err);
            return openOrFocusClient(deepLinkUrl);
          })
      );
      return;
    }

    // No SW auth token available — open/focus app with explicit deep-link fallback
    event.waitUntil(openOrFocusClient(deepLinkUrl));
    return;
  }

  event.waitUntil(openOrFocusClient(targetUrl));
});
