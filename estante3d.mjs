/* =========================================================
   Cabeceira · estante 3D
   Um quarto com os seus livros de pé na estante: lombada com o título, grossura conforme o
   tamanho do livro, luz do dia ou de abajur conforme a hora. Só desenha quando algo se mexe.
   ========================================================= */
import * as T from './vendor/estante3d/three.mjs';

const ALT = 3.05, FUNDO = 2.1, TABUA = .14; // altura de cada prateleira, fundura e grossura da madeira
const calmo = matchMedia('(prefers-reduced-motion: reduce)');
const sorte = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296); };
const tela = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
const textura = c => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
const suave = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

let Q = null; // o quarto aberto agora

/* ---------------- texturas ---------------- */
function madeira(cor, r) {
  return textura(tela(512, 256, (g, w, h) => {
    g.fillStyle = cor; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 150; i++) { const y = r() * h, a = 2 + r() * 7, f = r() * 6; g.strokeStyle = `rgba(${r() < .6 ? '25,10,0' : '255,215,160'},${.03 + r() * .07})`; g.lineWidth = .5 + r() * 2; g.beginPath(); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x / 90 + f) * a); g.stroke(); }
  }));
}
const paginas = () => textura(tela(64, 256, (g, w, h) => { g.fillStyle = '#efe5cf'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 2) { g.fillStyle = `rgba(110,85,45,${.05 + (x * 7 % 11) / 70})`; g.fillRect(x, 0, 1, h); } }));
function quebra(g, txt, larg, max) {
  const out = []; let l = '';
  for (const p of txt.split(/\s+/)) { if (l && g.measureText(l + ' ' + p).width > larg) { out.push(l); l = p; } else l = l ? l + ' ' + p : p; }
  if (l) out.push(l); if (out.length > max) { out.length = max; out[max - 1] = out[max - 1].replace(/.{0,2}$/, '…'); } return out;
}
const clara = c => { const [r, g, b] = hexRgb(c); return (.299 * r + .587 * g + .114 * b) > 120; };
function lombada(l, cor, larg, r) {
  const H = 512, W = Math.max(40, Math.round(H * larg)), ouro = clara(cor) ? '#3a2a18' : '#ecd9a6';
  return textura(tela(W, H, (g) => {
    g.fillStyle = cor; g.fillRect(0, 0, W, H);
    const s = g.createLinearGradient(0, 0, W, 0); s.addColorStop(0, 'rgba(0,0,0,.42)'); s.addColorStop(.22, 'rgba(255,255,255,.12)'); s.addColorStop(.55, 'rgba(255,255,255,.02)'); s.addColorStop(1, 'rgba(0,0,0,.45)'); g.fillStyle = s; g.fillRect(0, 0, W, H);
    g.fillStyle = ouro; const est = Math.floor(r() * 3);
    if (est < 2) for (const y of [26, 34, H - 74, H - 66]) g.fillRect(3, y, W - 6, est ? 1.5 : 3);
    if (est === 0) for (const y of [120, H - 150]) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, y + 5, W, 4); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(0, y, W, 4); }
    g.fillStyle = ouro; g.save(); g.translate(W / 2, H / 2 - 18); g.rotate(Math.PI / 2); g.textAlign = 'center'; g.textBaseline = 'middle';
    let tam = Math.min(30, W * .5), linhas; do { g.font = `600 ${tam}px "Literata Variable", Georgia, serif`; linhas = quebra(g, l.titulo, 320, W > 74 ? 2 : 1); tam -= 1; } while (tam > 13 && linhas.some(x => x.endsWith('…') || g.measureText(x).width > 330));
    linhas.forEach((x, i) => g.fillText(x, 0, (i - (linhas.length - 1) / 2) * tam * 1.2, 335)); g.restore();
    const a = (l.autor || '').split(' · ')[0].split(/\s+/).pop(); if (a && W > 44) { g.font = `500 ${Math.min(13, W * .2)}px "Inter Variable", sans-serif`; g.textAlign = 'center'; g.globalAlpha = .85; g.fillText(a.toUpperCase().slice(0, 12), W / 2, H - 38, W - 8); }
  }));
}
function capaDesenhada(l, cor) {
  return tela(400, 600, (g, w, h) => {
    const s = g.createLinearGradient(0, 0, w, h); s.addColorStop(0, cor); s.addColorStop(1, misturaCor(cor, '#000000', .4)); g.fillStyle = s; g.fillRect(0, 0, w, h);
    const ouro = clara(cor) ? '#3a2a18' : '#f3e3b8'; g.strokeStyle = ouro; g.globalAlpha = .6; g.lineWidth = 3; g.strokeRect(24, 24, w - 48, h - 48); g.lineWidth = 1; g.strokeRect(32, 32, w - 64, h - 64); g.globalAlpha = 1;
    g.fillStyle = ouro; g.textAlign = 'center'; g.font = '600 40px "Literata Variable", Georgia, serif'; quebra(g, l.titulo, w - 100, 6).forEach((x, i) => g.fillText(x, w / 2, 150 + i * 48, w - 90));
    g.font = '500 19px "Inter Variable", sans-serif'; g.fillText((l.autor || '').split(' · ')[0].toUpperCase(), w / 2, h - 70, w - 90);
  });
}
async function capaDe(b) {
  let img = null; if (b.l.capa) img = await createImageBitmap(b.l.capa).catch(() => null);
  const c = img ? tela(400, 600, (g, w, h) => { const k = Math.max(w / img.width, h / img.height); g.drawImage(img, (w - img.width * k) / 2, (h - img.height * k) / 2, img.width * k, img.height * k); }) : capaDesenhada(b.l, b.cor);
  const t = textura(c); t.anisotropy = 8; return t;
}

