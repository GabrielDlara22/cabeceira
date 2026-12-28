'use strict';
/* =========================================================
   Cabeceira · leitor: paginação, virada, posição, destaques
   ========================================================= */
const L = { aberto: false, cap: 0, pag: 0, tx: 0, ncols: 1, n: 1, wp: 600, lh: 800, idx: { nos: [], ini: [], total: 0 }, urls: new Map(), base: [], total: 1, cpp: 1400, animando: false, ultAtiv: Date.now(), tVirada: 0, txt: new Map(), mapa: {}, modo: 'livro', hist: [] };
const O = { doc: null, id: null, N: 0, pag: 0, cache: new Map(), rec: new Map(), aspecto: .68, outline: null };
const fluxo = () => $('#fluxo');

/* ---------------- abrir / fechar ---------------- */
async function abreLivro(id) {
  const [livro, cont, est] = await Promise.all([DB.get('livros', id), DB.get('conteudo', id), DB.get('estado', id)]);
  if (!livro) return;
  if (L.aberto) await fechaLivro(true);
  Object.assign(L, { id, livro, cont, est, cap: -1, pag: 0, tx: 0, aberto: true, txt: new Map(), hist: [], xray: null, autoVirar: 0 });
  est.destaques ||= []; est.favoritos ||= [];
  for (const u of L.urls.values()) URL.revokeObjectURL(u); L.urls.clear();
  L.base = []; let s = 0; for (const c of cont.caps) { L.base.push(s); s += c.chars; } L.total = Math.max(1, s);
  L.mapa = {}; cont.caps.forEach((c, i) => { if (c.href) L.mapa[c.href] = i; });
  L.cpp = est.cpp || 1400;
  $('#estante').hidden = true; $('#leitor').hidden = false; document.body.classList.remove('ui');
  $('#lTitulo').textContent = livro.titulo;
  fluxo().lang = livro.lang || 'pt';
  localStorage.setItem('cabeceira.aberto', id);
  if (history.state?.leitor !== id) history.pushState({ leitor: id }, '', '#ler');
  L.modo = livro.temTexto ? (est.modo === 'orig' && livro.tipo === 'pdf' ? 'orig' : 'livro') : 'orig';
  $('#livro').classList.toggle('modo-orig', L.modo === 'orig');
  entraAjustesDoLivro(livro);
  aplicaAparencia(false);
  if (L.modo === 'orig') await abreOrig(est.pagOrig || 0);
  else await vaiPara(Math.min(est.cap || 0, cont.caps.length - 1), est.off || 0);
  marcasTrilho();
  if (est.ultimo && Date.now() - est.ultimo > 6 * 3600e3 && (L.modo === 'livro' ? est.off > 200 || est.cap > 0 : false)) ondeParei(est);
  est.ultimo = Date.now(); lembraMarcas(); salvaPos(false, false);
  L.tVirada = Date.now(); L.ultAtiv = Date.now();
  pedeTelaAcesa();
  window.dicaOrtografia?.();
  if (!localStorage.getItem('cabeceira.dica')) { localStorage.setItem('cabeceira.dica', 1); setTimeout(() => window.guiaToque?.(), 500); }
}
async function fechaLivro(trocando = false) {
  if (!L.aberto) return;
  pararVoz?.(); fechaRapida?.(); fechaPaineis(); escondeSel(); $('#ondeParei').hidden = true;
  await salvaPos(true);
  L.aberto = false; soltaTela(); saiAjustesDoLivro();
  $('#leitor').hidden = true; document.body.classList.remove('ui');
  if (!trocando) { $('#estante').hidden = false; localStorage.removeItem('cabeceira.aberto'); if (history.state?.leitor) history.back(); aplicaTema(); mostraEstante(); }
  if (O.doc) { O.doc.destroy(); O.doc = null; O.id = null; } for (const u of O.cache.values()) URL.revokeObjectURL(u); O.cache.clear(); O.rec.clear();
}
addEventListener('popstate', () => { if (L.aberto && !history.state?.leitor) { L.aberto && fechaLivro(true).then(() => { $('#estante').hidden = false; localStorage.removeItem('cabeceira.aberto'); mostraEstante(); }); } });

/* ---------------- aparência e geometria ---------------- */
function aplicaAparencia(manter = true) {
  const off = manter && L.modo === 'livro' && L.cap >= 0 ? offInicioPag() : null;
  aplicaTema();
  const F = FONTES[conf.fonte] || FONTES.literata, st = $('#leitor').style;
  st.setProperty('--fonte', F.f); st.setProperty('--tam', (conf.tam * F.k).toFixed(1) + 'px'); st.setProperty('--entre', conf.entre);
  st.setProperty('--alinha', conf.alinha); st.setProperty('--hif', conf.hif ? 'auto' : 'manual'); st.setProperty('--peso', conf.peso);
  st.setProperty('--recuo', conf.recuo ? '1.5em' : '0'); st.setProperty('--espaco-par', conf.recuo ? '0' : '.8em');
  st.setProperty('--quente', (conf.quente * .45).toFixed(3)); st.setProperty('--escuro', (conf.escuro * .7).toFixed(3));
  fluxo().classList.toggle('sem-capitular', !conf.capitular);
  $('#livro').classList.toggle('sem-cab', !conf.cabecalho);
  $('#regua').hidden = !conf.regua;
  geometria();
  if (L.modo === 'livro' && L.cap >= 0) {
    const precisaRecarregar = !!fluxo().querySelector('b.bi') !== conf.bionico;
    if (precisaRecarregar) carregaCap(L.cap).then(() => vaiPara(L.cap, off ?? 0)); else { mede(); vaiPara(L.cap, off ?? 0); }
  } else if (L.modo === 'orig' && O.N) mostraOrig();
}
function geometria() {
  const W = innerWidth, H = innerHeight, lv = $('#livro');
  const cheio = W < 700 || H < 480;
  let n = conf.paginas === 'uma' ? 1 : conf.paginas === 'duas' ? (W >= 640 ? 2 : 1) : (W >= 980 && W / H > 1.12 ? 2 : 1);
  let wp, lh;
  if (L.modo === 'orig') {
    if (conf.paginas === 'auto') n = W / H > O.aspecto * 1.6 && W >= 700 ? 2 : 1;
    const pad = cheio ? 0 : Math.round(Math.min(40, Math.max(16, H * .035)));
    const calc = () => { lh = H - 2 * pad; wp = Math.round(lh * O.aspecto); const maxW = (W - 2 * pad - (cheio ? 0 : 30)) / n; if (wp > maxW) { wp = Math.floor(maxW); lh = Math.round(wp / O.aspecto); } };
    calc(); if (n === 2 && wp < 260) { n = 1; calc(); }
  } else if (cheio) { lh = H; wp = Math.floor(W / n); }
  else {
    const pad = Math.round(Math.min(44, Math.max(18, H * .04)));
    lh = H - 2 * pad;
    wp = Math.floor(Math.min(lh * .72, (W - 2 * pad - 34) / n, n === 1 ? 720 : 760));
    wp = Math.max(wp, Math.min(320, Math.floor((W - 20) / n)));
  }
  L.n = n; L.wp = wp; L.lh = lh;
  const mx = Math.max(cheio ? 18 : 22, Math.round(wp * [.05, .075, .1, .125, .155][conf.margem ?? 2]));
  const mt = conf.cabecalho ? Math.max(cheio ? 46 : 44, Math.round(lh * .075)) : Math.max(28, Math.round(lh * .05)), mb = conf.cabecalho ? Math.max(cheio ? 44 : 40, Math.round(lh * .07)) : Math.max(26, Math.round(lh * .05));
  const s = lv.style;
  s.setProperty('--lw', n * wp + 'px'); s.setProperty('--lh', lh + 'px'); s.setProperty('--wp', wp + 'px'); s.setProperty('--mx', mx + 'px');
  s.setProperty('--mt', mt + 'px'); s.setProperty('--mb', mb + 'px'); s.setProperty('--cw', n * wp - 2 * mx + 'px'); s.setProperty('--ch', lh - mt - mb + 'px');
  s.setProperty('--g', 2 * mx + 'px'); s.setProperty('--n', n);
  lv.classList.toggle('duas', n === 2); lv.classList.toggle('cheio', cheio);
}

