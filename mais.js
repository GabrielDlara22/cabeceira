'use strict';
/* =========================================================
   Cabeceira · mais: estantes, backup, vocabulário e palavras
   difíceis, audiolivro em MP3
   ========================================================= */

/* ---------------- estantes ---------------- */
// "Lendo" e "Lidos" se montam sozinhas; "Quero ler", "Favoritos" e as que a pessoa criar ficam em livro.estantes
const EST_FIXAS = ['Quero ler', 'Favoritos'];
const estantesDoUsuario = () => [...new Set([...EST_FIXAS, ...(conf.estantes || [])])];
const lido = e => (e?.pct || 0) >= .99 || !!e?.fim;
function noFiltro(l, e, f = conf.estanteSel || 'todos') {
  if (f === 'todos') return true;
  if (f === 'lendo') return !!e?.ultimo && !lido(e);
  if (f === 'lidos') return lido(e);
  return (l.estantes || []).includes(f);
}
function filtraEstantes(livros, E) {
  const f = conf.estanteSel || 'todos';
  const chips = [['todos', 'Todos'], ['lendo', 'Lendo'], ['lidos', 'Lidos'], ...estantesDoUsuario().map(n => [n, n])];
  const cont = k => livros.filter(l => noFiltro(l, E[l.id], k)).length;
  const el = $('#estantesFiltro');
  if (el) el.innerHTML = chips.map(([k, n]) => { const c = cont(k); return c || k === f || k === 'todos' || EST_FIXAS.includes(k) ? `<button data-estf="${esc(k)}" class="${k === f ? 'on' : ''}">${esc(n)}<small>${c}</small></button>` : ''; }).join('') + `<button data-estnova title="Criar uma estante">+ Nova estante</button>`;
  const vis = livros.filter(l => noFiltro(l, E[l.id], f));
  if (!vis.length && f !== 'todos') setTimeout(() => { const p = $('#prateleira'); if (p && !p.children.length) p.innerHTML = `<p class="est-vazia">Nenhum livro em "${esc(chips.find(c => c[0] === f)?.[1] || f)}" ainda. Toque nos ⋯ de um livro para colocar ele aqui.</p>`; });
  return vis;
}
function chipsEstante(l) {
  return `<div class="rot-est">Estantes</div><div class="est-chips">${estantesDoUsuario().map(n => `<button type="button" data-estl="${esc(n)}" data-id="${l.id}" class="${(l.estantes || []).includes(n) ? 'on' : ''}">${n === 'Favoritos' ? '♥ ' : ''}${esc(n)}</button>`).join('')}</div>`;
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-estl]');
  if (b) {
    e.preventDefault(); e.stopPropagation();
    const l = await DB.get('livros', b.dataset.id); if (!l) return;
    const n = b.dataset.estl, s = new Set(l.estantes || []); s.has(n) ? s.delete(n) : s.add(n);
    l.estantes = [...s]; await DB.put('livros', l); b.classList.toggle('on', s.has(n)); mostraEstante();
    return;
  }
  const f = e.target.closest('[data-estf]');
  if (f) { conf.estanteSel = f.dataset.estf; salvaConf(); mostraEstante(); return; }
  if (e.target.closest('[data-estnova]')) {
    const nome = await dialogo({ titulo: 'Nova estante', texto: 'Dê um nome, como "Para as férias", "Faculdade" ou "Emprestar".', campo: { ph: 'Nome da estante' }, botoes: [{ t: 'Cancelar', v: false }, { t: 'Criar', v: true, pri: true }] });
    const n = typeof nome === 'string' ? nome.trim().slice(0, 40) : '';
    if (!n) return;
    if (['todos', 'lendo', 'lidos'].includes(n.toLowerCase()) || estantesDoUsuario().includes(n)) { toast('Já existe uma estante com esse nome'); return; }
    conf.estantes = [...(conf.estantes || []), n]; conf.estanteSel = n; salvaConf(); mostraEstante();
    toast(`Estante "${n}" criada. Use os ⋯ de um livro para colocar ele lá`, 4500);
  }
}, true);
// apagar uma estante criada: segurar/clicar com o botão direito no nome
document.addEventListener('contextmenu', async e => {
  const f = e.target.closest('[data-estf]'); if (!f || !(conf.estantes || []).includes(f.dataset.estf)) return;
  e.preventDefault(); const n = f.dataset.estf;
  if (!await dialogo({ titulo: `Apagar a estante "${n}"?`, texto: 'Os livros continuam na sua estante principal. Só a etiqueta some.', botoes: [{ t: 'Cancelar', v: false }, { t: 'Apagar', v: true, perigo: true }] })) return;
  conf.estantes = conf.estantes.filter(x => x !== n); if (conf.estanteSel === n) conf.estanteSel = 'todos'; salvaConf();
  for (const l of await DB.todos('livros')) if ((l.estantes || []).includes(n)) { l.estantes = l.estantes.filter(x => x !== n); await DB.put('livros', l); }
  mostraEstante();
});

