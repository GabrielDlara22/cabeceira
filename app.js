'use strict';
/* =========================================================
   Cabeceira · base: utilidades, banco, importação, estante
   ========================================================= */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const espera = ms => new Promise(r => setTimeout(r, ms));
const LIB = {
  pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  pdfw: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  fflate: 'https://cdn.jsdelivr.net/npm/fflate@0.8.2/umd/index.js'
};
const _scripts = {};
function script(src) {
  return _scripts[src] ||= new Promise((ok, erro) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok;
    s.onerror = () => { delete _scripts[src]; erro(new Error('Não consegui baixar um componente. Confira a internet e tente de novo.')); };
    document.head.append(s);
  });
}
async function pdfjs() { await script(LIB.pdf); pdfjsLib.GlobalWorkerOptions.workerSrc = LIB.pdfw; return pdfjsLib; }

// salvar um arquivo (no app Android isto é trocado por "salvar em Downloads")
async function salvaArquivo(blob, nome) {
  const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
// compartilhar (no navegador usa o Web Share; no app, o compartilhar do Android)
function podeCompartilhar(blob) { return !!navigator.canShare?.({ files: [new File([blob], 'x.png', { type: blob.type })] }); } // "function" para o app do Android poder trocar pela do sistema
async function compartilhaArquivo(blob, nome, texto) { await navigator.share({ files: [new File([blob], nome, { type: blob.type })], text: texto }).catch(() => { }); }

let _toastT;
function toast(msg, ms = 2800) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(_toastT); _toastT = setTimeout(() => t.classList.remove('on'), ms); }
function prep(tit, sub = '', p = null) {
  const el = $('#prep'); if (tit === false) { el.hidden = true; return; }
  el.hidden = false; $('#prepTit').textContent = tit; $('#prepSub').textContent = sub;
  $('#prepBarra').style.width = p == null ? '0' : Math.round(p * 100) + '%';
}
const fmtMin = m => { m = Math.max(1, Math.round(m)); if (m < 60) return `${m} min`; const h = Math.floor(m / 60), r = m % 60; return r ? `${h} h ${r} min` : `${h} h`; };
const plural = (n, s, p) => `${n.toLocaleString('pt-BR')} ${n === 1 ? s : (p || s + 's')}`;
const hoje = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const quando = t => { const s = (Date.now() - t) / 1000; if (s < 90) return 'agora há pouco'; if (s < 3600) return `há ${Math.round(s / 60)} min`; if (s < 86400) return `há ${Math.round(s / 3600)} h`; const d = Math.round(s / 86400); return d === 1 ? 'ontem' : d < 30 ? `há ${d} dias` : new Date(t).toLocaleDateString('pt-BR'); };

/* diálogos simples (sem alert/confirm do navegador) */
function dialogo({ titulo, texto = '', html = '', botoes = [{ t: 'OK', v: true, pri: true }], campo = null }) {
  return new Promise(ok => {
    const d = $('#dlg'); d.onclick = null;
    d.innerHTML =`<h3>${esc(titulo)}</h3>${texto ? `<p>${esc(texto)}</p>` : ''}${html}${campo != null ? (campo.linha ? `<input id="dlgCampo" class="dlg-linha" maxlength="60" autocomplete="off" placeholder="${esc(campo.ph || '')}" value="${esc(campo.valor || '')}">` : `<textarea id="dlgCampo" placeholder="${esc(campo.ph || '')}">${esc(campo.valor || '')}</textarea>`) : ''}<div class="dlg-acoes">${botoes.map((b, i) => `<button class="btn ${b.pri ? 'pri' : ''} ${b.perigo ? 'perigo' : ''}" data-i="${i}">${esc(b.t)}</button>`).join('')}</div>`;
    let feito = false;
    const fim = v => { if (feito) return; feito = true; d.close(); ok(v); };
    d.querySelectorAll('.dlg-acoes button').forEach(b => b.onclick = () => { const bt = botoes[+b.dataset.i]; fim(campo != null && bt.v === true ? $('#dlgCampo').value : bt.v); });
    d.onclose = () => { if (!d.open) fim(undefined); }; // o "close" do diálogo anterior chega atrasado: não fecha este
    if (campo?.linha) $('#dlgCampo').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('.btn.pri')?.click(); } };
    d.showModal(); (campo != null ? $('#dlgCampo') : d.querySelector('.btn.pri'))?.focus();
  });
}

/* ---------------- banco (IndexedDB) ---------------- */
const DB = {
  _db: null,
  abre() {
    return this._db ||= new Promise((ok, erro) => {
      const r = indexedDB.open('cabeceira', 1);
      r.onupgradeneeded = () => { const d = r.result; for (const s of ['livros', 'conteudo', 'estado', 'arquivos']) d.createObjectStore(s, { keyPath: 'id' }); d.createObjectStore('dias', { keyPath: 'dia' }); };
      r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error);
    });
  },
  async op(st, modo, fn) { const d = await this.abre(); return new Promise((ok, erro) => { const tx = d.transaction(st, modo); const req = fn(tx.objectStore(st)); tx.oncomplete = () => ok(req?.result); tx.onerror = () => erro(tx.error); tx.onabort = () => erro(tx.error || new Error('Sem espaço para guardar o livro')); }); },
  get(s, k) { return this.op(s, 'readonly', o => o.get(k)); },
  put(s, v) { return this.op(s, 'readwrite', o => o.put(v)); },
  del(s, k) { return this.op(s, 'readwrite', o => o.delete(k)); },
  todos(s) { return this.op(s, 'readonly', o => o.getAll()); }
};

/* ---------------- preferências ---------------- */
const PADRAO = { tema: 'papel', fonte: 'literata', tam: 20, entre: 1.55, margem: 2, alinha: 'justify', hif: true, paginas: 'auto', anim: 'folhear', somPag: false, cinema: false, peso: 400, recuo: true, capitular: true, bionico: false, quente: 0, escuro: 0, cabecalho: true, meta: 20, voz: '', vozVel: 1, ppm: 320, recorte: true, ordem: 'recente', regua: false, gestos: true, volume: true, metaAno: 12, toque: 'lados', textura: false, dificeis: false };
const conf = Object.assign({}, PADRAO, JSON.parse(localStorage.getItem('cabeceira.conf') || '{}'));
/* ajustes por livro: com a opção ligada, letra, tamanho, espaços e tema ficam guardados no próprio livro */
const POR_LIVRO = ['tema', 'temaMeu', 'textura', 'fonte', 'tam', 'entre', 'margem', 'peso', 'alinha', 'hif', 'recuo', 'capitular', 'bionico'];
const pegaConf = () => Object.fromEntries(POR_LIVRO.map(k => [k, conf[k]]));
let _confGeral = null; // os ajustes gerais, guardados enquanto um livro com ajustes próprios está aberto
const salvaConf = () => {
  if (_confGeral && typeof L !== 'undefined' && L.aberto && L.livro?.aparencia) {
    L.livro.aparencia = pegaConf(); DB.put('livros', L.livro).catch(() => { });
    localStorage.setItem('cabeceira.conf', JSON.stringify({ ...conf, ..._confGeral }));
  } else localStorage.setItem('cabeceira.conf', JSON.stringify(conf));
};
function entraAjustesDoLivro(livro) { saiAjustesDoLivro(); if (livro?.aparencia) { _confGeral = pegaConf(); Object.assign(conf, livro.aparencia); } }
function saiAjustesDoLivro() { if (_confGeral) { Object.assign(conf, _confGeral); _confGeral = null; } }
async function alternaAjustesDoLivro(ligar) {
  if (!L.aberto) return;
  if (ligar) { _confGeral = pegaConf(); L.livro.aparencia = pegaConf(); }
  else { delete L.livro.aparencia; saiAjustesDoLivro(); }
  await DB.put('livros', L.livro); salvaConf(); aplicaAparencia(true);
  toast(ligar ? 'Agora as mudanças de aparência valem só para este livro' : 'Este livro voltou a usar a aparência geral', 3500);
}
const FONTES = {
  literata: { n: 'Literata', f: "'Literata Variable', Georgia, serif", d: 'feita para ler em tela', k: 1 },
  garamond: { n: 'EB Garamond', f: "'EB Garamond Variable', Garamond, serif", d: 'clássica de livro', k: 1.12 },
  source: { n: 'Source Serif', f: "'Source Serif 4 Variable', Georgia, serif", d: 'firme e moderna', k: 1.02 },
  merri: { n: 'Merriweather', f: "'Merriweather Variable', Georgia, serif", d: 'larga, boa em tela pequena', k: .94 },
  inter: { n: 'Inter', f: "'Inter Variable', system-ui, sans-serif", d: 'sem serifa', k: .96 },
  atkinson: { n: 'Atkinson', f: "'Atkinson Hyperlegible', Verdana, sans-serif", d: 'para baixa visão', k: 1 },
  dislexia: { n: 'OpenDyslexic', f: "'OpenDyslexic', 'Comic Sans MS', sans-serif", d: 'para dislexia', k: .88 }
};
/* tema "do seu jeito": a pessoa escolhe fundo, letra e destaque; o resto das cores sai dessas três */
const hexRgb = h => { h = h.replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const misturaCor = (a, b, t) => '#' + hexRgb(a).map((v, i) => Math.round(v + (hexRgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
const luzCor = h => { const [r, g, b] = hexRgb(h); return (.299 * r + .587 * g + .114 * b) / 255; };
const VARS_MEU = ['--papel', '--papel2', '--tinta', '--tinta2', '--mesa', '--mesa2', '--ui', '--ui2', '--linha', '--acento', '--sombra', '--hl-amarelo', '--hl-verde', '--hl-azul', '--hl-rosa', '--hl-voz', 'color-scheme'];
function coresDoMeuTema(m = conf.temaMeu || {}) {
  const papel = m.papel || '#f6f1e7', tinta = m.tinta || '#2b2620', acento = m.acento || '#a2472b', escuro = luzCor(papel) < .42;
  const v = { '--papel': papel, '--papel2': misturaCor(papel, tinta, .07), '--tinta': tinta, '--tinta2': misturaCor(tinta, papel, .45), '--mesa': escuro ? misturaCor(papel, '#000000', .38) : misturaCor(papel, tinta, .11), '--ui': escuro ? misturaCor(papel, '#ffffff', .05) : misturaCor(papel, '#ffffff', .55), '--ui2': misturaCor(papel, tinta, .06), '--linha': misturaCor(papel, tinta, .14), '--acento': acento, '--sombra': escuro ? 'rgba(0,0,0,.55)' : 'rgba(40,30,10,.22)', 'color-scheme': escuro ? 'dark' : 'light' };
  v['--mesa2'] = misturaCor(v['--mesa'], escuro ? '#000000' : tinta, .08);
  if (escuro) Object.assign(v, { '--hl-amarelo': 'rgba(230,180,40,.32)', '--hl-verde': 'rgba(90,180,90,.32)', '--hl-azul': 'rgba(80,150,255,.32)', '--hl-rosa': 'rgba(240,100,150,.32)', '--hl-voz': 'rgba(230,160,60,.32)' });
  return v;
}
function aplicaTema() {
  const b = document.body;
  b.dataset.tema = conf.tema;
  for (const k of VARS_MEU) b.style.removeProperty(k);
  if (conf.tema === 'meu') for (const [k, v] of Object.entries(coresDoMeuTema())) b.style.setProperty(k, v);
  b.classList.toggle('textura', !!conf.textura && conf.tema !== 'eink');
  b.classList.toggle('tema-escuro', ['noite', 'preto'].includes(conf.tema) || (conf.tema === 'meu' && luzCor(conf.temaMeu?.papel || '#f6f1e7') < .42));
  const cor = getComputedStyle(document.body).getPropertyValue('--mesa').trim();
  $('meta[name=theme-color]').content = cor || '#f4efe6';
}

/* ---------------- identificação ---------------- */
async function idDe(file) {
  const parte = await file.slice(0, 2 * 1024 * 1024).arrayBuffer();
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', parte));
  return [...h.slice(0, 10)].map(b => b.toString(16).padStart(2, '0')).join('') + '-' + file.size.toString(36);
}
const tituloDoArquivo = n => n.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/^[\d°º.\s_-]+(?=[A-Za-zÀ-ú])/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Sem título';
function detectaLingua(t) {
  const s = ' ' + t.slice(0, 20000).toLowerCase().replace(/[^a-zà-ÿ]+/g, ' ') + ' ', c = w => s.split(' ' + w + ' ').length - 1;
  const pt = c('de') + c('que') + c('não') + c('para') + c('com') + c('uma') + c('você') + c('ele'), en = c('the') + c('and') + c('of') + c('to') + c('is') + c('that') + c('you'), es = c('el') + c('los') + c('por') + c('una') + c('las') + c('del') + c('pero');
  return en > pt && en > es ? 'en' : es > pt * 1.1 ? 'es' : 'pt';
}
const textoDeHtml = html => { const t = document.createElement('template'); t.innerHTML = html; return t.content.textContent; };

/* =========================================================
   PDF → livro (refaz o texto em parágrafos)
   ========================================================= */
async function renderPagina(doc, i, larg, recorte = null, tipo = 'image/jpeg') {
  const pg = await doc.getPage(i), vp0 = pg.getViewport({ scale: 1 });
  const rec = recorte || [0, 0, 1, 1], esc_ = larg / (vp0.width * (rec[2] - rec[0])), vp = pg.getViewport({ scale: esc_ });
  const c = document.createElement('canvas'); c.width = Math.round(vp.width * (rec[2] - rec[0])); c.height = Math.round(vp.height * (rec[3] - rec[1]));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.translate(-vp.width * rec[0], -vp.height * rec[1]);
  await pg.render({ canvasContext: g, viewport: vp }).promise; pg.cleanup();
  return new Promise(ok => c.toBlob(ok, tipo, .86));
}
async function recortaBlob(blob, x, y, w, h) {
  const bm = await createImageBitmap(blob), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * bm.width)); c.height = Math.max(1, Math.round(h * bm.height));
  c.getContext('2d').drawImage(bm, x * bm.width, y * bm.height, w * bm.width, h * bm.height, 0, 0, c.width, c.height); bm.close();
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', .86));
}

/* Alguns PDFs guardam o hífen visível ("elementos-chave") como "hífen invisível" (U+00AD).
   O pdf.js joga esse caractere fora e, no buraco que sobra, põe um espaço no lugar errado: "elementosc have".
   Aqui o texto é remontado comparando com as letras desenhadas na página, na ordem: o hífen volta e o espaço falso sai. */
function consertaHifenInvisivel(items, ops, P) {
  // desfaz ligaduras (ﬁ → fi) sem mexer em º, ª e ° (que o NFKC trocaria por "o", "a")
  const normaliza = s => s.replace(/[^ºª°]+/g, x => x.normalize('NFKC'));
  let G = '';
  for (let j = 0; j < ops.fnArray.length; j++) {
    const f = ops.fnArray[j];
    if (f !== P.OPS.showText && f !== P.OPS.showSpacedText && f !== P.OPS.nextLineShowText && f !== P.OPS.nextLineSetSpacingShowText) continue;
    const a = ops.argsArray[j], gl = a[a.length - 1];
    if (Array.isArray(gl)) for (const g of gl) if (g && typeof g === 'object') G += g.isSpace ? ' ' : normaliza(g.unicode || '');
  }
  if (!G.includes('\u00AD') || !G.includes(' ')) return; // só quando o PDF guarda os espaços como letras
  // com espaço do lado é travessão ("a ‐ que" → "a — que"); colado na palavra é hífen
  G = G.replace(/ *\u00AD +| +\u00AD */g, ' — ').replace(/ — (?=[,.;:!?])/g, ' —');
  // letras sem espaço e sem hífen, com o lugar de cada uma em G, para achar cada pedaço do texto
  let Gc = ''; const pos = [];
  for (let j = 0; j < G.length; j++) if (!/\s/.test(G[j]) && G[j] !== '\u00AD' && G[j] !== '—') { Gc += G[j]; pos.push(j); }
  let gci = 0;
  for (const it of items) {
    const s = it.str, sc = normaliza(s).replace(/\s+/g, ''); if (sc.length < 2) continue;
    let p = Gc.indexOf(sc, gci); if (p < 0) p = Gc.indexOf(sc); // fora de ordem: procura no resto
    if (p < 0) continue; // não achou: fica como o pdf.js leu
    // percorre o texto do pdf.js: os espaços dele ficam (o PDF às vezes nem tem espaço, ele deduz pela distância);
    // só muda onde a página tem o hífen invisível entre duas letras
    let out = '', q = p, ultimo = -1, brancos = '';
    const sn = normaliza(s); // mesma contagem de letras usada em sc
    for (let k = 0; k < sn.length; k++) {
      const ch = sn[k];
      if (/\s/.test(ch)) { brancos += ch; continue; }
      const g = pos[q++];
      if (ultimo >= 0) {
        const entre = G.slice(ultimo + 1, g);
        if (/[\u00AD—]/.test(entre)) out += entre.replace(/\u00AD/g, '-'); // hífen ou travessão, com os espaços da página
        else if (brancos && !entre && G.slice(Math.max(0, ultimo - 3), ultimo + 1).includes('\u00AD')) { } // espaço falso logo depois do hífen
        else out += brancos;
      } else out += brancos;
      brancos = ''; out += ch; ultimo = g;
    }
    if (G[ultimo + 1] === '\u00AD') out += '-'; // hífen no fim da linha (palavra quebrada ou composta)
    it.str = out + brancos;
    gci = p + sc.length;
  }
}

async function lePaginaPDF(pg, P) {
  const vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
  let ops = null; try { ops = await pg.getOperatorList(); } catch { }
  const estilo = {};
  for (const it of tc.items) if (it.fontName && !(it.fontName in estilo)) {
    let nm = ''; try { nm = pg.commonObjs.has(it.fontName) ? (pg.commonObjs.get(it.fontName).name || '') : ''; } catch { }
    estilo[it.fontName] = { b: /bold|black|heavy|semibold|demi|negrito/i.test(nm), i: /italic|oblique|[-,]it$|kursiv|itálico/i.test(nm) };
  }
  if (ops) consertaHifenInvisivel(tc.items, ops, P);
  const itens = [];
  tc.items.forEach((it, k) => {
    if (!it.str) return;
    const m = P.Util.transform(vp.transform, it.transform), size = Math.hypot(m[2], m[3]);
    if (Math.abs(m[1]) > Math.abs(m[0]) * .2 || size < 2) return; // texto girado: ignora
    const e = estilo[it.fontName] || {};
    itens.push({ k, x: m[4], y: m[5], x2: m[4] + it.width * Math.hypot(vp.transform[0], vp.transform[1]), size, str: it.str, b: e.b, i: e.i, eol: it.hasEOL });
  });
  // imagens: acompanha a matriz atual para saber onde cada figura é desenhada
  const imgs = [];
  if (ops) {
    const O = P.OPS; let ctm = [1, 0, 0, 1, 0, 0]; const pilha = [];
    for (let j = 0; j < ops.fnArray.length; j++) {
      const f = ops.fnArray[j], a = ops.argsArray[j];
      if (f === O.save) pilha.push(ctm); else if (f === O.restore) ctm = pilha.pop() || [1, 0, 0, 1, 0, 0];
      else if (f === O.transform) ctm = P.Util.transform(ctm, a);
      else if (f === O.paintFormXObjectBegin) { pilha.push(ctm); if (a && a[0]) ctm = P.Util.transform(ctm, a[0]); }
      else if (f === O.paintFormXObjectEnd) ctm = pilha.pop() || [1, 0, 0, 1, 0, 0];
      else if (f === O.paintImageXObject || f === O.paintInlineImageXObject || f === O.paintJpegXObject || f === O.paintImageXObjectRepeat) {
        const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => vp.convertToViewportPoint(ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]));
        const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        const r = { x: Math.max(0, Math.min(...xs)), y: Math.max(0, Math.min(...ys)), x2: Math.min(vp.width, Math.max(...xs)), y2: Math.min(vp.height, Math.max(...ys)) };
        if (r.x2 - r.x > 8 && r.y2 - r.y > 8) imgs.push(r);
      }
    }
  }
  pg.cleanup();
  return { w: vp.width, h: vp.height, itens, imgs, chars: itens.reduce((s, i) => s + i.str.trim().length, 0) };
}