/* ---------------- capítulo e índice de texto ---------------- */
function urlImg(k) { if (!L.urls.has(k)) { const b = L.cont.imgs[k]; L.urls.set(k, b ? URL.createObjectURL(b) : ''); } return L.urls.get(k); }
async function carregaCap(i) {
  const f = fluxo(), c = L.cont.caps[i];
  f.innerHTML = c.html + '<span class="fim"></span>';
  for (const im of f.querySelectorAll('img[data-img]')) im.src = urlImg(im.dataset.img);
  if (!f.querySelector('.capitular') && !/project gutenberg/i.test(f.textContent.slice(0, 4000))) { // capitular no primeiro parágrafo de verdade do capítulo (não no aviso do Gutenberg)
    for (const p of f.querySelectorAll('p')) { const t = p.textContent; if (t.length > 160 && /^["“«—]?[A-Za-zÀ-ÿ]/.test(t.trim())) { if (/:\s*$/.test(p.previousElementSibling?.textContent || '')) break; /* depois de "Contra-capa:" não */ const r = document.createRange(); r.setStart(f, 0); r.setEndBefore(p); if (r.toString().length < 1200) p.classList.add('capitular'); break; } if (t.length > 400) break; }
  }
  if (conf.bionico) bionico(f);
  await Promise.all([...f.querySelectorAll('img')].map(im => im.complete ? 0 : im.decode().catch(() => { })));
  await document.fonts.ready;
  L.cap = i; L.tx = 0; f.style.transform = 'translateX(0)';
  pintaDestaques();
  mede();
  window.depoisDoCap?.();
}
function indexa() {
  const w = document.createTreeWalker(fluxo(), NodeFilter.SHOW_TEXT), nos = [], ini = []; let t = 0, n;
  while ((n = w.nextNode())) { nos.push(n); ini.push(t); t += n.data.length; }
  L.idx = { nos, ini, total: t };
}
function noDoOff(off) { const { ini } = L.idx; let lo = 0, hi = ini.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ini[m] <= off) lo = m; else hi = m - 1; } return lo; }
function rangeDe(a, b) {
  const { nos, ini } = L.idx; if (!nos.length) return null;
  const i = noDoOff(a), j = noDoOff(Math.max(a, b - 1)), r = document.createRange();
  // letra capitular: o Chrome pinta o grifo dela fora do lugar (um quadradinho solto); o grifo começa na letra seguinte
  let oa = Math.min(a - ini[i], nos[i].data.length);
  if (b - a > 1 && !nos[i].data.slice(0, oa).trim() && /^\s*\p{L}/u.test(nos[i].data.slice(oa)) && nos[i].parentElement.closest('.capitular:not(.cont)') && !fluxo().classList.contains('sem-capitular')) {
    const p = nos[i].parentElement.closest('.capitular:not(.cont)'), w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode()) && !n.data.trim());
    if (n === nos[i]) oa = nos[i].data.search(/\p{L}/u) + 1;
  }
  r.setStart(nos[i], oa); r.setEnd(nos[j], Math.min(b - ini[j], nos[j].data.length)); return r;
}
function retDoOff(off) {
  const { nos, ini, total } = L.idx; if (!nos.length) return null;
  off = Math.max(0, Math.min(off, total - 1));
  let i = noDoOff(off), o = off - ini[i];
  for (let tent = 0; tent < 400 && i < nos.length; tent++) {
    const n = nos[i];
    if (o >= n.data.length) { i++; o = 0; continue; }
    if (/\S/.test(n.data[o])) { const r = document.createRange(); r.setStart(n, o); r.setEnd(n, o + 1); const rs = r.getClientRects(); if (rs.length && (rs[0].width || rs[0].height)) return rs[0]; }
    o++;
  }
  return null;
}
function colDeX(x) { const cl = $('#clip').getBoundingClientRect().left; return Math.floor((x - cl) / L.wp + 1e-3) + L.tx; }
function colDoOff(off) { const r = retDoOff(off); return r ? colDeX(r.left + Math.min(r.width / 2, 2)) : 0; }
function mede() {
  const f = fluxo(); f.style.transform = `translateX(${-L.tx * L.wp}px)`;
  indexa();
  const fim = f.querySelector('.fim'), cl = $('#clip').getBoundingClientRect();
  let ultimo = 0;
  if (fim) { const r = fim.getBoundingClientRect(); ultimo = colDeX(r.left + .5); if (ultimo > 0 && r.top - cl.top < 2) { const t = retDoOff(L.idx.total - 1); if (t) ultimo = Math.min(ultimo, Math.max(colDeX(t.left + 1), 0) + 0); } }
  const imgs = f.querySelectorAll('img'); for (const im of imgs) { const r = im.getBoundingClientRect(); if (r.width) ultimo = Math.max(ultimo, colDeX(r.left + 2)); }
  L.ncols = Math.max(1, ultimo + 1);
  const c = L.cont.caps[L.cap];
  if (L.ncols >= 3 && c.chars > 2000) { const cpp = c.chars / L.ncols; L.cpp = L.cpp ? L.cpp * .6 + cpp * .4 : cpp; }
}
function offInicioPag(col = L.pag) {
  const total = L.idx.total; if (!total || col <= 0) return 0;
  let lo = 0, hi = total; while (lo < hi) { const m = (lo + hi) >> 1; if (colDoOff(m) >= col) hi = m; else lo = m + 1; }
  return Math.min(lo, total);
}
function posiciona() {
  L.pag = Math.max(0, Math.min(L.pag, Math.floor((L.ncols - 1) / L.n) * L.n));
  L.tx = L.pag; fluxo().style.transform = `translateX(${-L.pag * L.wp}px)`;
  atualizaInfo();
}
async function vaiPara(cap, off = 0, { fim = false } = {}) {
  cap = Math.max(0, Math.min(cap, L.cont.caps.length - 1));
  if (cap !== L.cap) await carregaCap(cap);
  L.tx = L.pag; // colDeX usa a posição atual
  const col = fim ? L.ncols - 1 : colDoOff(off);
  L.pag = Math.floor(col / L.n) * L.n; posiciona();
}