/* ---------------- backup: levar tudo para outro aparelho ---------------- */
async function zipLib() { await script(LIB.fflate); return fflate; }
const bytesDe = async b => new Uint8Array(await b.arrayBuffer());
const VOCAB_K = 'cabeceira.vocab';
const vocab = () => { try { return JSON.parse(localStorage.getItem(VOCAB_K) || '[]'); } catch { return []; } };
const salvaVocab = v => localStorage.setItem(VOCAB_K, JSON.stringify(v));

async function janelaBackup() {
  const livros = await DB.todos('livros');
  const v = await dialogo({ titulo: 'Backup e outro aparelho', html: `<p>Guarde num arquivo os seus livros, destaques, notas, marcadores, onde parou em cada livro, as estatísticas e o vocabulário. Depois é só abrir esse arquivo no celular ou no computador para continuar de onde parou.</p>
    <label class="chk"><input type="checkbox" id="bkLivros" checked> Levar também os livros (${plural(livros.length, 'livro')}; o arquivo fica maior)</label>
    <p class="res">Sem conta e sem servidor: o arquivo fica com você. Dá para mandar pelo WhatsApp, e-mail, pendrive ou salvar no Google Drive.</p>`,
    botoes: [{ t: 'Restaurar um backup', v: 'restaura' }, ...(navigator.share ? [{ t: 'Enviar…', v: 'envia' }] : []), { t: 'Salvar backup', v: 'salva', pri: true }] });
  if (v === 'salva' || v === 'envia') {
    const comLivros = $('#bkLivros') ? $('#bkLivros').checked : true;
    const blob = await fazBackup(comLivros); if (!blob) return;
    const nome = `cabeceira-backup-${hoje()}.cabeceira`;
    if (v === 'envia' && podeCompartilhar(new Blob([], { type: 'application/zip' }))) await compartilhaArquivo(new File([blob], nome, { type: 'application/zip' }), nome, 'Backup da Cabeceira');
    else { await salvaArquivo(blob, nome); toast(window.Capacitor?.isNativePlatform?.() ? 'Backup salvo em Downloads/Cabeceira' : 'Backup salvo', 4000); }
  }
  if (v === 'restaura') {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.cabeceira,.zip,application/zip,application/octet-stream';
    i.onchange = () => i.files[0] && restauraBackup(i.files[0]); i.click();
  }
}

