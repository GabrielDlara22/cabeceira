'use strict';
/* =========================================================
   Cabeceira · revisor: conserta os erros de OCR dos PDFs
   Muitos PDFs de livros são páginas escaneadas com uma camada de texto feita por OCR.
   A imagem está certa, mas o texto "por baixo" tem erros como:
     "elementosc have"  → "elementos-chave"   (espaço no lugar errado)
     "milioná ria"      → "milionária"        (espaço a mais)
     "felit"            → "feliz"             (letra trocada)
     "n04" / "nº5"      → "nº 4" / "nº 5"
     linhas ilegíveis   → lidas de novo da imagem da página com o Tesseract
   Usa duas listas abertas de palavras do português, baixadas só uma vez e guardadas no aparelho.
   ========================================================= */
const REVISOR = {
  listas: {
    // as 50 mil palavras mais usadas no português do Brasil, com a frequência (FrequencyWords, CC-BY-SA 4.0)
    freq: 'https://cdn.jsdelivr.net/gh/hermitdave/FrequencyWords@master/content/2018/pt_br/pt_br_50k.txt',
    // 318 mil palavras do português (pythonprobr/palavras)
    todas: 'https://cdn.jsdelivr.net/gh/pythonprobr/palavras@master/palavras.txt'
  },
  tesseract: 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js',
  _lex: null
};

async function baixaGuardado(url) {
  try {
    const c = 'caches' in window ? await caches.open('cabeceira-dic') : null;
    let r = c && await c.match(url);
    if (!r) { r = await fetch(url); if (!r.ok) throw new Error(r.status); if (c) await c.put(url, r.clone()); }
    return await r.text();
  } catch { return null; }
}

// léxico do português: Set de todas as palavras + frequência das mais comuns
async function lexicoPT() {
  if (REVISOR._lex) return REVISOR._lex;
  const [tf, tt] = await Promise.all([baixaGuardado(REVISOR.listas.freq), baixaGuardado(REVISOR.listas.todas)]);
  if (!tf && !tt) return null;
  const freq = new Map(), todas = new Set();
  if (tf) for (const l of tf.split('\n')) { const k = l.indexOf(' '); if (k > 0) freq.set(l.slice(0, k), +l.slice(k + 1)); }
  if (tt) for (const l of tt.split('\n')) { const w = l.trim().toLowerCase(); if (w) todas.add(w); }
  return REVISOR._lex = { freq, todas };
}

const UMA_LETRA = new Set(['a', 'e', 'o', 'é', 'à', 'ó', 'á', 'ô', 'y']);
const HIFEN_ANTES = new Set(['bem', 'mal', 'recém', 'além', 'aquém', 'sem', 'ex', 'vice', 'pós', 'pré', 'pró', 'auto', 'anti', 'super', 'semi']);
const HIFEN_DEPOIS = new Set(['chave', 'chaves', 'mestre', 'mestres', 'base', 'limite', 'limites', 'padrão', 'alvo', 'relâmpago', 'surpresa', 'piloto', 'modelo', 'modelos', 'fantasma', 'satélite']);
const LETRAS_PT = 'abcdefghijlmnopqrstuvxzáàâãéêíóôõúç';
// letras que o OCR confunde entre si (formato parecido na impressão)
const CONFUSAO_OCR = { f: 't', t: 'fz', h: 'b', b: 'h', c: 'e', e: 'c', l: 'it', i: 'l', u: 'no', n: 'u', o: 'u', s: 'ç', r: 'f' };

