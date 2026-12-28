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
  if (el) el.innerHTML = chips.map(([k, n]) => { const c = cont(k); return c || k === f || k === 'todos' || EST_FIXAS.includes(k) ? `<button data-estf="${esc(k)}" class="${k === f ? 'on' : ''}">${esc(n)}<small>${c}</small>${k === f && (conf.estantes || []).includes(k) ? `<span class="est-del" data-estdel="${esc(k)}" title="Apagar esta estante" aria-label="Apagar esta estante">×</span>` : ''}</button>` : ''; }).join('') + `<button data-estnova title="Criar uma estante">+ Nova estante</button>`;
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
    l.estantes = [...s]; l.estantesEm = Date.now(); await DB.put('livros', l); b.classList.toggle('on', s.has(n)); mostraEstante();
    return;
  }
  const del = e.target.closest('[data-estdel]');
  if (del) { e.preventDefault(); e.stopPropagation(); apagaEstante(del.dataset.estdel); return; }
  const f = e.target.closest('[data-estf]');
  if (f) { conf.estanteSel = f.dataset.estf; salvaConf(); mostraEstante(); return; }
  if (e.target.closest('[data-estnova]')) {
    const nome = await dialogo({ titulo: 'Nova estante', texto: 'Dê um nome, como "Para as férias", "Faculdade" ou "Emprestar".', campo: { ph: 'Nome da estante', linha: true }, botoes: [{ t: 'Cancelar', v: false }, { t: 'Criar', v: true, pri: true }] });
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
  e.preventDefault(); apagaEstante(f.dataset.estf);
});
async function apagaEstante(n) {
  if (!await dialogo({ titulo: `Apagar a estante "${n}"?`, texto: 'Os livros continuam na sua estante principal. Só a etiqueta some.', botoes: [{ t: 'Cancelar', v: false }, { t: 'Apagar', v: true, perigo: true }] })) return;
  conf.estantes = conf.estantes.filter(x => x !== n); if (conf.estanteSel === n) conf.estanteSel = 'todos'; salvaConf();
  for (const l of await DB.todos('livros')) if ((l.estantes || []).includes(n)) { l.estantes = l.estantes.filter(x => x !== n); l.estantesEm = Date.now(); await DB.put('livros', l); }
  mostraEstante();
}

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
  const quem = e => e.movido || e.ultimo || 0, novo = quem(b) > quem(a) ? b : a, velho = novo === a ? b : a;
  const apagados = { ...(a.apagados || {}) }; for (const [k, t] of Object.entries(b.apagados || {})) apagados[k] = Math.max(t, apagados[k] || 0);
  const mud = d => d.mudou || d.quando || 0, porId = new Map();
  for (const d of [...(velho.destaques || []), ...(novo.destaques || [])]) if (!apagados[d.id] && (!porId.has(d.id) || mud(d) >= mud(porId.get(d.id)))) porId.set(d.id, d);
  const fav = new Map(); for (const f of [...(velho.favoritos || []), ...(novo.favoritos || [])]) if ((apagados[chaveFav(f)] || 0) <= (f.quando || 0)) fav.set(chaveFav(f), f);
  return { ...velho, ...novo, ultimo: Math.max(a.ultimo || 0, b.ultimo || 0), segundos: Math.max(a.segundos || 0, b.segundos || 0), destaques: [...porId.values()], favoritos: [...fav.values()], apagados, fim: a.fim && b.fim ? Math.min(a.fim, b.fim) : a.fim || b.fim };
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
    const ok = await dialogo({ titulo: 'Capítulo em áudio (MP3)', html: `<p>Transforma este capítulo num arquivo MP3 com uma <b>voz natural</b>, para ouvir no carro, no fone ou em qualquer player, mesmo com o app fechado.</p><p class="res">${VN.junto ? 'Escolha uma voz natural:' : 'Precisa das vozes naturais baixadas (uns 120 MB, só na primeira vez), e aqui a gravação demora mais que o próprio áudio. Escolha uma:'}</p>`, botoes: [{ t: 'Cancelar', v: false }, { t: 'Escolher a voz', v: true, pri: true }] });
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
      const r = await VN.pede({ tipo: 'fala', voz: VN.id(), texto: t.slice(f.a, f.b), vel: conf.vozVel, gen: VN.seq, lingua: (L.livro?.lang || 'pt').slice(0, 2) });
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

