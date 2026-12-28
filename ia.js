'use strict';
/* =========================================================
   Cabeceira · perguntar ao livro
   Acha, só na parte já lida, os trechos que respondem. Não baixa nada e não inventa: mostra o próprio
   texto. (Uma IA escrevendo a resposta foi testada: a leve errava e a boa travava o computador.)
   ========================================================= */
const PARADAS = new Set('a o as os um uma uns umas de da do das dos em no na nos nas por para pra com sem que quem qual quais quando onde como porque e ou se eu ele ela elles ellas eles elas isso isto este esta esse essa aquele aquela foi era ser estar esta sao tem ter teve ja nao sim mais muito sobre livro historia personagem capitulo ate aqui agora fala fale conta conte explica explique me meu minha seu sua aconteceu acontece pagina autor significa quer dizer'.split(' '));
const palavrasDe = t => (semAcento(t).match(/[a-z\d]{2,}/g) || []);
/* o que já foi lido, em pedaços de uns 700 caracteres que não cortam parágrafo ao meio */
// quem volta para espiar um trecho antigo não "desaprende" o resto: vale o ponto mais longe desta leitura
function ateOnde() { const a = { id: L.id, cap: L.cap, off: offFimPag() }, b = Pergunta.ate; if (!b || b.id !== a.id || a.cap > b.cap || (a.cap === b.cap && a.off > b.off)) Pergunta.ate = a; return Pergunta.ate; }
function pedacosLidos({ cap, off } = ateOnde()) {
  const out = [];
  for (let c = 0; c <= cap; c++) {
    const t = c === cap ? textoCap(c).slice(0, off) : textoCap(c); let a = 0;
    while (a < t.length) { let b = Math.min(t.length, a + 700); if (b < t.length) { const f = t.slice(a, b).search(/[.!?…»”"][^.!?…]*$/); if (f > 300) b = a + f + 1; } const s = t.slice(a, b).trim(); if (/\p{L}{3}/u.test(s)) out.push({ c, a, t: s }); a = b; }
  }
  return out;
}
// fim da página aberta: a última letra que a pessoa está vendo
function offFimPag() { const t = textoCap(L.cap); let a = offInicioPag(), b = t.length; while (a < b) { const m = (a + b + 1) >> 1; if (colDoOff(m - 1) < L.pag + L.n) a = m; else b = m - 1; } return a; }
/* trechos que ajudam a responder: os que mais falam das palavras da pergunta, com a primeira aparição e a mais recente */
function trechosPara(pergunta, P, limite = 4200) {
  const q = [...new Set(palavrasDe(pergunta).filter(w => !PARADAS.has(w) && w.length > 2))]; if (!q.length || !P.length) return [];
  const T = P.map(p => ` ${palavrasDe(p.t).join(' ')} `), conta = (t, w) => t.split(' ' + w).length - 1, df = q.map(w => T.filter(t => t.includes(' ' + w)).length);
  if (!df.some(Boolean)) return [];
  // nome composto ("José Dias") conta junto: "José" sozinho pode ser outra pessoa
  const junto = q.length > 1 ? ' ' + palavrasDe(pergunta).filter(w => !PARADAS.has(w) && w.length > 2).join(' ') : '', nome = junto && T.some(t => t.includes(junto)) ? junto : q.length === 1 ? ' ' + q[0] : '';
  const nota = T.map((t, i) => q.reduce((s, w, k) => { const n = conta(t, w); return s + (n ? Math.log(1 + P.length / df[k]) * (n * 2.2 / (n + 1.2)) : 0); }, 0) + (/\b(era|chamava-se|filh[oa]|irma[ao]?|mulher|marido|amig[oa]|aggregado|agregado|padre|doutor)\b/.test(t) ? .4 : 0) + (nome && t.includes(nome) ? 3 : 0));
  // "quem é": vale a primeira aparição e, mais ainda, onde o autor descreve a pessoa
  if (nome && /\bquem\b/.test(semAcento(pergunta))) {
    const quem = /\b(era (o|a|um|uma|noss[oa]|meu|minha)|chamava se|aggregad[oa]|agregad[oa]|filh[oa] d\w+|irma[ao]? d\w+|mulher d\w+|marido|viuv[oa]|padre|doutor|medico|homoeopatha|advogado|professor|annos|anos|magr[oa]|alt[oa]|olhos|vestia|usava|costumava|gostava|amava)\b/g; let k = 0;
    T.forEach((t, i) => { if (t.includes(nome)) nota[i] += (k++ ? 0 : 6) + 2 * Math.min(4, new Set(t.match(quem) || []).size); });
  }
  const com = nota.map((n, i) => [n, i]).filter(x => x[0] > .5), max = Math.max(...com.map(x => x[0])), bons = com.filter(x => x[0] >= max * .45), esc = new Set(bons.length ? [bons[0][1], bons.at(-1)[1]] : []);
  let tam = [...esc].reduce((s, i) => s + P[i].t.length, 0);
  for (const [, i] of com.sort((a, b) => b[0] - a[0])) { if (esc.has(i)) continue; if (tam + P[i].t.length > limite) break; esc.add(i); tam += P[i].t.length; }
  return [...esc].sort((a, b) => a - b).map(i => P[i]);
}
const Pergunta = { ate: null };

/* ---------------- painel ---------------- */
const fonteHTML = p => { const l = L.cont.caps[p.c].t || `Parte ${p.c + 1}`; return `<button class="achado" data-c="${p.c}" data-o="${p.a}" data-n="${p.t.length}"><small>${esc(l)}</small>${p.html}</button>`; };
/* de cada trecho, só a parte em volta da palavra procurada, com ela marcada */
function recorta(p, pergunta) {
  const q = palavrasDe(pergunta).filter(w => !PARADAS.has(w) && w.length > 2), re = /[\p{L}\d]+/gu; let m, melhor = null; while ((m = re.exec(p.t))) if (q.some(w => semAcento(m[0]).startsWith(w))) { melhor = m; break; }
  const i = melhor?.index || 0, a = Math.max(0, i - 90), b = Math.min(p.t.length, i + 190), ini = a ? p.t.indexOf(' ', a) + 1 : 0, fim = b < p.t.length ? p.t.lastIndexOf(' ', b) : b;
  const html = (ini ? '…' : '') + p.t.slice(ini, fim).replace(re, x => q.some(w => semAcento(x).startsWith(w)) ? `\u0001${x}\u0002` : x) + (fim < p.t.length ? '…' : ''); return { ...p, html: esc(html).replaceAll('\u0001', '<em>').replaceAll('\u0002', '</em>') };
}
async function montaPerguntar(c) {
  const pct = Math.round((L.est.pct || 0) * 100), nomes = nomesLidos();
  c.innerHTML = `<div class="res">Só uso o que você já leu (${pct}%). Nada de spoiler.</div><form class="ia-form"><input type="text" placeholder="Quem é…? O que aconteceu com…?" aria-label="Sua pergunta" maxlength="200" autocomplete="off"><button class="btn pri">Perguntar</button></form>
    <div class="ia-ideias">${nomes.map(n => `<button class="btn" data-q="Quem é ${esc(n)}?">Quem é ${esc(n)}?</button>`).join('')}<button class="btn" data-resumo>Onde eu parei?</button></div><div id="iaResp" aria-live="polite"></div>`;
  const campo = c.querySelector('input'); if (matchMedia('(pointer: fine)').matches) campo.focus();
  c.querySelector('form').onsubmit = e => { e.preventDefault(); const q = campo.value.trim(); if (q) respondeTrechos(q); };
  c.onclick = async e => {
    const q = e.target.closest('[data-q]')?.dataset.q; if (q) { campo.value = q; return respondeTrechos(q); }
    if (e.target.closest('[data-resumo]')) return respondeTrechos(null);
    const b = e.target.closest('.achado'); if (!b) return; const cap = +b.dataset.c, off = +b.dataset.o, n = +b.dataset.n; L.hist.push({ cap: L.cap, off: offInicioPag() });
    await vaiPara(cap, off); try { CSS.highlights.set('busca', new Highlight(rangeDe(off, off + n))); setTimeout(() => CSS.highlights.delete('busca'), 6000); } catch { } if (pertoDoFim()) fechaPaineis();
  };
}
// nomes que mais aparecem até aqui, para sugerir perguntas
function nomesLidos() {
  const P = pedacosLidos(), n = new Map(), meio = /(?<=[\p{Ll},;] )(\p{Lu}\p{Ll}{2,}(?: (?:d[aeo]s? )?\p{Lu}\p{Ll}{2,})?)/gu;
  for (const p of P) for (const m of p.t.matchAll(meio)) if (!/^(Senhor|Senhora|Deus|Capitulo|Capítulo|Rua|Rio|Sr|Dona|Santo|Santa|São|Nossa|Vossa|Portugal|Brasil|Brazil|Lisboa|Paris|Europa)\b/.test(m[1])) n.set(m[1], (n.get(m[1]) || 0) + 1);
  // "Dias" e "José Dias" são a mesma pessoa: fica o nome mais completo
  const L_ = [...n].filter(x => x[1] >= 3).sort((a, b) => b[1] - a[1]); return L_.filter(([a]) => !L_.some(([b]) => b !== a && b.split(' ').includes(a))).slice(0, 3).map(x => x[0]);
}
function respondeTrechos(q) {
  const el = $('#iaResp'), P = pedacosLidos(), caixa = t => { el.innerHTML = `<div class="ia-caixa"><p>${t}</p></div>`; };
  if (!q) { // onde parei: as últimas linhas, inteiras
    const u = P.slice(-2); if (P.length < 3) return caixa('Você ainda está no comecinho: leia algumas páginas e eu te lembro onde parou.');
    el.innerHTML = '<h4>As últimas linhas que você leu</h4>' + u.map(p => fonteHTML({ ...p, html: esc(p.t) })).join(''); return;
  }
  const tr = trechosPara(q, P); if (!tr.length) return caixa('Isso ainda não apareceu na parte que você leu.');
  el.innerHTML = tr.map((p, i) => (i === 0 ? '<h4>No começo</h4>' : i === 1 && tr.length > 2 ? '<h4>Pelo caminho</h4>' : i === tr.length - 1 ? '<h4>Mais recente</h4>' : '') + fonteHTML(recorta(p, q))).join('');
}
PAINEIS.ia = { t: 'Perguntar ao livro', monta: montaPerguntar };