async function fazBackup(comLivros) {
  try {
    prep('Montando o backup…', '', .02);
    const Z = await zipLib(), arqs = {};
    const [livros, estados, dias] = await Promise.all([DB.todos('livros'), DB.todos('estado'), DB.todos('dias')]);
    const meta = [];
    for (let k = 0; k < livros.length; k++) {
      const l = livros[k]; prep('Montando o backup…', l.titulo, .05 + k / livros.length * .8);
      const { capa, ...m } = l; m.temCapa = !!capa; meta.push(m);
      if (capa) arqs[`capas/${l.id}`] = [await bytesDe(capa), { level: 0 }];
      if (comLivros) {
        const a = await DB.get('arquivos', l.id), c = await DB.get('conteudo', l.id);
        if (a?.blob) arqs[`livros/${l.id}`] = [await bytesDe(a.blob), { level: 0 }];
        if (c) {
          const imgs = Object.keys(c.imgs || {});
          for (const ik of imgs) if (c.imgs[ik]) arqs[`imgs/${l.id}/${ik}`] = [await bytesDe(c.imgs[ik]), { level: 0 }];
          arqs[`conteudo/${l.id}.json`] = Z.strToU8(JSON.stringify({ caps: c.caps, toc: c.toc, imgs, tipos: Object.fromEntries(imgs.map(ik => [ik, c.imgs[ik]?.type || ''])) }));
        }
      }
    }
    const extra = {};
    for (let k = 0; k < localStorage.length; k++) { const key = localStorage.key(k); if (/^cabeceira\.(conf|vocab|somVol|dicaVoz)$/.test(key)) extra[key] = localStorage.getItem(key); }
    arqs['backup.json'] = Z.strToU8(JSON.stringify({ app: 'cabeceira', versao: 1, quando: Date.now(), livros: meta, estados, dias, local: extra, comLivros }));
    prep('Compactando…', '', .9);
    const z = await new Promise((ok, erro) => Z.zip(arqs, { level: 6 }, (e, d) => e ? erro(e) : ok(d)));
    prep(false);
    return new Blob([z], { type: 'application/zip' });
  } catch (e) { console.error(e); prep(false); await dialogo({ titulo: 'Não consegui fazer o backup', texto: String(e.message || e) }); return null; }
}

// junta o que veio do backup com o que já tem aqui, sem apagar nada: fica a leitura mais recente de cada livro
function juntaEstado(a, b) {
  if (!a) return b; if (!b) return a;
  const novo = (b.ultimo || 0) > (a.ultimo || 0) ? b : a, velho = novo === a ? b : a;
  const porId = new Map(); for (const d of [...(velho.destaques || []), ...(novo.destaques || [])]) porId.set(d.id, d);
  const fav = new Map(); for (const f of [...(velho.favoritos || []), ...(novo.favoritos || [])]) fav.set(`${f.orig ? 'o' + f.p : f.cap + ':' + f.off}`, f);
  return { ...velho, ...novo, segundos: Math.max(a.segundos || 0, b.segundos || 0), destaques: [...porId.values()], favoritos: [...fav.values()], fim: a.fim && b.fim ? Math.min(a.fim, b.fim) : a.fim || b.fim };
}