/* ---------------- central de destaques (todos os livros) ---------------- */
const NOMES_COR = { amarelo: 'Amarelo', verde: 'Verde', azul: 'Azul', rosa: 'Rosa', sublinhado: 'Sublinhado' };
async function todosDestaques() {
  const [livros, estados] = await Promise.all([DB.todos('livros'), DB.todos('estado')]);
  const L_ = Object.fromEntries(livros.map(l => [l.id, l])), out = [];
  for (const e of estados) for (const d of e.destaques || []) if (L_[e.id]) out.push({ ...d, livro: L_[e.id] });
  return out.sort((a, b) => (b.quando || 0) - (a.quando || 0));
}
async function janelaDestaques() {
  const D = await todosDestaques();
  if (!D.length) { await dialogo({ titulo: 'Seus destaques', html: '<p>Nenhum destaque ainda. Durante a leitura, selecione um trecho (arraste com o mouse ou segure o dedo numa palavra) e escolha uma cor.</p>' }); return; }
  const cores = [...new Set(D.map(d => d.cor))], livros = [...new Set(D.map(d => d.livro.id))].length;
  const html = `<div class="dst-topo"><label class="acv-busca"><svg><use href="#i-busca"/></svg><input id="dstBusca" type="search" placeholder="Buscar nos destaques e notas…" aria-label="Buscar nos destaques"></label>
    <div class="dst-cores"><button class="on" data-dstcor="">Todas</button>${cores.map(c => `<button data-dstcor="${c}"><i class="pinta-${c}"></i>${NOMES_COR[c] || c}</button>`).join('')}</div></div>
    <div class="dst-lista">${D.map(d => `<button class="dst-item" data-dstl="${d.livro.id}" data-dstc="${d.cap}" data-dsta="${d.a}" data-cor="${d.cor}" data-busca="${esc((d.txt + ' ' + (d.nota || '') + ' ' + d.livro.titulo).toLowerCase())}"><q class="pinta-${d.cor}">${esc(d.txt.length > 420 ? d.txt.slice(0, 420) + '…' : d.txt)}</q>${d.nota ? `<span class="dn">✎ ${esc(d.nota)}</span>` : ''}<small>${esc(d.livro.titulo)} · ${quando(d.quando)}</small></button>`).join('')}</div>
    <p class="dst-nada" hidden>Nada encontrado.</p>`;
  const v = await dialogo({ titulo: `Seus destaques · ${D.length} em ${plural(livros, 'livro')}`, html, botoes: [{ t: 'Baixar tudo (.md)', v: 'md' }, { t: 'Fechar', v: false, pri: true }] });
  if (v === 'md') {
    let md = `# Meus destaques\n\nExportado da Cabeceira em ${new Date().toLocaleDateString('pt-BR')}\n`; let liv = null;
    for (const d of [...D].sort((a, b) => a.livro.titulo.localeCompare(b.livro.titulo, 'pt') || a.cap - b.cap || a.a - b.a)) { if (d.livro.id !== liv) { liv = d.livro.id; md += `\n## ${d.livro.titulo}${d.livro.autor ? ` — ${d.livro.autor}` : ''}\n`; } md += `\n> ${d.txt.replace(/\n/g, ' ')}\n${d.nota ? `\n**Nota:** ${d.nota}\n` : ''}`; }
    await salvaArquivo(new Blob([md], { type: 'text/markdown' }), 'meus-destaques.md');
  }
}
function filtraDestaques() {
  const q = ($('#dstBusca')?.value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(), cor = $('.dst-cores .on')?.dataset.dstcor || '';
  let n = 0; for (const it of $$('.dst-item')) { const ok = (!cor || it.dataset.cor === cor) && (!q || it.dataset.busca.normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q)); it.hidden = !ok; n += ok; }
  const nada = $('.dst-nada'); if (nada) nada.hidden = n > 0;
}
document.addEventListener('input', e => { if (e.target.id === 'dstBusca') filtraDestaques(); });
document.addEventListener('click', async e => {
  const c = e.target.closest('[data-dstcor]'); if (c) { $$('.dst-cores button').forEach(b => b.classList.toggle('on', b === c)); filtraDestaques(); return; }
  const it = e.target.closest('[data-dstl]'); if (it) { $('#dlg').close(); await irAoDestaque(it.dataset.dstl, +it.dataset.dstc, +it.dataset.dsta); return; }
  if (e.target.closest('[data-todosdest]')) { e.preventDefault(); e.stopPropagation(); if (L.aberto) fechaPaineis(); janelaDestaques(); return; }
  const rl = e.target.closest('[data-relembre]'); if (rl) { e.stopPropagation(); if (rl.dataset.relembre === 'outro') { _relembreN++; mostraRelembre(); } else irAoDestaque(rl.dataset.id, +rl.dataset.cap, +rl.dataset.a); }
}, true);
async function irAoDestaque(id, cap, a) {
  if (!L.aberto || L.id !== id) await abreLivro(id);
  if (L.modo === 'orig') await trocaModo();
  L.hist.push({ cap: L.cap, off: offInicioPag() }); await vaiPara(cap, a); salvaPos();
  try { const d = L.est.destaques.find(x => x.cap === cap && x.a === a); if (d) { CSS.highlights.set('busca', new Highlight(rangeDe(d.a, d.b))); setTimeout(() => CSS.highlights.delete('busca'), 2500); } } catch { }
}
// "relembre": um destaque antigo na tela inicial (muda a cada dia, ou no "outro")
let _relembreN = 0;
async function mostraRelembre() {
  const el = $('#relembre'); if (!el) return;
  const D = (await todosDestaques()).filter(d => d.txt.length > 30 && d.txt.length < 600 && Date.now() - (d.quando || 0) > 864e5); // só destaques de outro dia: o de agora você ainda lembra
  if (!D.length) { el.hidden = true; return; }
  const dia = Math.floor(Date.now() / 864e5), d = D[(dia * 7919 + _relembreN) % D.length];
  el.hidden = false;
  el.innerHTML = `<div class="rel-card"><div class="rel-rot">Relembre um destaque</div><blockquote class="pinta-${d.cor}">${esc(d.txt)}</blockquote>${d.nota ? `<p class="rel-nota">✎ ${esc(d.nota)}</p>` : ''}<div class="rel-pe"><span>${esc(d.livro.titulo)}${d.livro.autor ? ` · ${esc(d.livro.autor)}` : ''} · ${quando(d.quando)}</span><span class="rel-acoes">${D.length > 1 ? '<button class="link" data-relembre="outro">Outro</button>' : ''}<button class="link" data-relembre="ir" data-id="${d.livro.id}" data-cap="${d.cap}" data-a="${d.a}">Abrir no livro</button><button class="link" data-todosdest>Todos (${D.length})</button></span></div></div>`;
}

