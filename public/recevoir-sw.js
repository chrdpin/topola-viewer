// Part of the service worker (see vite.config.mts, workbox.importScripts):
// receives the files shared to the app from another app on Android (the
// "share_target" of the manifest). They are kept in a cache, then the app is
// opened on #/recevoir, which imports them (src/pages/receive_page.tsx).
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || !url.pathname.endsWith('/recevoir')) {
    return;
  }
  event.respondWith(
    (async () => {
      const scope = self.registration.scope;
      try {
        const form = await event.request.formData();
        const files = form
          .getAll('fichiers')
          .filter((value) => typeof value !== 'string');
        const cache = await caches.open('arbre-reception');
        for (const key of await cache.keys()) {
          await cache.delete(key);
        }
        await Promise.all(
          files.map((file, i) =>
            cache.put(
              new URL(`reception/${i}`, scope).href,
              new Response(file, {
                headers: {
                  'Content-Type': file.type || 'application/octet-stream',
                  'X-File-Name': encodeURIComponent(file.name),
                },
              }),
            ),
          ),
        );
      } catch (e) {
        console.warn('Could not receive the shared files', e);
      }
      return Response.redirect(new URL('#/recevoir', scope).href, 303);
    })(),
  );
});