async function restauraBackup(file) {
  try {
    prep('Abrindo o backup…', file.name, .02);
    const Z = await zipLib();
    const bruto = new Uint8Array(await file.arrayBuffer());
    const tudo = await new Promise((ok, erro) => Z.unzip(bruto, (e, d) => e ? erro(e) : ok(d)));
    const bj = tudo['backup.json']; if (!bj) throw new Error('esse arquivo não é um backup da Cabeceira');
    const B = JSON.parse(Z.strFromU8(bj)); if (B.app !== 'cabeceira') throw new Error('esse arquivo não é um backup da Cabeceira');
    const resumo = `${plural(B.livros.length, 'livro')}, feito em ${new Date(B.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`;
    prep(false);
    if (!await dialogo({ titulo: 'Restaurar este backup?', texto: `${resumo}. Nada do que já está aqui é apagado: os destaques e notas são somados, e em cada livro fica a leitura mais recente.`, botoes: [{ t: 'Cancelar', v: false }, { t: 'Restaurar', v: true, pri: true }] })) return;
    const locais = new Map((await DB.todos('livros')).map(l => [l.id, l])), faltando = [];
    let novos = 0, juntos = 0;
    for (let k = 0; k < B.livros.length; k++) {
      const m = B.livros[k]; prep('Restaurando…', m.titulo, .05 + k / B.livros.length * .85);
      const est = B.estados.find(e => e.id === m.id);
      if (locais.has(m.id)) {
        const l = locais.get(m.id); l.estantes = [...new Set([...(l.estantes || []), ...(m.estantes || [])])]; await DB.put('livros', l);
        await DB.put('estado', juntaEstado(await DB.get('estado', m.id), est)); juntos++; continue;
      }
      const arq = tudo[`livros/${m.id}`], cj = tudo[`conteudo/${m.id}.json`];
      if (!arq || !cj) { faltando.push(m); continue; }
      const c = JSON.parse(Z.strFromU8(cj)), imgs = {};
      for (const ik of c.imgs) { const d = tudo[`imgs/${m.id}/${ik}`]; if (d) imgs[ik] = new Blob([d], { type: c.tipos?.[ik] || '' }); }
      const tipoArq = { pdf: 'application/pdf', epub: 'application/epub+zip', txt: 'text/plain', cbz: 'application/vnd.comicbook+zip' }[m.tipo] || '';
      const { temCapa, ...livro } = m; if (temCapa && tudo[`capas/${m.id}`]) livro.capa = new Blob([tudo[`capas/${m.id}`]], { type: 'image/jpeg' });
      await DB.put('arquivos', { id: m.id, blob: new File([arq], m.nome || m.titulo, { type: tipoArq }) });
      await DB.put('conteudo', { id: m.id, caps: c.caps, toc: c.toc, imgs });
      await DB.put('livros', livro);
      await DB.put('estado', est || { id: m.id, cap: 0, off: 0, pct: 0, ultimo: 0, destaques: [], favoritos: [], segundos: 0, modo: m.temTexto ? 'livro' : 'orig', pagOrig: 0 });
      novos++;
    }
    // dias lidos (estatísticas): fica o maior tempo de cada dia
    for (const d of B.dias || []) { const a = await DB.get('dias', d.dia); if (!a || (d.seg || 0) > (a.seg || 0)) await DB.put('dias', d); }
    // preferências e vocabulário
    if (B.local?.['cabeceira.conf']) { try { Object.assign(conf, JSON.parse(B.local['cabeceira.conf'])); salvaConf(); aplicaTema(); } catch { } }
    if (B.local?.['cabeceira.vocab']) { try { const m = new Map(vocab().map(v => [v.p, v])); for (const v of JSON.parse(B.local['cabeceira.vocab'])) if (!m.has(v.p) || (v.quando || 0) > (m.get(v.p).quando || 0)) m.set(v.p, v); salvaVocab([...m.values()]); } catch { } }
    // livros que vieram só com o progresso: os da biblioteca grátis são baixados de novo
    const doAcervo = faltando.filter(m => m.acervo);
    for (let k = 0; k < doAcervo.length; k++) {
      const m = doAcervo[k]; prep('Baixando da biblioteca grátis…', m.titulo, .9 + k / doAcervo.length * .08);
      try {
        const r = await fetch(ACV_BASE() + m.acervo); if (!r.ok) throw 0;
        await importa([new File([await r.blob()], m.titulo + '.epub', { type: 'application/epub+zip' })], { abrir: false, meta: { titulo: m.titulo, autor: m.autor, acervo: m.acervo } });
        const est = B.estados.find(e => e.id === m.id), l = await DB.get('livros', m.id);
        if (l) { l.estantes = m.estantes || []; await DB.put('livros', l); if (est) await DB.put('estado', juntaEstado(await DB.get('estado', m.id), est)); novos++; faltando.splice(faltando.indexOf(m), 1); }
      } catch { }
    }
    prep(false); await mostraEstante();
    await dialogo({ titulo: 'Backup restaurado', html: `<p>${novos ? `<b>${plural(novos, 'livro novo', 'livros novos')}</b> na estante. ` : ''}${juntos ? `${plural(juntos, 'livro atualizado', 'livros atualizados')} com o progresso e os destaques do backup.` : ''}</p>${faltando.length ? `<p class="res">${plural(faltando.length, 'livro veio', 'livros vieram')} sem o arquivo (o backup foi feito sem os livros): ${faltando.slice(0, 6).map(m => '<i>' + esc(m.titulo) + '</i>').join(', ')}${faltando.length > 6 ? '…' : ''}. Abra o mesmo arquivo do livro aqui e o progresso aparece sozinho.</p>` : ''}` });
    // guardado para quando a pessoa abrir o mesmo arquivo depois
    if (faltando.length) { const p = JSON.parse(localStorage.getItem('cabeceira.pendentes') || '{}'); for (const m of faltando) { const est = B.estados.find(e => e.id === m.id); if (est) p[m.id] = { est, estantes: m.estantes || [] }; } localStorage.setItem('cabeceira.pendentes', JSON.stringify(p)); }
  } catch (e) { console.error(e); prep(false); await dialogo({ titulo: 'Não consegui restaurar', texto: String(e.message || e) }); }
}
// quando chega um livro cujo progresso veio num backup sem arquivo, aplica o progresso
async function aplicaPendente(id) {
  const p = JSON.parse(localStorage.getItem('cabeceira.pendentes') || '{}'); if (!p[id]) return;
  const l = await DB.get('livros', id); if (!l) return;
  l.estantes = [...new Set([...(l.estantes || []), ...p[id].estantes])]; await DB.put('livros', l);
  await DB.put('estado', juntaEstado(await DB.get('estado', id), p[id].est));
  delete p[id]; localStorage.setItem('cabeceira.pendentes', JSON.stringify(p)); toast('Progresso do backup aplicado neste livro', 3500);
}

