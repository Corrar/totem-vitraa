// Guarda a tela para abrir sem internet. Os pedidos e o cardápio quem guarda é o app.js.
const CASCA = 'casca-__VERSAO__'; const FOTOS = 'fotos';
const ARQUIVOS = ['/totem/', '/totem/app.js', '/totem/desenhos.js', '/totem/icones.js', '/totem/teclado.js', '/totem/guarda.js', '/totem/idiomas.js', '/totem/esperteza.js', '/totem/contagem.js', '/totem/ilhas.js', '/totem/vez.js', '/totem/movimento.js', '/vidro/ilhas.js', '/vidro/ilhas.css', '/comum/voz.js', '/totem/estilo.css', '/totem/cartaz.css', '/totem/jeito.css', '/comum/base.css', '/comum/util.js', '/comum/vidro.js', '/comum/vidro.css', '/comum/cupom.js', '/fontes/paytone.woff2', '/fontes/bricolage.woff2', '/fontes/geist.woff2', '/totem/manifest.webmanifest', '/totem/icone.svg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CASCA).then((c) => c.addAll(ARQUIVOS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('casca-') && k !== CASCA).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });

async function daRede(req) {
  const c = await caches.open(CASCA);
  const guardado = await c.match(req, { ignoreSearch: true });
  try {
    const r = await fetch(req, { signal: AbortSignal.timeout(guardado ? 3000 : 20000) });
    if (r.ok) await c.put(new URL(req.url).pathname, r.clone());
    return r.ok || !guardado ? r : guardado;
  } catch (erro) { if (guardado) return guardado; throw erro; }
}
async function foto(req) {
  const daLoja = await (await caches.open('marca')).match(req); if (daLoja) return daLoja;
  const c = await caches.open(FOTOS); const g = await c.match(req);
  if (g) return g;
  const r = await fetch(req);
  if (r.ok || r.type === 'opaque') { await c.put(req, r.clone()); const ks = await c.keys(); if (ks.length > 400) await c.delete(ks[0]); }
  return r;
}
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (e.request.destination === 'image' && !u.pathname.startsWith('/totem/')) { e.respondWith(foto(e.request)); return; }
  if (u.origin === location.origin && !u.pathname.startsWith('/api/')) e.respondWith(daRede(e.request));
});