/* ---------------- virar ---------------- */
async function vira(d) {
  if (L.animando || !L.aberto) return;
  L.ultAtiv = Date.now(); escondeSel(); $('#pop').hidden = true;
  if (L.modo === 'orig') return viraOrig(d);
  const caps = L.cont.caps;
  if (d > 0) {
    if (L.pag + L.n < L.ncols) await anima(1, () => { L.pag += L.n; posiciona(); });
    else if (L.cap < caps.length - 1) await anima(1, async () => { await carregaCap(L.cap + 1); L.pag = 0; posiciona(); });
    else { fimDoLivro(); return; }
    registraLeitura();
  } else {
    if (L.pag > 0) await anima(-1, () => { L.pag -= L.n; posiciona(); });
    else if (L.cap > 0) await anima(-1, async () => { await carregaCap(L.cap - 1); L.pag = Math.floor((L.ncols - 1) / L.n) * L.n; posiciona(); });
    else { toast('Você está no começo do livro'); return; }
    L.tVirada = Date.now();
  }
  salvaPos();
}
function registraLeitura() {
  const agora = Date.now(), dt = (agora - L.tVirada) / 1000; L.tVirada = agora;
  if (!L.viraSozinho && dt > 4 && dt < 360) { const v = L.cpp * L.n / (dt / 60); if (v > 250 && v < 6000) { L.est.vel = L.est.vel ? L.est.vel * .85 + v * .15 : v; localStorage.setItem('cabeceira.vel', Math.round(L.est.vel)); } }
  Tempo.pagina(L.n);
}
async function anima(d, troca) {
  const tipo = conf.tema === 'eink' ? 'nenhuma' : conf.anim;
  if (tipo === 'nenhuma' || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { await troca(); somPagina(d); return; }
  L.animando = true;
  const folhas = $('#folhas'), lv = $('#livro'), W = L.n * L.wp, H = L.lh, wp = L.wp;
  const clona = () => {
    // cópia leve: só o texto das páginas que estão à vista (o capítulo inteiro pesaria na virada)
    const c = folhas.cloneNode(false); c.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;inset:auto;box-shadow:none;border-radius:0`;
    for (const filho of folhas.children) { if (filho.id !== 'clip') { c.appendChild(filho.cloneNode(true)); continue; }
      const clip = filho.cloneNode(false), orig = $('#orig').cloneNode(true), fl = fluxo().cloneNode(false);
      if (L.modo === 'livro') { fl.style.transform = 'none'; fl.appendChild(fatiaVisivel()); }
      clip.append(fl, orig); c.appendChild(clip); }
    return c;
  };
  const velho = clona();
  try {
    await troca();
    const v = document.createElement('div'); v.className = 'virada'; lv.appendChild(v);
    const caixa = (left, width, clone, desl) => { const m = document.createElement('div'); m.className = 'meia'; m.style.cssText = `left:${left}px;width:${width}px`; clone.style.left = desl + 'px'; m.appendChild(clone); return m; };
    const face = (cls, clone, desl, w) => { const f = document.createElement('div'); f.className = 'face ' + cls; if (clone) { clone.style.left = desl + 'px'; f.appendChild(clone); } const sh = document.createElement('div'); sh.style.cssText = `position:absolute;inset:0;pointer-events:none;opacity:0;background:${cls === 'frente' ? `linear-gradient(${d > 0 ? 90 : 270}deg, transparent 40%, rgba(0,0,0,.28))` : `linear-gradient(${d > 0 ? 270 : 90}deg, rgba(0,0,0,.3), rgba(0,0,0,.04) 30%, transparent 60%)`}`; f.appendChild(sh); f._sh = sh; return f; };
    somPagina(d);
    if (tipo === 'deslizar') {
      const dur = 330, ease = 'cubic-bezier(.3,.7,.3,1)';
      if (d > 0) { const m = caixa(0, W, velho, 0); m.style.boxShadow = '8px 0 24px rgba(0,0,0,.25)'; v.appendChild(m); await m.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-W - 30}px)` }], { duration: dur, easing: ease }).finished; }
      else { const base = caixa(0, W, velho, 0); const novo = caixa(0, W, clona(), 0); novo.style.boxShadow = '8px 0 24px rgba(0,0,0,.25)'; v.append(base, novo); await novo.animate([{ transform: `translateX(${-W - 30}px)` }, { transform: 'translateX(0)' }], { duration: dur, easing: ease }).finished; }
    } else {
      const dur = L.n === 2 ? 720 : 560, ease = 'cubic-bezier(.42,.02,.3,1)';
      const gira = document.createElement('div'); gira.className = 'gira';
      let fixa, anim, frente, verso;
      if (L.n === 2) {
        if (d > 0) { fixa = caixa(0, wp, velho, 0); gira.style.cssText = `left:${wp}px;width:${wp}px;transform-origin:left center`; frente = face('frente', velho.cloneNode(true), -wp); verso = face('verso', clona(), 0); anim = [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-180deg)' }]; }
        else { fixa = caixa(wp, wp, velho, -wp); gira.style.cssText = `left:0;width:${wp}px;transform-origin:right center`; frente = face('frente', velho.cloneNode(true), 0); verso = face('verso', clona(), -wp); anim = [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg)' }]; }
      } else {
        if (d > 0) { gira.style.cssText = `left:0;width:${W}px;transform-origin:left center`; frente = face('frente', velho, 0); verso = face('verso', null, 0); anim = [{ transform: 'rotateY(0deg)', opacity: 1 }, { transform: 'rotateY(-120deg)', opacity: 1, offset: .78 }, { transform: 'rotateY(-165deg)', opacity: 0 }]; }
        else { fixa = caixa(0, W, velho, 0); gira.style.cssText = `left:0;width:${W}px;transform-origin:left center`; frente = face('frente', clona(), 0); verso = face('verso', null, 0); anim = [{ transform: 'rotateY(-165deg)', opacity: 0 }, { transform: 'rotateY(-120deg)', opacity: 1, offset: .22 }, { transform: 'rotateY(0deg)', opacity: 1 }]; }
      }
      gira.append(frente, verso); if (fixa) v.appendChild(fixa); v.appendChild(gira);
      const opt = { duration: dur, easing: ease };
      const fa = d > 0 ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }];
      frente._sh.animate(L.n === 2 || d > 0 ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], opt);
      verso._sh.animate([{ opacity: 1 }, { opacity: 0 }], opt);
      await gira.animate(anim, opt).finished;
    }
    v.remove();
  } catch (e) { console.warn(e); $$('.virada').forEach(x => x.remove()); }
  finally { L.animando = false; }
}
function fatiaVisivel() {
  const f = fluxo(), a = offInicioPag(L.pag), b = L.pag + L.n < L.ncols ? offInicioPag(L.pag + L.n) : L.idx.total;
  const r = document.createRange();
  if (b > a) { const rr = rangeDe(a, b); r.setStart(rr.startContainer, rr.startOffset); r.setEnd(rr.endContainer, rr.endOffset); } else { r.selectNodeContents(f); r.collapse(false); }
  // imagens nesta página que ficam antes/depois do texto
  for (const im of f.querySelectorAll('img')) { const ri = im.getBoundingClientRect(); if (!ri.width) continue; const col = colDeX(ri.left + 2); if (col < L.pag || col >= L.pag + L.n) continue; if (r.comparePoint(im, 0) < 0) r.setStartBefore(im); else if (r.comparePoint(im, 0) > 0) r.setEndAfter(im); }
  let parcial = false;
  if (r.startContainer.nodeType === 3) { const blk = r.startContainer.parentElement.closest('p, li, blockquote, h1, h2, h3, h4, dd, div') || f; const r2 = document.createRange(); r2.setStart(blk, 0); r2.setEnd(r.startContainer, r.startOffset); parcial = r2.toString().length > 0; }
  const frag = r.cloneContents();
  if (parcial) { let el = frag.firstElementChild; while (el) { el.classList.add('cont'); el = el.firstElementChild; } }
  return frag;
}
function tituloAqui(glob) {
  const toc = L.cont.toc; let ti = -1;
  for (let i = 0; i < toc.length; i++) { if (L.base[toc[i].cap] + toc[i].off <= glob + 2) ti = i; else if (ti >= 0) break; }
  let prox = null;
  if (ti >= 0) for (let j = ti + 1; j < toc.length; j++) if ((toc[j].n || 1) <= (toc[ti].n || 1)) { prox = L.base[toc[j].cap] + toc[j].off; break; }
  const tCap = L.cont.caps[L.cap].t || '';
  return { t: ti >= 0 ? toc[ti].t : (/project gutenberg|ebook|^cap[íi]tulo\s*\d+$|^in[íi]cio$/i.test(tCap) ? '' : tCap), prox: prox ?? (L.base[L.cap] + L.cont.caps[L.cap].chars), i: ti };
}
function fimDoLivro() {
  if (L.est.pct < .999) { L.est.pct = 1; salvaPos(); }
  mostraPop(null, `<h4>Fim 📖</h4><div class="sub">${esc(L.livro.titulo)}</div><p>Você chegou ao fim do livro${L.est.segundos ? `, depois de ${fmtMin(L.est.segundos / 60)} de leitura` : ''}${L.est.destaques.length ? ` e ${plural(L.est.destaques.length, 'destaque')}` : ''}.</p><div class="rodape-pop">${L.est.destaques.length ? '<button class="btn" data-acao="notas">Ver meus destaques</button>' : ''}<button class="btn pri" data-acao="estante">Voltar à estante</button></div>`);
}