/* ---------------- virar sozinho ---------------- */
// "No meu ritmo" usa a sua velocidade de leitura medida; pausa com o menu aberto, painel, voz ou seleção
const Auto = { acum: 0, ult: 0, tick: Date.now() };
function segundosAuto() {
  const v = L.autoVirar; if (!v) return 0;
  if (v !== 'ritmo') return v;
  if (L.modo === 'orig') return 45;
  const vel = L.est?.vel || +localStorage.getItem('cabeceira.vel') || 1100;
  return Math.max(8, Math.min(300, L.cpp * L.n / vel * 60 * 1.08));
}
function ligaAuto(v) {
  L.autoVirar = v; Auto.acum = 0; Auto.ult = L.tVirada;
  if (v) toast(`Virando sozinho a cada ${Math.round(segundosAuto())} s${v === 'ritmo' ? ' (no seu ritmo)' : ''}. Toque no meio da tela para pausar`, 4500);
}
setInterval(() => {
  const agora = Date.now(), dt = agora - Auto.tick; Auto.tick = agora;
  let bar = $('#autoBarra');
  const seg = L.aberto ? segundosAuto() : 0;
  if (!seg) { if (bar) bar.hidden = true; return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'autoBarra'; bar.innerHTML = '<i></i>'; $('#leitor').append(bar); }
  if (L.tVirada !== Auto.ult) { Auto.ult = L.tVirada; Auto.acum = 0; } // virou na mão: recomeça a contar
  const parado = document.hidden || document.body.classList.contains('ui') || !$('#painel').hidden || $('#dlg').open || Voz.ativo || !$('#rapida').hidden || L.animando || !!getSelection().toString().trim() || !$('#pop').hidden || !$('#menuSel').hidden;
  bar.hidden = false; bar.classList.toggle('pausa', parado);
  if (!parado) Auto.acum += Math.min(dt, 1000);
  bar.firstChild.style.width = Math.min(100, Auto.acum / (seg * 10)) + '%';
  if (Auto.acum >= seg * 1000) { Auto.acum = 0; L.viraSozinho = true; const antes = L.modo === 'orig' ? O.pag : L.cap + ':' + L.pag; Promise.resolve(vira(1)).finally(() => { L.viraSozinho = false; Auto.ult = L.tVirada; if ((L.modo === 'orig' ? O.pag : L.cap + ':' + L.pag) === antes && (L.modo === 'orig' || (L.cap >= L.cont.caps.length - 1 && L.pag + L.n >= L.ncols))) L.autoVirar = 0; /* chegou no fim do livro (se só não virou desta vez, tenta de novo) */ }); }
}, 200);

