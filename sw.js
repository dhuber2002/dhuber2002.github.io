/*
  Service Worker
  1) Offline: Die App-Dateien werden zwischengespeichert, damit die App schnell startet.
  2) Bilder: Seiten speichern Bilder als "/_blob/<id>". Diese Adressen leitet der Service Worker
     an Supabase Storage weiter (mit deiner Anmeldung) und speichert die Bilder zwischen.
*/
const VERSION = 'nz-v10';
const SHELL = ['./', './index.html', './config.js', './nz-platform.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
let auth = null;

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).catch(() => {}));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k !== 'nz-blobs') await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', e => { if (e.data && e.data.type === 'auth') auth = e.data.auth });

async function getAuth() {
  if (auth) return auth;
  for (const c of await self.clients.matchAll({ type: 'window' })) {
    const a = await new Promise(res => {
      const ch = new MessageChannel(); ch.port1.onmessage = ev => res(ev.data);
      c.postMessage({ type: 'need-auth' }, [ch.port2]); setTimeout(() => res(null), 1500);
    });
    if (a) { auth = a; return a }
  }
  return null;
}

async function blob(req, id) {
  const cache = await caches.open('nz-blobs');
  const hit = await cache.match(req.url);
  if (hit) return hit;
  const a = await getAuth();
  if (!a) return new Response('Nicht angemeldet', { status: 401 });
  const r = await fetch(`${a.url}/storage/v1/object/authenticated/assets/${a.uid}/${encodeURIComponent(id)}`, {
    headers: { Authorization: 'Bearer ' + a.token, apikey: a.key }
  });
  if (r.ok) await cache.put(req.url, r.clone());
  return r;
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  const m = u.pathname.match(/\/_blob\/([^/?#]+)$/);
  if (m) { e.respondWith(blob(e.request, decodeURIComponent(m[1]))); return }
  // App-Dateien: zuerst Netz (immer aktuell), bei Funkloch aus dem Zwischenspeicher
  e.respondWith((async () => {
    try {
      const r = await fetch(e.request);
      if (r.ok) (await caches.open(VERSION)).put(e.request, r.clone());
      return r;
    } catch (err) {
      return (await caches.match(e.request)) || (await caches.match('./index.html')) || Response.error();
    }
  })());
});
