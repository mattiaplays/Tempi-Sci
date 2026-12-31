/* Salva l'app sul telefono: dopo la prima apertura funziona senza rete. */
const VERSIONE = 'tempi-__VERSIONE__';
const FILE = ['./', 'style.css', 'logic.js', 'pdf.js', 'app.js', 'fonts.js', 'logo.js', 'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js',
  'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSIONE).then(c => c.addAll(FILE.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(x => x.startsWith('tempi-') && x !== VERSIONE && x !== 'tempi-condivisi').map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  if (e.request.method === 'POST' && u.pathname.endsWith('/condividi')) {
    e.respondWith((async () => {
      const f = (await e.request.formData()).get('file');
      if (f) await (await caches.open('tempi-condivisi')).put('ultimo', new Response(f));
      return Response.redirect('./?condiviso', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(VERSIONE).then(async c => (await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })) || fetch(e.request)));
});