/* ---------------- ampliar imagens: pinça, roda do mouse, arrastar, toque duplo ---------------- */
const Visor = { z: 1, x: 0, y: 0, pts: new Map(), ini: null, ultToque: 0 };
function abreVisor(src, alt = '') {
  let v = $('#visor');
  if (!v) {
    v = document.createElement('div'); v.id = 'visor'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-label', 'Imagem ampliada');
    v.innerHTML = `<img alt=""><div class="visor-barra"><button class="btn-ic" data-vz="-1" aria-label="Diminuir">−</button><span id="visorZ">100%</span><button class="btn-ic" data-vz="1" aria-label="Aumentar">+</button><button class="btn-ic" data-vz="0" aria-label="Fechar"><svg><use href="#i-x"/></svg></button></div><p class="visor-dica"></p>`;
    document.body.append(v);
    const img = v.querySelector('img');
    v.addEventListener('click', e => { const b = e.target.closest('[data-vz]'); if (b) { e.stopPropagation(); +b.dataset.vz ? zoomVisor(Visor.z * (+b.dataset.vz > 0 ? 1.5 : 1 / 1.5)) : fechaVisor(); } });
    v.addEventListener('wheel', e => { e.preventDefault(); zoomVisor(Visor.z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); }, { passive: false });
    img.addEventListener('pointerdown', e => { e.preventDefault(); img.setPointerCapture(e.pointerId); Visor.pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); Visor.ini = { z: Visor.z, x: Visor.x, y: Visor.y, pts: new Map(Visor.pts), moveu: false }; });
    img.addEventListener('pointermove', e => {
      if (!Visor.pts.has(e.pointerId) || !Visor.ini) return; Visor.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const I = Visor.ini, a = [...I.pts.values()], b = [...Visor.pts.values()];
      if (b.length >= 2 && a.length >= 2) { const d0 = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), d1 = Math.hypot(b[0].x - b[1].x, b[0].y - b[1].y); Visor.z = Math.max(1, Math.min(8, I.z * d1 / d0)); I.moveu = true; }
      else { const p0 = I.pts.get(e.pointerId); if (p0) { const dx = e.clientX - p0.x, dy = e.clientY - p0.y; if (Math.abs(dx) + Math.abs(dy) > 4) I.moveu = true; Visor.x = I.x + dx; Visor.y = I.y + dy; } }
      aplicaVisor();
    });
    const solta = e => {
      Visor.pts.delete(e.pointerId); const I = Visor.ini;
      if (!Visor.pts.size) {
        if (I && !I.moveu) { const agora = Date.now(); if (agora - Visor.ultToque < 320) zoomVisor(Visor.z > 1.2 ? 1 : 2.5, e.clientX, e.clientY); Visor.ultToque = agora; }
        Visor.ini = null; if (Visor.z <= 1.02) { Visor.x = Visor.y = 0; aplicaVisor(); }
      } else Visor.ini = { z: Visor.z, x: Visor.x, y: Visor.y, pts: new Map(Visor.pts), moveu: true };
    };
    img.addEventListener('pointerup', solta); img.addEventListener('pointercancel', solta);
    v.addEventListener('pointerdown', e => { if (e.target === v) fechaVisor(); });
  }
  Object.assign(Visor, { z: 1, x: 0, y: 0 }); Visor.pts.clear();
  v.querySelector('img').src = src; v.querySelector('img').alt = alt || '';
  v.querySelector('.visor-dica').textContent = (alt && alt.length > 2 ? alt + ' · ' : '') + (matchMedia('(pointer: coarse)').matches ? 'Pince para ampliar · toque duplo' : 'Roda do mouse para ampliar · arraste para mover');
  v.hidden = false; requestAnimationFrame(() => v.classList.add('on')); aplicaVisor();
}
function zoomVisor(z, cx = innerWidth / 2, cy = innerHeight / 2) {
  z = Math.max(1, Math.min(8, z)); const k = z / Visor.z;
  Visor.x = (Visor.x - (cx - innerWidth / 2)) * k + (cx - innerWidth / 2); Visor.y = (Visor.y - (cy - innerHeight / 2)) * k + (cy - innerHeight / 2);
  Visor.z = z; if (z === 1) Visor.x = Visor.y = 0; aplicaVisor();
}
function aplicaVisor() { const v = $('#visor'); if (!v) return; v.querySelector('img').style.transform = `translate(${Visor.x}px, ${Visor.y}px) scale(${Visor.z})`; $('#visorZ').textContent = Math.round(Visor.z * 100) + '%'; }
function fechaVisor() { const v = $('#visor'); if (!v || v.hidden) return false; v.classList.remove('on'); setTimeout(() => { v.hidden = true; }, 160); return true; }
window.abreVisor = abreVisor; window.fechaVisor = fechaVisor;
addEventListener('keydown', e => { const v = $('#visor'); if (!v || v.hidden) return; if (e.key === 'Escape') fechaVisor(); else if (e.key === '+' || e.key === '=') zoomVisor(Visor.z * 1.5); else if (e.key === '-') zoomVisor(Visor.z / 1.5); else return; e.preventDefault(); e.stopImmediatePropagation(); }, true);