function criaRevisor(lex) {
  const ehPalavra = w => {
    const k = w.toLowerCase();
    if (k.length === 1) return UMA_LETRA.has(k);
    if (lex.freq.has(k) || lex.todas.has(k)) return true;
    if (k.includes('-')) return k.split('-').every(p => p.length < 2 || lex.freq.has(p) || lex.todas.has(p) || /^(lo|la|los|las|me|te|se|nos|vos|lhe|lhes|o|a|os|as|no|na|nas|ia|á|ás|ão|ei|emos|eis|iam|íamos)$/.test(p));
    return false;
  };
  // forma possível de uma palavra conhecida (plural, feminino, verbo conjugado), mesmo que não esteja nas listas:
  // protege palavras certas e raras ("lemas", "focalizam") de serem "corrigidas"
  const tem = w => lex.freq.has(w) || lex.todas.has(w);
  // palavra sem acento → a forma acentuada mais comum ("economicos" → "econômicos"); só usada em palavras já com defeito
  const tiraAcento = w => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let semAcento = null;
  const comAcento = w => {
    if (!semAcento) { semAcento = new Map(); for (const [p, f] of lex.freq) { const k = tiraAcento(p); if (k !== p && (!semAcento.has(k) || semAcento.get(k)[1] < f)) semAcento.set(k, [p, f]); } }
    const r = semAcento.get(tiraAcento(w)); return r && !tem(tiraAcento(w)) ? r[0] : null;
  };
  const FIM_VERBO = /(íamos|iríamos|aríamos|eríamos|ávamos|aram|eram|iram|arão|erão|irão|aria|eria|iria|asse|esse|isse|ando|endo|indo|amos|emos|imos|avam|ava|iam|ia|ará|erá|irá|ado|ido|ada|ida|ados|idos|adas|idas|am|em|as|es|ou|ei|iu|o|a|e)$/;
  const plausivel = w => {
    const k = w.toLowerCase();
    if (ehPalavra(k)) return true;
    if (/s$/.test(k) && (tem(k.slice(0, -1)) || tem(k.slice(0, -2)) || tem(k.slice(0, -2) + 'l') || tem(k.slice(0, -3) + 'ão'))) return true; // plurais
    if (/a$/.test(k) && tem(k.slice(0, -1) + 'o')) return true; // feminino
    if (/mente$/.test(k) && tem(k.slice(0, -5))) return true;
    const m = k.match(FIM_VERBO);
    if (m) { const raiz = k.slice(0, -m[1].length); if (raiz.length >= 2 && ['ar', 'er', 'ir', 'ear'].some(t => tem(raiz + t) || tem(raiz.replace(/(qu|gu|c|ç|g|j)$/, '') + t) || tem(raiz.replace(/qu$/, 'c') + t) || tem(raiz.replace(/gu$/, 'g') + t) || tem(raiz.replace(/c$/, 'ç') + t))) return true; }
    return false;
  };
  const fimImpossivel = w => w.length > 2 && /[bcdfgjkpqtvwh]$/i.test(w); // português não termina assim ("elementosc")
  const freqDe = w => lex.freq.get(w.toLowerCase()) || 0;
  const separa = tok => tok.match(/^([^\p{L}\d]*)([\p{L}\d](?:[\p{L}\d'’-]*[\p{L}\d])?)?([^\p{L}\d]*)$/u) || [tok, tok, '', ''];
  const nome = w => /^\p{Lu}/u.test(w) && w.length > 1; // nomes próprios ficam como estão
  const mantemCaixa = (orig, novo) => /^\p{Lu}/u.test(orig) ? novo[0].toUpperCase() + novo.slice(1) : novo;
  const juntaHifen = (a, b) => HIFEN_ANTES.has(a.toLowerCase()) || HIFEN_DEPOIS.has(b.toLowerCase()) ? `${a}-${b}` : `${a} ${b}`;

  // troca de uma letra (OCR): só as trocas que o OCR costuma fazer, para palavras comuns, com um único candidato forte
  const trocaLetra = w => {
    if (w.length < 2 || /\d/.test(w)) return null;
    if (w.length < 4) { // palavra curta: só "dc" → "de"... quando o resultado é palavra muito comum
      if (w !== w.toLowerCase() || lex.todas.has(w) || freqDe(w) >= 10000) return null;
      const c = [];
      for (let i = 0; i < w.length; i++) for (const x of CONFUSAO_OCR[w[i]] || '') { const v = w.slice(0, i) + x + w.slice(i + 1); if (freqDe(v) >= 200000) c.push([v, freqDe(v)]); }
      c.sort((a, b) => b[1] - a[1]);
      return c.length && (c.length === 1 || c[0][1] >= c[1][1] * 8) ? c[0][0] : null;
    }
    if (plausivel(w)) return null;
    if (w === w.toUpperCase()) return null; // tudo maiúsculo: sigla ou nome ("UNESCO")
    if (/[áéêôâ]$/i.test(w)) return null; // "colocá(-lo)", "mantê(-lo)": verbo com pronome, está certo
    const maiusculaNoMeio = /\p{Lu}/u.test(w.slice(1));
    if (nome(w) && !maiusculaNoMeio) return null;
    const base = w.toLowerCase(), cand = [];
    for (let i = 0; i < base.length; i++) {
      // maiúscula no meio da palavra ("aconteLe") pode ser qualquer letra; nas outras posições, só as confusões típicas
      const opcoes = i > 0 && /\p{Lu}/u.test(w[i]) ? LETRAS_PT : (CONFUSAO_OCR[base[i]] || '');
      for (const c of opcoes) {
        if (c === base[i]) continue;
        const v = base.slice(0, i) + c + base.slice(i + 1), f = freqDe(v);
        if (f < 1500) continue;
        // não mexe só no acento ("ajudá" → "ajuda" seria errado)
        if (v.normalize('NFD').replace(/[\u0300-\u036f]/g, '') === base.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) continue;
        cand.push([v, f]);
      }
    }
    if (!cand.length) return null;
    cand.sort((a, b) => b[1] - a[1]);
    if (cand.length > 1 && cand[0][1] < cand[1][1] * 8) return null;
    return mantemCaixa(w, cand[0][0]);
  };

  const log = [];
  function revisaTexto(t) {
    if (!t || !/\p{L}/u.test(t)) return t;
    let s = t.replace(/\bn[º°]\s*(\d)/g, 'nº $1').replace(/\bn0(\d{1,3})\b/g, 'nº $1');
    s = s.replace(/\b(\p{Lu}{2,})(\p{Ll})(\p{Lu}+)\b/gu, (m, a, b, c) => { log.push(`${m} → ${m.toUpperCase()}`); return m.toUpperCase(); }); // "RIQuEZA" → "RIQUEZA"
    // maiúscula perdida no meio da palavra: "pólOS", "proCesso", "nOSSa" → minúsculas (só se virar palavra conhecida)
    s = s.replace(/(?<![\p{L}\d])(\p{Ll}\p{L}*\p{Lu}\p{L}*)(?![\p{L}\d])/gu, m => {
      let b = m.toLowerCase();
      if (!ehPalavra(b) && !plausivel(b)) { const c = comAcento(b); if (!c) return m; b = c; } // "eConomicos" → "econômicos"
      log.push(`${m} → ${b}`); return b;
    });
    s = s.replace(/(?<![\p{L}\d])(\p{Lu}\p{Ll}+\p{Lu}\p{L}*)(?![\p{L}\d])/gu, m => { const b = m.toLowerCase(); if (!ehPalavra(b) && !plausivel(b)) return m; const c = m[0] + b.slice(1); log.push(`${m} → ${c}`); return c; }); // "SucEsso" → "Sucesso"
    s = s.replace(/(\d)- (\d)/g, '$1-$2'); // "85-7542- 239-1"
    s = s.replace(/(\p{L}) +([,;])(?= |$)/gu, '$1$2'); // "interior , a vida" → "interior, a vida"
    // pronome colado na palavra seguinte: "imagine-seuma" → "imagine-se uma"
    s = s.replace(/(\p{L}-(?:se|me|te|lhe|nos))(um|uma|uns|umas|que|de|do|da|em|no|na|com|por|para|ao|à)(?=$|[^\p{L}])/gu, (m, a, b) => { log.push(`${a}${b} → ${a} ${b}`); return `${a} ${b}`; });
    const partes = s.split(/(\s+)/); // palavras e espaços, alternados
    for (let i = 0; i + 2 < partes.length; i += 2) {
      if (partes[i + 1] !== ' ') continue;
      const [, aL, A, aT] = separa(partes[i]), [, bL, B, bT] = separa(partes[i + 2]);
      if (!A || !B || aT || bL || /\d/.test(A + B) || A.includes('-') || B.includes('-')) continue;
      const okA = plausivel(A), okB = ehPalavra(B);
      // 1) espaço no lugar errado: "elementosc have" → "elementos chave"
      // (o "have" de "elementosc have" está na lista por causa de legendas em inglês: por isso o caso do fim impossível)
      if (!nome(B) && !okA && (!okB || (fimImpossivel(A) && freqDe(B) < 3000 && B.length >= 3))) {
        let feito = null;
        for (let k = 1; k <= 3 && k < A.length - 1 && !feito; k++) { const a = A.slice(0, -k), b = A.slice(-k) + B; if (ehPalavra(a) && ehPalavra(b) && b.length > 2) feito = juntaHifen(a, b); }
        for (let k = 1; k <= 3 && k < B.length - 1 && !feito; k++) { const a = A + B.slice(0, k), b = B.slice(k); if (ehPalavra(a) && ehPalavra(b) && a.length > 2 && b.length > 2) feito = juntaHifen(a, b); }
        if (feito) { log.push(`${A} ${B} → ${feito}`); partes[i] = aL + feito + bT; partes.splice(i + 1, 2); i -= 2; continue; }
      }
      // 2) espaço a mais: "milioná ria" → "milionária", "P ense" → "Pense"
      if (!okA && (!nome(A) || A.length === 1) && !nome(B) && ehPalavra(A + B) && (A + B).length > 3) {
        log.push(`${A} ${B} → ${A + B}`); partes[i] = aL + A + B + bT; partes.splice(i + 1, 2); i -= 2; continue;
      }
    }
    // 3) letra trocada: "felit" → "feliz"
    for (let i = 0; i < partes.length; i += 2) {
      const [, L1, W, T1] = separa(partes[i]);
      if (!W) continue;
      const curtaSuspeita = W.length <= 3 && W === W.toLowerCase() && !lex.todas.has(W) && freqDe(W) < 10000;
      if ((ehPalavra(W) && !curtaSuspeita) || W.includes('-') || T1.startsWith('-')) continue;
      const novo = trocaLetra(W); if (novo) { log.push(`${W} → ${novo}`); partes[i] = L1 + novo + T1; }
    }
    return partes.join('');
  }

  // linha ilegível? (OCR que saiu lixo: "‘Ju seja, CS>J.S pc>suas tcfl 1 1]kfl5d~cI1> mwi")
  function ilegivel(t) {
    const toks = t.split(/\s+/).filter(x => /[\p{L}\d]/u.test(x));
    if (toks.length < 3) return false;
    const lixo = (t.match(/[<>\]\[~|{}\\^]/g) || []).length;
    const bons = toks.filter(x => { const [, , w] = separa(x); return w && !/\d/.test(w) && (ehPalavra(w) || nome(w)); }).length;
    return bons / toks.length < .55 && (lixo >= 2 || bons / toks.length < .3);
  }
  const nota = t => { const toks = t.split(/\s+/).filter(x => /\p{L}/u.test(x)); if (!toks.length) return 0; return toks.filter(x => { const [, , w] = separa(x); return w && ehPalavra(w); }).length / toks.length; };

  // separa o pedaço ilegível de um texto: [[antes, false], [lixo, true], [depois, false]]
  function trechoIlegivel(t) {
    const toks = [...t.matchAll(/\S+/g)];
    // símbolos soltos, ou letra e número grudados ("kfl5d", "cI1") — telefone, "Fax:", "nº 5", "10h", "3ª" não contam
    const lixo = s => /[<>\]\[~|{}\\^]/.test(s) || (/\d\p{L}|\p{L}\d/u.test(s) && !/^\d+(º|ª|°|h|m|cm|km|kg|s|mm|ml)\W*$/u.test(s));
    const ruim = s => { const [, , w] = separa(s); return lixo(s) || !w || (!plausivel(w) && !nome(w)) || /^\d+$/.test(w); };
    let a = toks.findIndex(m => lixo(m[0])), b = toks.findLastIndex(m => lixo(m[0]));
    if (a < 0) return [[t, false]];
    while (a > 0 && ruim(toks[a - 1][0])) a--;
    while (b < toks.length - 1 && ruim(toks[b + 1][0])) b++;
    const ini = toks[a].index, fim = toks[b].index + toks[b][0].length;
    return [[t.slice(0, ini), false], [t.slice(ini, fim), true], [t.slice(fim), false]].filter(x => x[0]);
  }

  return { revisaTexto, ilegivel, nota, trechoIlegivel, ehPalavra, plausivel, log };
}

// PDF escaneado (só fotos das páginas): lê cada página com o Tesseract e devolve no mesmo formato
// que lePaginaPDF (palavras com posição e tamanho), para o resto da montagem do livro funcionar igual
async function ocrPaginas(doc, N, lang, prog) {
  await script(REVISOR.tesseract);
  const nW = Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
  prog('Preparando a leitura das páginas…', 'baixa o leitor de texto uma vez (~12 MB)', .02);
  const ws = await Promise.all(Array.from({ length: nW }, () => Tesseract.createWorker(lang === 'en' ? 'eng' : 'por', 1, { logger: () => { } })));
  const pags = new Array(N), t0 = Date.now(); let prox = 1, feitas = 0;
  const roda = async w => {
    while (prox <= N) {
      const i = prox++;
      try { pags[i - 1] = await ocrPagina(doc, i, w); } catch (e) { console.warn('OCR página', i, e); pags[i - 1] = { w: 600, h: 800, itens: [], imgs: [], chars: 0 }; }
      feitas++;
      const falta = (Date.now() - t0) / feitas * (N - feitas) / 60000;
      prog('Lendo as páginas escaneadas…', `página ${feitas} de ${N}${feitas >= 3 && N - feitas > 0 ? ` · falta uns ${fmtMin(falta)}` : ''}`, .03 + feitas / N * .69);
    }
  };
  try { await Promise.all(ws.map(roda)); } finally { ws.forEach(w => w.terminate().catch?.(() => { })); }
  // o tamanho da letra medido varia um pouco de linha para linha: o que for perto do tamanho mais comum vira ele
  const tams = pags.flatMap(p => p.itens.map(i => i.size)).sort((a, b) => a - b), med = tams[Math.floor(tams.length / 2)] || 10;
  for (const p of pags) for (const it of p.itens) if (Math.abs(it.size - med) < med * .2) it.size = med;
  return pags;
}
async function ocrPagina(doc, i, w) {
  const pg = await doc.getPage(i), vp1 = pg.getViewport({ scale: 1 });
  const esc = Math.min(3.5, 2200 / Math.max(vp1.width, vp1.height)), vp = pg.getViewport({ scale: esc });
  const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await pg.render({ canvasContext: g, viewport: vp }).promise; pg.cleanup();
  const { data: d } = await w.recognize(c, {}, { blocks: true, text: true });
  c.width = c.height = 0;
  const linhas = d.lines?.length ? d.lines : (d.blocks || []).flatMap(b => (b.paragraphs || []).flatMap(p => p.lines || []));
  const itens = []; let k = 0;
  for (const l of linhas) {
    const pal = (l.words || []).filter(p => p.text?.trim());
    if (!pal.length || (l.confidence < 35 && pal.length < 3)) continue;
    const bl = l.baseline, y = (bl && isFinite(bl.y0) ? (bl.y0 + bl.y1) / 2 : l.bbox.y1) / esc;
    const alt = l.rowAttributes?.row_height || (l.bbox.y1 - l.bbox.y0) / 1.2;
    const size = Math.max(4, alt / esc * .82);
    pal.forEach((p, j) => itens.push({ k: k++, x: p.bbox.x0 / esc, y, x2: p.bbox.x1 / esc, size, str: p.text + (j < pal.length - 1 ? ' ' : ''), b: false, i: false, eol: j === pal.length - 1 }));
  }
  return { w: vp1.width, h: vp1.height, itens, imgs: [], chars: itens.reduce((s, x) => s + x.str.trim().length, 0), ocr: true };
}

// lê de novo uma faixa da página (linha ilegível) com o Tesseract
let _tess = null;
async function ocrFaixas(doc, faixas, lang, prog) {
  if (!faixas.length) return [];
  try {
    await script(REVISOR.tesseract);
    _tess ||= Tesseract.createWorker(lang === 'en' ? 'eng' : 'por', 1, { logger: () => { } });
    const w = await _tess;
    await w.setParameters({ tessedit_pageseg_mode: '7', preserve_interword_spaces: '1' }); // uma linha por vez
    const out = [];
    for (let i = 0; i < faixas.length; i++) {
      const f = faixas[i]; prog?.(i, faixas.length);
      const pg = await doc.getPage(f.pagina), vp = pg.getViewport({ scale: 3.2 });
      const c = document.createElement('canvas'); c.width = Math.ceil((f.x2 - f.x) * 3.2); c.height = Math.ceil((f.y2 - f.y) * 3.2);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.translate(-f.x * 3.2, -f.y * 3.2);
      await pg.render({ canvasContext: g, viewport: vp }).promise; pg.cleanup();
      const r = await w.recognize(c);
      out.push((r.data.text || '').replace(/\s+/g, ' ').trim());
    }
    return out;
  } catch (e) { console.warn('OCR', e); return faixas.map(() => null); }
}