function linhasDe(pag, corpo) {
  // capitulares (letra grande no começo do parágrafo) ficam de fora e grudam na linha certa depois
  const caps = [], normais = [];
  pag.itens.forEach((it, idx) => { if (it.size > corpo * 1.9 && /^\s*[A-Za-zÀ-ÿ"“«]{1,2}\s*$/.test(it.str)) { const prox = pag.itens[idx + 1]; caps.push({ ...it, espaco: /\s$/.test(it.str) || (prox && /^\s/.test(prox.str)) }); } else normais.push(it); });
  normais.sort((a, b) => a.y - b.y || a.x - b.x);
  const linhas = [];
  for (const it of normais) {
    let l = null;
    for (let j = linhas.length - 1; j >= Math.max(0, linhas.length - 3); j--) { const c = linhas[j]; if (Math.abs(c.y - it.y) < Math.max(c.size, it.size) * .5) { l = c; break; } }
    if (l) { l.itens.push(it); if (it.size > l.size && it.str.trim()) { l.size = it.size; } }
    else linhas.push({ y: it.y, size: it.size, itens: [it] });
  }
  for (const l of linhas) {
    l.itens.sort((a, b) => a.x - b.x);
    const reais = l.itens.filter(i => i.str.trim());
    if (!reais.length) { l.vazia = true; continue; }
    l.x = reais[0].x; l.x2 = Math.max(...reais.map(i => i.x2));
    // tamanho "do corpo" da linha: o mais comum, para não confundir com número de nota
    const tams = {}; for (const i of reais) { const t = Math.round(i.size * 2) / 2; tams[t] = (tams[t] || 0) + i.str.length; }
    l.size = +Object.entries(tams).sort((a, b) => b[1] - a[1])[0][0];
    l.y = reais.find(i => Math.abs(i.size - l.size) < .6)?.y ?? l.y;
    // trechos com estilo (negrito / itálico)
    l.runs = []; let txt = '', ant = null;
    for (const i of l.itens) {
      let s = i.str; if (ant && i.x - ant.x2 > i.size * .17 && !/\s$/.test(txt) && !/^\s/.test(s)) s = ' ' + s;
      const sup = i.size < l.size * .78 && i.y < l.y - l.size * .15 && /^\s*[\d*†‡]+\s*$/.test(i.str);
      const u = l.runs[l.runs.length - 1];
      if (u && u.b === !!i.b && u.i === !!i.i && !sup && !u.sup) u.t += s; else l.runs.push({ t: s, b: !!i.b, i: !!i.i, sup });
      txt += s; ant = i;
    }
    l.texto = txt.replace(/\s+/g, ' ').trim();
    l.bold = reais.every(i => i.b); l.ital = reais.every(i => i.i);
  }
  const ok = linhas.filter(l => !l.vazia);
  for (const c of caps) { // cola a capitular na primeira linha ao lado dela
    const alvo = ok.filter(l => l.y > c.y - c.size * 1.15 && l.y < c.y + corpo && l.x >= c.x2 - corpo).sort((a, b) => a.y - b.y)[0];
    if (alvo) { alvo.runs.unshift({ t: c.str.trim() + (c.espaco ? ' ' : ''), b: false, i: false }); alvo.texto = c.str.trim() + (c.espaco ? ' ' : '') + alvo.texto; alvo.capitular = true; alvo.x = Math.min(alvo.x, c.x); }
  }
  return ok;
}

let L_REVISAO = []; // últimas correções de OCR (para conferência)
const CLITICOS =/^(lo|la|los|las|me|te|se|nos|vos|lhe|lhes|o|a|os|as|no|na|nas|ia|á|ás|ão|ei|emos|eis|ão|ia|iam|íamos)\b/;
async function lerPDF(buf, nome, prog, opc = {}) {
  const P = await pdfjs();
  const doc = await P.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
  const N = doc.numPages;
  let meta = {}; try { meta = (await doc.getMetadata()).info || {}; } catch { }
  prog('Fazendo a capa…', '', .01);
  const capa = await renderPagina(doc, 1, 520).catch(() => null);
  const pags = [];
  for (let i = 1; i <= N; i++) {
    prog('Lendo o livro…', `página ${i} de ${N}`, .02 + i / N * .7);
    try { pags.push(await lePaginaPDF(await doc.getPage(i), P)); } catch (e) { console.warn('página', i, e); pags.push({ w: 600, h: 800, itens: [], imgs: [], chars: 0 }); }
    if (i % 8 === 0) await espera(0);
  }
  let comTexto = pags.filter(p => p.chars > 60).length;
  const base = { titulo: (meta.Title || '').trim(), autor: (meta.Author || '').trim(), paginas: N, capa, tipo: 'pdf' };
  const semTexto = () => { doc.destroy(); return { ...base, temTexto: false, caps: [], toc: [], imgs: {} }; };
  if (comTexto < Math.max(1, N * .25)) {
    // PDF escaneado: dá para "ler" as fotos das páginas e montar o livro (OCR, tudo no aparelho)
    const min = Math.max(1, Math.round(N * (innerWidth < 700 ? 4 : 1.2) / Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2))) / 60));
    const quer = opc.ocr ?? await dialogo({ titulo: 'Este PDF é escaneado', texto: `As páginas são fotos, sem texto por dentro. A Cabeceira pode ler as ${N} páginas e transformar em livro de verdade (com busca, voz e dicionário). Leva uns ${fmtMin(min)} e é tudo feito no seu aparelho. Na primeira vez baixa o leitor de texto (~12 MB).`, botoes: [{ t: 'Só ver as páginas', v: false }, { t: 'Transformar em livro', v: true, pri: true }] });
    if (!quer) return semTexto();
    const telaPedida = typeof pedeTelaAcesa === 'function' && (pedeTelaAcesa(), true);
    try { const lidas = await ocrPaginas(doc, N, 'pt', prog); for (let i = 0; i < N; i++) if (lidas[i].chars > pags[i].chars) pags[i] = lidas[i]; }
    finally { if (telaPedida && !L.aberto) soltaTela(); }
    comTexto = pags.filter(p => p.chars > 60).length;
    if (comTexto < Math.max(1, N * .25)) { toast('Não consegui ler o texto destas páginas', 4000); return semTexto(); }
    base.ocr = true;
  }

  // tamanho do corpo do texto = o mais frequente (pesado pela quantidade de letras)
  const freq = {}; for (const p of pags) for (const it of p.itens) { const t = Math.round(it.size * 2) / 2; freq[t] = (freq[t] || 0) + it.str.length; }
  const corpo = +Object.entries(freq).sort((a, b) => b[1] - a[1])[0][0];
  for (const p of pags) p.linhas = linhasDe(p, corpo);

  // cabeçalhos e rodapés que se repetem (título corrido, número da página) saem
  const norm = t => t.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
  const cont = {};
  const extremos = p => { const ls = p.linhas, r = []; if (ls.length) { if (ls[0].y < p.h * .14) r.push(ls[0]); if (ls.length > 1 && ls[ls.length - 1].y > p.h * .86) r.push(ls[ls.length - 1]); if (ls.length > 2 && ls[1].y < p.h * .1) r.push(ls[1]); if (ls.length > 3 && ls[ls.length - 2].y > p.h * .92) r.push(ls[ls.length - 2]); } return r; };
  for (const p of pags) for (const l of extremos(p)) { const k = norm(l.texto); cont[k] = (cont[k] || 0) + 1; }
  const limite = Math.max(3, comTexto * .2);
  for (const p of pags) { const fora = new Set(extremos(p).filter(l => /^[\s\d#ivxlcdm.\-–—|/]+$/i.test(l.texto) && l.texto.length < 12 || /^p[áa]g(ina)?\.?\s*\d+/i.test(l.texto) || cont[norm(l.texto)] >= limite && l.texto.length < 120)); p.linhas = p.linhas.filter(l => !fora.has(l) && !/^\s*\d{1,4}\s*$/.test(l.texto)); } // número solto no meio = página do livro impresso

  // revisão do OCR (revisor.js): linhas ilegíveis relidas da imagem + palavras quebradas consertadas
  const textoDaLinha = l => l.runs.map(r => r.t).join('').replace(/\s+/g, ' ').trim();
  let revisorPDF = null;
  if (typeof criaRevisor === 'function' && detectaLingua(pags.slice(0, 40).flatMap(p => p.linhas.map(l => l.texto)).join(' ')) === 'pt') {
    prog('Revisando o texto…', 'conferindo palavra por palavra', .73);
    const lex = await lexicoPT();
    if (lex) {
      const R = revisorPDF = criaRevisor(lex), faixas = [];
      pags.forEach((p, n) => { for (const l of p.linhas) if (R.ilegivel(l.texto)) faixas.push({ l, pagina: n + 1, x: Math.max(0, Math.min(l.x, p.w * .08) - 4), x2: Math.min(p.w, Math.max(l.x2, p.w * .92) + 4), y: Math.max(0, l.y - l.size * 1.1), y2: Math.min(p.h, l.y + l.size * .4) }); });
      if (faixas.length && faixas.length <= 80) {
        const lidos = await ocrFaixas(doc, faixas, 'pt', (i, n) => prog('Relendo linhas ilegíveis…', `linha ${i + 1} de ${n}`, .73 + i / n * .01));
        faixas.forEach((f, i) => { const t = lidos[i]; if (t && t.length > 3 && R.nota(t) >= R.nota(f.l.texto) + .2) { R.log.push(`linha relida: "${f.l.texto}" → "${t}"`); f.l.runs = [{ t, b: !!f.l.bold, i: !!f.l.ital, sup: false }]; f.l.texto = t; } });
      }
      for (const p of pags) for (const l of p.linhas) {
        for (const r of l.runs) if (!r.sup) r.t = R.revisaTexto(r.t);
        // o que continuar ilegível fica marcado (sem inventar palavras): "trecho ilegível no arquivo original"
        if (R.ilegivel(textoDaLinha(l))) l.runs = l.runs.flatMap(r => r.sup ? [r] : R.trechoIlegivel(r.t).map(([t, ileg]) => ({ ...r, t, ileg })));
        l.texto = textoDaLinha(l);
      }
      if (R.log.length) console.info(`Cabeceira: ${R.log.length} correções de OCR`, R.log);
      L_REVISAO = R.log;
    }
  }

  // margens e entrelinha típicas
  const corpoLs = pags.flatMap(p => p.linhas.filter(l => Math.abs(l.size - corpo) < corpo * .1));
  const difs = []; for (const p of pags) for (let k = 1; k < p.linhas.length; k++) { const d = p.linhas[k].y - p.linhas[k - 1].y; if (d > corpo * .8 && d < corpo * 2.5 && Math.abs(p.linhas[k].size - corpo) < corpo * .1) difs.push(d); }
  difs.sort((a, b) => a - b); const entre = difs[Math.floor(difs.length / 2)] || corpo * 1.3;
  for (const p of pags) {
    const ls = p.linhas.filter(l => Math.abs(l.size - corpo) < corpo * .1 && l.texto.length > 25);
    const xs = ls.map(l => Math.round(l.x)), moda = {}; for (const x of xs) moda[x] = (moda[x] || 0) + 1;
    p.esq = xs.length ? +Object.entries(moda).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0] : p.w * .12;
    const x2s = ls.map(l => l.x2).sort((a, b) => a - b); p.dir = x2s.length ? x2s[Math.floor(x2s.length * .85)] : p.w * .88;
    if (p.dir - p.esq < p.w * .3) { p.esq = p.w * .1; p.dir = p.w * .9; }
  }

  // sumário impresso ("Sumário ... 17"): guarda as entradas para achar os capítulos no texto depois
  const chaves = [];
  {
    const lim = Math.min(pags.length, Math.max(12, Math.round(N * .2)));
    achou: for (let n = 0; n < lim; n++) {
      const k = pags[n].linhas.findIndex(l => /^(sum[áa]rio|[íi]ndice|conte[úu]do|contents|table of contents)$/i.test(l.texto.trim()));
      if (k < 0) continue;
      let semNum = 0, ultNum = -1; const run = [];
      for (let m = n; m < Math.min(pags.length, n + 6); m++) {
        const ls = pags[m].linhas;
        for (let j = m === n ? k + 1 : 0; j < ls.length; j++) {
          const t = ls[j].texto.trim(); run.push(ls[j]);
          if (/(\.{2,}|…|\s)\s*\d{1,4}$/.test(t) && !/^\d+$/.test(t)) { semNum = 0; ultNum = run.length - 1; } else if (++semNum > 7) break;
        }
        if (semNum > 7) break;
      }
      pags[n].linhas[k].toc = true;
      // agrupa as linhas em entradas: "PARTE 1" + "O seu modelo de dinheiro 17" é uma entrada só
      let grupo = null, ultPg = 0;
      const rotulo = t => /^(parte|livro|cap[íi]tulo|part|chapter|book|se[çc][ãa]o)\s+\S{1,6}$/i.test(t);
      for (let j = 0; j <= ultNum; j++) {
        const l = run[j]; l.toc = true;
        let t = l.texto.trim(), pgNum = null; const mm = t.match(/^(.*?)[\s.…·_-]*?(\d{1,4})$/);
        if (mm && mm[1].replace(/[^\p{L}]/gu, '').length >= 2 && +mm[2] >= ultPg && !rotulo(t)) { t = mm[1].replace(/[\s.…·_-]+$/, ''); pgNum = +mm[2]; }
        if (!t.replace(/[^\p{L}]/gu, '')) continue;
        const novoG = !grupo || grupo.fechado || (/^["“«(]?\p{Lu}/u.test(t) && !rotulo(grupo.linhas[grupo.linhas.length - 1]));
        if (novoG) { grupo = { linhas: [t], fechado: false }; chaves.push(grupo); } else grupo.linhas.push(t);
        if (pgNum != null) { grupo.fechado = true; ultPg = pgNum; }
      }
      for (const g of chaves) { const [a, ...r] = g.linhas; g.t = rotulo(a) && r.length ? `${a[0]}${a.slice(1).toLowerCase()} · ${r.join(' ')}` : g.linhas.join(' '); }
      break achou;
    }
  }

  // linhas curtas numeradas que se repetem com outro número ("Capítulo 3", "Arquivo de riqueza nº 4") = títulos de capítulo
  const chaveNum = t => { if (t.length > 48) return null; const s = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); if (!/(\d+|\b[ivxlc]+)$/.test(s) || s.replace(/[^a-z]/g, '').length < 4) return null; return s.replace(/\b[ivxlc]+$/, '#').replace(/\d+/g, '#').replace(/\s+#/g, '#'); };
  const contNum = {}; for (const p of pags) for (const l of p.linhas) if (!l.toc) { const k = chaveNum(l.texto); if (k) contNum[k] = (contNum[k] || 0) + 1; }
  for (const p of pags) for (const l of p.linhas) if (!l.toc) { const k = chaveNum(l.texto); if (k && contNum[k] >= 3) l.numerado = true; }

  // blocos: parágrafos, títulos, separadores e figuras
  const imgs = {}, blocos = []; let par = null, ultima = null, nImg = 0;
  // recuo normal de começo de parágrafo neste livro (o valor mais comum), para não confundir com citação
  const recuoTipico = (() => {
    const h = new Map();
    for (const p of pags) for (const l of p.linhas) { const r = Math.round(l.x - p.esq); if (r > corpo * .7 && r < corpo * 8) h.set(r, (h.get(r) || 0) + 1); }
    let m = corpo * 1.5, c = 0; for (const [r, k] of h) if (k > c) { c = k; m = r; } return m;
  })();
  // o livro marca parágrafo novo com recuo? (então linha sem recuo é continuação, mesmo depois de ponto final)
  const temRecuo = (() => {
    let com = 0, tot = 0;
    for (const p of pags) for (const l of p.linhas) { tot++; if (Math.abs(l.x - p.esq - recuoTipico) < corpo * .4) com++; }
    return tot > 200 && com / tot > .06;
  })();
  // citação = bloco recuado dos DOIS lados em todas as linhas (não só a primeira, que pode ser o recuo normal)
  const ehCitacao = b => {
    const g = b.geo; if (!g || b.capitular || b.centro || b.toc) return false;
    const resto = g.length > 1 ? g.slice(1) : g, meio = g.length > 2 ? g.slice(0, -1) : g;
    const esqOk = g.length > 1 ? resto.every(x => x.x - x.esq > corpo * 1.8) : g[0].x - g[0].esq > recuoTipico + corpo * 1.5;
    return esqOk && meio.every(x => x.x2 < x.dir - corpo * 1.8);
  };
  const fecha = () => { if (par && par.runs.length) { if (par.tipo === 'p') par.citacao = ehCitacao(par); delete par.geo; blocos.push(par); } par = null; };
  const juntaTexto = (runs, l) => {
    const u = runs[runs.length - 1];
    if (u) {
      const fim = u.t.replace(/\s+$/, ''), prim = l.runs[0]?.t.replace(/^\s+/, '') || '';
      if (/[A-Za-zÀ-ÿ][-\u00AD]$/.test(fim) && /^[a-zà-ÿ]/.test(prim)) {
        // hífen no fim da linha: tira (palavra quebrada) ou mantém ("colocá-lo", "elementos-chave")
        const esq = fim.slice(0, -1).match(/[\p{L}]+$/u)?.[0] || '', dir = prim.match(/^[\p{L}]+/u)?.[0] || '';
        const composto = revisorPDF && dir.length > 1 && !revisorPDF.plausivel(esq + dir) && revisorPDF.ehPalavra(esq) && revisorPDF.ehPalavra(dir);
        u.t = CLITICOS.test(prim) || composto ? fim : fim.slice(0, -1);
      }
      else u.t = fim + ' ';
    }
    l.runs.forEach((r, k) => { const t = k === 0 ? r.t.replace(/^\s+/, '') : r.t; const v = runs[runs.length - 1]; if (v && v.b === r.b && v.i === r.i && !!v.ileg === !!r.ileg && !v.sup && !r.sup) v.t += t; else runs.push({ ...r, t }); });
  };
  for (let n = 0; n < pags.length; n++) {
    const p = pags[n], pg = n + 1;
    const area = p.w * p.h, figs = p.imgs.filter(r => (r.x2 - r.x) * (r.y2 - r.y) > area * .05);
    const cobre = figs.reduce((s, r) => s + (r.x2 - r.x) * (r.y2 - r.y), 0) / area;
    if (p.chars < 40 && (cobre > .25 || (n === 0 && p.chars < 5))) { // página-imagem (capa, ilustração)
      if (p.chars === 0 && !figs.length && n > 0) continue;
      fecha(); prog('Guardando ilustrações…', `página ${pg}`, .74 + n / N * .2);
      const b = await renderPagina(doc, pg, 1100).catch(() => null); if (b) { const k = 'p' + pg; imgs[k] = b; blocos.push({ tipo: 'img', k, pg, inteira: true }); }
      ultima = null; continue;
    }
    // figuras dentro de páginas com texto
    const figsTxt = figs.filter(r => (r.x2 - r.x) * (r.y2 - r.y) < area * .9 && !p.linhas.some(l => l.y > r.y + 4 && l.y < r.y2 - 4 && l.x < r.x2 - 4 && l.x2 > r.x + 4 && Math.abs(l.size - corpo) < corpo * .15));
    let render = null;
    const fila = [...p.linhas.map(l => ({ l, y: l.y })), ...figsTxt.map(r => ({ f: r, y: r.y2 }))].sort((a, b) => a.y - b.y);
    let antL = null;
    const prox = new Map(); fila.forEach((it, i) => { if (it.l) prox.set(it.l, fila[i + 1]?.l || null); });
    for (const item of fila) {
      if (item.f) {
        fecha(); const r = item.f;
        render ||= await renderPagina(doc, pg, 1100).catch(() => null);
        if (render) { const k = `f${pg}_${++nImg}`; imgs[k] = await recortaBlob(render, r.x / p.w, r.y / p.h, (r.x2 - r.x) / p.w, (r.y2 - r.y) / p.h); blocos.push({ tipo: 'img', k, pg }); }
        antL = null; ultima = null; continue;
      }
      const l = item.l, t = l.texto, rel = l.size / corpo, larg = p.dir - p.esq;
      if (/^[\s_\-–—*•·~=.°ºo0]{3,}$/.test(t) && t.replace(/\s/g, '').length <= 40 && !/[a-z]{2}/i.test(t.replace(/[oº°]/g, ''))) { fecha(); if (blocos.length && blocos[blocos.length - 1].tipo !== 'hr') blocos.push({ tipo: 'hr', pg }); antL = null; ultima = null; continue; }
      const centro = Math.abs((l.x + l.x2) / 2 - (p.esq + p.dir) / 2) < larg * .07 && (l.x2 - l.x) < larg * .82 && l.x > p.esq + corpo * 1.2 && l.x2 < p.dir - corpo * 1.2
        && l.x - p.esq > recuoTipico + corpo * 1.2; // perto do recuo normal (ou de um diálogo sem travessão): é parágrafo curto, não centralizado
      const gapAntes = antL ? l.y - antL.y : null;
      const caixa = t.length >= 3 && t.length < 70 && t.replace(/[^A-Za-zÀ-ÿ]/g, '').length > 2 && t === t.toUpperCase() && /[A-ZÀ-Ý]/.test(t);
      let nivel = 0;
      if (t.length < 110 && !l.capitular) {
        if (rel >= 1.45) nivel = 2; else if (rel >= 1.14) nivel = 3;
        // subtítulo sem negrito: linha curta, sem pontuação no fim, com espaço em branco antes e depois
        else if (t.length < 70 && t.split(' ').length <= 9 && /^[\p{Lu}"“]/u.test(t) && !/[.,;:!?…"”»\-]$/.test(t) && !/[.!?…]\s/.test(t) && !(prox.get(l) && /^\p{Ll}/u.test(prox.get(l).texto)) && !l.toc && gapAntes != null && gapAntes > entre * 1.8 && prox.get(l) && prox.get(l).y - l.y > entre * 1.5 && (!ultima || /[.!?:…"”»)]['"”»]?$/.test(ultima.texto))) nivel = 4;
        else if ((l.bold && t.length < 80 && !/[,;]$/.test(t) && (centro || gapAntes == null || gapAntes > entre * 1.45)) || (caixa && (centro || gapAntes == null || gapAntes > entre * 1.45))) nivel = 4;
      }
      if (nivel && l.toc) nivel = 0;
      if (l.numerado) nivel = 2;
      if (nivel) {
        const u = blocos[blocos.length - 1];
        if (!par && !l.numerado && u && u.tipo === 'h' && u.nivel === nivel && u.pg === pg && antL && gapAntes < l.size * 2.4) { u.texto += (/\d-$/.test(u.texto) && /^\d/.test(t) ? '' : ' ') + t; antL = l; continue; }
        fecha(); blocos.push({ tipo: 'h', nivel, texto: t, pg, centro, numerado: !!l.numerado }); antL = l; ultima = null; continue;
      }
      const recuo = l.x - p.esq > corpo * .7 && !centro;
      let novo = !par;
      // frase pela metade + linha começando com minúscula = continuação, mesmo com margem torta no PDF
      // (o buraco pode ser maior: alguns PDFs têm um número de página perdido no meio da folha)
      const continua = par && ultima && !par.centro && !/[.!?;…]['"”»)]*$/.test(ultima.texto) && /^\p{Ll}/u.test(t) && Math.abs(rel - par.rel) <= .13 && (gapAntes == null || gapAntes <= entre * 7);
      if (continua) { }
      else if (par) {
        if (par.centro !== centro) novo = true;
        else if (gapAntes != null && gapAntes > entre * 1.5) novo = true;
        else if (Math.abs(rel - par.rel) > .13) novo = true;
        else if (recuo && !(ultima && Math.abs(ultima.x - l.x) < corpo * .5 && ultima.pagN === n)) novo = true;
        else if (ultima && ultima.x2 < ultima.dir - corpo * 2.4 && /[.!?:;"”»)…]['"”»]?$/.test(ultima.texto) && !centro && (recuo || !temRecuo || /:$/.test(ultima.texto) || ultima.x2 < ultima.dir - larg * .35)) novo = true;
      }
      if (par && !!par.toc !== !!l.toc) novo = true;
      if (novo) { fecha(); par = { tipo: 'p', runs: [], pg, centro, rel, nlin: 1, toc: !!l.toc, capitular: !!l.capitular, geo: [{ x: l.x, x2: l.x2, esq: p.esq, dir: p.dir }] }; l.runs.forEach(r => par.runs.push({ ...r })); par.runs[0].t = par.runs[0].t.replace(/^\s+/, ''); }
      else { juntaTexto(par.runs, l); par.nlin++; par.geo.push({ x: l.x, x2: l.x2, esq: p.esq, dir: p.dir }); }
      ultima = { x: l.x, x2: l.x2, texto: t, dir: p.dir, pagN: n }; antL = l;
    }
    antL = null; // a página acabou: o parágrafo pode continuar na próxima
    if (n % 10 === 0) prog('Montando os parágrafos…', `página ${pg} de ${N}`, .74 + n / N * .2);
  }
  fecha();
  // "Arquivo de riqueza nº 1" + a linha seguinte curta ("As pessoas ricas pensam grande") = um título só
  for (let j = blocos.length - 2; j >= 0; j--) {
    const b = blocos[j], s = blocos[j + 1];
    if (b.numerado && s.tipo === 'p' && s.nlin <= 2 && !s.toc) {
      let t = s.runs.map(r => r.t).join('').trim(), quantos = 1;
      // título em duas partes: "...acreditam na seguinte idéia:" + "Eu crio a minha própria vida."
      const s2 = blocos[j + 2];
      if (/:$/.test(t) && s2 && s2.tipo === 'p' && s2.nlin <= 2 && !s2.toc) { const t2 = s2.runs.map(r => r.t).join('').trim(); if (/^["“'‘«]/.test(t2) && (t + t2).length < 150) { t += ' ' + t2; quantos = 2; } }
      if (t.length < 150 && !/[,;:]$/.test(t)) { b.titulo = t; b.texto += ' · ' + t; blocos.splice(j + 1, quantos); }
    }
  }

  // capítulos: pelo sumário do PDF, se tiver; senão pelos títulos
  let marcos = [];
  try {
    const out = await doc.getOutline();
    if (out && out.length) {
      let nivel1 = out; if (out.length === 1 && out[0].items?.length > 2) nivel1 = out[0].items;
      for (const o of nivel1) {
        let dest = o.dest; if (typeof dest === 'string') dest = await doc.getDestination(dest);
        if (Array.isArray(dest) && dest[0]) { const pi = typeof dest[0] === 'number' ? dest[0] : await doc.getPageIndex(dest[0]); marcos.push({ t: o.title.trim(), pg: pi + 1, sub: (o.items || []).slice(0, 40) }); }
      }
    }
  } catch (e) { console.warn('sumário', e); }
  doc.destroy();
  const inicios = [];
  const normT = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const textoBloco = b => b.tipo === 'h' ? b.texto : b.tipo === 'p' ? b.runs.map(r => r.t).join('') : '';
  // títulos que se repetem muito ("DECLARAÇÃO", "PRINCÍPIO DE RIQUEZA") são enfeites, não capítulos
  const repet = {}; for (const b of blocos) if (b.tipo === 'h') { const k = normT(b.texto); repet[k] = (repet[k] || 0) + 1; }
  const repetido = b => b.tipo === 'h' && repet[normT(b.texto)] >= 3;
  if (marcos.length >= 2) {
    for (const m of marcos) { let i = blocos.findIndex(b => b.pg >= m.pg); if (i < 0) continue; const h = blocos.findIndex((b, j) => j >= i && b.pg === blocos[i].pg && b.tipo === 'h'); if (h >= 0 && h - i < 4) i = h; inicios.push({ i, t: m.t }); }
  }
  if (inicios.length < 2 && chaves.length >= 2) { // acha no texto cada entrada do sumário impresso, na ordem
    const achados = []; let ult = -1;
    for (const g of chaves) for (const [li, ch] of g.linhas.entries()) {
      const k = normT(ch); if (k.length < 3) continue; const k28 = k.slice(0, 28);
      for (let j = ult + 1; j < blocos.length; j++) {
        const b = blocos[j]; if (b.toc || (b.tipo !== 'p' && b.tipo !== 'h')) continue;
        const nb = normT(textoBloco(b)); if (!nb) continue;
        if (nb.startsWith(k28) || (nb.length >= 5 && k.startsWith(nb))) { achados.push({ i: j, g, pg: b.pg }); ult = j; break; }
      }
      if (achados.length && achados[achados.length - 1].g === g) break; // achou a entrada: passa para a próxima
    }
    for (const a of achados) { const u = inicios[inicios.length - 1]; if (u && a.i - u.fim <= 2 && a.pg - blocos[u.fim].pg <= 1) { if (u.gs.length < 2 && (u.t + a.g.t).length < 70) u.t += ' · ' + a.g.t; u.gs.push(a.g); u.fim = a.i; } else inicios.push({ i: a.i, t: a.g.t, fim: a.i, gs: [a.g] }); }
    if (inicios.length < 2) inicios.length = 0;
    for (const x of inicios) {
      x.t = x.t.replace(/^["“'«]+|["”'»]+$/g, '');
      for (let j = x.i; j <= x.fim; j++) { const b = blocos[j]; if (b.tipo === 'p' && textoBloco(b).length < 180) { blocos[j] = { tipo: 'h', nivel: j === x.i ? 2 : 3, texto: textoBloco(b).trim(), pg: b.pg, centro: true }; } }
    }
  }
  // títulos numerados que se repetem ("Capítulo 1", "Arquivo de riqueza nº 2"…) também abrem capítulo
  const numerados = blocos.map((b, i) => ({ b, i })).filter(x => x.b.numerado);
  if (numerados.length >= 3) {
    const sub = inicios.length >= 2;
    for (const x of numerados) { if (inicios.some(s => Math.abs(s.i - x.i) <= 2)) continue; inicios.push({ i: x.i, t: x.b.texto, n: sub ? 2 : 1 }); }
    inicios.sort((a, b) => a.i - b.i);
  }
  if (inicios.length < 2) {
    inicios.length = 0;
    for (const nv of [2, 3, 4]) {
      const hs = blocos.map((b, i) => ({ b, i })).filter(x => x.b.tipo === 'h' && x.b.nivel <= nv && !repetido(x.b));
      if (hs.length >= 3 && hs.length <= Math.max(8, N / 1.6)) { for (const x of hs) { const u = inicios[inicios.length - 1]; if (u && blocos.slice(u.i, x.i).every(b => b.tipo !== 'p' || b.runs.reduce((s, r) => s + r.t.length, 0) < 40)) continue; inicios.push({ i: x.i, t: x.b.texto }); } break; }
    }
  }
  if (!inicios.length || inicios[0].i > 0) inicios.unshift({ i: 0, t: null });
  // capítulos muito grandes são divididos (a página carrega mais rápido)
  const caps = [], toc = [];
  for (let c = 0; c < inicios.length; c++) {
    const ini = inicios[c].i, fim = c + 1 < inicios.length ? inicios[c + 1].i : blocos.length;
    if (fim <= ini) continue;
    let corte = ini, tam = 0;
    const tamB = b => b.tipo === 'p' ? b.runs.reduce((s, r) => s + r.t.length, 0) : 50;
    let resta = 0; for (let j = ini; j < fim; j++) resta += tamB(blocos[j]);
    for (let j = ini; j <= fim; j++) {
      const b = blocos[j]; if (j < fim) { const k = tamB(b); tam += k; resta -= k; }
      if (j === fim && corte >= fim) break; // o último corte caiu no fim: não sobra capítulo vazio
      if (j === fim || (tam > 60000 && resta > 8000 && b.tipo === 'p' && j > corte)) { // não corta se sobrar só um pedacinho
        const fatia = blocos.slice(corte, j === fim ? fim : j + 1), parte = corte === ini;
        const titBase = inicios[c].t || fatia.find(b => b.tipo === 'h')?.texto || (c === 0 ? 'Início' : `Parte ${c + 1}`);
        caps.push(montaCap(fatia, parte ? titBase : titBase + ' (continuação)', parte, repetido));
        if (parte) toc.push({ t: titBase, cap: caps.length - 1, off: 0, n: inicios[c].n || 1, frente: c === 0 && inicios[c].t == null });
        corte = j + 1; tam = 0;
      }
    }
  }
  // subtítulos dentro dos capítulos entram no sumário
  const tocFinal = [];
  const subBom = (s, e) => { const letras = s.t.replace(/[^\p{L}]/gu, '').length; return letras >= 4 && letras / s.t.replace(/\s/g, '').length > .6 && !e.t.includes(s.t) && !/^(isbn|cip|cdd|cdu|copyright|©)/i.test(s.t) && !/[.!?…]\s+\p{Lu}/u.test(s.t) && s.t.length <= 90; }; // duas frases = fala, não subtítulo
  for (const e of toc) { tocFinal.push(e); if (e.frente && toc.length >= 3) continue; for (const s of caps[e.cap].subs) if (subBom(s, e)) tocFinal.push({ t: s.t, cap: e.cap, off: s.off, n: (e.n || 1) + 1 }); }
  const amostra = caps.slice(0, 3).map(c => textoDeHtml(c.html)).join(' ');
  return { ...base, temTexto: true, caps, toc: tocFinal.slice(0, 600), imgs, lang: detectaLingua(amostra) };
}
function montaCap(blocos, titulo, abre, repetido = () => false) {
  let html = '', off = 0; const pgs = [], subs = []; let ultPg = -1, primeiroH = abre, primeiroP = abre;
  const marcaPg = pg => { if (pg !== ultPg) { pgs.push([off, pg]); ultPg = pg; } };
  for (const b of blocos) {
    marcaPg(b.pg);
    if (b.tipo === 'img') { html += `<img data-img="${b.k}" alt=""${b.inteira ? ' class="pagina-inteira"' : ''}>`; continue; }
    if (b.tipo === 'hr') { html += '<hr>'; continue; }
    if (b.tipo === 'h') {
      const tag = b.nivel <= 2 ? 'h2' : b.nivel === 3 ? 'h3' : 'h4';
      if (!primeiroH && (b.nivel >= 3 || b.numerado) && !repetido(b)) subs.push({ t: b.texto, off });
      b.texto = b.texto.replace(/\s+(\d{1,3}|[IVXLC]{1,5})(?=$| · )/g, '\u00a0$1'); // "nº 1" não quebra linha
      if (b.titulo) { const num = b.texto.slice(0, b.texto.length - b.titulo.length - 3); html += `<${tag} class="${primeiroH ? 'abre ' : ''}dupla"><span class="num">${esc(num)}</span><span class="tit">${esc(b.titulo)}</span></${tag}>`; off += num.length + b.titulo.length; }
      else { html += `<${tag}${primeiroH ? ' class="abre"' : ''}>${esc(b.texto)}</${tag}>`; off += b.texto.length; }
      primeiroH = false; continue;
    }
    const runs = b.runs; if (runs.length) runs[runs.length - 1].t = runs[runs.length - 1].t.replace(/\s+$/, '');
    const todoB = runs.every(r => r.b || !r.t.trim()), todoI = runs.every(r => r.i || !r.t.trim());
    let inner = '';
    for (const r of runs) { let s = esc(r.t); if (r.ileg) s = `<span class="ilegivel" title="Trecho ilegível no arquivo original">${s}</span>`; if (r.sup) s = `<sup>${s}</sup>`; else { if (r.i && !todoI) s = `<i>${s}</i>`; if (r.b && !todoB) s = `<b>${s}</b>`; } inner += s; }
    const txt = runs.map(r => r.t).join('');
    if (!txt.trim()) continue;
    if (todoI) inner = `<i>${inner}</i>`; if (todoB) inner = `<b>${inner}</b>`;
    const cls = [b.centro ? 'c' : '', b.citacao ? 'cit' : '', primeiroP && txt.length > 140 ? 'capitular' : ''].filter(Boolean).join(' ');
    if (txt.length > 140 || /:\s*$/.test(txt)) primeiroP = false; // "Contra-capa:" é rótulo: o texto depois não abre capítulo
    html += b.citacao ? `<blockquote><p>${inner}</p></blockquote>` : `<p${cls ? ` class="${cls}"` : ''}>${inner}</p>`;
    off += txt.length;
  }
  return { t: titulo, html, chars: off, pgs, subs };
}

/* =========================================================
   EPUB
   ========================================================= */
const TAGS_OK = new Set('p div span br h1 h2 h3 h4 h5 h6 em i strong b u s sup sub small blockquote ul ol li a img figure figcaption table thead tbody tfoot tr td th hr pre code section article aside header footer dl dt dd cite q abbr center big tt var del ins mark caption'.split(' '));
const TROCA = { section: 'div', article: 'div', header: 'div', footer: 'div', center: 'div', aside: 'div', big: 'span', tt: 'code', var: 'i', mark: 'span' };
const TAGS_FORA = new Set('script style link meta head title iframe object embed form input button select textarea noscript audio video canvas math template'.split(' '));
function resolve(base, href) { try { const u = new URL(href, 'http://x/' + base); return decodeURIComponent(u.pathname.slice(1)); } catch { return href; } }
function limpaNo(n, ctx) {
  if (n.nodeType === 3) return esc(n.data);
  if (n.nodeType !== 1) return '';
  let tag = n.localName.toLowerCase();
  if (TAGS_FORA.has(tag)) return '';
  if (tag === 'svg') { const im = n.querySelector('image'); if (im) { const h = im.getAttribute('xlink:href') || im.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || im.getAttribute('href'); return h ? imgTag(resolve(ctx.base, h), '', ctx) : ''; } return ''; }
  if (tag === 'img') { const s = n.getAttribute('src'); return s ? imgTag(resolve(ctx.base, s), n.getAttribute('alt'), ctx) : ''; }
  const filhos = [...n.childNodes].map(c => limpaNo(c, ctx)).join('');
  if (!TAGS_OK.has(tag)) return filhos;
  tag = TROCA[tag] || tag;
  let at = '';
  const id = n.getAttribute('id'); if (id) at += ` data-id="${esc(ctx.path + '#' + id)}"`;
  const st = (n.getAttribute('style') || '') + ' ' + (n.getAttribute('class') || '') + ' ' + (n.getAttribute('align') || '');
  const cls = [];
  if (/text-align\s*:\s*center|\bcent(er|ro|red|ered)\b|\bcenter\b/i.test(st) || n.localName.toLowerCase() === 'center') cls.push('c');
  else if (/text-align\s*:\s*right|\bright\b|\bdireita\b/i.test(st)) cls.push('r');
  if (/small-caps|smcap|versal/i.test(st)) cls.push('versal');
  if (/\b(noindent|no-indent|first|semrecuo)\b/i.test(st)) cls.push('sem-recuo');
  if (cls.length) at += ` class="${cls.join(' ')}"`;
  const tipo = n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || n.getAttribute('epub:type') || n.getAttribute('role') || '';
  if (tipo) at += ` data-tipo="${esc(tipo)}"`;
  if (tag === 'a') { const h = n.getAttribute('href') || n.getAttributeNS('http://www.w3.org/1999/xlink', 'href'); if (h) { if (/^(https?|mailto):/i.test(h)) at += ` data-ext="${esc(h)}"`; else { const [arq, frag] = h.split('#'); at += ` data-alvo="${esc((arq ? resolve(ctx.base, arq) : ctx.path) + (frag ? '#' + frag : ''))}"`; } } }
  if (tag === 'td' || tag === 'th') { for (const a of ['colspan', 'rowspan']) { const v = n.getAttribute(a); if (v && /^\d+$/.test(v)) at += ` ${a}="${v}"`; } }
  if (tag === 'ol') { const v = n.getAttribute('start'); if (v && /^\d+$/.test(v)) at += ` start="${v}"`; }
  if (tag === 'br' || tag === 'hr') return `<${tag}${at}>`;
  if (tag === 'div' && !filhos.trim() && !id) return '';
  return `<${tag}${at}>${filhos}</${tag}>`;
}
function imgTag(k, alt, ctx) { if (!ctx.imgs.has(k)) return ''; ctx.usadas.add(k); return `<img data-img="${esc(k)}" alt="${esc(alt || '')}">`; }

async function lerEPUB(buf, nome, prog) {
  await script(LIB.fflate);
  prog('Abrindo o EPUB…', '', .05);
  const z = fflate.unzipSync(new Uint8Array(buf));
  const txt = p => z[p] ? new TextDecoder().decode(z[p]) : null;
  const xml = s => new DOMParser().parseFromString(s, 'application/xml');
  const contXml = txt('META-INF/container.xml'); if (!contXml) throw new Error('Esse arquivo não parece ser um EPUB');
  const opfP = xml(contXml).querySelector('rootfile')?.getAttribute('full-path');
  const opfS = opfP && txt(opfP); if (!opfS) throw new Error('EPUB sem índice (OPF)');
  const opf = xml(opfS), base = opfP.includes('/') ? opfP.slice(0, opfP.lastIndexOf('/') + 1) : '';
  const tag = n => [...opf.getElementsByTagNameNS('*', n)];
  const meta = n => tag(n)[0]?.textContent.trim() || '';
  if (tag('encryption').length || z['META-INF/encryption.xml'] && /EncryptedData/.test(txt('META-INF/encryption.xml')) && !/font/i.test(txt('META-INF/encryption.xml'))) throw new Error('Esse EPUB tem proteção (DRM) da loja e não pode ser aberto fora do aplicativo dela');
  const man = {}; for (const it of tag('item')) man[it.getAttribute('id')] = { href: resolve(base, it.getAttribute('href')), tipo: it.getAttribute('media-type') || '', props: it.getAttribute('properties') || '' };
  const refs = tag('itemref'), spine = [...refs.filter(r => r.getAttribute('linear') !== 'no'), ...refs.filter(r => r.getAttribute('linear') === 'no')].map(r => man[r.getAttribute('idref')]).filter(m => m && /html|xml/.test(m.tipo));
  // imagens
  const imgs = {}, todasImgs = new Set();
  for (const m of Object.values(man)) if (/^image\//.test(m.tipo) && z[m.href]) todasImgs.add(m.href);
  for (const k of Object.keys(z)) if (/\.(jpe?g|png|gif|webp|svg)$/i.test(k)) todasImgs.add(k);
  // capa
  let capaHref = Object.values(man).find(m => /cover-image/.test(m.props))?.href;
  if (!capaHref) { const id = tag('meta').find(m => m.getAttribute('name') === 'cover')?.getAttribute('content'); if (id && man[id]) capaHref = man[id].href; }
  if (!capaHref) capaHref = [...todasImgs].find(k => /cover|capa/i.test(k));
  // capítulos
  const ctx = { imgs: todasImgs, usadas: new Set() }, caps = [], mapa = {}; let gutFim = false;
  for (let i = 0; i < spine.length; i++) {
    prog('Organizando os capítulos…', `${i + 1} de ${spine.length}`, .1 + i / spine.length * .7);
    const m = spine[i], s = txt(m.href); if (!s) continue;
    let d = new DOMParser().parseFromString(s, 'application/xhtml+xml');
    if (d.querySelector('parsererror')) d = new DOMParser().parseFromString(s, 'text/html');
    const body = d.body || d.getElementsByTagName('body')[0]; if (!body) continue;
    ctx.base = m.href.includes('/') ? m.href.slice(0, m.href.lastIndexOf('/') + 1) : ''; ctx.path = m.href;
    if (gutFim) continue; // depois do fim do livro no Gutenberg só vem a licença em inglês
    let html = `<div data-id="${esc(m.href)}">${[...body.childNodes].map(c => limpaNo(c, ctx)).join('')}</div>`;
    if (/PROJECT GUTENBERG/i.test(html)) { const g = cortaGutenberg(html); html = g.html; gutFim = g.fim; }
    const texto = textoDeHtml(html);
    if (!texto.trim() && !/<img/.test(html)) continue;
    mapa[m.href] = caps.length;
    caps.push({ t: '', html, chars: texto.length, href: m.href, linear: refs.find(r => man[r.getAttribute('idref')] === m)?.getAttribute('linear') !== 'no' });
  }
  if (!caps.length) throw new Error('Não achei texto dentro desse EPUB');
  // capa genérica do Projeto Gutenberg (desenho automático): usa a capa da Cabeceira no lugar
  const capaGenerica = capaHref && /\d+-cover\.png$/i.test(capaHref);
  // página que só tem a capa: sai do miolo (a capa já aparece na estante)
  if (caps.length > 1 && caps[0].chars < 40 && (caps[0].html.match(/<img/g) || []).length === 1 && (!capaHref || caps[0].html.includes(`data-img="${capaHref}"`) || /cover|capa/i.test(caps[0].href))) caps.shift();
  // sumário (EPUB 3 nav ou EPUB 2 ncx): primeiro só os alvos; as posições vêm depois de dividir os capítulos
  const brutos = [];
  const navItem = Object.values(man).find(m => /\bnav\b/.test(m.props));
  const offDeAlvo = alvo => ({ alvo });
  if (navItem && txt(navItem.href)) {
    const nd = new DOMParser().parseFromString(txt(navItem.href), 'application/xhtml+xml'), nb = navItem.href.includes('/') ? navItem.href.slice(0, navItem.href.lastIndexOf('/') + 1) : '';
    const nav = [...nd.getElementsByTagName('nav')].find(n => /toc/.test(n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || n.getAttribute('epub:type') || '')) || nd.getElementsByTagName('nav')[0];
    const anda = (ol, n) => { for (const li of [...(ol?.children || [])].filter(e => e.localName === 'li')) { const a = [...li.children].find(e => e.localName === 'a' || e.localName === 'span'); const h = a?.getAttribute('href'); if (a && h) { const p = offDeAlvo(resolve(nb, h.split('#')[0]) + (h.includes('#') ? '#' + h.split('#')[1] : '')); if (p) brutos.push({ t: a.textContent.replace(/\s+/g, ' ').trim(), ...p, n }); } const sub = [...li.children].find(e => e.localName === 'ol'); if (sub) anda(sub, n + 1); } };
    if (nav) anda([...nav.children].find(e => e.localName === 'ol'), 1);
  }
  if (!brutos.length) {
    const tocId = opf.getElementsByTagNameNS('*', 'spine')[0]?.getAttribute('toc'), ncx = (tocId && man[tocId]) || Object.values(man).find(m => /ncx/.test(m.tipo));
    if (ncx && txt(ncx.href)) {
      const nd = xml(txt(ncx.href)), nb = ncx.href.includes('/') ? ncx.href.slice(0, ncx.href.lastIndexOf('/') + 1) : '';
      const anda = (el, n) => { for (const np of [...el.children].filter(e => e.localName === 'navPoint')) { const t = np.getElementsByTagNameNS('*', 'text')[0]?.textContent.trim(), h = np.getElementsByTagNameNS('*', 'content')[0]?.getAttribute('src'); if (t && h) { const p = offDeAlvo(resolve(nb, h.split('#')[0]) + (h.includes('#') ? '#' + h.split('#')[1] : '')); if (p) brutos.push({ t: t.replace(/\s+/g, ' '), ...p, n }); } anda(np, n + 1); } };
      const nm = nd.getElementsByTagNameNS('*', 'navMap')[0]; if (nm) anda(nm, 1);
    }
  }
  // arquivo grande com vários capítulos do sumário dentro (comum no Gutenberg): vira um capítulo por item
  const divididos = [];
  for (const c of caps) { const alvos = brutos.filter(b => b.alvo.startsWith(c.href + '#')); divididos.push(...(c.chars > 15000 && alvos.length >= 2 && divideNoSumario(c, alvos) || [c])); }
  caps.splice(0, caps.length, ...divididos.flatMap(c => c.chars > 40000 && divideNosTitulos(c) || [c]));
  // capítulo que continua enorme (A Relíquia, Memorial de Aires): partes de ~45 mil letras, para abrir rápido no celular
  caps.splice(0, caps.length, ...caps.flatMap(c => { const p = c.chars > 70000 && divideEmPartes(c); if (!p) return [c]; p.forEach((x, k) => { if (k) x.cont = true; }); return p; }));
  for (const k of Object.keys(mapa)) delete mapa[k];
  caps.forEach((c, i) => { if (mapa[c.href] == null) mapa[c.href] = i; });
  const posDeAlvo = alvo => {
    const [arq, frag] = alvo.split('#'); const ci = mapa[arq]; if (ci == null) return null; if (!frag) return { cap: ci, off: 0 };
    for (let i = ci; i < caps.length && caps[i].href === arq; i++) {
      const t = document.createElement('template'); t.innerHTML = caps[i].html; const el = t.content.querySelector(`[data-id="${CSS.escape(arq + '#' + frag)}"]`); if (!el) continue;
      const r = document.createRange(); r.setStart(t.content, 0); r.setEndBefore(el); return { cap: i, off: r.toString().length };
    }
    return { cap: ci, off: 0 };
  };
  const toc = brutos.map(b => { const p = posDeAlvo(b.alvo); return p && { t: b.t, ...p, n: b.n }; }).filter(Boolean);
  // nome de cada capítulo
  for (let i = 0; i < caps.length; i++) {
    const e = toc.filter(x => x.cap === i).sort((a, b) => a.off - b.off || a.n - b.n)[0] || [...toc].reverse().find(x => x.cap < i);
    const t = document.createElement('template'); t.innerHTML = caps[i].html; const h = t.content.querySelector('h1,h2,h3') || t.content.querySelector('h4,h5,h6');
    const noIni = toc.find(x => x.cap === i && x.off < 80)?.t;
    // folha de rosto ("OS MAIAS", "EÇA DE QUEIROZ") antes do capítulo: vale o título com cara de capítulo ("I", "1888") logo depois
    const r0 = document.createRange(); let hC = null, antes = 0;
    for (const x of t.content.querySelectorAll('h1,h2,h3,h4,h5,h6')) { if (!CARA_CAP.test(x.textContent.replace(/\s+/g, ' ').trim())) continue; r0.setStart(t.content, 0); r0.setEndBefore(x); const n = r0.toString().replace(/\s+/g, ' ').trim().length; if (n > 1500) break; hC = x; antes = n; }
    const nomeH = h?.textContent.replace(/\s+/g, ' ').trim().slice(0, 90);
    if (hC && (!noIni || antes > 12) && h !== hC) caps[i].t = hC.textContent.replace(/\s+/g, ' ').trim();
    else if (!noIni && !h && i && e) caps[i].cont = 'arq'; // sem título no começo: é o mesmo capítulo continuando (o Gutenberg corta arquivos no meio)
    else caps[i].t = noIni || nomeH || e?.t || `Seção ${i + 1}`;
  }
  // partes de um capítulo longo: "V (continuação)"
  // pedaço curto que só continua o capítulo anterior: volta a fazer parte dele
  for (let i = caps.length - 1; i > 0; i--) if (caps[i].cont === 'arq' && caps[i - 1].chars + caps[i].chars < 50000) { const a = caps[i - 1], b = caps[i]; a.html += b.html; a.chars += b.chars; caps.splice(i, 1); toc.forEach(x => { if (x.cap === i) { x.cap = i - 1; x.off += a.chars - b.chars; } else if (x.cap > i) x.cap--; }); }
  for (let i = 1; i < caps.length; i++) if (caps[i].cont) { caps[i].t = caps[i - 1].t.replace(/ \(continuação\)$/, '') + ' (continuação)'; delete caps[i].cont; }
  // títulos todos em MAIÚSCULAS ficam só com a inicial maiúscula ("Dom Casmurro por Machado de Assis")
  caps.forEach(c => { c.t = tituloSuave(c.t); }); toc.forEach(x => { x.t = tituloSuave(x.t); });
  for (const k of ctx.usadas) { const ext = k.split('.').pop().toLowerCase(); imgs[k] = new Blob([z[k]], { type: ext === 'svg' ? 'image/svg+xml' : ext === 'png' ? 'image/png' : ext === 'gif' ? 'image/gif' : ext === 'webp' ? 'image/webp' : 'image/jpeg' }); }
  let capa = null; if (capaHref && z[capaHref] && !capaGenerica) capa = await reduzImagem(new Blob([z[capaHref]], { type: /png$/i.test(capaHref) ? 'image/png' : /svg$/i.test(capaHref) ? 'image/svg+xml' : 'image/jpeg' }), 520);
  const amostra = caps.slice(0, 6).map(c => textoDeHtml(c.html)).join(' ');
  return { tipo: 'epub', titulo: meta('title'), autor: tag('creator').map(c => c.textContent.trim()).filter(Boolean).join(', '), lang: (meta('language') || detectaLingua(amostra)).slice(0, 2).toLowerCase(), capa, caps, toc: toc.length ? toc : caps.map((c, i) => ({ t: c.t, cap: i, off: 0, n: 1 })), imgs, temTexto: true };
}
const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'por', 'para', 'a', 'o', 'as', 'os', 'no', 'na', 'nos', 'nas', 'ao', 'aos', 'com', 'um', 'uma']);
function tituloSuave(t) {
  if (!t || t.length <= 8 || !/\p{Lu}{4}/u.test(t) || t !== t.toLocaleUpperCase('pt') || /^[IVXLC\d\s.:—–-]+$/.test(t)) return t;
  return t.toLocaleLowerCase('pt').split(/(\s+)/).map((w, i, ws) => /^\s+$/.test(w) || (i && MINUSCULAS.has(w) && !/[—–:.-]$/.test(ws[i - 2])) ? w : /^[ivxlc]+[.:]?$/.test(w) ? w.toUpperCase() : w.replace(/\p{L}/u, ch => ch.toLocaleUpperCase('pt'))).join('');
}
/* Livros do Projeto Gutenberg: tira o cabeçalho e a licença em inglês (antes do "*** START" e depois do "*** END"),
   para o livro abrir na história e o "faltam X min" contar só o texto de verdade. */
function cortaGutenberg(html) {
  const t = document.createElement('template'); t.innerHTML = html; const raiz = t.content.firstElementChild; let fim = false;
  const marca = re => { const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (re.test(n.data)) { let e = n.parentElement; while (e !== raiz && e.parentElement !== raiz && e.parentElement.textContent.length < 400) e = e.parentElement; return e; } return null; };
  const ini = marca(/\*{3}\s*START OF (THE|THIS) PROJECT GUTENBERG/i);
  if (ini && ini !== raiz) { const r = document.createRange(); r.setStart(raiz, 0); r.setEndAfter(ini); r.deleteContents(); }
  const fimEl = marca(/\*{3}\s*END OF (THE|THIS) PROJECT GUTENBERG/i);
  if (fimEl && fimEl !== raiz) { const r = document.createRange(); r.setStartBefore(fimEl); r.setEnd(raiz, raiz.childNodes.length); r.deleteContents(); fim = true; }
  return { html: ini || fim ? t.innerHTML : html, fim };
}/* Divide um capítulo nos pontos do sumário (um pedaço por item, cortado com Range). */
function divideNoSumario(c, alvos) {
  return divideEm(c, t => alvos.map(a => t.content.querySelector(`[data-id="${CSS.escape(a.alvo)}"]`)));
}
const CARA_CAP = /^(cap[ií]tulo|chapter|parte|livro|canto)?\s*([IVXLC]+|\d{1,3})\s*[.:—–-]?\s*$/i;
/* Capítulo enorme sem sumário por dentro: corta nos títulos (h1–h6) que parecem de capítulo ("I", "XXV", "Capítulo 3", "O emplasto"…). */
function divideNosTitulos(c) {
  return divideEm(c, t => {
    const hs = [...t.content.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(h => { const s = h.textContent.replace(/\s+/g, ' ').trim(); return s && s.length < 90 && !/project gutenberg/i.test(s); });
    // títulos com cara de capítulo ("I", "XIV", "Capítulo 3"): bastam um ou dois (arquivo com só dois capítulos dentro)
    const cara = hs.filter(h => CARA_CAP.test(h.textContent.replace(/\s+/g, ' ').trim()));
    if (hs.length < 3) return cara;
    // usa o nível de título mais comum (o dos capítulos), não os títulos de parte ou de livro
    const cont = {}; for (const h of hs) cont[h.localName] = (cont[h.localName] || 0) + 1;
    const nivel = Object.entries(cont).sort((a, b) => b[1] - a[1])[0][0];
    return hs.filter(h => h.localName === nivel);
  });
}
/* Corta um capítulo enorme em partes parecidas, sempre entre parágrafos. */
function divideEmPartes(c, alvo = 45000) {
  const n = Math.ceil(c.chars / alvo), passo = c.chars / n;
  return divideEm({ ...c, html: `<div>${c.html}</div>` }, t => {
    // desce até o bloco que guarda quase todo o texto (pula capas de <div> e marcadores vazios)
    let raiz = t.content.firstElementChild, big;
    while ((big = [...raiz.children].find(e => e.textContent.length >= raiz.textContent.length * .9)) && big.children.length && !/^(p|h[1-6]|blockquote)$/.test(big.localName)) raiz = big;
    const out = []; let acc = 0, prox = passo;
    const antBr = no => { let a = no.previousSibling; while (a && a.nodeType === 3 && !a.data.trim()) a = a.previousSibling; return a?.localName === 'br'; };
    for (const no of raiz.childNodes) {
      if (acc >= prox && no.nodeType === 1 && out.length < n - 1 && (/^(p|div|h[1-6]|blockquote|section|hr)$/.test(no.localName) || (no.localName === 'br' && antBr(no)))) { out.push(no); prox += passo; }
      acc += no.textContent.length;
    }
    return out;
  });
}
function divideEm(c, achaEls) {
  const t = document.createElement('template'); t.innerHTML = c.html;
  const raiz = t.content.firstElementChild; if (!raiz) return null;
  const els = [...new Set(achaEls(t).filter(Boolean))];
  els.sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
  if (!els.length) return null;
  // corta com Range: cada parte vai do item do sumário até o próximo (os blocos que ficam no meio são clonados nas duas pontas)
  const vistos = new Set(), pontos = [null, ...els];
  const partes = pontos.map((p, j) => {
    const r = document.createRange();
    if (p) r.setStartBefore(p); else r.setStart(raiz, 0);
    if (pontos[j + 1]) r.setEndBefore(pontos[j + 1]); else r.setEnd(raiz, raiz.childNodes.length);
    const f = r.cloneContents();
    for (const el of f.querySelectorAll('[data-id]')) { const k = el.getAttribute('data-id'); if (vistos.has(k)) el.removeAttribute('data-id'); else vistos.add(k); }
    const d = document.createElement('div'); d.append(f);
    const h = `<div${j ? '' : ` data-id="${esc(c.href)}"`}>${d.innerHTML}</div>`;
    return { t: '', html: h, chars: textoDeHtml(h).length, href: c.href, linear: c.linear };
  }).filter(p => p.chars > 0 || /<img/.test(p.html));
  // pedaços pequenos (folha de rosto: "MEMÓRIAS", "DE", "BRÁS CUBAS"…) se juntam ao pedaço seguinte
  const juntos = []; let resto = '';
  for (const p of partes) {
    if (p.chars < 300) { resto += p.html; continue; }
    if (resto) { p.html = resto + p.html; p.chars = textoDeHtml(p.html).length; resto = ''; }
    juntos.push(p);
  }
  if (resto) { if (juntos.length) { const u = juntos[juntos.length - 1]; u.html += resto; u.chars = textoDeHtml(u.html).length; } else return null; }
  if (juntos[0] && !juntos[0].html.includes(`data-id="${esc(c.href)}"`)) juntos[0].html = `<div data-id="${esc(c.href)}"></div>` + juntos[0].html;
  return juntos.length >= 2 ? juntos : null;
}
async function reduzImagem(blob, larg) {
  try { const bm = await createImageBitmap(blob); const k = Math.min(1, larg / bm.width), c = document.createElement('canvas'); c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k); c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); bm.close(); return await new Promise(ok => c.toBlob(ok, 'image/jpeg', .88)); } catch { return blob; }
}

/* ---------------- TXT ---------------- */
async function lerTXT(buf, nome, prog) {
  let s = new TextDecoder('utf-8').decode(buf);
  if ((s.match(/\uFFFD/g) || []).length > 5) s = new TextDecoder('windows-1252').decode(buf);
  s = s.replace(/\r\n?/g, '\n');
  const pars = s.split(/\n\s*\n/).map(p => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
  const ehTit = p => p.length < 90 && /^(cap[ií]tulo|chapter|parte|part|livro|book|pr[óo]logo|ep[íi]logo|introdu[çc][ãa]o)\b|^[IVXLC]+\.?$|^\d{1,3}\.?$/i.test(p);
  const caps = []; let atual = null;
  const novo = t => { if (atual && atual.partes.length) caps.push(atual); atual = { t, partes: [] }; };
  novo(null);
  for (const p of pars) { if (ehTit(p)) { novo(p); atual.partes.push(`<h2 class="abre">${esc(p)}</h2>`); } else { if (atual.partes.join('').length > 60000) novo((atual.t || 'Texto') + ' (cont.)'); atual.partes.push(`<p${atual.partes.length < 2 && p.length > 140 ? ' class="capitular"' : ''}>${esc(p)}</p>`); } }
  if (atual.partes.length) caps.push(atual);
  const out = caps.map((c, i) => { const html = c.partes.join(''); return { t: c.t || (i === 0 ? 'Início' : `Parte ${i + 1}`), html, chars: textoDeHtml(html).length }; });
  return { tipo: 'txt', titulo: '', autor: '', capa: null, caps: out, toc: out.map((c, i) => ({ t: c.t, cap: i, off: 0, n: 1 })), imgs: {}, temTexto: true, lang: detectaLingua(s) };
}

/* ---------------- CBZ (quadrinhos) ---------------- */
async function lerCBZ(buf, nome, prog) {
  await script(LIB.fflate);
  const z = fflate.unzipSync(new Uint8Array(buf));
  const nomes = Object.keys(z).filter(k => /\.(jpe?g|png|webp|gif)$/i.test(k) && !/__MACOSX/.test(k)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (!nomes.length) throw new Error('Não achei imagens dentro desse CBZ');
  const imgs = {}; nomes.forEach((k, i) => imgs['q' + i] = new Blob([z[k]], { type: /png$/i.test(k) ? 'image/png' : /webp$/i.test(k) ? 'image/webp' : 'image/jpeg' }));
  return { tipo: 'cbz', titulo: '', autor: '', capa: await reduzImagem(imgs.q0, 520), caps: [], toc: [], imgs, temTexto: false, paginas: nomes.length };
}

/* ---------------- importação ---------------- */
async function importa(files, { abrir = true, meta = null } = {}) {
  let ultimo = null;
  for (const f of files) {
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    const leitor = ext === 'pdf' || f.type === 'application/pdf' ? lerPDF : ext === 'epub' ? lerEPUB : ext === 'cbz' ? lerCBZ : ext === 'txt' || f.type === 'text/plain' ? lerTXT : ext === 'docx' ? lerDOCX : typeof FORMATOS_EXTRA !== 'undefined' && FORMATOS_EXTRA.includes(ext) ? lerFoliate : null;
    if (!leitor) { toast(`"${f.name}": esse tipo de arquivo não abre aqui (PDF, EPUB, MOBI, AZW3, FB2, DOCX, TXT ou CBZ)`); continue; }
    try {
      const id = await idDe(f);
      if (await DB.get('livros', id)) { ultimo = id; toast('Esse livro já está na sua estante'); continue; }
      prep('Preparando o livro…', f.name, 0);
      const buf = await f.arrayBuffer();
      const r = await leitor(buf, f.name, (t, s, p) => prep(t, s, p));
      prep('Guardando na estante…', '', .97);
      const titulo = r.titulo && r.titulo.length > 1 && !/^(untitled|sem t[ií]tulo|microsoft word\b.*|documento?\s*\d*|doc\d*)$/i.test(r.titulo.trim()) ? r.titulo : tituloDoArquivo(f.name);
      const chars = r.caps.reduce((s, c) => s + c.chars, 0);
      const livro = { id, titulo: meta?.titulo || titulo, autor: meta?.autor || r.autor || '', acervo: meta?.acervo, tipo: r.tipo, lang: r.lang || 'pt', capa: r.capa, adicionado: Date.now(), chars, temTexto: r.temTexto, paginas: r.paginas || 0, nome: f.name, tamanho: f.size, ncaps: r.caps.length };
      await DB.put('arquivos', { id, blob: f });
      await DB.put('conteudo', { id, caps: r.caps.map(c => ({ t: c.t, html: c.html, chars: c.chars, pgs: c.pgs, href: c.href })), toc: r.toc, imgs: r.imgs });
      await DB.put('livros', livro);
      await DB.put('estado', { id, cap: 0, off: 0, pct: 0, ultimo: 0, destaques: [], favoritos: [], segundos: 0, modo: r.temTexto ? 'livro' : 'orig', pagOrig: 0 });
      if (typeof aplicaPendente === 'function') await aplicaPendente(id).catch(() => { });
      if (window.Sinc) { const r = removidos(); if (r[id]) { delete r[id]; localStorage.setItem('cabeceira.removidos', JSON.stringify(r)); } sincLivroNovo(); }
      ultimo = id;
      navigator.storage?.persist?.();
    } catch (e) { console.error(e); prep(false); await dialogo({ titulo: 'Não consegui abrir esse livro', texto: `${f.name}: ${e.message || e}` }); }
  }
  prep(false);
  await mostraEstante();
  if (abrir && ultimo) abreLivro(ultimo);
}
async function exemplo() {
  try { prep('Buscando Dom Casmurro…', 'Machado de Assis, 1899', .02); const r = await fetch('exemplo/dom-casmurro.epub'); if (!r.ok) throw new Error(); await importa([new File([await r.blob()], 'Dom Casmurro.epub', { type: 'application/epub+zip' })]); }
  catch { prep(false); toast('Não consegui carregar o exemplo agora'); }
}

/* ---------------- biblioteca grátis (clássicos em domínio público) ----------------
   O catálogo vai junto com o site/app; os EPUBs ficam no GitHub Pages e só são baixados quando você escolhe. */
const ACV = { lista: null, filtro: 'todos', busca: '', tudo: false };
const ACV_BASE = () => window.Capacitor?.isNativePlatform?.() ? 'https://gabrieldlara22.github.io/cabeceira/acervo/' : 'acervo/';
const semAcento = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
async function carregaAcervo() {
  if (ACV.lista) return ACV.lista;
  try { const r = await fetch('acervo/catalogo.json'); if (!r.ok) throw 0; ACV.lista = await r.json(); } catch { ACV.lista = []; }
  return ACV.lista;
}
const naEstante = (b, livros) => livros.find(l => l.acervo === b.arq || semAcento(l.titulo) === semAcento(b.t));
const cardAcervo = (b, livros, i = 0) => { const tem = naEstante(b, livros); return `<div class="card acv" data-acv="${b.arq}" tabindex="0" style="--i:${Math.min(i, 14)}">${tem ? '<span class="selo-novo selo-tem">NA ESTANTE</span>' : ''}${capaHTML({ id: 'acv:' + b.arq, titulo: b.t, autor: b.a })}<div class="card-tit">${esc(b.t)}</div><div class="card-aut">${esc(b.a)}</div><div class="card-prog">${b.g} · ${b.ano}</div></div>`; };
const FILEIRAS = [
  { t: 'Comece por aqui', arqs: ['memorias-postumas-de-bras-cubas.epub', 'o-cortico.epub', 'os-maias.epub', 'iracema.epub', 'o-ateneu.epub', 'amor-de-perdicao.epub', 'a-escrava-isaura.epub', 'o-primo-basilio.epub', 'os-trabalhadores-do-mar.epub', 'quincas-borba.epub', 'a-cidade-e-as-serras.epub', 'o-misterio-da-estrada-de-sintra.epub', 'os-lusiadas.epub', 'inocencia.epub'] },
  { t: 'Machado de Assis', f: b => /^Machado de Assis$/.test(b.a), ver: 'q:Machado de Assis' },
  { t: 'Romances brasileiros', f: b => b.pais === 'BR' && b.g === 'Romance' && !/^Machado/.test(b.a) },
  { t: 'Eça de Queirós', f: b => /^Eça de Queirós/.test(b.a), ver: 'q:Eça de Queirós' },
  { t: 'Romances portugueses', f: b => b.pais === 'PT' && b.g === 'Romance' && !/^Eça/.test(b.a) },
  { t: 'Poesia', f: b => b.g === 'Poesia', ver: 'f:Poesia' },
  { t: 'Contos, crônicas e teatro', f: b => /Contos|Crônica|Teatro/.test(b.g) },
  { t: 'Traduzidos por grandes autores', f: b => b.pais === 'MUNDO', ver: 'f:MUNDO' }
];
function setasFileira(el) { const t = el.parentElement, at = () => { t.querySelector('.esq').hidden = el.scrollLeft < 8; t.querySelector('.dir').hidden = el.scrollLeft + el.clientWidth > el.scrollWidth - 8; }; el.onscroll = at; at(); }
async function mostraAcervo(livros) {
  const sec = $('#acervo-sec'); const lista = await carregaAcervo();
  if (!lista.length) { sec.hidden = true; return; }
  sec.hidden = false;
  const q = semAcento(ACV.busca.trim());
  const f = lista.filter(b => (ACV.filtro === 'todos' || b.pais === ACV.filtro || b.g === ACV.filtro) && (!q || semAcento(`${b.t} ${b.a} ${b.g} ${b.s}`).includes(q)));
  const fileiras = ACV.filtro === 'todos' && !q && !ACV.tudo;
  $('#acvGrade').hidden = fileiras; $('#acvFileiras').hidden = !fileiras;
  if (fileiras) { $('#acvFileiras').innerHTML = FILEIRAS.map(fl => { const ls = fl.arqs ? fl.arqs.map(a => lista.find(b => b.arq === a)).filter(Boolean) : lista.filter(fl.f); return ls.length ? `<section class="fileira"><div class="fileira-tit"><h3>${fl.t}</h3><span>${plural(ls.length, 'livro')}</span>${fl.ver ? `<button class="link" data-ver="${fl.ver}" type="button">Ver todos</button>` : ''}</div><div class="fileira-trilho"><button class="fileira-seta esq" data-seta="-1" aria-label="Voltar" type="button" hidden>‹</button><div class="fileira-livros">${ls.map((b, i) => cardAcervo(b, livros, i)).join('')}</div><button class="fileira-seta dir" data-seta="1" aria-label="Mais livros" type="button">›</button></div></section>` : ''; }).join(''); $('#acvMais').hidden = true; $$('.fileira-livros').forEach(setasFileira); return; }
  const mostra = ACV.tudo || q ? f : f.slice(0, 12);
  $$('#acvFiltros button').forEach(b => b.classList.toggle('on', b.dataset.f === ACV.filtro));
  $('#acvGrade').innerHTML = mostra.map((b, i) => cardAcervo(b, livros, i)).join('') || `<p class="acv-nada">Nenhum livro com "${esc(ACV.busca)}".</p>`;
  $('#acvMais').hidden = ACV.tudo || !!q || f.length <= 12;
  $('#acvMais').textContent = `Ver todos os ${f.length} livros`;
}
async function escolheAcervo(arq) {
  const b = ACV.lista.find(x => x.arq === arq); if (!b) return;
  const livros = await DB.todos('livros'), tem = naEstante(b, livros);
  const v = await dialogo({ titulo: b.t, html: `<div class="acv-det">${capaHTML({ id: 'acv:' + b.arq, titulo: b.t, autor: b.a })}<div><p class="acv-autor">${esc(b.a)} · ${b.ano} · ${{ BR: 'Brasil', PT: 'Portugal', MUNDO: 'tradução' }[b.pais] || ''}</p><p>${esc(b.s)}</p></div></div><p class="acv-info">${b.g} · EPUB · ${b.kb < 1000 ? b.kb + ' KB' : (b.kb / 1024).toFixed(1).replace('.', ',') + ' MB'} · domínio público, do <a href="https://www.gutenberg.org/ebooks/${b.pg}" target="_blank" rel="noopener">Projeto Gutenberg</a></p>`, botoes: [{ t: 'Fechar', v: false }, tem ? { t: 'Abrir', v: 'abrir', pri: true } : { t: 'Baixar e ler', v: 'baixar', pri: true }] });
  if (v === 'abrir') return abreLivro(tem.id);
  if (v !== 'baixar') return;
  try {
    prep('Baixando ' + b.t + '…', b.a, .02);
    const r = await fetch(ACV_BASE() + b.arq); if (!r.ok) throw new Error('o servidor respondeu ' + r.status);
    const total = +r.headers.get('content-length') || b.kb * 1024; const leitor = r.body?.getReader(); let partes = [], n = 0;
    if (leitor) { for (;;) { const { done, value } = await leitor.read(); if (done) break; partes.push(value); n += value.length; prep('Baixando ' + b.t + '…', b.a, Math.min(.3, .02 + .28 * n / total)); } }
    const blob = leitor ? new Blob(partes, { type: 'application/epub+zip' }) : await r.blob();
    await importa([new File([blob], b.t + '.epub', { type: 'application/epub+zip' })], { meta: { titulo: b.t, autor: b.a, acervo: b.arq } });
  } catch (e) { prep(false); toast(navigator.onLine === false ? 'Sem internet agora: conecte para baixar o livro' : 'Não consegui baixar: ' + (e.message || e)); }
}

/* =========================================================
   ESTANTE
   ========================================================= */
const urlsCapa = new Map();
// cores de capa de livro de tecido: vinho, marinho, verde-garrafa, mostarda, terracota, petróleo, ameixa, grafite…
const CORES_CAPA = [['#7a2630', '#4a141b'], ['#22385e', '#111d36'], ['#2f5a43', '#173325'], ['#a77a2a', '#6b4b14'], ['#a4492d', '#632a17'], ['#1f5560', '#0f3138'], ['#5b2c55', '#341731'], ['#3b3f45', '#1f2226'], ['#8c5a3c', '#55351f'], ['#46612f', '#283a19'], ['#b2883f', '#7a5a22'], ['#2b4a7a', '#162a4a']];
/* capa feita na hora para livro sem capa: cor de tecido + um de quatro desenhos (sempre o mesmo para o mesmo título) */
function capaGerada(l) {
  const k = [...l.titulo].reduce((s, c) => Math.imul(s ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  const [a, b] = CORES_CAPA[k % CORES_CAPA.length], est = (k >>> 5) % 4, aut = esc((l.autor || ' ').split(' · ')[0]), tit = esc(l.titulo);
  const ini = esc(([...semAcento(l.titulo).replace(/^(o|a|os|as|um|uma)\s+/i, '').trim()][0] || '').toUpperCase());
  const fundo = `background:linear-gradient(160deg,${a},${b})${';--cg-tam:' + Math.min(1, 8.6 / Math.max(...l.titulo.split(/\s+/).map(w => w.length))).toFixed(2)}`;
  if (est === 1) return `<div class="capa-gerada cg-filete" style="${fundo}"><i class="cg-reg"></i><span>${aut}</span><b>${tit}</b><em>❦</em><i class="cg-reg"></i></div>`;
  if (est === 2) return `<div class="capa-gerada cg-rotulo" style="${fundo}"><div class="cg-papel"><b>${tit}</b><i></i><span>${aut}</span></div></div>`;
  if (est === 3) return `<div class="capa-gerada cg-inicial" style="${fundo}"><u aria-hidden="true">${ini}</u><b>${tit}</b><span>${aut}</span></div>`;
  return `<div class="capa-gerada${k & 8 ? ' moldura' : ''}" style="${fundo}"><span>${aut}</span><b>${tit}</b><i></i></div>`;
}
/* cor média da capa (para o fundo do "continuar lendo") */
const _corCapa = new Map();
async function corDaCapa(l) {
  if (_corCapa.has(l.id)) return _corCapa.get(l.id);
  let cor = null;
  if (l.capa) try {
    const bm = await createImageBitmap(l.capa), cv = new OffscreenCanvas(12, 18), g = cv.getContext('2d'); g.drawImage(bm, 0, 0, 12, 18); bm.close();
    const d = g.getImageData(0, 0, 12, 18).data; let r = 0, gg = 0, bb = 0, p = 0;
    for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]), w = 1 + (mx - mn) / 40; r += d[i] * w; gg += d[i + 1] * w; bb += d[i + 2] * w; p += w; } // cores vivas pesam mais
    cor = `rgb(${Math.round(r / p)},${Math.round(gg / p)},${Math.round(bb / p)})`;
  } catch { }
  if (!cor) { const k = [...l.titulo].reduce((s, c) => Math.imul(s ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261); cor = CORES_CAPA[k % CORES_CAPA.length][0]; }
  _corCapa.set(l.id, cor); return cor;
}
function capaHTML(l) {
  let frente;
  if (l.capa) { if (!urlsCapa.has(l.id)) urlsCapa.set(l.id, URL.createObjectURL(l.capa)); frente = `<img src="${urlsCapa.get(l.id)}" alt="" loading="lazy">`; }
  else frente = capaGerada(l);
  return `<div class="capa3d"><div class="c3"><div class="lomb"></div><div class="frente">${frente}</div><div class="pags"></div></div></div>`;
}
function tempoRestante(l, e) {
  if (!l.chars) return null;
  const vel = e.vel || 1000; // letras por minuto
  return (l.chars * (1 - (e.pct || 0))) / vel;
}
async function mostraEstante() {
  const [livros, estados] = await Promise.all([DB.todos('livros'), DB.todos('estado')]);
  const E = Object.fromEntries(estados.map(e => [e.id, e]));
  $('#vazio').hidden = !!livros.length; $('#prateleira-sec').hidden = !livros.length;
  const ord = conf.ordem;
  livros.sort((a, b) => ord === 'titulo' ? a.titulo.localeCompare(b.titulo, 'pt') : ord === 'progresso' ? (E[b.id]?.pct || 0) - (E[a.id]?.pct || 0) : Math.max(E[b.id]?.ultimo || 0, b.adicionado) - Math.max(E[a.id]?.ultimo || 0, a.adicionado));
  $$('.ordem button').forEach(b => b.classList.toggle('on', b.dataset.ord === ord));
  $('#btExemplo2').parentElement.hidden = livros.some(l => /casmurro/i.test(l.titulo));
  // continuar lendo
  const rec = [...livros].filter(l => E[l.id]?.ultimo).sort((a, b) => E[b.id].ultimo - E[a.id].ultimo)[0];
  const cont = $('#continuar');
  if (rec) {
    const e = E[rec.id], m = tempoRestante(rec, e), pct = Math.round((e.pct || 0) * 100);
    let trecho = '';
    try { if (e.modo !== 'orig') { const c = await DB.get('conteudo', rec.id); let t = textoDeHtml(c.caps[e.cap]?.html || ''), off = e.off;
      // livro ainda no começo: mostra o primeiro parágrafo de verdade (não o índice nem a folha de rosto)
      if ((e.pct || 0) < .01) for (let k = e.cap; k < Math.min(c.caps.length, e.cap + 8); k++) { const tp = document.createElement('template'); tp.innerHTML = c.caps[k].html; const p = [...tp.content.querySelectorAll('p, div')].find(x => !x.querySelector('p, div') && x.textContent.replace(/\s+/g, ' ').trim().length > 160 && !/gutenberg|ebook|copyright/i.test(x.textContent)); if (p) { t = p.textContent; off = 0; break; } }
      trecho = t.slice(off, off + 260).replace(/([.!?:…]['"”»]?)(?=[\p{Lu}“«])/gu, '$1 ').replace(/\s+/g, ' ').trim(); trecho = trecho.replace(/\s\S*$/, '') + '…'; } } catch { }
    cont.hidden = false;
    const cor = await corDaCapa(rec), dias = await DB.todos('dias').catch(() => []), D = Object.fromEntries(dias.map(d => [d.dia, d])), hojeMin = Math.round((D[hoje()]?.seg || 0) / 60);
    let seq = 0; for (let k = 0; k < 3650; k++) { const d = new Date(); d.setDate(d.getDate() - k); if ((D[hoje(d)]?.seg || 0) >= Math.min(5, conf.meta) * 60) seq++; else if (k > 0) break; }
    const fr = Math.min(1, hojeMin / conf.meta), C_ = 2 * Math.PI * 26;
    const hojeHTML = `<button class="cont-hoje" data-estat type="button" title="Seu hábito de leitura"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" fill="none" stroke="var(--linha)" stroke-width="6"/><circle cx="32" cy="32" r="26" fill="none" stroke="var(--acento)" stroke-width="6" stroke-linecap="round" stroke-dasharray="${C_}" stroke-dashoffset="${C_ * (1 - fr)}" transform="rotate(-90 32 32)"/></svg><b>${hojeMin}<small>/${conf.meta}</small></b><span>min hoje</span>${seq > 1 ? `<em>🔥 ${seq} dias seguidos</em>` : ''}</button>`;
    cont.innerHTML = `<div class="cont-card" data-id="${rec.id}" style="--amb:${cor}">${capaHTML(rec)}<div><div class="cont-rot">Continuar lendo · ${quando(e.ultimo)}</div><h2>${esc(rec.titulo)}</h2><div class="cont-autor">${esc(rec.autor)}</div>${trecho ? `<p class="cont-trecho">${esc(trecho)}</p>` : ''}<div class="cont-prog"><div class="barra-prog"><i style="width:${pct}%"></i></div><span>${pct}% lido${m && e.modo !== 'orig' ? ` · faltam uns ${fmtMin(m)}` : ''}</span></div></div>${hojeHTML}</div>`;
  } else cont.hidden = true;
  mostraAcervo(livros);
  if (typeof mostraRelembre === 'function') mostraRelembre();
  $('#prateleira').innerHTML = (typeof filtraEstantes === 'function' ? filtraEstantes(livros, E) : livros).map((l, i) => { const e = E[l.id] || {}, pct = Math.round((e.pct || 0) * 100); return `<div class="card" data-id="${l.id}" tabindex="0" style="--i:${Math.min(i, 14)}">${!e.ultimo ? '<span class="selo-novo">NOVO</span>' : ''}<button class="card-menu" data-menu="${l.id}" title="Opções" aria-label="Opções do livro"><svg><use href="#i-pontos"/></svg></button>${capaHTML(l)}<div class="card-tit">${esc(l.titulo)}</div>${l.autor ? `<div class="card-aut">${esc(l.autor)}</div>` : ''}<div class="card-prog">${pct >= 99 ? '✓ Lido' : e.ultimo ? `<div class="barra-prog"><i style="width:${pct}%"></i></div>${pct}%` : `${l.tipo.toUpperCase()}${l.paginas ? ` · ${l.paginas} págs.` : ''}`}</div></div>`; }).join('');
}
async function menuLivro(id) {
  const l = await DB.get('livros', id), e = await DB.get('estado', id), lendo = typeof L !== 'undefined' && L.aberto && L.id === id;
  const v = await dialogo({ titulo: l.titulo, html: `<dl class="info-livro"><dt>Autor</dt><dd>${esc(l.autor || '—')}</dd><dt>Formato</dt><dd>${l.tipo.toUpperCase()}${l.paginas ? ` · ${l.paginas} páginas` : ''}</dd><dt>Lido</dt><dd>${Math.round((e?.pct || 0) * 100)}%${e?.segundos ? ` em ${fmtMin(e.segundos / 60)}` : ''}</dd><dt>Destaques</dt><dd>${e?.destaques?.length || 0}</dd><dt>Arquivo</dt><dd>${esc(l.nome || '')}</dd></dl>${typeof chipsEstante === 'function' ? chipsEstante(l) : ''}`, botoes: [{ t: 'Remover da estante', v: 'apagar', perigo: true }, { t: 'Baixar arquivo', v: 'baixar' }, ...(l.tipo === 'pdf' && !l.temTexto ? [{ t: 'Transformar em livro', v: 'ocr' }] : []), lendo ? { t: 'Voltar ao livro', v: 'fechar', pri: true } : { t: 'Ler', v: 'ler', pri: true }] });
  if (v === 'ler') abreLivro(id);
  if (v === 'ocr') await transformaEscaneado(id);
  if (v === 'baixar') { const a = await DB.get('arquivos', id); if (a) await salvaArquivo(a.blob, l.nome || l.titulo); }
  if (v === 'apagar') {
    const c = await dialogo({ titulo: 'Remover este livro?', texto: `"${l.titulo}" sai da estante junto com ${e?.destaques?.length ? `os ${e.destaques.length} destaques e ` : ''}o progresso de leitura. O arquivo original no seu computador ou celular não é afetado.`, botoes: [{ t: 'Cancelar', v: false }, { t: 'Remover', v: true, perigo: true }] });
    if (c) { if (lendo) await fechaLivro(); for (const s of ['livros', 'conteudo', 'estado', 'arquivos']) await DB.del(s, id); urlsCapa.delete(id); if (window.Sinc?.dados()) localStorage.setItem('cabeceira.removidos', JSON.stringify({ ...removidos(), [id]: Date.now() })); toast('Livro removido'); mostraEstante(); }
  }
}

// PDF escaneado que já estava na estante (aberto só como páginas): lê as páginas e vira livro
async function transformaEscaneado(id) {
  const l = await DB.get('livros', id), a = await DB.get('arquivos', id); if (!l || !a) return;
  if (L.aberto && L.id === id) await fechaLivro();
  try {
    prep('Preparando o livro…', l.titulo, 0);
    const r = await lerPDF(await a.blob.arrayBuffer(), l.nome, (t, s, p) => prep(t, s, p), { ocr: true });
    if (!r.temTexto) { prep(false); return; }
    prep('Guardando na estante…', '', .97);
    await DB.put('conteudo', { id, caps: r.caps.map(c => ({ t: c.t, html: c.html, chars: c.chars, pgs: c.pgs, href: c.href })), toc: r.toc, imgs: r.imgs });
    await DB.put('livros', { ...l, temTexto: true, ocr: true, chars: r.caps.reduce((s, c) => s + c.chars, 0), ncaps: r.caps.length, lang: r.lang || l.lang });
    const e = await DB.get('estado', id); if (e) await DB.put('estado', { ...e, modo: 'livro', cap: 0, off: 0 });
    prep(false); await mostraEstante(); toast('Pronto! Agora dá para ler como livro, buscar e ouvir', 4000); abreLivro(id);
  } catch (e) { console.error(e); prep(false); await dialogo({ titulo: 'Não consegui ler as páginas', texto: String(e.message || e) }); }
}

/* ---------------- início ---------------- */
function liga() {
  aplicaTema();
  $$('input.arq').forEach(i => i.onchange = () => { if (i.files.length) importa([...i.files]); i.value = ''; });
  $('#btExemplo').onclick = exemplo; $('#btExemplo2').onclick = exemplo;
  $('#btIrAcervo').onclick = () => $('#acervo-sec').scrollIntoView({ behavior: 'smooth' });
  $('#btTemaApp').onclick = () => { conf.tema = ['noite', 'preto'].includes(conf.tema) ? 'papel' : 'noite'; salvaConf(); aplicaTema(); };
  $('#btEstat').onclick = () => estatisticas();
  $('#bt3d').onclick = async () => { try { (await import('./estante3d.mjs')).abre().catch(e => toast('Não consegui abrir a estante 3D: ' + e.message, 4500)); } catch { toast('Não consegui carregar a estante 3D. Confira a internet', 4500); } };
  $$('.ordem button').forEach(b => b.onclick = () => { conf.ordem = b.dataset.ord; salvaConf(); mostraEstante(); });
  $('#estante').addEventListener('click', e => {
    const m = e.target.closest('[data-menu]'); if (m) { e.stopPropagation(); menuLivro(m.dataset.menu); return; }
    if (e.target.closest('[data-estat]')) { estatisticas(); return; }
    const st = e.target.closest('[data-seta]'); if (st) { const l = st.parentElement.querySelector('.fileira-livros'); l.scrollBy({ left: +st.dataset.seta * l.clientWidth * .85, behavior: 'smooth' }); return; }
    const vt = e.target.closest('[data-ver]'); if (vt) { const [tp, v] = [vt.dataset.ver.slice(0, 1), vt.dataset.ver.slice(2)]; if (tp === 'f') ACV.filtro = v; else { ACV.busca = v; $('#acvBusca').value = v; } ACV.tudo = true; DB.todos('livros').then(mostraAcervo); $('#acervo-sec').scrollIntoView({ behavior: 'smooth' }); return; }
    const ac = e.target.closest('[data-acv]'); if (ac) { escolheAcervo(ac.dataset.acv); return; }
    const fl = e.target.closest('#acvFiltros button'); if (fl) { ACV.filtro = fl.dataset.f; ACV.tudo = false; DB.todos('livros').then(mostraAcervo); return; }
    if (e.target.closest('#acvMais')) { ACV.tudo = true; DB.todos('livros').then(mostraAcervo); return; }
    const c = e.target.closest('.card, .cont-card'); if (c) abreLivro(c.dataset.id);
  });
  $('#estante').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.card')) { if (e.target.dataset.acv) escolheAcervo(e.target.dataset.acv); else abreLivro(e.target.dataset.id); } });
  let _acvT; $('#acvBusca').oninput = e => { clearTimeout(_acvT); _acvT = setTimeout(() => { ACV.busca = e.target.value; DB.todos('livros').then(mostraAcervo); }, 150); };
  let prof = 0;
  addEventListener('dragenter', e => { if ([...(e.dataTransfer?.types || [])].includes('Files') && !$('#estante').hidden) { prof++; document.body.classList.add('arrastando'); } });
  addEventListener('dragleave', () => { if (--prof <= 0) { prof = 0; document.body.classList.remove('arrastando'); } });
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => { e.preventDefault(); prof = 0; document.body.classList.remove('arrastando'); if (e.dataTransfer?.files?.length) importa([...e.dataTransfer.files]); });
  // aberto pelo sistema ("Abrir com Cabeceira" no app instalado)
  if ('launchQueue' in window) launchQueue.setConsumer(async p => { if (p.files?.length) importa(await Promise.all(p.files.map(h => h.getFile()))); });
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.Capacitor?.isNativePlatform?.()) navigator.serviceWorker.register('sw.js').catch(() => { });
  mostraEstante().then(async () => { const ult = localStorage.getItem('cabeceira.aberto'); if (ult && await DB.get('livros', ult)) abreLivro(ult); });
}
document.addEventListener('DOMContentLoaded', liga);