/* ---------------- boas-vindas ---------------- */
// primeira visita: três coisas que valem saber (uma vez só)
async function boasVindas() {
  if (localStorage.getItem('cabeceira.ola')) return;
  localStorage.setItem('cabeceira.ola', '1');
  if ((await DB.todos('livros')).length) return; // quem já usava não precisa
  if ($('#dlg').open || !$('#prep').hidden || L.aberto) return; // já está fazendo alguma coisa: não toma o lugar da janela dela
  const item = (ic, t, s) => `<div class="ola-item"><svg><use href="#${ic}"/></svg><div><b>${t}</b><span>${s}</span></div></div>`;
  const v = await dialogo({
    titulo: 'Boas-vindas à Cabeceira',
    html: `<p>Um leitor que transforma PDF, EPUB, Kindle (MOBI/AZW3), FB2 e Word em um livro de verdade, com páginas para virar.</p>
      <div class="ola">${item('i-mais', 'Traga seus livros', 'Toque em “Adicionar livro”, ou pegue um clássico grátis na biblioteca logo abaixo.')}
      ${item('i-livro', 'Leia do seu jeito', 'Tema, letra, tamanho e cores no botão Aa. Dá até para ter um jeito só para cada livro.')}
      ${item('i-dic', 'Marque e aprenda', 'Segure uma palavra para destacar, anotar, ver no dicionário ou ouvir em voz alta.')}</div>
      <p class="ola-pe">Tudo fica só neste aparelho. Sem conta, sem anúncio.</p>`,
    botoes: [{ t: 'Abrir um livro de exemplo', v: 'ex' }, { t: 'Começar', v: true, pri: true }]
  });
  if (v === 'ex') $('#btExemplo')?.click();
}
// primeira vez que abre um livro: mostra onde tocar (some com um toque ou sozinho)
function guiaToque() {
  if (!L.aberto || $('#guiaToque')) return;
  const t = conf.toque || 'lados', g = document.createElement('div'); g.id = 'guiaToque'; g.className = 'g-' + t;
  const z = { lados: ['‹ Volta', 'Menu', 'Avança ›'], umamao: ['', 'Menu', 'Toque em qualquer lugar para avançar'], cimabaixo: ['Volta ↑', 'Menu', 'Avança ↓'] }[t];
  g.innerHTML = `<i>${z[0]}</i><i>${z[1]}</i><i>${z[2]}</i><p>${matchMedia('(pointer: coarse)').matches ? 'Segure uma palavra para destacar ou ver no dicionário' : 'Setas do teclado viram a página · selecione texto para destacar'}<br><small>Dá para mudar onde tocar em Aa › Toque na tela</small></p>`;
  $('#leitor').append(g); requestAnimationFrame(() => g.classList.add('on'));
  const some = () => { g.classList.remove('on'); setTimeout(() => g.remove(), 300); };
  g.addEventListener('pointerdown', e => { e.stopPropagation(); some(); }); setTimeout(some, 6000);
}
window.guiaToque = guiaToque;
// ao trocar o jeito de tocar, mostra na hora como ficou
document.addEventListener('click', e => { if (e.target.closest('[data-conf="toque"]') && L.aberto) setTimeout(() => { fechaPaineis(); guiaToque(); }, 250); });
setTimeout(boasVindas, 900);

/* ---------------- no computador: atalhos, ajuda, setas nas bordas ---------------- */
const ATALHOS = [
  ['Ler', [['→  Espaço  PageDown', 'Próxima página'], ['←  Shift+Espaço  PageUp', 'Página anterior'], ['[  ]', 'Capítulo anterior / próximo'], ['Home', 'Começo do capítulo'], ['Roda do mouse', 'Vira a página']]],
  ['Painéis', [['S', 'Sumário'], ['A', 'Aparência'], ['N', 'Destaques e notas'], ['Ctrl+F  /', 'Buscar no livro'], ['M', 'Marcar a página']]],
  ['Conforto', [['+  −', 'Letra maior / menor'], ['D', 'Dia / noite'], ['V', 'Ler em voz alta (de novo: pausa)'], ['F', 'Tela cheia'], ['Esc', 'Fecha o que estiver aberto · volta à estante']]],
  ['Na estante', [['Ctrl+O', 'Adicionar livro'], ['Enter', 'Abrir o livro selecionado'], ['?', 'Esta lista']]],
];
function janelaAtalhos() {
  dialogo({ titulo: 'Atalhos do teclado', html: `<div class="atalhos">${ATALHOS.map(([g, xs]) => `<div><div class="rot">${g}</div>${xs.map(([k, t]) => `<p><span>${k.split('  ').map(x => `<kbd>${esc(x)}</kbd>`).join(' ')}</span>${esc(t)}</p>`).join('')}</div>`).join('')}</div>`, botoes: [{ t: 'Fechar', v: true, pri: true }] });
}
window.janelaAtalhos = janelaAtalhos;
let _temaAntes = null;
addEventListener('keydown', e => {
  if (e.target.closest?.('input, textarea, select, [contenteditable]') || ($('#visor') && !$('#visor').hidden)) return;
  const k = e.key;
  if (k === '?' && !$('#dlg').open) { e.preventDefault(); return janelaAtalhos(); }
  if ($('#dlg').open) return;
  if (!L.aberto) { if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'o') { e.preventDefault(); $('.arq')?.click(); } return; }
  if (e.ctrlKey || e.metaKey || e.altKey || ($('#rapida') && !$('#rapida').hidden)) return;
  if (k === '+' || k === '=' || k === '-') {
    e.preventDefault(); conf.tam = Math.max(12, Math.min(36, conf.tam + (k === '-' ? -1 : 1))); salvaConf(); aplicaAparencia(true); toast(`Letra ${conf.tam}`, 900);
  } else if ((k === ']' || k === '[') && L.modo === 'livro') {
    e.preventDefault(); const c = L.cap + (k === ']' ? 1 : -1); if (c >= 0 && c < L.cont.caps.length) vaiPara(c, 0); else toast(k === ']' ? 'Este é o último capítulo' : 'Este é o primeiro capítulo', 1500);
  } else if (k === 'd') {
    const escuro = ['noite', 'preto'].includes(conf.tema) || document.body.classList.contains('tema-escuro');
    if (escuro) { conf.tema = _temaAntes && !['noite', 'preto'].includes(_temaAntes) ? _temaAntes : 'papel'; } else { _temaAntes = conf.tema; conf.tema = 'noite'; }
    salvaConf(); aplicaAparencia(true); if (!$('#painel').hidden && L.painel === 'aparencia') montaAparencia($('#pCorpo'));
  } else if (k === 'v') {
    if (typeof Voz !== 'undefined' && Voz.ativo) $('#vzPlay')?.click(); else iniciaVoz?.();
  }
});
// setas discretas nas bordas da página quando o mouse passa (só com mouse)
if (matchMedia('(pointer: fine)').matches) {
  let ultZ = null;
  $('#mesa')?.addEventListener('mousemove', e => {
    if (!L.aberto) return;
    const z = e.target.closest('#fluxo a, #fluxo img, mark.hl') ? 0 : zonaToque(e.clientX / innerWidth, e.clientY / innerHeight);
    if (z !== ultZ) { ultZ = z; $('#leitor').dataset.zona = z > 0 ? 'prox' : z < 0 ? 'ant' : ''; }
  });
  $('#mesa')?.addEventListener('mouseleave', () => { ultZ = null; $('#leitor').dataset.zona = ''; });
}
// nome do livro na aba do navegador
const TITULO_SITE = document.title;
setInterval(() => { const t = L.aberto && L.livro ? `${L.livro.titulo} · Cabeceira` : TITULO_SITE; if (document.title !== t) document.title = t; }, 1000);