/* ---------------- informações da página ---------------- */
function atualizaInfo() {
  if (L.modo === 'orig') return infoOrig();
  const c = L.cont.caps[L.cap], off = offInicioPag(), offFim = L.pag + L.n < L.ncols ? offInicioPag(L.pag + L.n) : c.chars;
  const glob = L.base[L.cap] + off, pct = Math.min(1, (L.base[L.cap] + offFim) / L.total);
  L.est.cap = L.cap; L.est.off = off; L.est.pct = L.pag + L.n >= L.ncols && L.cap === L.cont.caps.length - 1 ? 1 : glob / L.total; L.est.cpp = Math.round(L.cpp);
  const pagN = Math.round(L.base[L.cap] / L.cpp) + L.pag + 1, tot = Math.max(pagN + (L.ncols - L.pag - 1), Math.round(L.total / L.cpp));
  const vel = L.est.vel || +localStorage.getItem('cabeceira.vel') || 1000;
  const T = tituloAqui(glob), faltaCap = Math.max(0, T.prox - (L.base[L.cap] + offFim)), restaCap = Math.ceil(faltaCap / L.cpp);
  L.titAqui = T.t;
  $('#lCap').textContent = T.t || '';
  $('#lPag').textContent = `Página ${pagN} de ${tot}`;
  $('#lResta').textContent = restaCap > 0 ? `${plural(restaCap, 'página')} até o fim do capítulo · ${fmtMin(faltaCap / vel)}` : (pct < .999 ? 'Última página do capítulo' : 'Última página do livro');
  $('#lPct').textContent = `${Math.round(pct * 100)}% lido`;
  $('#lImpresso').textContent = (() => { if (c.pgs?.length) { let p = c.pgs[0][1]; for (const [o, pg] of c.pgs) { if (o <= off + 5) p = pg; else break; } return `pág. ${p} do PDF`; } return `faltam ${fmtMin(L.total * (1 - pct) / vel)} no livro`; })();
  const tr = $('#trilho'); tr.value = Math.round(glob / L.total * 1000); tr.style.setProperty('--p', (glob / L.total * 100).toFixed(2) + '%');
  const ttl = L.livro.titulo;
  $('.c-esq').textContent = L.livro.autor || ttl;
  let tDir = T, abreDir = false;
  if (L.n === 2 && L.pag + 1 < L.ncols) { const oR = offInicioPag(L.pag + 1), oR2 = L.pag + 2 < L.ncols ? offInicioPag(L.pag + 2) : c.chars; tDir = tituloAqui(L.base[L.cap] + oR); const tFim = tituloAqui(L.base[L.cap] + oR2 - 1); abreDir = tFim.i > tDir.i || (tDir.i > T.i && L.cont.toc[tDir.i] && L.base[L.cont.toc[tDir.i].cap] + L.cont.toc[tDir.i].off >= L.base[L.cap] + oR - 2); if (tFim.i > tDir.i) tDir = tFim; }
  $('.c-dir').textContent = tDir.t || ttl;
  // página da direita em branco (fim de capítulo): como no livro impresso, sem cabeçalho nem número
  const dirVazia = L.n === 2 && (L.pag + 1 >= L.ncols || offInicioPag(L.pag + 1) >= c.chars - 1);
  $('.f-esq').textContent = pagN; $('.f-dir').textContent = L.n === 2 ? (dirVazia ? '' : pagN + 1) : pagN;
  // abertura de capítulo: sem cabeçalho na primeira página
  $('.c-esq').style.visibility = L.pag === 0 ? 'hidden' : ''; $('.c-dir').style.visibility = (L.pag === 0 && L.n === 1) || abreDir || dirVazia ? 'hidden' : '';
  const marcada = L.est.favoritos.some(f => f.cap === L.cap && f.off >= off && f.off < Math.max(offFim, off + 1));
  $('#livro').classList.toggle('marcada', marcada); $('#btMarcar').classList.toggle('on', marcada);
  $('#btMarcar').innerHTML = `<svg><use href="#i-fita"/></svg>`; if (marcada) $('#btMarcar svg use').setAttribute('href', '#i-fita');
  bordas(glob / L.total);
}
function bordas(p) {
  const max = L.n === 2 ? 12 : 9;
  $('.borda.esq').style.width = L.n === 2 ? Math.round(2 + p * max) + 'px' : '0'; $('.borda.dir').style.width = Math.round(2 + (1 - p) * max) + 'px';
}
function marcasTrilho() {
  const el = $('#trilhoCaps'); el.innerHTML = '';
  if (L.modo === 'orig' || L.cont.caps.length > 80) return;
  el.innerHTML = L.base.slice(1).map(b => `<i style="left:${(b / L.total * 100).toFixed(2)}%"></i>`).join('');
}
let _salvaT;
// o que foi apagado fica anotado: sem isso, um destaque removido aqui voltaria pelo outro aparelho
const chaveFav = f => f.orig ? 'o' + f.p : f.cap + ':' + f.off;
const marcasDe = e => new Set([...(e.destaques || []).map(d => d.id), ...(e.favoritos || []).map(chaveFav)]);
function lembraMarcas() { L.marcas = marcasDe(L.est); }
function anotaApagados() { const m = marcasDe(L.est); for (const k of L.marcas || []) if (!m.has(k)) (L.est.apagados ||= {})[k] = Date.now(); L.marcas = m; }
// moveu: a pessoa mudou de página ou marcou algo (abrir o livro não conta como leitura mais nova)
function salvaPos(agora = false, moveu = !agora) {
  if (L.est) { if (moveu) L.est.movido = Date.now(); anotaApagados(); if (moveu) window.sincMudou?.(L.est); }
  clearTimeout(_salvaT);
  const f = () => {
    if (!L.est) return; L.est.ultimo = Date.now(); L.est.modo = L.modo;
    // chegou ao fim: guarda o dia (conta na meta do ano)
    if (L.est.pct >= .99 && !L.est.fim) { L.est.fim = Date.now(); setTimeout(() => window.livroTerminado?.(), 600); }
    return DB.put('estado', L.est).catch(() => { });
  };
  if (agora) return f(); _salvaT = setTimeout(f, 500);
}

