// ClickToStart Tracker — service worker: notifikasi saat tracker ditutup, dan tracker tetap terbuka saat internet putus.
const SHELL = 'cts-shell-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('cts-shell') && k !== SHELL) await caches.delete(k); await self.clients.claim(); })()));

// Halaman selalu diambil dari internet dulu (jadi versi baru langsung terpakai); salinan hanya dipakai kalau internet putus.
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url), home = new URL(self.registration.scope).pathname;
  if (r.method !== 'GET' || r.mode !== 'navigate' || u.origin !== location.origin || (u.pathname !== home && u.pathname !== home + 'index.html')) return;
  e.respondWith((async () => {
    const c = await caches.open(SHELL);
    try { const res = await fetch(r); if (res.ok && !res.redirected) e.waitUntil(c.put('shell', res.clone())); return res; }
    catch (x) { return (await c.match('shell')) || Response.error(); }
  })());
});

function db(fn) { return new Promise((ok, no) => { const r = indexedDB.open('cts-push', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onerror = () => no(r.error); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'), q = fn(t.objectStore('kv')); t.oncomplete = () => { r.result.close(); ok(q && q.result); }; t.onerror = () => { r.result.close(); no(t.error); }; }; }); }
const IC = { icon: 'icon-192.png', badge: 'badge-96.png' };

async function news() {
  let s = null, items = [], title = 'Ada kabar baru di tracker', body = 'Ketuk untuk membuka.';
  try { s = await db(k => k.get('s')); } catch (x) {}
  if (s && s.url && s.token) {
    for (let i = 0; i < 2 && !items.length; i++) try { // isi kabar diambil dengan sesi orangnya sendiri, tidak lewat server pengirim notifikasi
      const d = await (await fetch(s.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'ntf', token: s.token, since: s.last || 0 }) })).json();
      if (d.ok) { items = d.items || []; if (items.length) { s.last = Math.max(...items.map(x => x.at)); await db(k => k.put(s, 's')); } break; }
      title = 'Masuk lagi ke tracker'; body = 'Sesimu sudah berakhir. Masuk lagi supaya kabar tugas tampil di sini.'; break;
    } catch (x) { if (!i) await new Promise(r => setTimeout(r, 1500)); }
  }
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }), safari = /^((?!Chrome|Chromium|Android|Firefox).)*Safari/.test(navigator.userAgent);
  if (items.length && !safari && wins.some(w => w.focused && w.visibilityState === 'visible')) { wins.forEach(w => w.postMessage({ k: 'ntf', items })); return; } // tracker sedang dilihat: cukup kabar di dalam aplikasi
  const R = self.registration;
  if (!items.length) { // kabarnya sudah ditampilkan oleh kiriman sebelumnya: jangan bunyi dua kali
    const old = (await R.getNotifications()).pop(); if (old && s) return R.showNotification(old.title, { ...IC, body: old.body, tag: old.tag, data: old.data, silent: true });
    return R.showNotification(title, { ...IC, body, tag: 'umum', data: {} });
  }
  const show = items.slice(-4); for (const x of show) await R.showNotification(x.t, { ...IC, body: x.b || '', tag: x.g || 'k' + x.at, renotify: true, data: { id: x.id || '' }, timestamp: x.at, lang: 'id' });
  if (items.length > 4) await R.showNotification((items.length - 4) + ' kabar lain', { ...IC, body: 'Buka kotak masuk untuk melihat semuanya.', tag: 'lain', data: {} });
}
self.addEventListener('push', e => e.waitUntil(news()));
self.addEventListener('notificationclick', e => {
  e.notification.close(); const id = (e.notification.data || {}).id || '';
  e.waitUntil((async () => {
    const wins = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(w => !/klien\.html/.test(w.url)), w = wins.find(x => x.focused) || wins[0];
    if (w) { try { await w.focus(); } catch (x) {} w.postMessage({ k: 'open', id }); return; }
    await self.clients.openWindow(self.registration.scope + (id ? '#t=' + id : ''));
  })());
});