/* ---------------- ortografia de hoje ---------------- */
// Clássicos de antes de 1911 ("elle", "metter", "pharmacia", "historias"): troca cada palavra pela grafia atual,
// só quando a palavra nova existe no dicionário. O original fica guardado e dá para voltar.
const ANTIGA = /\b(elle|ella|elles|ellas|aquelle|aquella|aquelles|aquellas|nelle|nella|delle|della|daquelle|daquella|hontem|metter|commigo|comtudo|emfim|sómente|alli|pharmacia|theatro|cousa|cousas|mez|paiz|logar|annos|sahir|sahiu|comprehend\w*|diccionario\w*|difficuldade\w*)\b/gi;
const ehAntigo = t => { const a = t.slice(0, 40000).match(ANTIGA) || []; return a.length >= 6 && new Set(a.map(x => x.toLowerCase())).size >= 3; }; // várias palavras antigas diferentes, não um erro de digitação repetido
async function criaModernizador() {
  const lex = await lexicoPT(); if (!lex) return null;
  const sem = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const fq = w => lex.freq.get(w) || 0;
  const mapa = new Map(); // sem acento → grafia atual mais comum
  for (const w of [...lex.todas, ...lex.freq.keys()]) { const k = sem(w), a = mapa.get(k); if (!a || fq(w) > fq(a)) mapa.set(k, w); }
  // formas antigas que coincidem com palavras de hoje ("quiz" é o teste em inglês)
  const FIXAS = Object.assign(Object.create(null), { quiz: 'quis', poz: 'pôs', puz: 'pus', dous: 'dois', cousa: 'coisa', cousas: 'coisas', mez: 'mês', paiz: 'país', logar: 'lugar', logares: 'lugares', hontem: 'ontem', elle: 'ele', ella: 'ela', elles: 'eles', ellas: 'elas', has: 'hás', ha: 'há', hade: 'há de', sahir: 'sair', sahiu: 'saiu', egreja: 'igreja', egrejas: 'igrejas' });
  const REGRAS = [
    s => s.replace(/ph/g, 'f'), s => s.replace(/th/g, 't'), s => s.replace(/rh/g, 'r'), s => s.replace(/xh/g, 'x'), s => s.replace(/([éeê])o(s?)$/, '$1u$2'), s => s.replace(/y/g, 'i'),
    s => s.replace(/([bcdfglmnpt])\1/g, '$1'), s => s.replace(/c([çt])/g, '$1'), s => s.replace(/mpt/g, 'nt').replace(/pt/g, 't'),
    s => s.replace(/mn/g, 'n'), s => s.replace(/gm/g, 'm'), s => s.replace(/^h(?=[aeiouáéíóú])/, ''), s => s.replace(/([aeiouáéíóú])h(?=[aeiouáéíóú])/g, '$1'),
    s => s.replace(/^sc(?=[ei])/, 'c'), s => s.replace(/z$/, 's'), s => s.replace(/ez$/, 'ês'), s => s.replace(/ae/g, 'ai'), s => s.replace(/ou(?=s)/, 'oi'),
    s => s.replace(/([aeiouáéíóú])z(?=[aeiouáéíóú])/g, '$1s'),
    s => s.replace(/[áâ](?=ra[sm]?$)/, 'a').replace(/[éê](?=ra[sm]?$)/, 'e').replace(/í(?=ra[sm]?$)/, 'i') // "pensára" → "pensara"
  ];
  const AMBIGUAS = new Set(['esta', 'estas', 'pode', 'por', 'para', 'pelo', 'pelos', 'pela', 'pelas', 'esse', 'este', 'tem', 'vem', 'publico', 'pratica', 'critica', 'duvida', 'secretaria', 'secretario', 'sabia', 'medico', 'pais', 'avo', 'nos', 'vos', 'mas', 'mes', 'sede', 'forma', 'formas', 'colher', 'cara', 'ate']);
  const cache = new Map();
  const moderna = w => {
    if (w.length < 2 || /\d/.test(w)) return w;
    const k = w.toLowerCase(); if (cache.has(k)) return cache.get(k);
    let r = FIXAS[k] || k;
    if (r === k && !lex.todas.has(k)) {
      const vs = [k]; for (const f of REGRAS) { for (const v of [...vs]) { const n = f(v); if (n !== v && !vs.includes(n)) vs.push(n); } if (vs.length > 64) break; }
      // a forma de hoje mais usada entre as possíveis ("tambem" → "também", "janella" → "janela")
      let melhor = null, fm = -1;
      const escolhe = cs => { for (const c of cs) {
        if (!c || c === k) continue;
        const so = sem(c) === sem(k), f = fq(c);
        if (so && f < 20) continue; // só acento: precisa ser uma palavra comum ("padua" não vira "paduá")
        if (/ra[sm]?$/.test(k) && /r[áã][so]?$/.test(c)) continue; // "lera"/"pensara" não viram futuro ("lerá")
        if (f > fm || (f === fm && lex.todas.has(c) && !lex.todas.has(melhor))) { melhor = c; fm = f; }
      } };
      // primeiro a grafia exata que as regras dão ("janella" → "janela"); só se não houver, a mesma palavra com outro acento
      escolhe(vs.filter(v => v !== k).flatMap(v => [lex.todas.has(v) || fq(v) ? v : null, mapa.get(sem(v))]));
      if (!melhor) escolhe([mapa.get(sem(k))]);
      if (!melhor && /[áâéêí]ra[sm]?$/.test(k)) { melhor = k.replace(/[áâ](?=ra[sm]?$)/, 'a').replace(/[éê](?=ra[sm]?$)/, 'e').replace(/í(?=ra[sm]?$)/, 'i'); fm = 1; } // "pensára" → "pensara" (o dicionário nem sempre tem)
      // a palavra antiga já é comum hoje ("disse", "sabia", "fez"): fica como está
      // e só acento numa palavra que existe com outro sentido ("esta"/"está", "pode"/"pôde"): fica como está
      const soAcento = melhor && sem(melhor) === sem(k);
      // já tem acento e é usada hoje ("saía", "saíam"): o acento é de hoje, não mexe
      if (/[^a-z]/.test(k) && fq(k) >= 300) melhor = null;
      if (melhor && k.length > 2 && !(fq(k) > 0 && fq(k) * 3 >= fm) && !(soAcento ? fq(k) > 20000 || AMBIGUAS.has(k) : fq(k) > 5000) && Math.abs(melhor.length - k.length) <= 3) r = melhor;
    }
    cache.set(k, r); return r;
  };
  // palavra minúscula com letra dobrada ou "ph"/"th" que o dicionário não tem ("mettera"): simplifica direto
  const simples = k => k.replace(/ph/g, 'f').replace(/th/g, 't').replace(/([bcdfglmnpt])\1/g, '$1').replace(/y/g, 'i');
  const f = w => { let m = moderna(w); const min = w.length > 3 && w[0] === w[0].toLowerCase(); if (min && /([bcdfglmnpt])\1|ph|th|y/.test(m)) m = simples(m); if (/issim[oa]s?$/.test(m)) m = m.replace(/issim([oa]s?)$/, 'íssim$1'); /* superlativo: "amarissimo" → "amaríssimo" */
    // palavra minúscula sem acento que o dicionário só conhece acentuada ("amarissimo" → "amaríssimo")
    if (min && !lex.todas.has(m) && fq(m) < 50 && !AMBIGUAS.has(m)) { const c = mapa.get(sem(m)); if (c && c !== m && lex.todas.has(c) && !(/ra[sm]?$/.test(m) && /r[áã][so]?$/.test(c))) m = c; }
    if (!m || typeof m !== 'string' || m === w.toLowerCase()) return w; return w === w.toUpperCase() && w.length > 1 ? m.toUpperCase() : w[0] === w[0].toUpperCase() ? m[0].toUpperCase() + m.slice(1) : m; };
  f.simples = simples; return f;
}
// troca as palavras de um HTML; devolve o HTML novo e as mudanças [posição nova, tamanho antigo, tamanho novo]
function modernizaHtml(html, troca) {
  const t = document.createElement('template'); t.innerHTML = html; const muda = []; let pos = 0;
  const w = document.createTreeWalker(t.content, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) {
    const s = n.data; let out = '', ult = 0;
    for (const m of s.matchAll(/\p{L}+(?:-(?:o|a|os|as)(?!\p{L}))?/gu)) {
      let nw;
      const pr = m[0].match(/^(\p{L}+)([aeiô])l-(o|a|os|as)$/u);
      if (pr) { // forma antiga do pronome: "mettel-o" → "metê-lo", "acceital-o" → "aceitá-lo", "supprimil-o" → "suprimi-lo"
        const base = (troca.simples || (x => x))(pr[1] + pr[2]), v = { a: 'á', e: 'ê', i: 'i', ô: 'ô' }[base.slice(-1)] || base.slice(-1);
        nw = base.slice(0, -1) + v + '-l' + pr[3];
      } else { const i = m[0].indexOf('-'); nw = i > 0 ? troca(m[0].slice(0, i)) + m[0].slice(i) : troca(m[0]); } if (nw === m[0]) continue; out += s.slice(ult, m.index); muda.push([pos + out.length, m[0].length, nw.length]); out += nw; ult = m.index + m[0].length; }
    if (ult) { out += s.slice(ult); n.data = out; }
    pos += n.data.length;
  }
  return { html: t.innerHTML, muda };
}
// posição no texto antigo → no novo (ida) ou do novo → antigo (volta), pelas mudanças do capítulo
function mapeiaOff(off, muda, ida) {
  let d = 0;
  for (const [p, a, b] of muda) {
    const ini = ida ? p - d : p, fim = ini + (ida ? a : b); if (off < ini) break;
    if (off < fim) return ida ? p : p - d; // dentro de uma palavra trocada: vai para o começo dela
    d += b - a;
  }
  return ida ? off + d : off - d;
}
async function alternaOrtografia() {
  const id = L.id, cont = L.cont, livro = L.livro, est = L.est;
  const voltar = !!cont.capsOrig;
  prep(voltar ? 'Voltando à ortografia original…' : 'Atualizando a ortografia…', 'Baixando o dicionário na primeira vez', .05);
  try {
    let caps, toc, mudas;
    if (voltar) { caps = cont.capsOrig; toc = cont.tocOrig; mudas = cont.ortoMudas; }
    else {
      const troca = await criaModernizador(); if (!troca) throw new Error('Não consegui baixar o dicionário. Confira a internet e tente de novo.');
      mudas = []; caps = cont.caps.map((c, i) => { prep('Atualizando a ortografia…', `${i + 1} de ${cont.caps.length}`, .1 + i / cont.caps.length * .8); const r = modernizaHtml(c.html, troca); mudas.push(r.muda); return { ...c, html: r.html, chars: textoDeHtml(r.html).length, t: c.t && c.t.replace(/\p{L}+/gu, troca) }; });
      toc = cont.toc.map(x => ({ ...x, t: x.t.replace(/\p{L}+/gu, troca), off: mapeiaOff(x.off, mudas[x.cap] || [], true) }));
    }
    const ida = !voltar, mp = (cap, off) => mapeiaOff(off, mudas[cap] || [], ida);
    await salvaPos(true);
    for (const d of est.destaques) { d.a = mp(d.cap, d.a); d.b = Math.max(d.a + 1, mp(d.cap, d.b)); d.txt = textoDeHtml(caps[d.cap].html).slice(d.a, d.b); }
    for (const f of est.favoritos) if (!f.orig) f.off = mp(f.cap, f.off);
    est.off = mp(est.cap, est.off || 0);
    const novo = { id, caps, toc, imgs: cont.imgs };
    if (!voltar) Object.assign(novo, { capsOrig: cont.caps, tocOrig: cont.toc, ortoMudas: mudas });
    livro.chars = caps.reduce((s, c) => s + c.chars, 0); livro.orto = !voltar;
    await DB.put('conteudo', novo); await DB.put('livros', livro); await DB.put('estado', est);
    await fechaLivro(true); prep(false); await abreLivro(id);
    toast(voltar ? 'De volta à grafia original do livro' : 'Ortografia atualizada: "elle" agora é "ele" 😉', 3500);
  } catch (e) { prep(false); toast(e.message || 'Não deu certo agora', 4000); }
}
window.alternaOrtografia = alternaOrtografia;
// dica (uma vez por livro) quando o livro usa a grafia antiga
window.dicaOrtografia = () => {
  if (!L.aberto || L.modo !== 'livro' || L.livro.lang !== 'pt' || L.cont.capsOrig || L.livro.dicaOrto) return;
  if (!ehAntigo(textoCap(L.cap) + ' ' + (L.cont.caps[L.cap + 1] ? textoCap(L.cap + 1) : ''))) return;
  L.livro.dicaOrto = true; DB.put('livros', L.livro).catch(() => { });
  setTimeout(() => toast('Este livro usa a grafia antiga ("elle", "metter"). Em ⋯ › Ortografia de hoje dá para atualizar.', 6000), 1500);
};

/* ---------------- ligações ---------------- */
$('#btBackup')?.addEventListener('click', janelaBackup);
$('#btVocab')?.addEventListener('click', janelaVocab);