/* ---------------- onde parei ---------------- */
async function ondeParei(est) {
  const t = textoCap(est.cap); let ini = Math.max(0, est.off - 360), tr = t.slice(ini, est.off);
  const k = tr.search(/[.!?…]\s+[A-ZÀ-Ý"“—]/); if (k >= 0 && k < tr.length - 60) tr = tr.slice(k + 1);
  tr = tr.replace(/\s+/g, ' ').trim(); if (tr.length < 30) return;
  const el = $('#ondeParei');
  el.innerHTML = `<div class="op-rot">Onde você parou · ${quando(est.ultimo)}</div><blockquote>${esc(tr)}</blockquote><div class="op-rod"><span>${esc(L.cont.caps[est.cap]?.t || '')}</span><button class="btn" id="opOk">Continuar</button></div>`;
  el.hidden = false; const fecha = () => { el.hidden = true; }; $('#opOk').onclick = fecha; setTimeout(fecha, 14000);
}
function textoCap(i) { if (!L.txt.has(i)) L.txt.set(i, textoDeHtml(L.cont.caps[i].html)); return L.txt.get(i); }

/* ---------------- destaques ---------------- */
function pintaDestaques() {
  const f = fluxo();
  f.querySelectorAll('mark.hl').forEach(m => m.replaceWith(...m.childNodes)); f.normalize();
  indexa();
  for (const d of L.est.destaques.filter(d => d.cap === L.cap).sort((a, b) => a.a - b.a)) { envolve(d); indexa(); }
}
function envolve(d) {
  const { nos, ini } = L.idx, marks = [];
  for (let i = 0; i < nos.length; i++) {
    const s = ini[i], e = s + nos[i].data.length; if (e <= d.a || s >= d.b) continue;
    if (/^(TABLE|TBODY|THEAD|TFOOT|TR|UL|OL|DL)$/.test(nos[i].parentNode.nodeName)) continue;
    let n = nos[i]; const de = Math.max(d.a, s) - s, ate = Math.min(d.b, e) - s;
    if (ate < n.data.length) n.splitText(ate); if (de > 0) n = n.splitText(de);
    const m = document.createElement('mark'); m.className = `hl ${d.cor}${d.nota ? ' tem-nota' : ''}`; m.dataset.d = d.id; n.replaceWith(m); m.append(n); marks.push(m);
  }
  marks[marks.length - 1]?.classList.add('ultimo');
}
function textoEntre(a, b) { // texto com espaço entre parágrafos
  const { nos, ini } = L.idx; let out = '', blAnt = null;
  for (let i = noDoOff(a); i < nos.length && ini[i] < b; i++) {
    const bl = nos[i].parentElement.closest('p, h1, h2, h3, h4, h5, h6, li, blockquote, td, dd, div');
    const s = nos[i].data.slice(Math.max(0, a - ini[i]), Math.max(0, b - ini[i]));
    if (blAnt && bl !== blAnt && out && !/\s$/.test(out)) out += ' '; out += s; blAnt = bl;
  }
  return out.replace(/\s+/g, ' ').trim();
}
function offDe(node, o) { const r = document.createRange(); r.setStart(fluxo(), 0); r.setEnd(node, o); return r.toString().length; }
function selecaoAtual() {
  const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return null;
  const r = s.getRangeAt(0); if (!fluxo().contains(r.commonAncestorContainer)) return null;
  let a = offDe(r.startContainer, r.startOffset), b = offDe(r.endContainer, r.endOffset);
  const t = textoCap(L.cap); while (a < b && /\s/.test(t[a])) a++; while (b > a && /\s/.test(t[b - 1])) b--;
  if (b <= a) return null;
  // sempre palavras inteiras: começar ou terminar no meio de uma palavra corta o destaque (e muda a quebra das linhas)
  const letra = ch => ch && /[\p{L}\p{N}'’-]/u.test(ch);
  while (a > 0 && letra(t[a - 1]) && letra(t[a])) a--; while (b < t.length && letra(t[b]) && letra(t[b - 1])) b++;
  return { a, b, txt: textoEntre(a, b), rect: r.getBoundingClientRect() };
}
let _selT, L_sel = null, L_dest = null;
document.addEventListener('selectionchange', () => { clearTimeout(_selT); _selT = setTimeout(() => { if (!L.aberto || L.modo !== 'livro') return; const s = selecaoAtual(); if (s) { L_sel = s; L_dest = null; mostraMenuSel(s.rect); } else if (!L_dest) escondeSel(); }, 220); });
function mostraMenuSel(rect, dest = null) {
  const m = $('#menuSel'); m.hidden = false;
  m.querySelector('[data-ms=apagar]').hidden = !dest;
  m.querySelector('[data-ms=dic]').hidden = !!dest && dest.txt.split(/\s+/).length > 3;
  m.querySelectorAll('.cores button').forEach(b => b.classList.toggle('on', !!dest && b.dataset.cor === dest.cor));
  const w = m.offsetWidth, h = m.offsetHeight;
  let top = rect.top - h - 12; if (top < 8) top = Math.min(innerHeight - h - 8, rect.bottom + 12);
  m.style.top = top + 'px'; m.style.left = Math.max(8, Math.min(innerWidth - w - 8, rect.left + rect.width / 2 - w / 2)) + 'px';
}
function escondeSel() { $('#menuSel').hidden = true; L_dest = null; }
function novoDestaque(cor, sel = L_sel) {
  if (!sel) return null;
  // junta com destaques que se sobrepõem
  const sob = L.est.destaques.filter(d => d.cap === L.cap && d.a < sel.b && d.b > sel.a);
  let a = sel.a, b = sel.b, nota = '';
  for (const d of sob) { a = Math.min(a, d.a); b = Math.max(b, d.b); if (d.nota) nota += (nota ? '\n' : '') + d.nota; }
  L.est.destaques = L.est.destaques.filter(d => !sob.includes(d));
  const d = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), cap: L.cap, a, b, txt: textoEntre(a, b), cor, nota, quando: Date.now() };
  L.est.destaques.push(d); getSelection().removeAllRanges(); pintaDestaques(); salvaPos(); return d;
}
async function acaoSel(acao, cor) {
  const dest = L_dest, sel = L_sel;
  const alvo = dest || sel; if (!alvo) return;
  const txt = dest ? dest.txt : sel.txt;
  if (cor) { if (dest) { dest.cor = cor; dest.mudou = Date.now(); pintaDestaques(); salvaPos(); } else novoDestaque(cor); escondeSel(); return; }
  if (acao === 'apagar' && dest) { L.est.destaques = L.est.destaques.filter(d => d !== dest); pintaDestaques(); salvaPos(); escondeSel(); toast('Destaque apagado'); return; }
  if (acao === 'nota') {
    escondeSel(); const v = await dialogo({ titulo: dest?.nota ? 'Editar nota' : 'Nova nota', html: `<p style="font-family:var(--serifa);font-style:italic">“${esc(txt.length > 220 ? txt.slice(0, 220) + '…' : txt)}”</p>`, campo: { valor: dest?.nota || '', ph: 'O que você pensou sobre esse trecho?' }, botoes: [{ t: 'Cancelar', v: false }, { t: 'Salvar nota', v: true, pri: true }] });
    if (typeof v === 'string') { const d = dest || novoDestaque('amarelo', sel); if (d) { d.nota = v.trim(); d.mudou = Date.now(); pintaDestaques(); salvaPos(); toast('Nota salva'); } }
    return;
  }
  if (acao === 'copiar') { await navigator.clipboard?.writeText(`“${txt}”\n— ${L.livro.autor ? L.livro.autor + ', ' : ''}${L.livro.titulo}`).catch(() => { }); getSelection().removeAllRanges(); escondeSel(); toast('Copiado, com o nome do livro'); return; }
  if (acao === 'dic') { const r = (dest ? $(`mark[data-d="${dest.id}"]`)?.getBoundingClientRect() : sel.rect); escondeSel(); getSelection().removeAllRanges(); window.dicOff?.(alvo.a); abreDicionario(txt.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, ''), r); return; }
  if (acao === 'ouvir') { escondeSel(); getSelection().removeAllRanges(); iniciaVoz(alvo.a); return; }
  if (acao === 'imagem') { escondeSel(); getSelection().removeAllRanges(); citacaoImagem(txt); return; }
}