/* ---------------- vocabulário e palavras difíceis ---------------- */
// toda palavra consultada no dicionário fica guardada com a frase do livro, para revisar depois (repetição espaçada)
let _dicOff = null;
window.dicOff = o => { _dicOff = o; };
function fraseEm(off) {
  if (off == null || !L.aberto) return '';
  const t = textoCap(L.cap); let a = off, b = off;
  while (a > 0 && !/[.!?…]/.test(t[a - 1]) && off - a < 200) a--;
  while (b < t.length && !/[.!?…]/.test(t[b]) && b - off < 200) b++;
  let s = t.slice(a, Math.min(t.length, b + 1)).replace(/\s+/g, ' ').trim();
  if (off - a >= 200) s = '…' + s.replace(/^\S*\s/, ''); if (b - off >= 200) s = s.replace(/\s\S*$/, '') + '…';
  return s;
}
function guardaPalavra(p, r) {
  if (!p || p.split(/\s+/).length > 2 || !r?.length) return;
  const def = (r[0].defs[0]?.t || '').replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim().slice(0, 300);
  const v = vocab(), k = p.toLowerCase(), ja = v.find(x => x.p === k);
  const frase = fraseEm(_dicOff); _dicOff = null;
  if (ja) { ja.vezes = (ja.vezes || 1) + 1; if (frase && !ja.frase) ja.frase = frase; }
  else v.unshift({ p: k, def, classe: r[0].classe, frase, livro: L.livro?.titulo || '', quando: Date.now(), nivel: 0, prox: Date.now() + 864e5, vezes: 1 });
  salvaVocab(v.slice(0, 3000));
}
const PRAZOS = [1, 3, 7, 16, 35, 90]; // dias até rever de novo
const paraRever = () => vocab().filter(x => (x.prox || 0) <= Date.now());

