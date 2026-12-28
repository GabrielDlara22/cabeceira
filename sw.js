// Cabeceira: funciona sem internet depois da primeira visita
const VERSAO = 'cabeceira-v13';
const APP = ['./', 'index.html', 'estilo.css', 'app.js', 'revisor.js', 'leitor.js', 'extras.js', 'mais.js', 'fala.js', 'cinema.js', 'ia.js', 'sincronia.js', 'estante3d.mjs', 'vendor/estante3d/three.mjs', 'vendor/sincronia/sincronia.mjs', 'formatos.js', 'vendor/foliate/mobi.js', 'vendor/foliate/fb2.js', 'voz-natural.js', 'icone.svg', 'icone-192.png', 'icone-512.png', 'manifest.webmanifest', 'acervo/catalogo.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSAO).then(c => c.addAll(APP.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO && k !== 'cabeceira-cdn' && k !== 'cabeceira-voz-natural' && k !== 'cabeceira-dic').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // motor da voz natural: o próprio worker guarda no cache dele
  if (/onnxruntime-web|piper-wasm|huggingface\.co/.test(u.href)) return;
  // bibliotecas e fontes de CDN: guarda e usa do cache
  if (/cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com/.test(u.host)) {
    e.respondWith(caches.open('cabeceira-cdn').then(async c => { const r = await c.match(e.request); if (r) return r; const n = await fetch(e.request); if (n.ok) c.put(e.request, n.clone()); return n; }));
    return;
  }
  if (u.origin !== location.origin) return;
  if (/\/acervo\/[^/]+\.epub$/.test(u.pathname)) return; // livros da biblioteca grátis: vão para a estante, não para o cache
  // o próprio app: rede primeiro (sempre confere com o servidor, para não misturar arquivo novo com velho), cache se estiver sem internet
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const cp = r.clone(); caches.open(VERSAO).then(c => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