/* ---------------- favoritos (marcar página) ---------------- */
function marcaPagina() {
  if (L.modo === 'orig') { const f = L.est.favoritos, i = f.findIndex(x => x.orig && x.p === O.pag); if (i >= 0) f.splice(i, 1); else f.push({ orig: true, p: O.pag, txt: `Página ${O.pag + 1}`, quando: Date.now() }); salvaPos(); infoOrig(); toast(i >= 0 ? 'Marcador removido' : 'Página marcada'); return; }
  const off = offInicioPag(), offFim = L.pag + L.n < L.ncols ? offInicioPag(L.pag + L.n) : L.cont.caps[L.cap].chars;
  const f = L.est.favoritos, ja = f.filter(x => x.cap === L.cap && x.off >= off && x.off < Math.max(offFim, off + 1));
  if (ja.length) { L.est.favoritos = f.filter(x => !ja.includes(x)); toast('Marcador removido'); }
  else { f.push({ cap: L.cap, off, txt: textoCap(L.cap).slice(off, off + 140).replace(/\s+/g, ' ').trim(), quando: Date.now() }); toast('Página marcada'); }
  salvaPos(); atualizaInfo();
}

/* ---------------- links e notas de rodapé ---------------- */
function seguirLink(a) {
  if (a.dataset.ext) { window.open(a.dataset.ext, '_blank', 'noopener'); return; }
  const alvo = a.dataset.alvo, [arq, frag] = alvo.split('#'), ci = L.mapa[arq]; if (ci == null) return;
  const t = document.createElement('template'); t.innerHTML = L.cont.caps[ci].html;
  const el = frag ? t.content.querySelector(`[data-id="${CSS.escape(alvo)}"]`) : null;
  if (el) {
    const bloco = el.closest('aside, li, p, dd, div[data-tipo], [data-tipo*="note"]') || el;
    const tipo = (el.dataset.tipo || '') + ' ' + (bloco.dataset?.tipo || '') + ' ' + (a.dataset.tipo || '');
    const pareceNota = /note|nota/i.test(tipo) || ((a.closest('sup') || /^[[(]?[\d*†‡]+[\])]?$/.test(a.textContent.trim())) && bloco.textContent.length < 2000);
    if (pareceNota) { bloco.querySelectorAll('img[data-img]').forEach(im => im.src = urlImg(im.dataset.img)); mostraPop(a.getBoundingClientRect(), `<div class="sub">Nota</div><div class="nota-pop">${bloco.innerHTML}</div><div class="rodape-pop"><button class="btn" data-ir="${esc(alvo)}">Ir até a nota</button></div>`); return; }
  }
  irPara(alvo);
}
function irPara(alvo) {
  const [arq] = alvo.split('#'), ci = L.mapa[arq]; if (ci == null) return;
  let off = 0; const t = document.createElement('template'); t.innerHTML = L.cont.caps[ci].html;
  const el = alvo.includes('#') ? t.content.querySelector(`[data-id="${CSS.escape(alvo)}"]`) : null;
  if (el) { const r = document.createRange(); r.setStart(t.content, 0); r.setEndBefore(el); off = r.toString().length; }
  L.hist.push({ cap: L.cap, off: offInicioPag() });
  vaiPara(ci, off).then(() => { salvaPos(); mostraPop(null, `<div class="rodape-pop" style="margin:0"><span>Pulou para outro trecho.</span><button class="btn pri" data-acao="volta">← Voltar para onde eu estava</button></div>`, 7000); });
}
let _popT;
function mostraPop(rect, html, ms = 0) {
  const p = $('#pop'); p.innerHTML = html; p.hidden = false; clearTimeout(_popT);
  const w = p.offsetWidth, h = p.offsetHeight;
  if (rect) { let top = rect.bottom + 10; if (top + h > innerHeight - 10) top = Math.max(10, rect.top - h - 10); p.style.top = top + 'px'; p.style.left = Math.max(10, Math.min(innerWidth - w - 10, rect.left + rect.width / 2 - w / 2)) + 'px'; p.style.bottom = ''; }
  else { p.style.left = Math.max(10, (innerWidth - w) / 2) + 'px'; p.style.top = Math.max(10, innerHeight - h - (document.body.classList.contains('ui') ? 110 : 40)) + 'px'; }
  if (ms) _popT = setTimeout(() => p.hidden = true, ms);
}
$('#pop').addEventListener('click', e => {
  const b = e.target.closest('button, a'); if (!b) return;
  if (b.dataset.ir) { $('#pop').hidden = true; irPara(b.dataset.ir); }
  else if (b.dataset.acao === 'volta') { const h = L.hist.pop(); $('#pop').hidden = true; if (h) vaiPara(h.cap, h.off).then(salvaPos); }
  else if (b.dataset.acao === 'estante') { $('#pop').hidden = true; fechaLivro(); }
  else if (b.dataset.acao === 'notas') { $('#pop').hidden = true; abrePainel('notas'); }
  else if (b.dataset.alvo) { e.preventDefault(); $('#pop').hidden = true; seguirLink(b); }
});