async function janelaVocab() {
  const v = vocab(), due = paraRever();
  if (!v.length) { await dialogo({ titulo: 'Meu vocabulário', html: `<p>Ainda vazio. Quando você consultar uma palavra no dicionário durante a leitura, ela aparece aqui junto com a frase do livro, para você revisar depois.</p><p class="res">Dica: ligue <b>Palavras difíceis</b> no menu ⋯ do leitor. As palavras pouco comuns ganham um sublinhado pontilhado, e um toque nelas mostra o significado.</p>` }); return; }
  const lista = v.slice(0, 400).map(x => `<div class="vc-item"><div><b>${esc(x.p)}</b> <small>${esc(x.classe || '')}</small><p>${esc(x.def)}</p>${x.frase ? `<q>${esc(x.frase)}</q>` : ''}<small>${esc(x.livro)} · ${'●'.repeat(Math.min(x.nivel || 0, 6))}${'○'.repeat(Math.max(0, 6 - (x.nivel || 0)))}</small></div><button class="vz-apaga" data-vapaga="${esc(x.p)}" title="Tirar do vocabulário" aria-label="Tirar ${esc(x.p)} do vocabulário">✕</button></div>`).join('');
  const r = await dialogo({ titulo: `Meu vocabulário · ${v.length}`, html: `<div class="vc-lista">${lista}</div>`, botoes: [{ t: 'Baixar (Anki/planilha)', v: 'csv' }, { t: 'Fechar', v: false }, ...(due.length ? [{ t: `Revisar ${due.length}`, v: 'rever', pri: true }] : [])] });
  if (r === 'rever') revisa();
  if (r === 'csv') { const linhas = v.map(x => [x.p, x.def, x.frase, x.livro].map(c => `"${String(c || '').replace(/"/g, '""')}"`).join(';')); await salvaArquivo(new Blob(['\ufeffpalavra;significado;frase;livro\n' + linhas.join('\n')], { type: 'text/csv' }), 'vocabulario-cabeceira.csv'); }
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-vapaga]'); if (!a) return;
  e.stopPropagation(); salvaVocab(vocab().filter(x => x.p !== a.dataset.vapaga)); a.closest('.vc-item').remove();
}, true);
async function revisa() {
  const fila = paraRever().sort(() => Math.random() - .5).slice(0, 20); let certos = 0;
  for (let k = 0; k < fila.length; k++) {
    const x = fila[k], frase = x.frase ? esc(x.frase).replace(new RegExp(`(${x.p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'i'), '<mark>$1</mark>') : '';
    const ver = await dialogo({ titulo: `Revisão ${k + 1} de ${fila.length}`, html: `<div class="cartao"><b>${esc(x.p)}</b>${frase ? `<q>${frase}</q>` : ''}<small>Você lembra o que significa?</small></div>`, botoes: [{ t: 'Parar', v: 'parar' }, { t: 'Mostrar o significado', v: true, pri: true }] });
    if (ver !== true) break;
    const r = await dialogo({ titulo: x.p, html: `<div class="cartao"><p>${esc(x.def)}</p>${frase ? `<q>${frase}</q>` : ''}</div>`, botoes: [{ t: 'Não lembrava', v: 0 }, { t: 'Lembrei', v: 1, pri: true }] });
    const v = vocab(), it = v.find(z => z.p === x.p); if (!it) continue;
    if (r === 1) { certos++; it.nivel = Math.min(PRAZOS.length, (it.nivel || 0) + 1); it.prox = Date.now() + PRAZOS[it.nivel - 1] * 864e5; }
    else if (r === 0) { it.nivel = 0; it.prox = Date.now() + 6e5; }
    salvaVocab(v);
  }
  if (fila.length) toast(`Revisão feita: ${certos} de ${fila.length} lembradas 💪`, 3500);
}

// palavras difíceis: as pouco usadas no português ganham um sublinhado pontilhado; um toque mostra o significado
let _difs = [];
async function marcaDificeis() {
  try { CSS.highlights.delete('dificil'); } catch { }
  _difs = [];
  if (!conf.dificeis || !L.aberto || L.modo !== 'livro' || (L.livro.lang || 'pt').slice(0, 2) !== 'pt' || !window.Highlight) return;
  const lex = await lexicoPT(); if (!lex || !L.aberto) return;
  const semAc = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!lex.rank) {
    // posição de cada palavra (sem acento, para pegar a grafia antiga) e as "famílias" das palavras comuns
    lex.rank = new Map(); lex.familia = new Set(); let n = 0;
    for (const p of lex.freq.keys()) { const s = semAc(p); if (!lex.rank.has(s)) lex.rank.set(s, n); if (n < 9000 && s.length >= 5) for (let k = 5; k <= s.length; k++) lex.familia.add(s.slice(0, k)); n++; }
    lex.todasSA = new Set(); for (const p of lex.todas) lex.todasSA.add(semAc(p));
  }
  const cap = L.cap, t = textoCap(cap), re = /[\p{L}]{6,}/gu, rs = []; let m;
  const pessoal = new Set(vocab().filter(x => (x.nivel || 0) >= 4).map(x => x.p)); // as que você já domina não são marcadas
  while ((m = re.exec(t))) {
    const w = m[0], lw = w.toLowerCase(), s = semAc(lw);
    if (w[0] !== lw[0] || pessoal.has(lw)) continue; // nome próprio
    const r = lex.rank.get(s);
    if (r != null && r < 22000) continue; // palavra comum
    if (r == null && !lex.todasSA.has(s)) continue; // não é palavra do dicionário (erro, grafia antiga estranha…)
    if (lex.familia.has(s.slice(0, Math.max(5, s.length - 2)))) continue; // mesma família de uma palavra comum (interrompeu → interromper)
    _difs.push({ a: m.index, b: m.index + w.length, p: w });
  }
  if (cap !== L.cap) return;
  for (const d of _difs) { const r = rangeDe(d.a, d.b); if (r) rs.push(r); }
  try { CSS.highlights.set('dificil', new Highlight(...rs)); } catch { }
}
window.depoisDoCap = () => { if (conf.dificeis) marcaDificeis(); };
// toque numa palavra difícil (sem precisar selecionar): abre o dicionário
window.tocaDificil = e => {
  if (!conf.dificeis || !_difs.length || L.modo !== 'livro') return false;
  let no, o;
  if (document.caretPositionFromPoint) { const c = document.caretPositionFromPoint(e.clientX, e.clientY); no = c?.offsetNode; o = c?.offset; }
  else if (document.caretRangeFromPoint) { const c = document.caretRangeFromPoint(e.clientX, e.clientY); no = c?.startContainer; o = c?.startOffset; }
  if (!no || no.nodeType !== 3 || !fluxo().contains(no)) return false;
  const k = L.idx.nos.indexOf(no); if (k < 0) return false;
  const off = L.idx.ini[k] + o, d = _difs.find(x => x.a <= off && off <= x.b); if (!d) return false;
  const r = rangeDe(d.a, d.b); _dicOff = d.a; abreDicionario(d.p, r.getBoundingClientRect()); return true;
};
async function alternaDificeis() {
  conf.dificeis = !conf.dificeis; salvaConf();
  if (conf.dificeis) { toast('Procurando as palavras difíceis…'); await marcaDificeis(); toast(_difs.length ? `${plural(_difs.length, 'palavra difícil', 'palavras difíceis')} neste capítulo. Toque numa para ver o significado` : 'Nenhuma palavra difícil neste capítulo', 4000); }
  else marcaDificeis();
}

/* ---------------- audiolivro: capítulo em MP3 com a voz natural ---------------- */
const LAME = 'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js';
async function capituloEmMP3() {
  if (L.modo !== 'livro') return;
  if (!VN.usando()) {
    const ok = await dialogo({ titulo: 'Capítulo em áudio (MP3)', html: `<p>Transforma este capítulo num arquivo MP3 com uma <b>voz natural</b>, para ouvir no carro, no fone ou em qualquer player, mesmo com o app fechado.</p><p class="res">Precisa de uma voz natural baixada (uns 90 MB na primeira vez). Escolha uma:</p>`, botoes: [{ t: 'Cancelar', v: false }, { t: 'Escolher a voz', v: true, pri: true }] });
    if (ok) escolhaDeVoz(); return;
  }
  VN.liga(); if (!(await VN.tem(VN.id()).catch(() => ({}))).ok && !await VN.baixa(VN.id())) return;
  if (Voz.ativo) pararVoz();
  const titCap = L.cont.caps[L.cap].t || `Capítulo ${L.cap + 1}`;
  const frases = frasesDoCap(), t = textoCap(L.cap); if (!frases.length) { toast('Este capítulo não tem texto para ler'); return; }
  let cancelado = false; const telaPedida = (pedeTelaAcesa(), true);
  try {
    prep('Gravando o capítulo…', 'preparando', 0);
    await script(LAME);
    let enc = null; const partes = [], t0 = Date.now(); let seg = 0;
    const btn = document.createElement('button'); btn.className = 'btn'; btn.textContent = 'Cancelar'; btn.style.marginTop = '14px'; btn.onclick = () => { cancelado = true; }; $('.prep-caixa').append(btn);
    for (let i = 0; i < frases.length && !cancelado; i++) {
      const f = frases[i];
      const r = await VN.pede({ tipo: 'fala', voz: VN.id(), texto: t.slice(f.a, f.b), vel: conf.vozVel, gen: VN.seq });
      if (!enc) enc = new lamejs.Mp3Encoder(1, r.sr, 64);
      // Float32 → Int16, com uma pausa curta entre as frases
      const pausa = Math.round(r.sr * (/[.!?…]["'”»]?$/.test(t.slice(f.a, f.b)) ? .32 : .14));
      const s = new Int16Array(r.pcm.length + pausa); for (let k = 0; k < r.pcm.length; k++) s[k] = Math.max(-1, Math.min(1, r.pcm[k])) * 32767;
      seg += s.length / r.sr;
      for (let k = 0; k < s.length; k += 1152) { const b = enc.encodeBuffer(s.subarray(k, k + 1152)); if (b.length) partes.push(new Uint8Array(b)); }
      const falta = (Date.now() - t0) / (i + 1) * (frases.length - i - 1) / 60000;
      prep('Gravando o capítulo…', `${titCap} · ${Math.round((i + 1) / frases.length * 100)}%${i > 3 ? ` · falta uns ${fmtMin(falta)}` : ''}`, (i + 1) / frases.length * .98);
      if (i % 4 === 3) await espera(0);
    }
    btn.remove();
    if (cancelado) { prep(false); toast('Gravação cancelada'); return; }
    const fim = enc.flush(); if (fim.length) partes.push(new Uint8Array(fim));
    prep(false);
    const blob = new Blob(partes, { type: 'audio/mpeg' }), nome = `${L.livro.titulo} - ${String(L.cap + 1).padStart(2, '0')} ${titCap}`.replace(/[\\/:*?"<>|]/g, '_').slice(0, 120) + '.mp3';
    const v = await dialogo({ titulo: 'Capítulo gravado 🎧', texto: `${titCap}: ${fmtMin(seg / 60)} de áudio (${(blob.size / 1048576).toFixed(1).replace('.', ',')} MB), na voz ${VN.nome()}.`, botoes: [...(podeCompartilhar(new Blob([], { type: 'audio/mpeg' })) ? [{ t: 'Enviar…', v: 'envia' }] : []), { t: 'Salvar MP3', v: 'salva', pri: true }] });
    if (v === 'envia') await compartilhaArquivo(new File([blob], nome, { type: 'audio/mpeg' }), nome, `${L.livro.titulo} · ${titCap}`);
    else if (v === 'salva') { await salvaArquivo(blob, nome); toast(window.Capacitor?.isNativePlatform?.() ? 'MP3 salvo em Downloads/Cabeceira' : 'MP3 salvo', 4000); }
  } catch (e) { console.error(e); prep(false); $('.prep-caixa .btn')?.remove(); await dialogo({ titulo: 'Não consegui gravar o áudio', texto: String(e.message || e) }); }
  finally { if (telaPedida && !L.aberto) soltaTela(); }
}

/* ---------------- ligações ---------------- */
$('#btBackup')?.addEventListener('click', janelaBackup);
$('#btVocab')?.addEventListener('click', janelaVocab);