/* ---------------- montagem ---------------- */
async function lista() {
  const [meus, estados, acervo] = await Promise.all([DB.todos('livros'), DB.todos('estado'), carregaAcervo()]), E = Object.fromEntries(estados.map(e => [e.id, e]));
  meus.sort((a, b) => Math.max(E[b.id]?.ultimo || 0, b.adicionado) - Math.max(E[a.id]?.ultimo || 0, a.adicionado));
  const cores = await Promise.all(meus.map(l => corDaCapa(l).catch(() => '#5b3a2a')));
  const A = meus.map((l, i) => ({ l, est: E[l.id], cor: corHex(cores[i]), chars: l.chars || (l.paginas || 200) * 1600 }));
  const B = acervo.filter(b => !naEstante(b, meus)).map(b => ({ l: { id: 'acv:' + b.arq, titulo: b.t, autor: b.a }, acv: b, cor: CORES_CAPA[sorte(b.t)() * CORES_CAPA.length | 0][0], chars: b.kb * 1900 }));
  return [{ nome: 'Minha estante', livros: A }, { nome: 'Biblioteca grátis', livros: B }].filter(x => x.livros.length);
}
function corHex(c) { if (/^#[\da-f]{6}$/i.test(c)) return c; const m = String(c).match(/[\d.]+/g); return m?.length >= 3 ? '#' + m.slice(0, 3).map(v => Math.min(255, Math.round(+v)).toString(16).padStart(2, '0')).join('') : '#5b3a2a'; }

function monta(R, secoes) {
  const larg = R.larg, util = larg - .3; let y = 0; R.livros = []; R.placas = [];
  const novaLinha = () => { R.linhas.push(y); y -= ALT; };
  for (const s of secoes) {
    let x = 0, chao = null; const r = sorte(s.nome);
    const abre = () => { chao = y - ALT + TABUA; x = -util / 2 + .1; novaLinha(); }; abre(); R.placas.push({ nome: s.nome, y: chao });
    for (const b of s.livros) {
      const rr = sorte(b.l.id), e = Math.max(.24, Math.min(.72, .17 + b.chars / 1.7e6)), h = 1.95 + rr() * .5, f = h * .66;
      if (x + e > util / 2 - .1) abre();
      Object.assign(b, { x: x + e / 2, chao, e, h, f, z0: -.12 + rr() * .1, sai: 0, alvo: 0 }); x += e + .012 + (r() < .06 ? .14 : 0); R.livros.push(b);
    }
    b_enfeite(R, x, util, chao, s.nome);
  }
  while (R.linhas.length < 3) { b_enfeite(R, -util / 2, util, y - ALT + TABUA, 'vazia' + R.linhas.length); novaLinha(); }
  R.fim = y;
}
// o espaço que sobra na última prateleira ganha um vaso, um globo ou uma ampulheta
function b_enfeite(R, x, util, chao, s) {
  const sobra = util / 2 - x; if (sobra < 1.5) return; const g = new T.Group(), r = sorte(s), tipo = r() * 3 | 0, m = (c, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: .7, ...o }), poe = (geo, mat, X = 0, Y = 0, Z = 0) => { const o = new T.Mesh(geo, mat); o.position.set(X, Y, Z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  if (tipo === 0) { poe(new T.CylinderGeometry(.34, .24, .55, 20), m('#b5643c'), 0, .28); for (let i = 0; i < 13; i++) { const a = i * 2.4, o = poe(new T.SphereGeometry(.3, 10, 6), m(i % 2 ? '#4c7a4a' : '#5f8f55'), Math.cos(a) * .22, .75 + i * .05, Math.sin(a) * .2); o.scale.set(.35, 1.25, .16); o.rotation.set(Math.sin(a) * .7, -a, -Math.cos(a) * .7); } }
  else if (tipo === 1) { poe(new T.CylinderGeometry(.3, .36, .09, 24), m('#5a3a20'), 0, .05); poe(new T.CylinderGeometry(.03, .03, .35, 8), m('#c9a24a', { metalness: .7, roughness: .3 }), 0, .25); const gl = poe(new T.SphereGeometry(.52, 28, 20), m('#ffffff', { map: textura(tela(256, 128, (c, w, h) => { c.fillStyle = '#2f5d7c'; c.fillRect(0, 0, w, h); c.fillStyle = '#c8ab6a'; for (let i = 0; i < 26; i++) { c.beginPath(); c.ellipse(r() * w, 20 + r() * (h - 40), 8 + r() * 24, 5 + r() * 14, r() * 3, 0, 7); c.fill(); } })), roughness: .45 }), 0, .95); gl.rotation.z = .4; const an = poe(new T.TorusGeometry(.58, .022, 8, 40), m('#c9a24a', { metalness: .7, roughness: .3 }), 0, .95); an.rotation.y = Math.PI / 2 - .5; }
  else { for (const Y of [.05, 1.15]) poe(new T.CylinderGeometry(.34, .34, .09, 24), m('#6b4326'), 0, Y); for (let i = 0; i < 3; i++) poe(new T.CylinderGeometry(.025, .025, 1.05, 8), m('#c9a24a', { metalness: .7, roughness: .3 }), Math.cos(i * 2.1) * .28, .6, Math.sin(i * 2.1) * .28); const v = m('#dfeef2', { transparent: true, opacity: .35, roughness: .1 }); poe(new T.ConeGeometry(.22, .5, 20), v, 0, .36); poe(new T.ConeGeometry(.22, .5, 20), v, 0, .84).rotation.x = Math.PI; poe(new T.ConeGeometry(.17, .2, 20), m('#e0bd78'), 0, .2); }
  g.position.set(x + Math.min(sobra / 2, 1.3), chao, -.1); R.cena.add(g);
}
function geoLivro() { const g = new T.BoxGeometry(1, 1, 1); g.clearGroups(); g.addGroup(0, 6, 0); g.addGroup(6, 6, 1); g.addGroup(12, 12, 2); g.addGroup(24, 6, 3); g.addGroup(30, 6, 2); return g; } // frente, verso, páginas, lombada, páginas
function movel(R) {
  const r = sorte('madeira'), mat = new T.MeshStandardMaterial({ map: madeira('#7a4c2b', r), roughness: .62 }), esc = new T.MeshStandardMaterial({ map: madeira('#4f2f1a', r), roughness: .85 }), h = -R.fim + TABUA, L = R.larg;
  const caixa = (w, H, d, x, y, z, m = mat) => { const o = new T.Mesh(new T.BoxGeometry(w, H, d), m); o.position.set(x, y, z); o.receiveShadow = o.castShadow = true; R.cena.add(o); return o; };
  caixa(L, h, .1, 0, R.fim / 2, -FUNDO / 2 - .05, esc); for (const s of [-1, 1]) caixa(.2, h + .3, FUNDO + .16, s * (L / 2 + .1), R.fim / 2, 0);
  caixa(L + .7, .24, FUNDO + .45, 0, .16, .03); for (const y of R.linhas) caixa(L, TABUA, FUNDO, 0, y - ALT + TABUA / 2, 0); caixa(L + .5, .4, FUNDO + .3, 0, R.fim - .2, .02);
  const parede = new T.Mesh(new T.PlaneGeometry(90, h + 60), new T.MeshStandardMaterial({ color: R.noite ? '#3b3a45' : '#d9cbb2', roughness: 1 })); parede.position.set(0, R.fim / 2, -FUNDO / 2 - .2); parede.receiveShadow = true; R.cena.add(parede);
  for (const p of R.placas) { const t = textura(tela(512, 64, (g, w, H) => { const s = g.createLinearGradient(0, 0, 0, H); s.addColorStop(0, '#e2c47a'); s.addColorStop(1, '#a37d35'); g.fillStyle = s; g.fillRect(0, 0, w, H); g.fillStyle = '#3b2708'; g.font = '600 34px "Literata Variable", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.nome, w / 2, H / 2 + 2); })); const o = new T.Mesh(new T.PlaneGeometry(1.5, .125), new T.MeshStandardMaterial({ map: t, metalness: .35, roughness: .4 })); o.position.set(-L / 2 + .95, p.y - TABUA / 2, FUNDO / 2 + .006); R.cena.add(o); }
}
function luzes(R) {
  const n = R.noite; R.cena.add(new T.HemisphereLight(n ? '#6a78a8' : '#fff6e2', n ? '#2a1a10' : '#8a6a48', n ? .75 : 1.5));
  const sol = R.sol = new T.DirectionalLight(n ? '#ffc787' : '#fff1d2', n ? 1.7 : 2.5); sol.castShadow = true; sol.shadow.mapSize.set(R.fraco ? 1024 : 2048, R.fraco ? 1024 : 2048); const c = sol.shadow.camera; c.left = -R.larg * .75; c.right = R.larg * .75; c.top = 7; c.bottom = -7; c.near = 1; c.far = 34; sol.shadow.bias = -.0006; sol.shadow.normalBias = .03; sol.shadow.radius = 4; R.cena.add(sol, sol.target);
  if (n) { R.abajur = new T.PointLight('#ffb765', 26, 16, 1.7); R.cena.add(R.abajur); }
  R.render.shadowMap.autoUpdate = false;
}

/* ---------------- movimento ---------------- */
function poeLivro(R, b) {
  const s = suave(b.sai), m = b.malha, dist = R.distLivro, cy = R.camera.position.y;
  const x = b.x + (R.alvoX - b.x) * s, y = b.chao + b.h / 2 + (cy + R.alvoY - b.chao - b.h / 2) * s, z = FUNDO / 2 - b.f / 2 - .22 + b.z0 + b.puxa * .3 * (1 - s) + Math.sin(Math.min(1, b.sai * 2) * Math.PI / 2) * (R.camera.position.z - dist - FUNDO / 2) * (b.sai < .5 ? b.sai * 1.2 : .6 + (b.sai - .5) * .8);
  m.position.set(x, y, z); m.rotation.set(0, -Math.PI / 2 * suave(Math.max(0, (b.sai - .3) / .7)) + (b.sai ? R.mx * .22 * s : 0), 0);
}
function quadro(t) {
  const R = Q; if (!R || R.morto) return; R.pedido = 0; const dt = Math.min(.05, (t - (R.t || t)) / 1000); R.t = t; let vivo = false;
  const k = calmo.matches ? 1 : 1 - Math.exp(-dt * 9), vai = (o, c, a, e = .002) => { const d = a - o[c]; if (Math.abs(d) < e) { if (d) { o[c] = a; vivo = true; } return; } o[c] += d * k; vivo = true; };
  vai(R, 'cy', R.topo); vai(R, 'mx', R.px); vai(R, 'my', R.py);
  R.camera.position.set(R.mx * .55, R.cy + R.my * .25, R.camera.position.z); R.camera.lookAt(R.mx * .12, R.cy, 0);
  if (Math.abs(R.cy - R.solY) > 1.5) { R.solY = R.cy; R.sol.position.set(-6, R.cy + 7, 13); R.sol.target.position.set(0, R.cy - .5, 0); R.sombra = true; } if (R.abajur) R.abajur.position.set(R.larg * .3, R.cy + 1.6, 4.2);
  for (const b of R.livros) {
    const antes = b.sai + b.puxa; if (b.alvo !== b.sai) { const p = calmo.matches ? 1 : dt / .85; b.sai = b.alvo > b.sai ? Math.min(b.alvo, b.sai + p) : Math.max(b.alvo, b.sai - p); vivo = true; }
    vai(b, 'puxa', b === R.sobre || b.achou ? 1 : 0, .01); if (b.sai + b.puxa !== antes || b.sai) { poeLivro(R, b); if (b.sai + b.puxa !== antes) R.sombra = true; }
  }
  if (R.abrindo) { const a = R.abrindo; a.t = Math.min(1, a.t + (calmo.matches ? 1 : dt / 1.05)); a.dobra.rotation.y = -suave(a.t) * 2.75; R.camera.position.z = a.z0 - suave(a.t) * R.distLivro * .52; vivo = true; if (a.t >= 1) { R.abrindo = null; a.fim(); } }
  if (R.sombra) { R.render.shadowMap.needsUpdate = true; R.sombra = false; }
  R.render.render(R.cena, R.camera); R.quadros++; if (vivo) pede();
}
function pede() { if (Q && !Q.pedido && !document.hidden) { if (!Q.t || performance.now() - Q.t > 100) Q.t = performance.now() - 16; Q.pedido = requestAnimationFrame(quadro); } }
const limita = (R, y) => Math.max(Math.min(R.fim + R.meia - .5, R.inicio), Math.min(R.inicio, y));

function mede(R) {
  const w = R.el.clientWidth, h = R.el.clientHeight, a = w / h; R.render.setSize(w, h, false); R.camera.aspect = a;
  const tan = Math.tan(R.camera.fov * Math.PI / 360); R.camera.position.z = FUNDO / 2 + (R.larg / 2 + .35) / (tan * a); R.meia = tan * (R.camera.position.z - FUNDO / 2); R.inicio = -R.meia + .75; if (-R.fim < R.meia * 2) R.inicio = R.fim / 2;
  const estreito = w < 700; R.alvoX = estreito ? 0 : -R.larg * .09; R.alvoY = estreito ? .35 : 0; R.distLivro = Math.max(2.9 / (2 * tan) * 1.25, estreito ? 2.5 / (2 * tan * a) : 0); R.alvoX *= R.distLivro / R.camera.position.z * 1.6;
  R.camera.updateProjectionMatrix(); R.topo = limita(R, R.topo ?? R.inicio); R.sombra = true; pede();
}
function sobQual(R, e) { const q = R.tela.getBoundingClientRect(); R.raio.setFromCamera(new T.Vector2((e.clientX - q.left) / q.width * 2 - 1, 1 - (e.clientY - q.top) / q.height * 2), R.camera); return R.raio.intersectObjects(R.malhas, false)[0]?.object.userData.b || null; }
function mostraNome(R, b) { R.dica.textContent = b ? `${b.l.titulo}${b.l.autor ? ' · ' + b.l.autor.split(' · ')[0] : ''}` : ''; R.dica.classList.toggle('on', !!b && !R.fora); R.tela.style.cursor = b ? 'pointer' : 'grab'; }
async function tira(R, b) {
  if (R.abrindo || R.fora === b) return; if (R.fora) devolve(R); R.fora = b; b.alvo = 1; R.sobre = null; R.topo = limita(R, b.chao + b.h / 2); mostraNome(R, null);
  const pct = Math.round((b.est?.pct || 0) * 100), p = R.painel;
  p.innerHTML = `<h3>${esc(b.l.titulo)}</h3><p class="q-aut">${esc(b.l.autor || '')}</p>${b.acv ? `<p>${esc(b.acv.s)}</p>` : `<div class="barra-prog"><i style="width:${pct}%"></i></div><p class="res">${pct >= 99 ? 'Lido' : pct ? `${pct}% lido` : 'Ainda não começado'}${b.est?.destaques?.length ? ` · ${plural(b.est.destaques.length, 'destaque')}` : ''}</p>`}<div class="q-bts"><button class="btn pri" data-q="ler">${b.acv ? 'Pegar e ler' : pct ? 'Continuar' : 'Ler'}</button><button class="btn" data-q="volta">Devolver</button></div>`; p.hidden = false; p.querySelector('.pri').focus({ preventScroll: true }); pede();
  if (!b.capaTex) { b.capaTex = await capaDe(b); if (R.morto) return; b.malha.material[0].dispose(); b.malha.material[0] = new T.MeshStandardMaterial({ map: b.capaTex, roughness: .5 }); pede(); }
}
function devolve(R) { if (!R.fora || R.abrindo) return; R.fora.alvo = 0; R.fora = null; R.painel.hidden = true; pede(); }
function abreCapa(R) {
  const b = R.fora; if (!b || R.abrindo) return; R.painel.hidden = true;
  // a capa vira uma folha com dobradiça na lombada, e aparece a primeira página
  const dobra = new T.Group(), capa = new T.Mesh(new T.BoxGeometry(.012, b.h, b.f), [b.malha.material[0], new T.MeshStandardMaterial({ color: '#eadfc6', roughness: .9 }), ...Array(4).fill(b.malha.material[1])]); capa.position.z = -b.f / 2; dobra.add(capa); dobra.position.set(b.e / 2 + .008, 0, b.f / 2);
  b.malha.material[0] = new T.MeshStandardMaterial({ map: textura(tela(400, 600, (g, w, h) => { g.fillStyle = '#fbf6ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#2b2620'; g.textAlign = 'center'; g.font = '600 32px "Literata Variable", Georgia, serif'; quebra(g, b.l.titulo, w - 110, 5).forEach((x, i) => g.fillText(x, w / 2, 210 + i * 40)); g.font = 'italic 20px "Literata Variable", Georgia, serif'; g.fillText((b.l.autor || '').split(' · ')[0], w / 2, 450, w - 80); })), roughness: .9 });
  const cont = new T.Group(); cont.scale.set(1 / b.e, 1 / b.h, 1 / b.f); cont.add(dobra); b.malha.add(cont);
  R.abrindo = { t: 0, dobra, z0: R.camera.position.z, fim: async () => { R.el.classList.add('sumindo'); if (b.acv) { fecha(); escolheAcervo(b.acv.arq); } else { await abreLivro(b.l.id); setTimeout(fecha, 320); } } }; pede();
}

/* ---------------- abrir e fechar ---------------- */
export async function abre() {
  if (Q) return; const el = document.createElement('div'); el.id = 'quarto'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Estante 3D');
  el.innerHTML = '<canvas tabindex="0" aria-label="Estante com os seus livros. Setas escolhem, Enter tira da estante."></canvas><div class="q-topo"><button class="btn" data-q="sai">‹ Estante comum</button><input type="search" placeholder="Achar um livro…" aria-label="Achar um livro na estante"></div><div class="q-dica" role="status" aria-live="polite"></div><div class="q-painel" hidden></div>';
  const R = { el, tela: el.querySelector('canvas'), dica: el.querySelector('.q-dica'), painel: el.querySelector('.q-painel'), linhas: [], px: 0, py: 0, mx: 0, my: 0, quadros: 0, solY: 1e9, sombra: true };
  const h = new Date().getHours(); R.noite = h < 6 || h >= 18 || ['noite', 'preto'].includes(conf.tema); R.fraco = matchMedia('(pointer: coarse)').matches || (navigator.deviceMemory || 8) < 4;
  try { R.render = new T.WebGLRenderer({ canvas: R.tela, antialias: true, powerPreference: 'low-power' }); } catch { throw new Error('este aparelho não consegue desenhar em 3D'); }
  Q = R; document.body.append(el); document.body.classList.add('no-quarto');
  try {
    await Promise.all(['600 30px "Literata Variable"', '500 13px "Inter Variable"'].map(f => document.fonts.load(f))).catch(() => { });
    const secoes = await lista(); if (R.morto) return;
    R.larg = innerWidth / innerHeight < .8 ? 5.2 : innerWidth / innerHeight < 1.3 ? 8.5 : 12.5; R.cena = new T.Scene(); R.cena.background = new T.Color(R.noite ? '#23222b' : '#cdbd9f'); R.camera = new T.PerspectiveCamera(34, 1, .1, 120); R.raio = new T.Raycaster();
    R.render.setPixelRatio(Math.min(devicePixelRatio, R.fraco ? 1.5 : 2)); R.render.shadowMap.enabled = true; R.render.shadowMap.type = T.PCFShadowMap; R.render.toneMapping = T.ACESFilmicToneMapping; R.render.toneMappingExposure = 1.05;
    monta(R, secoes); movel(R); luzes(R); const geo = geoLivro(), pag = new T.MeshStandardMaterial({ map: paginas(), roughness: .95 });
    R.malhas = R.livros.map(b => { const c = new T.MeshStandardMaterial({ color: b.cor, roughness: .6 }), m = b.malha = new T.Mesh(geo, [c, c.clone(), pag, new T.MeshStandardMaterial({ map: lombada(b.l, b.cor, b.e / b.h, sorte(b.l.id + 'l')), roughness: .55 })]); m.scale.set(b.e, b.h, b.f); m.castShadow = m.receiveShadow = true; m.userData.b = b; b.puxa = 0; R.cena.add(m); return m; });
    mede(R); R.cy = R.topo; R.livros.forEach(b => poeLivro(R, b)); liga(R); R.tela.focus({ preventScroll: true }); el.classList.add('pronto'); pede();
  } catch (e) { fecha(); throw e; }
}
function liga(R) {
  const S = R.solta = new AbortController(), o = { signal: S.signal }, c = R.tela; let arr = null, vel = 0;
  c.addEventListener('pointerdown', e => { arr = { x: e.clientX, y: e.clientY, topo: R.topo, andou: false }; c.setPointerCapture(e.pointerId); }, o);
  c.addEventListener('pointermove', e => {
    if (arr) { const d = e.clientY - arr.y; if (Math.abs(d) + Math.abs(e.clientX - arr.x) > 8) arr.andou = true; if (arr.andou && !R.fora) { vel = arr.topo + d / c.clientHeight * R.meia * 2 - R.topo; R.topo = limita(R, R.topo + vel); } }
    if (e.pointerType === 'mouse') { R.px = e.clientX / c.clientWidth * 2 - 1; R.py = 1 - e.clientY / c.clientHeight * 2; if (!arr?.andou && !R.fora) { const b = sobQual(R, e); if (b !== R.sobre) { R.sobre = b; mostraNome(R, b); } } } pede();
  }, o);
  c.addEventListener('pointerup', e => { const a = arr; arr = null; if (!a) return; if (a.andou) { if (!R.fora) R.topo = limita(R, R.topo + vel * 7); vel = 0; return pede(); } const b = sobQual(R, e); if (R.fora) { if (b === R.fora) abreCapa(R); else devolve(R); } else if (b) tira(R, b); }, o);
  c.addEventListener('pointercancel', () => { arr = null; }, o); c.addEventListener('pointerleave', () => { R.sobre = null; mostraNome(R, null); pede(); }, o);
  R.el.addEventListener('wheel', e => { e.preventDefault(); if (R.fora) return; R.topo = limita(R, R.topo - e.deltaY / 160 * (e.deltaMode ? 30 : 1)); pede(); }, { ...o, passive: false });
  R.el.addEventListener('click', e => { const q = e.target.closest('[data-q]')?.dataset.q; if (q === 'sai') fecha(); else if (q === 'ler') abreCapa(R); else if (q === 'volta') { devolve(R); c.focus({ preventScroll: true }); } }, o);
  R.el.querySelector('input').addEventListener('input', e => { const q = semAcento(e.target.value.trim()); let p = null; for (const b of R.livros) { b.achou = !!q && semAcento(`${b.l.titulo} ${b.l.autor || ''}`).includes(q); if (b.achou) p ||= b; } if (p) R.topo = limita(R, p.chao + p.h / 2); R.dica.textContent = q ? (p ? plural(R.livros.filter(b => b.achou).length, 'livro encontrado', 'livros encontrados') : 'Nenhum livro com esse nome') : ''; R.dica.classList.toggle('on', !!q); pede(); }, o);
  addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]')) return; const campo = e.target.matches?.('input'); e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); if (R.fora) { devolve(R); c.focus({ preventScroll: true }); } else fecha(); return; }
    if (campo) { if (e.key === 'Enter') { e.preventDefault(); const b = R.livros.find(x => x.achou); if (b) tira(R, b); } return; } if (R.fora) return;
    const L_ = R.livros, i = L_.indexOf(R.sobre); let n = -1;
    if (e.key === 'ArrowRight') n = Math.min(L_.length - 1, i + 1); else if (e.key === 'ArrowLeft') n = Math.max(0, i - 1);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const b = L_[Math.max(0, i)], s = e.key === 'ArrowDown' ? -1 : 1, linha = [...new Set(L_.map(x => x.chao))].filter(y => s < 0 ? y < b.chao : y > b.chao).sort((p, q) => s < 0 ? q - p : p - q)[0]; n = linha == null ? i : L_.reduce((m, x, k) => x.chao === linha && (m < 0 || Math.abs(x.x - b.x) < Math.abs(L_[m].x - b.x)) ? k : m, -1); }
    else if (e.key === 'Enter' && R.sobre) { e.preventDefault(); return tira(R, R.sobre); }
    if (n >= 0) { e.preventDefault(); R.sobre = L_[n]; R.topo = limita(R, R.sobre.chao + R.sobre.h / 2); mostraNome(R, R.sobre); pede(); }
  }, { ...o, capture: true });
  const ro = new ResizeObserver(() => mede(R)); ro.observe(R.el); S.signal.addEventListener('abort', () => ro.disconnect());
  document.addEventListener('visibilitychange', pede, o); c.addEventListener('webglcontextlost', e => { e.preventDefault(); fecha(); toast('A placa de vídeo reiniciou: voltei para a estante comum', 4000); }, o);
}
export function fecha() {
  const R = Q; if (!R) return; Q = null; R.morto = true; cancelAnimationFrame(R.pedido); R.solta?.abort(); document.body.classList.remove('no-quarto');
  R.cena?.traverse(o => { o.geometry?.dispose(); for (const m of [o.material].flat()) { m?.map?.dispose(); m?.dispose?.(); } }); R.render.dispose(); R.el.remove(); if (!L.aberto) document.querySelector('#bt3d')?.focus({ preventScroll: true });
}
export const espia = () => Q && { quadros: Q.quadros, livros: Q.livros.map(b => { const v = b.malha.position.clone().setZ(b.malha.position.z + b.f / 2).project(Q.camera), r = Q.tela.getBoundingClientRect(); return { t: b.l.titulo, id: b.l.id, x: (v.x + 1) / 2 * r.width, y: (1 - v.y) / 2 * r.height }; }), fora: Q.fora?.l.titulo || null, sai: Q.fora?.sai || 0, parado: !Q.pedido, desenhos: Q.render.info.render.calls };