/* ---------------- modo original (páginas do PDF / quadrinhos) ---------------- */
async function abreOrig(p = 0) {
  L.modo = 'orig'; $('#livro').classList.add('modo-orig'); $('#trilhoCaps').innerHTML = '';
  if (L.livro.tipo === 'pdf' && O.id !== L.id) {
    prep('Abrindo as páginas…', '', .3);
    try { const a = await DB.get('arquivos', L.id), P = await pdfjs(); O.doc = await P.getDocument({ data: new Uint8Array(await a.blob.arrayBuffer()), isEvalSupported: false }).promise; O.N = O.doc.numPages; O.id = L.id; O.outline = null; }
    finally { prep(false); }
    const ref = Math.min(O.N, 2), pg = await O.doc.getPage(ref), vp = pg.getViewport({ scale: 1 }), rec = conf.recorte ? await recorteDe(ref - 1) : null;
    O.aspecto = rec ? (vp.width * (rec[2] - rec[0])) / (vp.height * (rec[3] - rec[1])) : vp.width / vp.height;
  } else if (L.livro.tipo === 'cbz') {
    O.N = Object.keys(L.cont.imgs).length; O.id = L.id;
    const bm = await createImageBitmap(L.cont.imgs.q0); O.aspecto = bm.width / bm.height; bm.close();
  }
  O.aspecto = Math.max(.45, Math.min(1.5, O.aspecto));
  O.pag = Math.max(0, Math.min(p, O.N - 1));
  geometria(); await mostraOrig();
}
async function recorteDe(i) {
  if (O.rec.has(i)) return O.rec.get(i);
  let r = null;
  try {
    const b = await renderPagina(O.doc, i + 1, 240, null, 'image/png'), bm = await createImageBitmap(b), c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bm, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; bm.close();
    const lin = new Array(c.height).fill(0), col = new Array(c.width).fill(0);
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const k = (y * c.width + x) * 4; if (d[k] * .3 + d[k + 1] * .59 + d[k + 2] * .11 < 215) { lin[y]++; col[x]++; } }
    const lim = 1, y0 = lin.findIndex(v => v > lim), y1 = c.height - 1 - [...lin].reverse().findIndex(v => v > lim), x0 = col.findIndex(v => v > lim), x1 = c.width - 1 - [...col].reverse().findIndex(v => v > lim);
    if (y0 >= 0 && x0 >= 0 && y1 > y0 && x1 > x0) {
      const pad = .025; r = [Math.max(0, x0 / c.width - pad), Math.max(0, y0 / c.height - pad), Math.min(1, x1 / c.width + pad), Math.min(1, y1 / c.height + pad)];
      if ((r[2] - r[0]) * (r[3] - r[1]) > .9 || r[2] - r[0] < .25 || r[3] - r[1] < .25) r = null;
    }
  } catch { }
  O.rec.set(i, r); return r;
}
function spreadDe(i) { if (L.n === 1) return [i]; if (i === 0) return [null, 0]; const l = i % 2 === 1 ? i : i - 1; return [l, l + 1 < O.N ? l + 1 : null]; }
async function imgOrig(i) {
  const larg = Math.min(2000, Math.round(L.wp * Math.min(2.5, devicePixelRatio || 1)));
  const k = `${i}|${larg}|${conf.recorte}`;
  if (O.cache.has(k)) return O.cache.get(k);
  let blob;
  if (L.livro.tipo === 'cbz') blob = L.cont.imgs['q' + i];
  else blob = await renderPagina(O.doc, i + 1, larg, conf.recorte ? await recorteDe(i) : null);
  const u = URL.createObjectURL(blob); O.cache.set(k, u);
  if (O.cache.size > 18) { const [k0, u0] = O.cache.entries().next().value; O.cache.delete(k0); URL.revokeObjectURL(u0); }
  return u;
}
async function mostraOrig() {
  const sp = spreadDe(O.pag), el = $('#orig');
  const urls = await Promise.all(sp.map(i => i == null ? null : imgOrig(i)));
  el.innerHTML = urls.map(u => `<div class="pg">${u ? `<img src="${u}" alt="">` : ''}</div>`).join('');
  await Promise.all([...el.querySelectorAll('img')].map(im => im.decode().catch(() => { })));
  infoOrig();
  // já prepara a próxima
  const prox = spreadDe(Math.min(O.N - 1, (sp[sp.length - 1] ?? 0) + 1)); setTimeout(() => prox.forEach(i => i != null && imgOrig(i)), 150);
}
async function viraOrig(d) {
  const sp = spreadDe(O.pag), ult = sp.filter(x => x != null);
  let novo = d > 0 ? Math.max(...ult) + 1 : Math.min(...ult) - 1;
  if (novo >= O.N) { fimDoLivro(); return; } if (novo < 0) { toast('Você está no começo'); return; }
  await anima(d, async () => { O.pag = novo; await mostraOrig(); });
  if (d > 0) registraLeitura(); else L.tVirada = Date.now();
  L.est.pagOrig = O.pag; salvaPos();
}
function infoOrig() {
  const sp = spreadDe(O.pag).filter(x => x != null), a = Math.min(...sp) + 1, b = Math.max(...sp) + 1;
  $('#lCap').textContent = L.livro.tipo === 'pdf' ? 'Páginas originais' : 'Quadrinhos';
  $('#lPag').textContent = a === b ? `Página ${a} de ${O.N}` : `Páginas ${a}–${b} de ${O.N}`;
  $('#lResta').textContent = `faltam ${plural(O.N - b, 'página')}`;
  const pct = b / O.N; $('#lPct').textContent = `${Math.round(pct * 100)}% lido`; $('#lImpresso').textContent = L.livro.temTexto ? 'toque em ⋯ para ver como livro' : '';
  const tr = $('#trilho'); tr.value = Math.round((a - 1) / Math.max(1, O.N - 1) * 1000); tr.style.setProperty('--p', ((a - 1) / Math.max(1, O.N - 1) * 100).toFixed(2) + '%');
  L.est.pct = O.N > 1 ? (b - 1) / (O.N - 1) : 1; L.est.pagOrig = O.pag;
  const marcada = L.est.favoritos.some(f => f.orig && sp.includes(f.p));
  $('#livro').classList.toggle('marcada', marcada); $('#btMarcar').classList.toggle('on', marcada);
  bordas(L.est.pct);
}
async function trocaModo() {
  if (L.livro.tipo !== 'pdf' || !L.livro.temTexto) return;
  if (L.modo === 'livro') {
    const c = L.cont.caps[L.cap], off = offInicioPag(); let p = 1; for (const [o, pg] of c.pgs || []) { if (o <= off + 5) p = pg; else break; }
    await abreOrig(p - 1); toast('Mostrando as páginas originais do PDF');
  } else {
    const alvo = O.pag + 1; let melhor = { cap: 0, off: 0 };
    outer: for (let i = 0; i < L.cont.caps.length; i++) for (const [o, pg] of L.cont.caps[i].pgs || []) { if (pg <= alvo) melhor = { cap: i, off: o }; else break outer; }
    L.modo = 'livro'; $('#livro').classList.remove('modo-orig'); geometria(); L.cap = -1; await vaiPara(melhor.cap, melhor.off); marcasTrilho(); toast('De volta ao modo livro');
  }
  salvaPos();
}

/* ---------------- toques, teclas e gestos ---------------- */
let _ini = null, _cliqueT = null;
$('#mesa').addEventListener('pointerdown', e => { if (e.button) return; if (_cliqueT) { clearTimeout(_cliqueT); _cliqueT = null; _ini = null; return; } _ini = { x: e.clientX, y: e.clientY, t: Date.now(), tipo: e.pointerType }; });
$('#mesa').addEventListener('pointerup', e => {
  if (!_ini || !L.aberto) return; const s = _ini; _ini = null; L.ultAtiv = Date.now();
  const dx = e.clientX - s.x, dy = e.clientY - s.y, dt = Date.now() - s.t;
  if (getSelection().toString().trim() && L.modo === 'livro') return;
  if (s.tipo !== 'mouse' && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3 && dt < 800) { vira(dx < 0 ? 1 : -1); return; }
  if (Math.abs(dx) > 8 || Math.abs(dy) > 8 || dt > 600) return;
  const mk = e.target.closest('mark.hl'); if (mk && L.modo === 'livro') { const d = L.est.destaques.find(x => x.id === mk.dataset.d); if (d) { L_dest = d; L_sel = null; mostraMenuSel(mk.getBoundingClientRect(), d); return; } }
  const a = e.target.closest('a[data-alvo], a[data-ext]'); if (a) { seguirLink(a); return; }
  const im = e.target.closest('#fluxo img'); if (im && L.modo === 'livro' && $('#menuSel').hidden && $('#pop').hidden && $('#painel').hidden && window.abreVisor) { abreVisor(im.src, im.alt); return; }
  if ($('#menuSel').hidden && $('#pop').hidden && $('#painel').hidden && window.tocaDificil?.(e)) return;
  if (!$('#menuSel').hidden || !$('#pop').hidden) { escondeSel(); $('#pop').hidden = true; return; }
  if (!$('#painel').hidden) { fechaPaineis(); return; }
  const x = e.clientX / innerWidth, y = e.clientY / innerHeight, acao = () => { _cliqueT = null; if (getSelection().toString().trim()) return; const z = zonaToque(x, y); if (z) vira(z); else alternaUI(); };
  // com mouse, espera um instante: se vier um segundo clique é seleção de palavra, não virada
  if (s.tipo === 'mouse' && e.target.closest('#fluxo')) _cliqueT = setTimeout(acao, 230); else acao();
});
// o que cada parte da tela faz: "lados" (esquerda volta, direita avança), "umamao" (qualquer toque avança) ou "cimabaixo"
function zonaToque(x, y) {
  const meio = x >= .28 && x <= .72;
  if (conf.toque === 'umamao') return meio && y > .3 && y < .7 ? 0 : 1;
  if (conf.toque === 'cimabaixo') return meio && y > .36 && y < .64 ? 0 : y < .5 ? -1 : 1;
  return x < .28 ? -1 : x > .72 ? 1 : 0;
}
$('#mesa').addEventListener('dblclick', e => { if (e.target.closest('#fluxo')) return; });
let _rodaT = 0;
$('#mesa').addEventListener('wheel', e => { if (!L.aberto || Date.now() - _rodaT < 420 || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 25) return; _rodaT = Date.now(); vira((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1); }, { passive: true });
/* gestos de celular: pinça muda o tamanho da letra; deslizar para cima/baixo no terço esquerdo muda o brilho */
let _gesto = null;
function avisoGesto(txt) {
  let a = $('#gestoAviso'); if (!a) { a = document.createElement('div'); a.id = 'gestoAviso'; $('#leitor').append(a); }
  a.textContent = txt; a.classList.add('on'); clearTimeout(a._t); a._t = setTimeout(() => a.classList.remove('on'), 700);
}
const distToque = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
$('#mesa').addEventListener('touchstart', e => {
  if (!L.aberto) return;
  if (e.touches.length === 2 && L.modo === 'livro') { _ini = null; _gesto = { tipo: 'pinca', d0: distToque(e.touches), t0: conf.tam, tam: conf.tam }; return; }
  if (e.touches.length === 1 && conf.gestos !== false) { const t = e.touches[0]; const x = t.clientX / innerWidth; if (x > .04 && x < .28) _gesto = { tipo: 'brilho?', x: t.clientX, y: t.clientY, e0: conf.escuro }; else _gesto = null; }
}, { passive: true });
$('#mesa').addEventListener('touchmove', e => {
  const g = _gesto; if (!g) return;
  if (g.tipo === 'pinca' && e.touches.length === 2) {
    e.preventDefault();
    const tam = Math.max(12, Math.min(36, Math.round(g.t0 * distToque(e.touches) / g.d0)));
    if (tam !== g.tam) { g.tam = tam; avisoGesto('Aa  ' + tam); $('#fluxo') && ($('#livro').style.setProperty('--zoomGesto', (tam / g.t0).toFixed(3))); }
    return;
  }
  if (e.touches.length !== 1) return;
  const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
  if (g.tipo === 'brilho?') { if (Math.abs(dy) > 24 && Math.abs(dy) > Math.abs(dx) * 1.6 && !getSelection().toString().trim()) { g.tipo = 'brilho'; g.y = t.clientY; _ini = null; } else if (Math.abs(dx) > 24) { _gesto = null; } return; }
  if (g.tipo === 'brilho') {
    e.preventDefault();
    conf.escuro = Math.max(0, Math.min(1, g.e0 + (t.clientY - g.y) / (innerHeight * .6)));
    aplicaLuz(); avisoGesto('☀  ' + Math.round((1 - conf.escuro) * 100) + '%');
  }
}, { passive: false });
const fimGesto = () => {
  const g = _gesto; if (!g) return; _gesto = null;
  if (g.tipo === 'pinca') { $('#livro').style.removeProperty('--zoomGesto'); if (g.tam !== conf.tam) { conf.tam = g.tam; salvaConf(); aplicaAparencia(true); } _ini = null; }
  else if (g.tipo === 'brilho') { salvaConf(); _ini = null; }
};
$('#mesa').addEventListener('touchend', e => { if (!e.touches.length) fimGesto(); });
$('#mesa').addEventListener('touchcancel', fimGesto);

function alternaUI(on) { document.body.classList.toggle('ui', on ?? !document.body.classList.contains('ui')); if (!document.body.classList.contains('ui')) $('#trilhoDica').classList.remove('on'); }
addEventListener('keydown', e => {
  if (!L.aberto || e.target.closest?.('input, textarea, select, dialog')) return;
  if ($('#rapida') && !$('#rapida').hidden) return teclaRapida(e);
  const k = e.key; L.ultAtiv = Date.now();
  if (['ArrowRight', 'PageDown', ' '].includes(k) && !e.shiftKey || k === 'ArrowDown') { e.preventDefault(); vira(1); }
  else if (['ArrowLeft', 'PageUp'].includes(k) || (k === ' ' && e.shiftKey) || k === 'ArrowUp') { e.preventDefault(); vira(-1); }
  else if (k === 'Escape') { if (!$('#menuSel').hidden || !$('#pop').hidden) { escondeSel(); $('#pop').hidden = true; } else if (!$('#painel').hidden) fechaPaineis(); else if (document.body.classList.contains('ui')) alternaUI(false); else fechaLivro(); }
  else if ((k === 'f' && (e.ctrlKey || e.metaKey)) || k === '/') { e.preventDefault(); abrePainel('busca'); }
  else if (e.ctrlKey || e.metaKey || e.altKey) return;
  else if (k === 's') abrePainel('sumario'); else if (k === 'a') abrePainel('aparencia'); else if (k === 'n') abrePainel('notas'); else if (k === 'm') marcaPagina();
  else if (k === 'Home') vaiPara(L.cap, 0); else if (k === 'f') telaCheia();
});
$('#btVoltar').onclick = () => fechaLivro();
$('#btMarcar').onclick = marcaPagina;
$$('[data-painel]').forEach(b => b.onclick = () => abrePainel(b.dataset.painel));
$('#pFecha').onclick = () => fechaPaineis();
$('#menuSel').addEventListener('pointerdown', e => e.preventDefault()); // não perde a seleção
$('#menuSel').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; acaoSel(b.dataset.ms, b.dataset.cor); });
// trilho (arrastar para ir a qualquer ponto)
const tr = $('#trilho');
function destinoTrilho(v) {
  if (L.modo === 'orig') return { orig: Math.round(v / 1000 * (O.N - 1)) };
  const g = v / 1000 * L.total; let cap = 0; while (cap + 1 < L.base.length && L.base[cap + 1] <= g) cap++;
  return { cap, off: Math.round(g - L.base[cap]) };
}
tr.addEventListener('input', () => {
  const d = destinoTrilho(+tr.value), dica = $('#trilhoDica');
  dica.textContent = d.orig != null ? `Página ${d.orig + 1}` : `${L.cont.caps[d.cap].t || ''} · ${Math.round(tr.value / 10)}%`;
  dica.style.left = (tr.value / 10) + '%'; dica.classList.add('on'); tr.style.setProperty('--p', tr.value / 10 + '%');
});
tr.addEventListener('change', async () => {
  $('#trilhoDica').classList.remove('on'); const d = destinoTrilho(+tr.value);
  L.hist.push(L.modo === 'orig' ? { orig: O.pag } : { cap: L.cap, off: offInicioPag() });
  if (d.orig != null) { O.pag = d.orig; await mostraOrig(); } else await vaiPara(d.cap, d.off);
  salvaPos();
});
let _resT;
addEventListener('resize', () => { clearTimeout(_resT); _resT = setTimeout(() => { if (L.aberto) aplicaAparencia(true); }, 180); });
document.addEventListener('visibilitychange', () => { if (document.hidden) salvaPos(true); else if (L.aberto) { pedeTelaAcesa(); L.ultAtiv = Date.now(); } });

/* ---------------- tela acesa, tela cheia, tempo ---------------- */
let _trava = null;
async function pedeTelaAcesa() { try { if ('wakeLock' in navigator && !_trava) { _trava = await navigator.wakeLock.request('screen'); _trava.addEventListener('release', () => _trava = null); } } catch { } }
function soltaTela() { _trava?.release().catch(() => { }); _trava = null; }
function telaCheia() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => toast('Seu navegador não deixou entrar em tela cheia')); }
const Tempo = {
  async soma(seg, pags = 0) {
    const dia = hoje(); const r = await DB.get('dias', dia).catch(() => null) || { dia, seg: 0, pags: 0, livros: [] };
    r.seg += seg; r.pags += pags; if (L.id && !r.livros.includes(L.id)) r.livros.push(L.id);
    await DB.put('dias', r).catch(() => { });
  },
  pagina(n) { this.soma(0, n); }
};
setInterval(() => {
  if (!L.aberto || document.hidden || Date.now() - L.ultAtiv > 150000 && !(window.Voz?.ativo)) return;
  L.est.segundos = (L.est.segundos || 0) + 15; Tempo.soma(15); salvaPos(false, false);
}, 15000);
