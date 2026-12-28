'use strict';
/* =========================================================
   Cabeceira · extras: painéis, dicionário, voz, leitura rápida,
   personagens, sons, estatísticas, citação em imagem
   ========================================================= */

/* ---------------- painéis ---------------- */
function fechaPaineis() { $('#painel').hidden = true; L.painel = null; }
function abrePainel(qual) {
  if (!L.aberto) return;
  if (L.painel === qual && !$('#painel').hidden) return fechaPaineis();
  L.painel = qual; escondeSel(); $('#pop').hidden = true;
  const P = PAINEIS[qual]; $('#pTit').textContent = P.t; const c = $('#pCorpo'); c.innerHTML = ''; c.scrollTop = 0;
  $('#painel').hidden = false; P.monta(c);
}
const pertoDoFim = () => innerWidth < 700;
const PAINEIS = {
  sumario: { t: 'Sumário', monta: montaSumario },
  busca: { t: 'Buscar no livro', monta: montaBusca },
  aparencia: { t: 'Aparência', monta: montaAparencia },
  notas: { t: 'Destaques e marcadores', monta: montaNotas },
  mais: { t: 'Mais', monta: montaMais },
  xray: { t: 'Personagens e termos', monta: montaXray }
};

/* ---- sumário ---- */
async function montaSumario(c) {
  if (L.modo === 'orig') {
    if (!O.outline && O.doc) { try { const out = await O.doc.getOutline(); O.outline = []; const anda = async (its, n) => { for (const o of its || []) { let d = o.dest; if (typeof d === 'string') d = await O.doc.getDestination(d); if (Array.isArray(d) && d[0] != null) { const p = typeof d[0] === 'number' ? d[0] : await O.doc.getPageIndex(d[0]); O.outline.push({ t: o.title, p, n }); } if (n < 3) await anda(o.items, n + 1); } }; await anda(out, 1); } catch { O.outline = []; } }
    const itens = O.outline?.length ? O.outline : Array.from({ length: Math.ceil(O.N / 10) }, (_, i) => ({ t: `Página ${i * 10 + 1}`, p: i * 10, n: 1 }));
    c.innerHTML = `<ul class="lista">${itens.map((e, i) => `<li class="n${Math.min(3, e.n)}${e.p <= O.pag && (itens[i + 1]?.p ?? 1e9) > O.pag ? ' atual' : ''}"><button data-p="${e.p}">${esc(e.t)}<span class="pg">${e.p + 1}</span></button></li>`).join('')}</ul>`;
    c.onclick = async e => { const b = e.target.closest('[data-p]'); if (!b) return; O.pag = +b.dataset.p; await mostraOrig(); salvaPos(); if (pertoDoFim()) fechaPaineis(); };
  } else {
    const toc = L.cont.toc.length ? L.cont.toc : L.cont.caps.map((x, i) => ({ t: x.t, cap: i, off: 0, n: 1 }));
    const aqui = L.base[L.cap] + offInicioPag();
    let atual = -1; toc.forEach((e, i) => { if (L.base[e.cap] + e.off <= aqui + 2) atual = i; });
    const pct = Math.round(L.est.pct * 100);
    c.innerHTML = `<div class="res">${esc(L.livro.titulo)}${L.livro.autor ? ' · ' + esc(L.livro.autor) : ''} — ${pct}% lido</div><ul class="lista">${toc.map((e, i) => `<li class="n${Math.min(3, e.n || 1)}${i === atual ? ' atual' : ''}"><button data-i="${i}"><span>${esc(e.t)}</span><span class="pg">${Math.round((L.base[e.cap] + e.off) / L.cpp) + 1}</span></button></li>`).join('')}</ul>`;
    c.onclick = async e => { const b = e.target.closest('[data-i]'); if (!b) return; const t = toc[+b.dataset.i]; L.hist.push({ cap: L.cap, off: offInicioPag() }); await vaiPara(t.cap, t.off); salvaPos(); if (pertoDoFim()) fechaPaineis(); else montaSumario(c); };
    c.querySelector('.atual')?.scrollIntoView({ block: 'center' });
  }
}

/* ---- busca ---- */
const _dobra = new Map();
const dobra = s => { let o = ''; for (const ch of s) { let f = _dobra.get(ch); if (f == null) { f = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); if (f.length !== ch.length) f = ch.toLowerCase().slice(0, ch.length).padEnd(ch.length, ' '); _dobra.set(ch, f); } o += f; } return o; };
const _dobrados = new Map();
function montaBusca(c) {
  c.innerHTML = `<div class="busca-campo"><input type="search" id="bCampo" placeholder="Palavra ou frase…" autocomplete="off" value="${esc(L.ultBusca || '')}"></div><div class="res" id="bRes"></div><div id="bLista"></div>`;
  const i = $('#bCampo'); let t; i.oninput = () => { clearTimeout(t); t = setTimeout(() => buscar(i.value), 260); }; setTimeout(() => i.focus(), 50);
  if (L.ultBusca) buscar(L.ultBusca);
  $('#bLista').onclick = async e => {
    const b = e.target.closest('.achado'); if (!b) return;
    if (b.dataset.p != null) { O.pag = +b.dataset.p; await mostraOrig(); salvaPos(); return; }
    const cap = +b.dataset.c, off = +b.dataset.o, n = +b.dataset.n;
    L.hist.push({ cap: L.cap, off: offInicioPag() }); await vaiPara(cap, off); salvaPos();
    try { CSS.highlights.set('busca', new Highlight(rangeDe(off, off + n))); setTimeout(() => CSS.highlights.delete('busca'), 6000); } catch { }
    if (pertoDoFim()) fechaPaineis();
  };
}
async function buscar(q) {
  q = q.trim(); L.ultBusca = q; const res = $('#bRes'), lista = $('#bLista'); if (!res) return;
  if (q.length < 2) { res.textContent = ''; lista.innerHTML = ''; return; }
  const fq = dobra(q); const achados = [];
  if (L.modo === 'orig') {
    if (L.livro.tipo !== 'pdf') { res.textContent = 'Quadrinhos não têm texto para buscar'; return; }
    res.innerHTML = '<span class="carregando">Procurando…</span>';
    for (let p = 0; p < O.N && achados.length < 300; p++) { const tc = await (await O.doc.getPage(p + 1)).getTextContent(); const t = tc.items.map(x => x.str).join(' '), ft = dobra(t); let k = ft.indexOf(fq); while (k >= 0 && achados.length < 300) { achados.push({ p, k, t }); k = ft.indexOf(fq, k + fq.length); } if (L.ultBusca !== q) return; }
    res.textContent = achados.length ? `${plural(achados.length, 'resultado')}${achados.length >= 300 ? ' (mostrando os primeiros)' : ''}` : 'Nada encontrado';
    lista.innerHTML = achados.slice(0, 200).map(a => `<button class="achado" data-p="${a.p}"><small>Página ${a.p + 1}</small>${trechoBusca(a.t, a.k, q.length)}</button>`).join('');
    return;
  }
  for (let i = 0; i < L.cont.caps.length && achados.length < 500; i++) {
    const t = textoCap(i); if (!_dobrados.has(L.id + i)) _dobrados.set(L.id + i, dobra(t)); const ft = _dobrados.get(L.id + i);
    let k = ft.indexOf(fq); while (k >= 0 && achados.length < 500) { achados.push({ c: i, k, t }); k = ft.indexOf(fq, k + fq.length); }
  }
  res.textContent = achados.length ? `${plural(achados.length, 'resultado')}${achados.length >= 500 ? ' (mostrando os primeiros)' : ''}` : 'Nada encontrado. A busca ignora acentos e maiúsculas.';
  lista.innerHTML = achados.slice(0, 250).map(a => `<button class="achado" data-c="${a.c}" data-o="${a.k}" data-n="${q.length}"><small>${esc(L.cont.caps[a.c].t || '')} · pág. ${Math.round((L.base[a.c] + a.k) / L.cpp) + 1}</small>${trechoBusca(a.t, a.k, q.length)}</button>`).join('');
}
function trechoBusca(t, k, n) { const a = Math.max(0, k - 60), b = Math.min(t.length, k + n + 90); return (a > 0 ? '…' : '') + esc(t.slice(a, k)) + '<em>' + esc(t.slice(k, k + n)) + '</em>' + esc(t.slice(k + n, b)) + (b < t.length ? '…' : ''); }

/* ---- aparência ---- */
const TEMAS = [['papel', 'Papel', '#fcf9f2', '#26231e'], ['sepia', 'Sépia', '#f4e8cf', '#43331f'], ['cinza', 'Cinza', '#e9e8e4', '#2a2a28'], ['noite', 'Noite', '#22201d', '#d9d0c1'], ['preto', 'Preto', '#000', '#c4c0b8'], ['eink', 'E-ink', '#fff', '#000']];
// paletas prontas para o tema "do seu jeito": [nome, fundo, letra, destaque]
const PALETAS = [['Areia', '#f3ead8', '#3b3024', '#b0562c'], ['Menta', '#e5f0e8', '#1f3328', '#2f7d57'], ['Lavanda', '#eeeaf6', '#2c2740', '#6b52b8'], ['Rosa antigo', '#f6e9e6', '#3d2a2a', '#b24a5c'], ['Céu', '#e6eef6', '#1d2c3d', '#2f6db3'], ['Café', '#2b221c', '#e6d5c0', '#d89a5b'], ['Oceano', '#14202b', '#cfdbe6', '#58a6d6'], ['Floresta', '#17211b', '#d3e0d6', '#7cbf8e'], ['Ameixa', '#221a26', '#e2d6e6', '#c48ad6'], ['Alto contraste', '#ffffff', '#000000', '#0050c8']];
const coresDoMeuTemaBase = () => { const m = coresDoMeuTema(); return { papel: m['--papel'], tinta: m['--tinta'], acento: m['--acento'] }; };
function contraste(a, b) { const L_ = h => { const c = hexRgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; }; const x = L_(a), y = L_(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
function montaAparencia(c) {
  const seg = (k, ops) => `<div class="segm">${ops.map(([v, t]) => `<button data-conf="${k}" data-val="${v}" class="${String(conf[k]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  const chave = (k, t, d = '') => `<label class="chave"><span>${t}${d ? `<small>${d}</small>` : ''}</span><input type="checkbox" data-conf="${k}" ${conf[k] ? 'checked' : ''}></label>`;
  const orig = L.modo === 'orig';
  c.innerHTML = `
  ${L.aberto ? `<label class="chave so-livro ${L.livro.aparencia ? 'on' : ''}"><span>Só neste livro<small>${L.livro.aparencia ? 'Ligado: o que mudar aqui vale só para este livro' : 'Ligue para este livro ter tema, letra e tamanho próprios'}</small></span><input type="checkbox" data-porlivro ${L.livro.aparencia ? 'checked' : ''}></label>` : ''}
  <div class="grupo"><label>Tema</label><div class="temas">${TEMAS.map(([k, n, bg, fg]) => `<button data-conf="tema" data-val="${k}" class="${conf.tema === k ? 'on' : ''}" style="background:${bg};color:${fg}"><b>Aa</b>${n}</button>`).join('')}${(() => { const m = coresDoMeuTema(); return `<button data-conf="tema" data-val="meu" class="tema-meu ${conf.tema === 'meu' ? 'on' : ''}" style="background:${m['--papel']};color:${m['--tinta']}"><b>Aa</b>Do seu jeito<i style="background:${m['--acento']}"></i></button>`; })()}</div>
  ${conf.tema === 'meu' ? `<div class="meu-tema">
    <div class="meu-cores">${[['papel', 'Fundo'], ['tinta', 'Letra'], ['acento', 'Destaque']].map(([k, n]) => `<label><input type="color" data-meu="${k}" value="${coresDoMeuTema()['--' + k]}"><span>${n}</span></label>`).join('')}</div>
    <div class="paletas">${PALETAS.map(([n, p, t, a], i) => `<button data-paleta="${i}" title="${n}" style="background:${p};color:${t}"><b>Aa</b><i style="background:${a}"></i><small>${n}</small></button>`).join('')}</div>
    ${(() => { const m = coresDoMeuTema(), c = contraste(m['--papel'], m['--tinta']); return c < 4.5 ? `<p class="aviso-contraste">⚠ Pouco contraste entre o fundo e a letra (${c.toFixed(1)}:1). Pode cansar a vista.</p>` : ''; })()}
  </div>` : ''}
  ${conf.tema !== 'eink' ? `<div style="margin-top:12px">${chave('textura', 'Textura de papel', 'Um grão bem leve, como página de verdade')}</div>` : ''}</div>
  <div class="grupo"><label>Brilho</label><div class="passo"><span>☀</span><input type="range" min="0" max="1" step=".05" data-conf="escuro" value="${conf.escuro}" style="direction:rtl"><span style="font-size:20px">☀</span></div></div>
  <div class="grupo"><label>Luz quente (cansa menos à noite)</label><div class="passo"><span>❄</span><input type="range" min="0" max="1" step=".05" data-conf="quente" value="${conf.quente}"><span>🔥</span></div></div>
  ${orig ? `${chave('recorte', 'Cortar as margens brancas', 'A página fica maior na tela')}${chave('somPag', 'Som de página', 'Um "fruu" de papel ao virar')}
  <div class="grupo"><label>Páginas</label>${seg('paginas', [['auto', 'Automático'], ['uma', 'Uma'], ['duas', 'Duas']])}</div>
  <div class="grupo"><label>Virar página</label>${seg('anim', [['folhear', 'Folhear'], ['deslizar', 'Deslizar'], ['nenhuma', 'Sem efeito']])}</div>` : `
  <div class="grupo"><label>Letra</label><div class="fontes">${Object.entries(FONTES).map(([k, f]) => `<button data-conf="fonte" data-val="${k}" class="${conf.fonte === k ? 'on' : ''}" style="font-family:${f.f.replace(/"/g, "'")}">${f.n}<small>${f.d}</small></button>`).join('')}</div></div>
  <div class="grupo"><label>Tamanho da letra</label><div class="passo"><button data-passo="-1" aria-label="Diminuir">A−</button><input type="range" min="12" max="36" step="1" data-conf="tam" value="${conf.tam}"><output>${conf.tam}</output><button data-passo="1" aria-label="Aumentar">A+</button></div></div>
  <div class="grupo"><label>Espaço entre linhas</label>${seg('entre', [[1.3, 'Justo'], [1.45, 'Normal'], [1.6, 'Médio'], [1.8, 'Amplo'], [2.05, 'Bem amplo']])}</div>
  <div class="grupo"><label>Margens</label>${seg('margem', [[0, 'Mínima'], [1, 'Estreita'], [2, 'Normal'], [3, 'Larga'], [4, 'Bem larga']])}</div>
  <div class="grupo"><label>Peso da letra</label>${seg('peso', [[350, 'Fina'], [400, 'Normal'], [470, 'Média'], [560, 'Forte']])}</div>
  <div class="grupo"><label>Páginas na tela</label>${seg('paginas', [['auto', 'Automático'], ['uma', 'Uma'], ['duas', 'Duas (livro aberto)']])}</div>
  <div class="grupo"><label>Virar página</label>${seg('anim', [['folhear', 'Folhear'], ['deslizar', 'Deslizar'], ['nenhuma', 'Sem efeito']])}</div>
  <div class="grupo">
    ${chave('alinha', 'Texto justificado', 'Bordas retas dos dois lados, como em livro impresso')}
    ${chave('hif', 'Separar sílabas no fim da linha', 'Evita buracos entre as palavras')}
    ${chave('recuo', 'Recuo no começo do parágrafo', 'Desligado: espaço entre parágrafos')}
    ${chave('capitular', 'Letra capitular', 'A primeira letra do capítulo, grande')}
    ${chave('cabecalho', 'Título e número da página', 'No alto e no pé de cada página')}
    ${chave('somPag', 'Som de página', 'Um "fruu" de papel ao virar')}
    ${chave('bionico', 'Leitura biônica', 'Começo de cada palavra em negrito, para ler mais rápido')}
    ${matchMedia('(pointer: coarse)').matches ? chave('gestos', 'Gestos de toque', 'Pince para mudar a letra; deslize para cima/baixo no lado esquerdo para o brilho') : ''}
    ${document.documentElement.classList.contains('app-android') ? chave('volume', 'Virar com os botões de volume', 'Volume − avança, volume + volta') : ''}
  </div>`}
  <div class="grupo"><label>Toque na tela</label>${seg('toque', [['lados', 'Lados'], ['umamao', 'Uma mão'], ['cimabaixo', 'Cima e baixo']])}
    <div class="toque-mapa t-${conf.toque || 'lados'}" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="res" style="margin-top:6px">${{ lados: 'Esquerda volta, direita avança, o meio abre o menu.', umamao: 'Qualquer toque avança (bom para ler com uma mão). Para voltar, deslize para a direita.', cimabaixo: 'Metade de cima volta, metade de baixo avança. O centro abre o menu.' }[conf.toque || 'lados']}</div></div>
  <div class="grupo" style="text-align:center"><button class="link" data-reset>Voltar ao padrão</button></div>`;
  $$('[data-conf=alinha]', c).forEach(i => i.checked = conf.alinha === 'justify');
  c.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.reset != null) { const t = conf.tema; Object.assign(conf, PADRAO, { tema: t, ordem: conf.ordem, meta: conf.meta, metaAno: conf.metaAno, voz: conf.voz, vozVel: conf.vozVel, temaMeu: conf.temaMeu, lembrete: conf.lembrete, dificeis: conf.dificeis }); return muda(); }
    if (b.dataset.paleta != null) { const [, papel, tinta, acento] = PALETAS[+b.dataset.paleta]; conf.temaMeu = { papel, tinta, acento }; return muda(); }
    if (b.dataset.passo) { conf.tam = Math.max(12, Math.min(36, conf.tam + +b.dataset.passo)); return muda(); }
    if (b.dataset.conf) { const v = b.dataset.val; conf[b.dataset.conf] = isNaN(+v) || v === '' ? v : +v; muda(); }
  };
  c.oninput = e => { const i = e.target;
    if (i.dataset.meu) { conf.temaMeu = { ...coresDoMeuTemaBase(), [i.dataset.meu]: i.value }; salvaConf(); aplicaTema(); clearTimeout(c._tm); c._tm = setTimeout(() => { const s = c.scrollTop; montaAparencia(c); c.scrollTop = s; }, 400); return; }
    if (!i.dataset.conf || i.type === 'checkbox') return; conf[i.dataset.conf] = +i.value; if (i.dataset.conf === 'tam') i.nextElementSibling.textContent = i.value; if (['escuro', 'quente'].includes(i.dataset.conf)) { salvaConf(); aplicaLuz(); } else { clearTimeout(c._t); c._t = setTimeout(() => { salvaConf(); aplicaAparencia(true); }, 120); } };
  c.onchange = e => { const i = e.target; if (i.type !== 'checkbox') return;
    if (i.dataset.porlivro != null) { alternaAjustesDoLivro(i.checked).then(() => { const s = c.scrollTop; montaAparencia(c); c.scrollTop = s; }); return; } const k = i.dataset.conf; conf[k] = k === 'alinha' ? (i.checked ? 'justify' : 'left') : i.checked; muda(false); };
  function muda(redesenha = true) { salvaConf(); if (conf.recorte !== O._rec) { O._rec = conf.recorte; if (L.modo === 'orig' && O.doc) { O.cache.forEach(u => URL.revokeObjectURL(u)); O.cache.clear(); abreOrig(O.pag); } } aplicaAparencia(true); if (redesenha) { const s = c.scrollTop; montaAparencia(c); c.scrollTop = s; } }
}
function aplicaLuz() { const st = $('#leitor').style; st.setProperty('--quente', (conf.quente * .45).toFixed(3)); st.setProperty('--escuro', (conf.escuro * .7).toFixed(3)); }

/* ---- destaques, notas e marcadores ---- */
function montaNotas(c, aba = 'dest') {
  const D = [...L.est.destaques].sort((a, b) => a.cap - b.cap || a.a - b.a), F = [...L.est.favoritos].sort((a, b) => (a.orig ? a.p : a.cap * 1e9 + a.off) - (b.orig ? b.p : b.cap * 1e9 + b.off));
  const capT = i => esc(L.cont.caps[i]?.t || '');
  c.innerHTML = `<div class="abas-p"><button data-aba="dest" class="${aba === 'dest' ? 'on' : ''}">Destaques (${D.length})</button><button data-aba="fav" class="${aba === 'fav' ? 'on' : ''}">Marcadores (${F.length})</button></div>
  ${aba === 'dest' ? (D.length ? `<div style="display:flex;gap:8px;margin-bottom:6px;flex-wrap:wrap"><button class="btn" data-exp="md"><svg><use href="#i-baixar"/></svg>Baixar (.md)</button><button class="btn" data-exp="copia"><svg><use href="#i-copiar"/></svg>Copiar tudo</button><button class="btn" data-todosdest><svg><use href="#i-caneta"/></svg>De todos os livros</button></div>${D.map(d => `<div class="dest ${d.cor}" data-d="${d.id}"><q>${esc(d.txt)}</q>${d.nota ? `<div class="dn">✎ ${esc(d.nota)}</div>` : ''}<small>${capT(d.cap)} · ${quando(d.quando)}</small></div>`).join('')}` : `<div class="vazio-p">Selecione um trecho do livro (arraste com o mouse ou segure o dedo numa palavra) e escolha uma cor. Seus destaques e notas aparecem aqui.</div>`)
    : (F.length ? `<ul class="lista">${F.map((f, i) => `<li><button data-f="${i}"><span>🔖 ${esc(f.txt || '')}…<br><small style="color:var(--tinta2)">${f.orig ? '' : capT(f.cap) + ' · '}${quando(f.quando)}</small></span></button></li>`).join('')}</ul>` : `<div class="vazio-p">Nenhuma página marcada. Toque no marcador 🔖 no alto (ou aperte M) para marcar a página em que está.</div>`)}`;
  c.onclick = async e => {
    const ab = e.target.closest('[data-aba]'); if (ab) return montaNotas(c, ab.dataset.aba);
    const ex = e.target.closest('[data-exp]'); if (ex) return exportaDestaques(ex.dataset.exp);
    const d = e.target.closest('[data-d]'); if (d) { const x = L.est.destaques.find(z => z.id === d.dataset.d); if (x) { if (L.modo === 'orig') await trocaModo(); L.hist.push({ cap: L.cap, off: offInicioPag() }); await vaiPara(x.cap, x.a); salvaPos(); if (pertoDoFim()) fechaPaineis(); } return; }
    const f = e.target.closest('[data-f]'); if (f) { const x = F[+f.dataset.f]; if (x.orig) { if (L.modo !== 'orig') await trocaModo(); O.pag = x.p; await mostraOrig(); } else { if (L.modo === 'orig') await trocaModo(); await vaiPara(x.cap, x.off); } salvaPos(); if (pertoDoFim()) fechaPaineis(); }
  };
}
async function exportaDestaques(modo) {
  const l = L.livro, D = [...L.est.destaques].sort((a, b) => a.cap - b.cap || a.a - b.a);
  let md = `# ${l.titulo}\n${l.autor ? `*${l.autor}*\n` : ''}\n${plural(D.length, 'destaque')} · exportado da Cabeceira em ${new Date().toLocaleDateString('pt-BR')}\n`; let cap = -1;
  for (const d of D) { if (d.cap !== cap) { cap = d.cap; md += `\n## ${L.cont.caps[cap]?.t || ''}\n`; } md += `\n> ${d.txt.replace(/\n/g, ' ')}\n${d.nota ? `\n**Nota:** ${d.nota}\n` : ''}`; }
  if (modo === 'copia') { navigator.clipboard?.writeText(md).then(() => toast('Destaques copiados')); return; }
  await salvaArquivo(new Blob([md], { type: 'text/markdown' }), `${l.titulo} - destaques.md`);
}

/* ---- mais ---- */
function montaMais(c) {
  const pdfTexto = L.livro.tipo === 'pdf' && L.livro.temTexto, livro = L.modo === 'livro';
  c.innerHTML = `<div class="mais-grade">
    ${livro ? `<button data-m="voz" class="${Voz.ativo ? 'on' : ''}"><svg><use href="#i-som"/></svg>Ouvir o livro<small>Lê em voz alta e vira as páginas sozinho</small></button>
      <button data-m="cinema"><svg><use href="#i-som"/></svg>Audiolivro de cinema<small>Voz natural, palavra acesa e som que muda com a cena</small></button>
    <button data-m="rapida"><svg><use href="#i-raio"/></svg>Leitura rápida<small>Uma palavra por vez, no centro</small></button>
    <button data-m="regua" class="${conf.regua ? 'on' : ''}"><svg><use href="#i-regua"/></svg>Régua de leitura<small>Destaca só as linhas que você está lendo</small></button>
    <button data-m="dificeis" class="${conf.dificeis ? 'on' : ''}"><svg><use href="#i-dic"/></svg>Palavras difíceis<small>Sublinha as pouco comuns; um toque mostra o significado</small></button>
    ${L.livro.lang === 'pt' && (L.cont.capsOrig || (typeof ehAntigo === 'function' && ehAntigo(textoCap(L.cap) + ' ' + (L.cont.caps[L.cap + 1] ? textoCap(L.cap + 1) : '')))) ? `<button data-m="orto" class="${L.cont.capsOrig ? 'on' : ''}"><svg><use href="#i-livro"/></svg>Ortografia de hoje<small>${L.cont.capsOrig ? 'Ligada: toque para voltar à grafia original' : 'Troca “elle”, “metter”, “pharmacia” pela grafia atual'}</small></button>` : ''}
    <button data-m="mp3"><svg><use href="#i-baixar"/></svg>Capítulo em áudio<small>Grava este capítulo em MP3 com a voz natural</small></button>
    <button data-m="ia"><svg><use href="#i-dic"/></svg>Perguntar ao livro<small>Quem é, o que houve, onde parei. Sem spoiler</small></button>
    <button data-m="xray"><svg><use href="#i-pessoas"/></svg>Personagens e termos<small>Quem aparece, quantas vezes e onde</small></button>` : ''}
    ${pdfTexto ? `<button data-m="modo"><svg><use href="#i-${livro ? 'pdf' : 'livro'}"/></svg>${livro ? 'Ver páginas originais' : 'Ver como livro'}<small>${livro ? 'Do jeito que o PDF foi impresso' : 'Texto que se ajusta à tela'}</small></button>` : ''}
    ${L.livro.tipo === 'pdf' && !L.livro.temTexto ? `<button data-m="ocr"><svg><use href="#i-livro"/></svg>Transformar em livro<small>Lê as páginas escaneadas e monta o texto</small></button>` : ''}
    <button data-m="vocab"><svg><use href="#i-dic"/></svg>Meu vocabulário<small>As palavras que você consultou, para revisar</small></button>
    <button data-m="estat"><svg><use href="#i-grafico"/></svg>Meu hábito de leitura<small>Tempo, sequência e meta do dia</small></button>
    <button data-m="cheia"><svg><use href="#i-cheia"/></svg>Tela cheia<small>Só o livro (tecla F)</small></button>
    ${matchMedia('(pointer: fine)').matches ? `<button data-m="atalhos"><svg><use href="#i-raio"/></svg>Atalhos do teclado<small>Tudo sem tirar a mão do teclado (tecla ?)</small></button>` : ''}
    <button data-m="info"><svg><use href="#i-livro"/></svg>Sobre este livro<small>${esc(L.livro.tipo.toUpperCase())}${L.livro.paginas ? ` · ${L.livro.paginas} págs.` : ''}</small></button>
  </div>
  <div class="grupo"><label>Sons ambiente</label><div class="sons">${SONS.map(([k, e, n]) => `<button data-som="${k}" class="${Som.ativo === k ? 'on' : ''}"><span>${e}</span>${n}</button>`).join('')}</div>
    <div class="passo" style="margin-top:10px"><span style="font-size:13px;color:var(--tinta2)">Volume</span><input type="range" min="0" max="1" step=".05" value="${Som.vol}" id="somVol"></div></div>
  <div class="grupo"><label>Temporizador para dormir</label><div class="segm">${[[0, 'Desligado'], [15, '15 min'], [30, '30 min'], [60, '1 hora'], ['cap', 'Fim do capítulo']].map(([v, t]) => `<button data-sono="${v}" class="${String(Sono.modo) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div><div class="res" style="margin-top:6px">Para a voz e os sons quando acabar o tempo${Sono.fim ? ` · termina às ${new Date(Sono.fim).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}</div></div>`;
  c.insertAdjacentHTML('beforeend', `<div class="grupo"><label>Virar a página sozinho</label><div class="segm">${[[0, 'Desligado'], ['ritmo', 'No meu ritmo'], [20, '20 s'], [40, '40 s'], [60, '1 min']].map(([v, t]) => `<button data-auto="${v}" class="${String(L.autoVirar || 0) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div><div class="res" style="margin-top:6px">Pausa sozinho quando você abre o menu ou um painel${L.autoVirar ? ` · agora: a cada ${Math.round(segundosAuto())} s` : ''}</div></div>`);
  c.onclick = async e => {
    const m = e.target.closest('[data-m]')?.dataset.m, s = e.target.closest('[data-som]')?.dataset.som, sn = e.target.closest('[data-sono]')?.dataset.sono;
    const au = e.target.closest('[data-auto]')?.dataset.auto; if (au != null) { ligaAuto(au === 'ritmo' ? 'ritmo' : +au); return montaMais(c); }
    if (s) { tocaSom(Som.ativo === s ? null : s); return montaMais(c); }
    if (sn != null) { Sono.liga(sn === 'cap' ? 'cap' : +sn); return montaMais(c); }
    if (!m) return;
    if (m === 'cinema') return Cinema.comeca();
    if (m === 'ia') return abrePainel('ia');
    if (m === 'voz') { fechaPaineis(); Voz.ativo ? pararVoz() : iniciaVoz(); }
    else if (m === 'rapida') { fechaPaineis(); abreRapida(); }
    else if (m === 'atalhos') { fechaPaineis(); janelaAtalhos(); }
    else if (m === 'orto') { fechaPaineis(); await alternaOrtografia(); }
    else if (m === 'regua') { conf.regua = !conf.regua; salvaConf(); $('#regua').hidden = !conf.regua; posReguaPadrao(); montaMais(c); if (conf.regua) toast(innerWidth < 700 ? 'Toque na linha que está lendo para mover a régua' : 'A régua acompanha o mouse'); }
    else if (m === 'xray') abrePainel('xray');
    else if (m === 'modo') { fechaPaineis(); await trocaModo(); }
    else if (m === 'dificeis') { await alternaDificeis(); montaMais(c); }
    else if (m === 'mp3') { fechaPaineis(); capituloEmMP3(); }
    else if (m === 'vocab') janelaVocab();
    else if (m === 'ocr') { fechaPaineis(); transformaEscaneado(L.id); }
    else if (m === 'estat') estatisticas();
    else if (m === 'cheia') telaCheia();
    else if (m === 'info') { fechaPaineis(); menuLivro(L.id); }
  };
  $('#somVol').oninput = e => { Som.vol = +e.target.value; localStorage.setItem('cabeceira.somVol', Som.vol); if (Som.master) Som.master.gain.setTargetAtTime(Som.vol * .9 * (Som.forca || 1), Som.ctx.currentTime, .1); };
}

/* ---------------- dicionário e Wikipédia ---------------- */
async function abreDicionario(palavra, rect, aba = 'dic') {
  palavra = (palavra || '').trim(); if (!palavra) return;
  const lang = (L.livro?.lang || 'pt').slice(0, 2);
  const curta = palavra.split(/\s+/).length <= 3;
  const cab = `<h4>${esc(palavra)}</h4><div class="abas">${curta ? `<button data-aba="dic" class="${aba === 'dic' ? 'on' : ''}">Dicionário</button>` : ''}<button data-aba="wiki" class="${aba === 'wiki' ? 'on' : ''}">Wikipédia</button><a class="btn" style="margin-left:auto;padding:4px 10px;font-size:12.5px;border:0" target="_blank" rel="noopener" href="https://translate.google.com/?sl=auto&tl=pt&op=translate&text=${encodeURIComponent(palavra)}">Traduzir ↗</a></div>`;
  if (!curta) aba = 'wiki';
  mostraPop(rect, cab + '<div id="dicCorpo"><div class="carregando">Procurando…</div></div>');
  const pop = $('#pop');
  pop.onclick = e => { const a = e.target.closest('[data-aba]'); if (a) { e.stopPropagation(); abreDicionario(palavra, rect, a.dataset.aba); } if (e.target.closest('[data-vocab]')) { e.stopPropagation(); $('#pop').hidden = true; janelaVocab(); return; } const lm = e.target.closest('.lema'); if (lm) { e.stopPropagation(); abreDicionario(lm.dataset.p, rect); } };
  const corpo = () => $('#dicCorpo');
  if (!navigator.onLine) { corpo().innerHTML = '<p>Sem internet agora. O dicionário e a Wikipédia precisam de conexão.</p>'; return; }
  try {
    if (aba === 'dic') {
      let r = null;
      const pl = palavra.toLowerCase(), sing = lang !== 'pt' || pl.includes(' ') ? [] : [ // plural e feminino → a forma do dicionário
        [/ões$/, 'ão'], [/ães$/, 'ão'], [/ais$/, 'al'], [/éis$/, 'el'], [/óis$/, 'ol'], [/is$/, 'il'], [/ns$/, 'm'], [/(r|z|s)es$/, '$1'], [/s$/, ''], [/as$/, 'o'], [/a$/, 'o']
      ].filter(([re]) => re.test(pl)).map(([re, s]) => pl.replace(re, s)).filter(x => x.length > 2);
      for (const v of [...new Set([pl, palavra, palavra[0].toUpperCase() + palavra.slice(1).toLowerCase(), ...sing])]) { try { r = await wikcionario(v, lang); } catch { break; } if (r?.length) break; } // Wikcionário fora do ar ou recusando: tenta o outro dicionário
      if (!r?.length && lang === 'pt') r = await dicAberto(palavra.toLowerCase());
      // "velhas" = "feminino plural de velho": mostra também o significado de "velho"
      const FORMA = /\b(plural|feminino|masculino|singular|pessoa|particípio|gerúndio|infinitivo|indicativo|subjuntivo|imperativo|diminutivo|aumentativo|superlativo)\b/i;
      const defs = r?.flatMap(c => c.defs) || [];
      if (defs.length && defs.every(d => FORMA.test(d.t) && d.t.replace(/<[^>]+>/g, '').length < 140)) {
        const lema = defs.map(d => d.t.match(/data-p="([^"]+)"/)?.[1]).find(x => x && x.toLowerCase() !== pl);
        const r2 = lema && await wikcionario(lema, lang).catch(() => null);
        if (r2?.length) { const f = r.fonte; r = [...r2.map(c => ({ classe: `${lema} · ${c.classe}`, defs: c.defs })), ...r]; r.fonte = f; }
      }
      if (pop.hidden || !corpo()) return;
      const guardou = r?.length && typeof guardaPalavra === 'function' && guardaPalavra(palavra, r) !== false;
      corpo().innerHTML = r?.length ? r.map(cl => `<div class="classe">${esc(cl.classe)}</div><ol>${cl.defs.slice(0, 8).map(d => `<li>${d.t}${d.ex.slice(0, 1).map(x => `<span class="ex">${x}</span>`).join('')}</li>`).join('')}</ol>`).join('') + `<div class="rodape-pop">Fonte: ${r.fonte || 'Wikcionário'}${guardou && palavra.split(/\s+/).length <= 2 ? ' · <button class="lema" data-vocab>★ guardada no seu vocabulário</button>' : ''}</div>`
        : `<p>Não achei "${esc(palavra)}" no dicionário.</p><div class="rodape-pop"><button class="btn" data-aba="wiki">Ver na Wikipédia</button></div>`;
    } else {
      const j = await (await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(palavra.replace(/ /g, '_'))}`)).json();
      if (pop.hidden || !corpo()) return;
      if (!j.extract) { corpo().innerHTML = `<p>Nada sobre "${esc(palavra)}" na Wikipédia.</p>`; return; }
      corpo().innerHTML = `${j.thumbnail ? `<img class="wiki" src="${esc(j.thumbnail.source)}" alt="">` : ''}${j.description ? `<div class="sub">${esc(j.description)}</div>` : ''}<p>${esc(j.extract)}</p><div class="rodape-pop"><a href="${esc(j.content_urls?.desktop?.page || '#')}" target="_blank" rel="noopener">Ler o artigo completo ↗</a></div>`;
    }
  } catch (e) { if (corpo()) corpo().innerHTML = '<p>Não consegui consultar agora. Tente de novo daqui a pouco.</p>'; }
}
const _dic = new Map();
async function wikcionario(p, lang) {
  const k = lang + ':' + p; if (_dic.has(k)) return _dic.get(k);
  const j = await (await fetch(`https://pt.wiktionary.org/w/api.php?action=parse&format=json&origin=*&redirects=1&prop=wikitext&page=${encodeURIComponent(p)}`)).json();
  const w = j?.parse?.wikitext?.['*']; const r = w ? lerWikitexto(w, lang) || (lang !== 'pt' ? lerWikitexto(w, 'pt') : null) : null;
  _dic.set(k, r); return r;
}
function lerWikitexto(w, lang) {
  const marca = `{{-${lang}-}}`; let i = w.indexOf(marca); if (i < 0) return null;
  let s = w.slice(i + marca.length); const f = s.search(/\n=\s*\{\{-[a-z]{2,3}-\}\}\s*=/); if (f > 0) s = s.slice(0, f);
  const classes = []; let atual = null;
  for (const l of s.split('\n')) {
    const h = l.match(/^(={2,4})\s*(.+?)\s*\1\s*$/);
    if (h) { const nome = h[2].replace(/<sup>[\s\S]*?<\/sup>|<[^>]+>/gi, '').replace(/\{\{([^|}]+)(?:\|[^}]*)?\}\}/g, '$1').replace(/[[\]]/g, '').trim(); atual = /substantivo|verbo|adjetivo|advérbio|pronome|preposição|conjunção|interjeição|numeral|artigo|locução|forma|contração|expressão|sigla|abreviatura|frase|nome próprio|prefixo|sufixo/i.test(nome) && !/tradu|etimolog|pronún|ver também|referên|sinôn|antôn|conjugação|declinação/i.test(nome) ? { classe: nome, defs: [] } : null; if (atual) classes.push(atual); continue; }
    if (!atual) continue;
    if (/^#\s*[^:*#]/.test(l)) { const t = limpaWiki(l.replace(/^#\s*/, '')); if (t.replace(/<[^>]+>/g, '').trim()) atual.defs.push({ t, ex: [] }); }
    else if (/^#:\s*/.test(l) && atual.defs.length) atual.defs[atual.defs.length - 1].ex.push(limpaWiki(l.replace(/^#:\s*/, '')));
  }
  const r = []; for (const c of classes.filter(c => c.defs.length)) { const ig = r.find(x => x.classe.toLowerCase() === c.classe.toLowerCase()); if (ig) ig.defs.push(...c.defs); else r.push(c); } // a mesma classe duas vezes (substantivo¹, substantivo²) vira uma só
  return r.length ? r : null;
}
function limpaWiki(s) {
  s = s.replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  for (let k = 0; k < 4; k++) s = s.replace(/\{\{(?:escopo2?|escopo\|[a-z]{2,3})\|([^{}]*)\}\}/gi, (_, a) => '(' + a.split('|').filter(x => !/^[a-z]{2,3}$/.test(x)).join(', ') + ') ').replace(/\{\{(?:l|link|w|termo|m)\|(?:[a-z]{2,3}\|)?([^|{}]+)[^{}]*\}\}/gi, '[[$1]]').replace(/\{\{[^{}]*\}\}/g, '');
  s = esc(s.replace(/<[^>]+>/g, ''));
  s = s.replace(/\[\[(?:[^\]|]*:)?([^\]|]+)\|([^\]]+)\]\]/g, (_, a, b) => `<button class="lema" data-p="${a}">${b}</button>`).replace(/\[\[([^\]|:]+)\]\]/g, (_, a) => `<button class="lema" data-p="${a}">${a}</button>`).replace(/\[\[[^\]]*\]\]/g, '');
  return s.replace(/\(\s*[,\s]*\)\s*/g, '').replace(/&#39;&#39;&#39;(.+?)&#39;&#39;&#39;/g, '<b>$1</b>').replace(/&#39;&#39;(.+?)&#39;&#39;/g, '<i>$1</i>').replace(/\s+/g, ' ').trim();
}
async function dicAberto(p) {
  try {
    const j = await (await fetch(`https://api.dicionario-aberto.net/word/${encodeURIComponent(p)}`)).json(); if (!j?.length) return null;
    const out = []; for (const e of j.slice(0, 2)) { const d = new DOMParser().parseFromString(e.xml, 'application/xml'); for (const s of d.querySelectorAll('sense')) { const g = s.querySelector('gramGrp')?.textContent.trim() || ''; const def = (s.querySelector('def')?.textContent || '').trim().split('\n').map(x => x.replace(/_/g, '').trim()).filter(Boolean); if (def.length) out.push({ classe: g || 'definição', defs: def.map(t => ({ t: esc(t), ex: [] })) }); } }
    out.fonte = 'Dicionário Aberto (dicionário antigo, ortografia de 1913)'; return out.length ? out : null;
  } catch { return null; }
}

/* ---------------- ouvir (voz) ---------------- */
const Voz = { ativo: false, pausado: false, frases: [], i: 0, u: null };
window.Voz = Voz;
function segmentosDoCap() { // trechos de texto por bloco (parágrafo, título…), para frases não se juntarem
  const segs = []; let atual = null, blocoAnt = null;
  const { nos, ini } = L.idx;
  for (let k = 0; k < nos.length; k++) {
    const bl = nos[k].parentElement.closest('p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, td, th, dd, dt, pre, div') || fluxo();
    if (bl !== blocoAnt) { if (atual) segs.push(atual); atual = { a: ini[k], b: ini[k] + nos[k].data.length }; blocoAnt = bl; }
    else atual.b = ini[k] + nos[k].data.length;
  }
  if (atual) segs.push(atual); return segs;
}
function frasesDoCap() {
  const t = textoCap(L.cap), out = [];
  for (const s of segmentosDoCap()) {
    for (const [ini, fim] of cortaFrases(t.slice(s.a, s.b))) {
      let a = s.a + ini, b = s.a + fim; while (a < b && /\s/.test(t[a])) a++; while (b > a && /\s/.test(t[b - 1])) b--; if (b - a < 1 || !/[\p{L}\d]/u.test(t.slice(a, b))) continue;
      while (b - a > 280) { const parte = t.slice(a, a + 260), k = Math.max(parte.lastIndexOf(', '), parte.lastIndexOf('; '), parte.lastIndexOf(' — ')); const corte = k > 80 ? a + k + 1 : a + parte.lastIndexOf(' '); if (corte <= a) break; out.push({ a, b: corte }); a = corte; while (a < b && /\s/.test(t[a])) a++; }
      out.push({ a, b });
    }
  }
  return out;
}
/* voz natural: Kokoro, que roda no próprio aparelho (voz-natural.js, num Worker; no PC e no Android, com o motor nativo) */
const VN = {
  motor: d => window.CabeceiraPC?.motorVoz ? CabeceiraPC.motorVoz(d) : MotorVoz(d),
  get junto() { return !!(window.CabeceiraPC?.motorVoz || window.MotorVoz); }, // no PC e no Android já vem junto e usa o motor nativo; no site precisa baixar e é lenta
  ritmo: 0, avisou: false, // quantos segundos de fala saem por segundo de cálculo neste aparelho
  mede(r) { if (!r?.ms) return; const x = r.pcm.length / r.sr / (r.ms / 1000); VN.ritmo = VN.ritmo ? VN.ritmo * .7 + x * .3 : x; if (++VN.falou > 4 && VN.ritmo < 1 && !VN.avisou) { VN.avisou = true; toast('Este aparelho é lento para a voz natural. Se ela travar, toque no nome da voz e escolha uma voz do aparelho', 8000); } },
  falou: 0,
  vozes: [{ id: 'kk-pm_alex', n: 'Alex', d: 'homem' }, { id: 'kk-pf_dora', n: 'Dora', d: 'mulher' }, { id: 'kk-pm_santa', n: 'Santa', d: 'homem' }],
  w: null, n: 0, esperas: new Map(), ctx: null, src: null, seq: 0, fila: new Map(),
  usando: () => (conf.voz || '').startsWith('piper:'),
  id: () => conf.voz.slice(6),
  nome: id => VN.vozes.find(v => v.id === (id || VN.id()))?.n || 'natural',
  pede(m, prog) {
    if (!VN.w) { VN.w = new Worker('voz-natural.js'); VN.w.onmessage = ({ data }) => {
      if (data.nativo) { const w = VN.w, volta = r => w.postMessage({ tipo: 'nativo', n: data.nativo, ...r }); return VN.motor({ ids: data.ids, estilo: data.estilo, vel: data.vel }).then(volta, err => volta({ erro: String(err?.message || err) })); }
      const e = VN.esperas.get(data.id); if (!e) return; if (data.prog) return e.prog?.(data.prog); VN.esperas.delete(data.id); data.erro ? e.erro(new Error(data.erro)) : e.ok(data); }; }
    return new Promise((ok, erro) => { const id = ++VN.n; VN.esperas.set(id, { ok, erro, prog }); VN.w.postMessage({ ...m, id }); });
  },
  liga() { try { VN.ctx ||= new AudioContext(); if (VN.ctx.state !== 'running') VN.ctx.resume(); } catch { } }, // precisa ser no toque do usuário
  audio(i) { // áudio da frase i: sintetiza uma vez e guarda (as cinco próximas vão sendo preparadas antes)
    const f = Voz.frases[i]; if (!f) return Promise.resolve(null);
    const k = `${L.cap}|${i}|${conf.vozVel}|${conf.voz}`; if (VN.fila.has(k)) return VN.fila.get(k);
    const p = VN.pede({ tipo: 'fala', voz: VN.id(), texto: textoCap(L.cap).slice(f.a, f.b), vel: conf.vozVel, gen: VN.seq, lingua: (L.livro?.lang || 'pt').slice(0, 2) });
    p.then(r => { p.ok = true; VN.mede(r); }, () => VN.fila.delete(k)); VN.fila.set(k, p);
    if (VN.fila.size > 10) for (const kk of [...VN.fila.keys()].slice(0, VN.fila.size - 10)) VN.fila.delete(kk);
    return p;
  },
  async toca(i) {
    const meu = VN.seq, r = await VN.audio(i);
    if (meu !== VN.seq) return false; if (!r) return true;
    VN.liga(); const ctx = VN.ctx, b = ctx.createBuffer(1, r.pcm.length, r.sr); b.copyToChannel(r.pcm, 0);
    return new Promise(ok => { const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.onended = () => { if (VN.src === s) VN.src = null; ok(meu === VN.seq); }; VN.src = s; s.start(); const t0 = ctx.currentTime, f = Voz.frases[i], atraso = ctx.outputLatency || ctx.baseLatency || 0; if (f && window.Cinema) Cinema.segue(temposDasPalavras(textoCap(L.cap).slice(f.a, f.b), f.a, r), () => ctx.currentTime - t0 - atraso, () => VN.src === s); });
  },
  para() { // interrompe: o que estava na fila e ainda não ficou pronto é descartado
    VN.seq++; VN.w?.postMessage({ tipo: 'gen', gen: VN.seq });
    for (const [k, p] of VN.fila) if (!p.ok) VN.fila.delete(k);
    const s = VN.src; VN.src = null; try { s?.stop(); } catch { }
  },
  tem: id => VN.pede({ tipo: 'tem', voz: id }),
  async baixa(id) {
    const t = await VN.tem(id); if (t.ok) return true;
    const mb = Math.round(t.falta / 1048576);
    const sim = await dialogo({ titulo: 'Baixar as vozes naturais?', html: `<p>São vozes feitas por inteligência artificial que rodam <b>dentro do seu aparelho</b> e funcionam sem internet depois de baixadas.</p><p>Tamanho: uns <b>${mb} MB</b>, só uma vez, e já vêm as três. Melhor baixar no Wi-Fi.</p><p class="res">Aqui elas podem demorar entre uma frase e outra. No <b>programa para Windows</b> e no <b>app Android</b> elas são mais rápidas e já vêm junto.</p>`, botoes: [{ t: 'Agora não', v: false }, { t: 'Baixar', v: true, pri: true }] });
    if (!sim) return false;
    prep('Baixando a voz natural…', 'Começando…', 0);
    try {
      await VN.pede({ tipo: 'prepara', voz: id }, p => prep('Baixando a voz natural…', `${(p.feito / 1048576).toFixed(0)} de ${(p.total / 1048576).toFixed(0)} MB`, p.total ? p.feito / p.total : null));
      prep(false); toast('Vozes naturais prontas. Funcionam sem internet 🎧', 4000); return true;
    } catch (e) { prep(false); toast('Não consegui baixar a voz: ' + e.message, 5000); return false; }
  }
};
window.VN = VN;
// vozes de versões antigas (Faber, Cadu…): no PC e no Android viram a nova; no site, volta a voz do aparelho
const vozAntiga = () => { if ((conf.voz || '').startsWith('piper:') && !VN.vozes.some(v => 'piper:' + v.id === conf.voz)) { conf.voz = VN.junto ? 'piper:' + VN.vozes[0].id : ''; salvaConf(); } };
function calaVoz() { try { speechSynthesis.cancel(); } catch { } VN.para(); window.Cinema?.apaga(); }
async function escolheVoz(v) {
  if (v.startsWith('piper:')) { VN.liga(); if (!await VN.baixa(v.slice(6))) return; }
  conf.voz = v; salvaConf(); if (Voz.ativo) { calaVoz(); atualizaVozUI(); if (!Voz.pausado) falaFrase(); }
}
function vozes() { if (!('speechSynthesis' in window)) return []; const v = speechSynthesis.getVoices(), lang = (L.livro?.lang || 'pt').slice(0, 2); const da = v.filter(x => x.lang.toLowerCase().startsWith(lang)); const pont = x => (/natural|neural|online|premium|enhanced/i.test(x.name) ? 4 : 0) + (/google/i.test(x.name) ? 2 : 0) + (/br/i.test(x.lang) ? 1 : 0); return da.sort((a, b) => pont(b) - pont(a)); }
async function iniciaVoz(off) {
  vozAntiga(); if (L.modo !== 'livro') { toast('A leitura em voz alta funciona no modo livro'); return; }
  // no PC e no Android, a primeira leitura já começa com a voz natural
  if (VN.junto && !conf.voz && !localStorage.getItem('cabeceira.vozNova')) { conf.voz = 'piper:' + VN.vozes[0].id; salvaConf(); } try { localStorage.setItem('cabeceira.vozNova', '1'); } catch { }
  if (VN.usando()) { VN.liga(); if (!(await VN.tem(VN.id()).catch(() => ({}))).ok && !await VN.baixa(VN.id())) { conf.voz = ''; salvaConf(); } }
  if (!VN.usando()) {
    if (!('speechSynthesis' in window)) { toast('Seu navegador não tem leitura em voz alta'); return; }
    if (!speechSynthesis.getVoices().length) await new Promise(r => { speechSynthesis.onvoiceschanged = r; setTimeout(r, 1200); });
    if (!vozes().length) { toast('Não achei uma voz no idioma do livro neste aparelho'); }
  }
  calaVoz();
  if (!VN.usando() && !localStorage.getItem('cabeceira.dicaVoz')) { localStorage.setItem('cabeceira.dicaVoz', '1'); setTimeout(() => toast('Dica: toque no nome da voz para conhecer as novas vozes naturais 🎧', 6000), 1500); }
  Voz.ativo = true; Voz.pausado = false; Voz.frases = frasesDoCap();
  const ini = off ?? offInicioPag(); Voz.i = Math.max(0, Voz.frases.findIndex(f => f.b > ini));
  $('#voz').hidden = false; atualizaVozUI(); falaFrase();
}
function falaFrase() {
  if (!Voz.ativo || Voz.pausado) return;
  const f = Voz.frases[Voz.i]; if (!f) return proximoCapVoz();
  const segue = () => { try { CSS.highlights.set('voz', new Highlight(rangeDe(f.a, f.b))); } catch { } const col = colDoOff(f.a); if (col >= L.pag + L.n || col < L.pag) { L.pag = Math.floor(col / L.n) * L.n; anima(col > L.pag ? 1 : -1, () => posiciona()).then(() => { registraLeitura(); salvaPos(); }); } };
  window.Cinema?.apaga(); window.Cinema?.frase(Voz.i);
  if (VN.usando()) { // voz natural: toca esta frase e já vai preparando as próximas
    if (VN.src) VN.para();
    const meu = VN.seq, i = Voz.i; Voz.u = null; segue();
    VN.toca(i).then(ok => { if (!ok || meu !== VN.seq || !Voz.ativo || Voz.pausado || Voz.i !== i) return; Voz.i++; if (Sono.acabou()) { pararVoz(); Sono.dorme(); return; } falaFrase(); })
      .catch(e => { if (/cancelado/.test(e.message) || meu !== VN.seq) return; toast('A voz natural falhou, usando a voz do aparelho', 4000); console.warn(e); conf.voz = ''; salvaConf(); atualizaVozUI(); falaFrase(); });
    for (let k = 1; k <= 5; k++) VN.audio(i + k).catch(() => { });
    return;
  }
  try { speechSynthesis.cancel(); } catch { }
  const u = new SpeechSynthesisUtterance(textoCap(L.cap).slice(f.a, f.b)), vs = vozes();
  u.voice = vs.find(v => v.name === conf.voz) || vs[0] || null; u.lang = u.voice?.lang || L.livro.lang || 'pt-BR'; u.rate = conf.vozVel;
  u.onend = () => { if (Voz.u === u && Voz.ativo && !Voz.pausado) { Voz.i++; if (Sono.acabou()) { pararVoz(); Sono.dorme(); return; } falaFrase(); } };
  u.onerror = e => { if (Voz.u === u && !/interrupted|canceled/.test(e.error)) { Voz.i++; setTimeout(falaFrase, 50); } };
  u.onboundary = e => { if (Voz.u !== u || e.name !== "word" || !window.Cinema) return; const n = e.charLength || (textoCap(L.cap).slice(f.a + e.charIndex, f.b).match(/^\S+/)?.[0].length || 1); Cinema.acende(f.a + e.charIndex, f.a + e.charIndex + n); };
  Voz.u = u; segue();
  speechSynthesis.speak(u);
}
async function proximoCapVoz() {
  if (L.cap >= L.cont.caps.length - 1) { pararVoz(); toast('Fim do livro'); return; }
  if (Sono.modo === 'cap') { pararVoz(); Sono.dorme(); return; }
  await anima(1, async () => { await carregaCap(L.cap + 1); L.pag = 0; posiciona(); });
  Voz.frases = frasesDoCap(); Voz.i = 0; salvaPos(); atualizaVozUI(); falaFrase();
}
function pararVoz() { if (!Voz.ativo) return; Voz.ativo = false; Voz.u = null; calaVoz(); try { CSS.highlights.delete('voz'); } catch { } window.Cinema?.para(); $('#voz').hidden = true; }
function atualizaVozUI() { const v = vozes().find(x => x.name === conf.voz) || vozes()[0]; $('#vzInfo').textContent = `${VN.usando() ? VN.nome() + ' (natural)' : v ? v.name.replace(/Microsoft |Google |\(.*?\)|Online|Natural/g, '').trim() : 'voz do sistema'} · ${L.cont.caps[L.cap].t || ''}`; $('#vzVel').textContent = conf.vozVel.toFixed(1).replace('.', ',') + '×'; $('#vzPlay use').setAttribute('href', Voz.pausado ? '#i-play' : '#i-pausa'); window.Cinema?.mostra(); }
$('#vzPlay').onclick = () => { Voz.pausado = !Voz.pausado; if (VN.usando()) VN.liga(); if (Voz.pausado) { calaVoz(); window.Cinema?.para(); } else falaFrase(); atualizaVozUI(); };
$('#vzPara').onclick = pararVoz;
$('#vzMenos').onclick = () => { conf.vozVel = Math.max(.5, +(conf.vozVel - .1).toFixed(1)); salvaConf(); atualizaVozUI(); if (!Voz.pausado) falaFrase(); };
$('#vzMais').onclick = () => { conf.vozVel = Math.min(3, +(conf.vozVel + .1).toFixed(1)); salvaConf(); atualizaVozUI(); if (!Voz.pausado) falaFrase(); };
async function escolhaDeVoz() {
  vozAntiga(); const vs = vozes(), st = await VN.tem(VN.vozes[0].id).catch(() => ({})), mbN = Math.round((st.falta || 0) / 1048576);
  const nat = VN.vozes.map(v => `<button data-v="piper:${v.id}" class="${conf.voz === 'piper:' + v.id ? 'on' : ''}">${v.n}<small>${v.d} · ${st.embutida ? 'já vem no programa' : st.ok ? 'baixada' : `baixar ~${mbN} MB`}</small>${st.ok && !st.embutida ? `<span class="vz-apaga" data-apaga="${v.id}" title="Apagar do aparelho" role="button" aria-label="Apagar a voz ${v.n}">✕</span>` : ''}</button>`).join('');
  const sis = vs.slice(0, 14).map(x => `<button data-v="${esc(x.name)}" class="${x.name === conf.voz ? 'on' : ''}">${esc(x.name)}<small>${esc(x.lang)}</small></button>`).join('');
  await dialogo({ titulo: 'Escolha a voz', html: `<div class="rot">Vozes naturais <span class="selo-voz">NOVO</span></div><p class="vz-expl">Feitas por inteligência artificial e rodando dentro do aparelho: funcionam sem internet.${VN.junto ? '' : ' Baixa uma vez.'}${VN.ritmo ? ` Velocidade neste aparelho: ${VN.ritmo.toFixed(1).replace('.', ',')}×${VN.ritmo < 1 ? ' (abaixo de 1× ela trava)' : ''}.` : ''}</p><div class="fontes vz-lista">${nat}</div>${sis ? `<div class="rot" style="margin-top:16px">Vozes do aparelho</div><div class="fontes vz-lista">${sis}</div>` : ''}`, botoes: [{ t: 'Fechar', v: false }] });
}
$('.vz-info').onclick = escolhaDeVoz;
$('#dlg').addEventListener('click', async e => {
  const a = e.target.closest('[data-apaga]');
  if (a) { e.stopPropagation(); const id = a.dataset.apaga; $('#dlg').close(); if (VN.usando()) { if (Voz.ativo) calaVoz(); conf.voz = ''; salvaConf(); } await VN.pede({ tipo: 'apaga', voz: id }); toast('Vozes naturais apagadas do aparelho'); if (Voz.ativo) { atualizaVozUI(); if (!Voz.pausado) falaFrase(); } return; }
  const b = e.target.closest('[data-v]'); if (b) { $('#dlg').close(); await escolheVoz(b.dataset.v); if (Voz.ativo) atualizaVozUI(); }
});

/* ---------------- temporizador para dormir ---------------- */
const Sono = {
  modo: 0, fim: 0, t: null,
  liga(m) { this.modo = m; clearTimeout(this.t); this.fim = typeof m === 'number' && m > 0 ? Date.now() + m * 60000 : 0; if (this.fim) this.t = setTimeout(() => { if (!Voz.ativo) this.dorme(); }, m * 60000 + 500); if (m) toast(m === 'cap' ? 'Para no fim do capítulo' : `Para em ${m} minutos`); },
  acabou() { return this.fim && Date.now() > this.fim; },
  dorme() { this.modo = 0; this.fim = 0; tocaSom(null); L.autoVirar = 0; /* não segue virando páginas com você dormindo */ toast('Boa noite 🌙 Sua página ficou guardada', 4000); salvaPos(true); }
};

/* ---------------- leitura rápida (uma palavra por vez) ---------------- */
const R = { pal: [], i: 0, rodando: false, t: null };
function palavrasDoCap() {
  const t = textoCap(L.cap), out = [];
  for (const s of segmentosDoCap()) { const re = /\S+/g, seg = t.slice(s.a, s.b); let m, ult = null; while ((m = re.exec(seg))) { ult = { a: s.a + m.index, b: s.a + m.index + m[0].length, w: m[0] }; out.push(ult); } if (ult) ult.fimPar = true; }
  return out;
}
function abreRapida() {
  if (L.modo !== 'livro') { toast('A leitura rápida funciona no modo livro'); return; }
  pararVoz(); R.pal = palavrasDoCap(); const off = offInicioPag(); R.i = Math.max(0, R.pal.findIndex(p => p.a >= off));
  $('#rapida').hidden = false; $('#rpPpm').value = conf.ppm; $('#rpPpmV').textContent = conf.ppm + ' palavras/min';
  mostraPalavra(); R.rodando = false; setTimeout(() => alternaRapida(true), 700);
}
function mostraPalavra() {
  const p = R.pal[R.i]; if (!p) return;
  const w = p.w, n = w.replace(/[^\p{L}\d]/gu, '').length, orp = n <= 1 ? 0 : n <= 5 ? 1 : n <= 9 ? 2 : n <= 13 ? 3 : 4;
  let k = 0, letras = 0; for (; k < w.length; k++) { if (/[\p{L}\d]/u.test(w[k])) { if (letras === orp) break; letras++; } } if (k >= w.length) k = 0;
  $('.rp-a').textContent = w.slice(0, k); $('.rp-o').textContent = w[k] || ''; $('.rp-b').textContent = w.slice(k + 1);
  // contexto: a frase atual
  let a = R.i; while (a > 0 && !/[.!?…]["'”»)]*$/.test(R.pal[a - 1].w) && !R.pal[a - 1].fimPar && R.i - a < 30) a--;
  let b = R.i; while (b < R.pal.length - 1 && !/[.!?…]["'”»)]*$/.test(R.pal[b].w) && !R.pal[b].fimPar && b - R.i < 30) b++;
  $('#rpCtx').innerHTML = R.pal.slice(a, b + 1).map((x, j) => a + j === R.i ? `<b>${esc(x.w)}</b>` : esc(x.w)).join(' ');
  const restam = R.pal.length - R.i; $('#rpInfo').textContent = `${esc(L.cont.caps[L.cap].t || '')} · faltam ${fmtMin(restam / conf.ppm)} no capítulo`;
}
function passoRapida() {
  if (!R.rodando) return; const p = R.pal[R.i];
  if (!p) return;
  const base = 60000 / conf.ppm, w = p.w;
  const f = (w.length > 8 ? 1.25 : 1) * (/[.!?…]["'”»)]*$/.test(w) ? 2.1 : /[,;:—]$/.test(w) ? 1.45 : 1) * (p.fimPar ? 2.4 : 1);
  R.t = setTimeout(async () => {
    R.i++;
    if (R.i >= R.pal.length) { if (L.cap < L.cont.caps.length - 1) { await carregaCap(L.cap + 1); L.pag = 0; posiciona(); R.pal = palavrasDoCap(); R.i = 0; } else { alternaRapida(false); toast('Fim do livro'); return; } }
    mostraPalavra(); passoRapida();
  }, base * f);
}
function alternaRapida(on = !R.rodando) { R.rodando = on; clearTimeout(R.t); $('#rpPlay use').setAttribute('href', on ? '#i-pausa' : '#i-play'); if (on) passoRapida(); }
function pulaFrase(d) { clearTimeout(R.t); let i = R.i + (d > 0 ? 1 : -2); if (d > 0) { while (i < R.pal.length - 1 && !/[.!?…]["'”»)]*$/.test(R.pal[i - 1]?.w || '') && !R.pal[i - 1]?.fimPar) i++; } else { while (i > 0 && !/[.!?…]["'”»)]*$/.test(R.pal[i - 1].w) && !R.pal[i - 1].fimPar) i--; } R.i = Math.max(0, Math.min(R.pal.length - 1, i)); mostraPalavra(); if (R.rodando) passoRapida(); }
async function fechaRapida() { if ($('#rapida').hidden) return; alternaRapida(false); $('#rapida').hidden = true; const p = R.pal[R.i]; if (p) { await vaiPara(L.cap, p.a); salvaPos(); } }
function teclaRapida(e) { if (e.key === ' ') { e.preventDefault(); alternaRapida(); } else if (e.key === 'ArrowRight') pulaFrase(1); else if (e.key === 'ArrowLeft') pulaFrase(-1); else if (e.key === 'Escape') fechaRapida(); else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { conf.ppm = Math.max(150, Math.min(900, conf.ppm + (e.key === 'ArrowUp' ? 25 : -25))); $('#rpPpm').value = conf.ppm; $('#rpPpmV').textContent = conf.ppm + ' palavras/min'; salvaConf(); } }
$('#rpPlay').onclick = () => alternaRapida(); $('#rpSai').onclick = fechaRapida; $('#rpVolta').onclick = () => pulaFrase(-1); $('#rpVai').onclick = () => pulaFrase(1);
$('#rpPpm').oninput = e => { conf.ppm = +e.target.value; $('#rpPpmV').textContent = conf.ppm + ' palavras/min'; salvaConf(); };
$('.rp-centro').onclick = () => alternaRapida();

/* ---------------- régua de leitura ---------------- */
function posRegua(y) {
  const alt = Math.round((conf.tam * (FONTES[conf.fonte]?.k || 1)) * conf.entre * 2.3);
  $('#regua .r-cima').style.height = Math.max(0, y - alt / 2) + 'px'; $('#regua .r-baixo').style.top = (y + alt / 2) + 'px';
}
function posReguaPadrao() { const r = $('#clip').getBoundingClientRect(); posRegua(r.top + r.height * .3); }
$('#mesa').addEventListener('pointermove', e => { if (conf.regua && e.pointerType === 'mouse') posRegua(e.clientY); });
$('#mesa').addEventListener('pointerdown', e => { if (conf.regua && e.pointerType !== 'mouse') { const x = e.clientX / innerWidth; if (x > .28 && x < .72) posRegua(e.clientY); } });

/* ---------------- personagens e termos (raio-x) ---------------- */
const NAO_NOMES = new Set('a o as os um uma uns umas e é eu tu ele ela eles elas nós vós você vocês meu minha seu sua nosso nossa este esta esse essa isto isso aquilo aquele aquela que quem qual quando onde como porque porém mas mais nem não sim se já ainda também depois antes então assim agora aqui ali lá hoje ontem amanhã sempre nunca tudo nada todo toda todos todas cada outro outra muito muita pouco pois logo talvez enfim sobre entre contra para pelo pela pelos pelas com sem sob desde até após na no nas nos da do das dos de em por ao aos à às num numa capítulo parte livro página sr sra senhor senhora dona dom deus jesus cristo the and of to in that it is was he she they you we this with for não. oh ah eis vamos sei era foi ser estar ter tem tinha havia há fim primeiro primeira segundo segunda janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro domingo segunda terça quarta quinta sexta sábado'.split(' '));
async function montaXray(c) {
  if (!L.xray) {
    c.innerHTML = '<div class="carregando">Lendo o livro inteiro para achar nomes…</div>'; await espera(30);
    const termos = new Map(), re = /(?<![\p{L}\d'’-])(\p{Lu}[\p{Ll}’']+(?:[ -](?:d[aeo]s?\s|von\s|van\s|de\s)?\p{Lu}[\p{Ll}’']+){0,3})/gu;
    for (let i = 0; i < L.cont.caps.length; i++) {
      const t = textoCap(i); let m;
      while ((m = re.exec(t))) {
        const nome = m[1].replace(/[’']s$/, ''); if (nome.length < 3) continue;
        const antes = t.slice(Math.max(0, m.index - 4), m.index), inicio = m.index === 0 || /[.!?…:—–"“«]\s*$|^\s*$/.test(antes) || /[.!?…]["'”»)]?\s*$/.test(antes) || /\n/.test(antes);
        const k = nome.toLowerCase(); if (NAO_NOMES.has(k) || NAO_NOMES.has(k.split(/[ -]/)[0]) && !k.includes(' ')) continue;
        let e = termos.get(nome); if (!e) termos.set(nome, e = { nome, n: 0, meio: 0, pos: [] });
        e.n++; if (!inicio) e.meio++; if (e.pos.length < 2000) e.pos.push([i, m.index]);
      }
    }
    // palavras comuns que só aparecem maiúsculas no começo de frase são descartadas
    // e palavras que também aparecem em minúscula ("Escreva" / "escreva") não são nomes
    const minusc = new Map(); for (let i = 0; i < L.cont.caps.length; i++) for (const m of textoCap(i).matchAll(/(?<![\p{L}])\p{Ll}[\p{Ll}’']+/gu)) minusc.set(m[0], (minusc.get(m[0]) || 0) + 1);
    const lista = [...termos.values()].filter(e => e.meio >= 2 && e.meio / e.n > .3 && !(e.nome === e.nome.toUpperCase()) && (e.nome.includes(' ') || (minusc.get(e.nome.toLowerCase()) || 0) < Math.max(1, e.n * .25)));
    // nomes compostos absorvem as partes (ex.: "Bento Santiago" conta em "Bento")
    lista.sort((a, b) => b.n - a.n);
    L.xray = lista.slice(0, 70);
  }
  const X = L.xray;
  if (!X.length) { c.innerHTML = '<div class="vazio-p">Não achei nomes de personagens ou lugares que se repetem neste livro.</div>'; return; }
  const bins = 36;
  c.innerHTML = `<div class="res">Nomes próprios que mais aparecem. Toque para ver onde.</div><div class="xr">${X.map((e, k) => { const h = new Array(bins).fill(0); for (const [ci, o] of e.pos) h[Math.min(bins - 1, Math.floor((L.base[ci] + o) / L.total * bins))]++; const mx = Math.max(...h); return `<button data-x="${k}"><b>${esc(e.nome)}</b><span>${plural(e.n, 'vez', 'vezes')}</span><div class="dist">${h.map(v => `<i style="height:${v ? Math.max(12, v / mx * 100) : 0}%"></i>`).join('')}</div></button>`; }).join('')}</div>`;
  c.onclick = e => { const b = e.target.closest('[data-x]'); if (b) mostraTermo(c, X[+b.dataset.x]); };
}
function mostraTermo(c, e) {
  c.innerHTML = `<button class="link" data-volta>← Todos os nomes</button><h3 style="font-family:var(--serifa);margin:12px 0 2px">${esc(e.nome)}</h3><div class="res">${plural(e.n, 'aparição', 'aparições')} · primeira em "${esc(L.cont.caps[e.pos[0][0]].t || '')}"</div><div style="display:flex;gap:8px;margin:8px 0 10px"><button class="btn" data-wiki>Wikipédia</button></div><div id="xLista">${e.pos.slice(0, 200).map(([ci, o]) => `<button class="achado" data-c="${ci}" data-o="${o}" data-n="${e.nome.length}"><small>${esc(L.cont.caps[ci].t || '')}</small>${trechoBusca(textoCap(ci), o, e.nome.length)}</button>`).join('')}</div>`;
  c.onclick = async ev => {
    if (ev.target.closest('[data-volta]')) return montaXray(c);
    if (ev.target.closest('[data-wiki]')) return abreDicionario(e.nome, ev.target.getBoundingClientRect(), 'wiki');
    const b = ev.target.closest('.achado'); if (!b) return;
    const cap = +b.dataset.c, off = +b.dataset.o, n = +b.dataset.n; L.hist.push({ cap: L.cap, off: offInicioPag() }); await vaiPara(cap, off); salvaPos();
    try { CSS.highlights.set('busca', new Highlight(rangeDe(off, off + n))); setTimeout(() => CSS.highlights.delete('busca'), 6000); } catch { }
    if (pertoDoFim()) fechaPaineis();
  };
}

/* ---------------- sons (gerados aqui, nenhum arquivo de áudio) ---------------- */
const SONS = [['chuva', '🌧️', 'Chuva'], ['tempestade', '⛈️', 'Tempestade'], ['lareira', '🔥', 'Lareira'], ['mar', '🌊', 'Mar'], ['noite', '🌙', 'Noite'], ['vento', '🍃', 'Vento'], ['passaros', '🐦', 'Pássaros'], ['rua', '🐎', 'Rua antiga']];
const Som = { ctx: null, ativo: null, master: null, fontes: [], timers: [], vol: +(localStorage.getItem('cabeceira.somVol') || .55) };
function ctxAudio() { if (!Som.ctx) Som.ctx = new (window.AudioContext || window.webkitAudioContext)(); if (Som.ctx.state === 'suspended') Som.ctx.resume(); return Som.ctx; }
const _ruidos = {};
function ruido(tipo, seg = 6) {
  if (_ruidos[tipo]) return _ruidos[tipo];
  const ctx = ctxAudio(), n = ctx.sampleRate * seg, b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, ult = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (tipo === 'branco') d[i] = w * .5;
      else if (tipo === 'rosa') { b0 = .99886 * b0 + w * .0555179; b1 = .99332 * b1 + w * .0750759; b2 = .969 * b2 + w * .153852; b3 = .8665 * b3 + w * .3104856; b4 = .55 * b4 + w * .5329522; b5 = -.7616 * b5 - w * .016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * .5362) * .11; b6 = w * .115926; }
      else { ult = (ult + .02 * w) / 1.02; d[i] = ult * 3.5; }
    }
    // emenda suave para o loop não estalar
    for (let i = 0; i < 2000; i++) { const k = i / 2000; d[n - 2000 + i] = d[n - 2000 + i] * (1 - k) + d[i] * k; }
  }
  return _ruidos[tipo] = b;
}
function laco(buf, destino, ganho = 1, filtros = []) {
  const ctx = ctxAudio(), s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = 2000 / ctx.sampleRate; s.playbackRate.value = .97 + Math.random() * .06;
  let no = s; for (const [tipo, f, q] of filtros) { const fl = ctx.createBiquadFilter(); fl.type = tipo; fl.frequency.value = f; if (q) fl.Q.value = q; no.connect(fl); no = fl; }
  const g = ctx.createGain(); g.gain.value = ganho; no.connect(g); g.connect(destino); s.start(ctx.currentTime, Math.random() * 3); Som.fontes.push(s); return { s, g };
}
function estalo(destino, { freq = 3000, dur = .012, vol = .3, tipo = 'highpass' } = {}) {
  const ctx = ctxAudio(), s = ctx.createBufferSource(); s.buffer = ruido('branco'); const f = ctx.createBiquadFilter(); f.type = tipo; f.frequency.value = freq; f.Q.value = 1.2;
  const g = ctx.createGain(), t = ctx.currentTime; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(destino); s.start(t, Math.random() * 4, dur + .05);
}
function agenda(fn, min, max) { const tick = () => { if (!Som.ativo) return; fn(); Som.timers.push(setTimeout(tick, min + Math.random() * (max - min))); }; Som.timers.push(setTimeout(tick, min)); }
// uma nota curta que sobe ou desce (grilo, passarinho)
function apito(destino, { de, para = de, dur = .08, vol = .05, em = 0, lado = 0 }) {
  const c = ctxAudio(), t = c.currentTime + em, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.frequency.setValueAtTime(de, t); o.frequency.exponentialRampToValueAtTime(para, t + dur); p.pan.value = lado;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * .25); g.gain.linearRampToValueAtTime(0, t + dur); o.connect(g); g.connect(p); p.connect(destino); o.start(t); o.stop(t + dur + .02);
}
function tocaSom(qual, forca = 1) {
  const ctx = Som.ctx;
  if (Som.master) { const m = Som.master, fs = Som.fontes; m.gain.setTargetAtTime(0, ctx.currentTime, .35); setTimeout(() => { fs.forEach(s => { try { s.stop(); } catch { } }); m.disconnect(); }, 1500); }
  Som.timers.forEach(clearTimeout); Som.timers = []; Som.fontes = []; Som.master = null; Som.ativo = qual;
  if (!qual) return;
  const c = ctxAudio(), m = c.createGain(); m.gain.value = 0; m.connect(c.destination); Som.forca = forca; m.gain.setTargetAtTime(Som.vol * .9 * forca, c.currentTime, forca < 1 ? 1.6 : .8); Som.master = m;
  if (qual === 'chuva' || qual === 'tempestade') {
    laco(ruido('rosa'), m, qual === 'tempestade' ? .9 : .6, [['highpass', 380], ['lowpass', 7500]]);
    laco(ruido('marrom'), m, .25, [['lowpass', 500]]);
    agenda(() => { for (let k = 0; k < 3; k++) estalo(m, { freq: 1800 + Math.random() * 5000, dur: .006 + Math.random() * .02, vol: .05 + Math.random() * .12, tipo: 'bandpass' }); }, 25, 90);
    if (qual === 'tempestade') agenda(() => {
      const t = c.currentTime, s = c.createBufferSource(); s.buffer = ruido('marrom'); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 110 + Math.random() * 160; const g = c.createGain();
      const dur = 3 + Math.random() * 4; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.4 + Math.random(), t + .25 + Math.random() * .6); g.gain.exponentialRampToValueAtTime(.001, t + dur);
      s.connect(f); f.connect(g); g.connect(m); s.start(t, Math.random() * 3, dur + .2);
    }, 9000, 26000);
  } else if (qual === 'lareira') {
    laco(ruido('marrom'), m, .9, [['lowpass', 380]]);
    laco(ruido('rosa'), m, .05, [['bandpass', 1200, .6]]);
    agenda(() => { const n = Math.random() < .25 ? 3 + Math.floor(Math.random() * 5) : 1; for (let k = 0; k < n; k++) setTimeout(() => estalo(m, { freq: 1500 + Math.random() * 3500, dur: .004 + Math.random() * .03, vol: .15 + Math.random() * .5 }), k * (15 + Math.random() * 50)); }, 90, 700);
  } else if (qual === 'mar') {
    const { g } = laco(ruido('rosa'), m, .1, [['lowpass', 1100]]); laco(ruido('marrom'), m, .2, [['lowpass', 300]]);
    const onda = () => { if (!Som.ativo) return; const t = c.currentTime, sobe = 2.5 + Math.random() * 2, desce = 3.5 + Math.random() * 3, pico = .7 + Math.random() * .6; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(pico, t + sobe); g.gain.linearRampToValueAtTime(.08, t + sobe + desce); Som.timers.push(setTimeout(onda, (sobe + desce) * 1000 - 200)); };
    onda();
  } else if (qual === 'noite') {
    laco(ruido('marrom'), m, .22, [['lowpass', 260]]); laco(ruido('rosa'), m, .03, [['bandpass', 5200, 2]]);
    for (const [f, lado, a, b] of [[4300, -.6, 900, 1700], [4750, .5, 1300, 2600], [3900, .1, 3000, 7000]]) agenda(() => { const n = 3 + Math.floor(Math.random() * 3); for (let k = 0; k < n; k++) apito(m, { de: f, dur: .045, vol: .035, em: k * .07, lado }); }, a, b);
  } else if (qual === 'vento') {
    laco(ruido('marrom'), m, .35, [['lowpass', 300]]); const { g } = laco(ruido('rosa'), m, .25, [['bandpass', 520, .8]]);
    const { g: g2 } = laco(ruido('rosa'), m, .05, [['bandpass', 1150, 3]]);
    const sopra = () => { const t = c.currentTime, d = 2 + Math.random() * 4, k = Math.random(); g.gain.setTargetAtTime(.12 + k * .6, t, d / 3); g2.gain.setTargetAtTime(k * k * .3, t, d / 3); }; sopra(); agenda(sopra, 1800, 5000);
  } else if (qual === 'passaros') {
    laco(ruido('rosa'), m, .06, [['lowpass', 900]]);
    agenda(() => { const f = 2300 + Math.random() * 2400, n = 1 + Math.floor(Math.random() * 6), lado = Math.random() * 1.6 - .8, v = .015 + Math.random() * .05, sobe = Math.random() < .5; for (let k = 0; k < n; k++) apito(m, { de: f * (1 + Math.random() * .08), para: f * (sobe ? 1.35 : .72), dur: .06 + Math.random() * .09, vol: v, em: k * (.11 + Math.random() * .05), lado }); }, 500, 2600);
  } else if (qual === 'rua') {
    laco(ruido('marrom'), m, .4, [['lowpass', 420]]); laco(ruido('rosa'), m, .035, [['bandpass', 700, .7]]);
    agenda(() => { const n = 8 + Math.floor(Math.random() * 12), p = 250 + Math.random() * 90, m2 = c.createGain(); m2.connect(m); const t = c.currentTime, d = n * p / 1000; m2.gain.setValueAtTime(.05, t); m2.gain.linearRampToValueAtTime(.8, t + d / 2); m2.gain.linearRampToValueAtTime(.03, t + d); // o cavalo vem e vai
      for (let k = 0; k < n; k++) Som.timers.push(setTimeout(() => { if (Som.master === m) estalo(m2, { freq: k % 2 ? 780 : 620, dur: .05, vol: .8, tipo: 'bandpass' }); }, k * p)); }, 5000, 15000);
  }
}
function somPagina(d) {
  if (!conf.somPag || conf.tema === 'eink') return;
  try {
    const c = ctxAudio(), t = c.currentTime, s = c.createBufferSource(); s.buffer = ruido('branco');
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = .9; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(4200, t + .2);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16, t + .05); g.gain.exponentialRampToValueAtTime(.001, t + .32);
    s.connect(f); f.connect(g); g.connect(c.destination); s.start(t, Math.random() * 3, .4);
  } catch { }
}

/* ---------------- leitura biônica ---------------- */
function bionico(raiz) {
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('h1,h2,h3,h4,h5,h6,sup,code,pre,b.bi') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT }), nos = [];
  let n; while ((n = w.nextNode())) if (/\p{L}{2}/u.test(n.data)) nos.push(n);
  for (const no of nos) {
    const frag = document.createDocumentFragment(), re = /\p{L}{2,}/gu; let m, ult = 0; const t = no.data;
    while ((m = re.exec(t))) { const k = Math.ceil(m[0].length * .45); if (m.index > ult) frag.append(t.slice(ult, m.index)); const b = document.createElement('b'); b.className = 'bi'; b.textContent = m[0].slice(0, k); frag.append(b, m[0].slice(k)); ult = m.index + m[0].length; }
    if (ult < t.length) frag.append(t.slice(ult)); no.replaceWith(frag);
  }
}

/* ---------------- citação em imagem ---------------- */
const ESTILOS_CIT = [
  { n: 'Papel', bg: '#f6f0e3', tx: '#2a251d', ac: '#a2472b', sub: '#8a7f6c' },
  { n: 'Noite', bg: '#1d1b19', tx: '#ece3d2', ac: '#e0a26b', sub: '#9a917f' },
  { n: 'Terracota', bg: '#9c4a2f', tx: '#fbf1e4', ac: '#fbd9b0', sub: '#f0cdb4' },
  { n: 'Oliva', bg: '#4b5a3c', tx: '#f4f0e2', ac: '#e6d39a', sub: '#cdd1b8' }
];
async function citacaoImagem(txt, e = 0) {
  const est = ESTILOS_CIT[e], W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  await document.fonts.load('400 60px "Literata Variable"'); await document.fonts.load('italic 400 60px "Literata Variable"');
  g.fillStyle = est.bg; g.fillRect(0, 0, W, H);
  // textura leve de papel
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * .035})`; g.fillRect(Math.random() * W, Math.random() * H, 2, 2); }
  g.strokeStyle = est.ac; g.globalAlpha = .45; g.lineWidth = 2; g.strokeRect(54, 54, W - 108, H - 108); g.globalAlpha = 1;
  g.fillStyle = est.ac; g.font = '400 220px "Literata Variable", Georgia, serif'; g.fillText('“', 96, 300);
  const t = txt.length > 700 ? txt.slice(0, 690).replace(/\s\S*$/, '') + '…' : txt;
  let tam = 66, linhas = [];
  const quebra = () => { g.font = `400 ${tam}px "Literata Variable", Georgia, serif`; linhas = []; let l = ''; for (const w of t.split(/\s+/)) { const tt = l ? l + ' ' + w : w; if (g.measureText(tt).width > W - 260 && l) { linhas.push(l); l = w; } else l = tt; } if (l) linhas.push(l); };
  do { quebra(); tam -= 2; } while (linhas.length * tam * 1.45 > H - 560 && tam > 26);
  tam += 2; const lh = tam * 1.45, y0 = Math.max(330, (H - linhas.length * lh) / 2 - 20);
  g.fillStyle = est.tx; linhas.forEach((l, i) => g.fillText(l, 130, y0 + i * lh));
  const yA = y0 + linhas.length * lh + 50; g.fillStyle = est.ac; g.fillRect(130, yA, 70, 3);
  g.fillStyle = est.tx; g.font = '600 34px "Literata Variable", Georgia, serif'; g.fillText((L.livro.autor || '').slice(0, 48), 130, yA + 64);
  g.fillStyle = est.sub; g.font = 'italic 400 30px "Literata Variable", Georgia, serif'; g.fillText(L.livro.titulo.slice(0, 54), 130, yA + 108);
  g.font = '500 24px "Inter Variable", sans-serif'; g.globalAlpha = .55; g.textAlign = 'right'; g.fillText('lido na Cabeceira', W - 110, H - 96); g.globalAlpha = 1; g.textAlign = 'left';
  const blob = await new Promise(ok => c.toBlob(ok, 'image/png')), u = URL.createObjectURL(blob);
  const podeComp = podeCompartilhar(blob);
  const v = await dialogo({ titulo: 'Citação em imagem', html: `<img class="citacao-prev" src="${u}" alt="Prévia da citação"><div class="segm" style="margin-bottom:4px">${ESTILOS_CIT.map((s, i) => `<button data-est="${i}" class="${i === e ? 'on' : ''}" type="button">${s.n}</button>`).join('')}</div>`, botoes: [{ t: 'Fechar', v: false }, ...(podeComp ? [{ t: 'Compartilhar', v: 'comp' }] : []), { t: 'Baixar imagem', v: 'baixar', pri: true }] });
  setTimeout(() => URL.revokeObjectURL(u), 3000);
  const troca = $('#dlg')._troca; if (troca != null) { $('#dlg')._troca = null; return citacaoImagem(txt, troca); }
  if (v === 'baixar') { await salvaArquivo(blob, `citação - ${L.livro.titulo}.png`); toast('Imagem salva'); }
  else if (v === 'comp') await compartilhaArquivo(blob, 'citacao.png', `${L.livro.titulo}${L.livro.autor ? ' — ' + L.livro.autor : ''}`);
}
$('#dlg').addEventListener('click', e => { const b = e.target.closest('[data-est]'); if (!b) return; const d = $('#dlg'); d._troca = +b.dataset.est; d.close(); });

/* ---------------- estatísticas ---------------- */
const fimDe = e => e.fim || (e.pct >= .99 ? e.ultimo || 0 : 0);
async function estatisticas() {
  const dias = Object.fromEntries((await DB.todos('dias')).map(d => [d.dia, d])), estados = await DB.todos('estado'), livros = await DB.todos('livros');
  const porId = Object.fromEntries(livros.map(l => [l.id, l]));
  const min = d => Math.round((dias[d]?.seg || 0) / 60), H = hoje(), metaMin = conf.meta, ano = new Date().getFullYear();
  const lido = d => min(d) >= Math.min(5, metaMin);
  let seq = 0; for (let k = 0; k < 3650; k++) { const d = new Date(); d.setDate(d.getDate() - k); if (lido(hoje(d))) seq++; else if (k > 0) break; }
  // maior sequência de todos os tempos
  let rec = 0, cur = 0, ant = null;
  for (const d of Object.keys(dias).filter(lido).sort()) { const t = new Date(d + 'T12:00'); cur = ant && t - ant < 1.5 * 864e5 ? cur + 1 : 1; rec = Math.max(rec, cur); ant = t; }
  const ult14 = Array.from({ length: 14 }, (_, k) => { const d = new Date(); d.setDate(d.getDate() - 13 + k); return { d, m: min(hoje(d)) }; });
  const mx = Math.max(metaMin, ...ult14.map(x => x.m), 1);
  const mesMin = Object.entries(dias).filter(([d]) => d.slice(0, 7) === H.slice(0, 7)).reduce((s, [, v]) => s + v.seg / 60, 0);
  const doAnoDias = Object.values(dias).filter(d => d.dia.startsWith(ano + '-'));
  const pagsAno = doAnoDias.reduce((s, d) => s + (d.pags || 0), 0), minAno = doAnoDias.reduce((s, d) => s + d.seg / 60, 0);
  const terminados = estados.filter(e => e.pct >= .99), doAno = terminados.filter(e => new Date(fimDe(e)).getFullYear() === ano).sort((a, b) => fimDe(a) - fimDe(b));
  const totalSeg = estados.reduce((s, e) => s + (e.segundos || 0), 0);
  const vel = +localStorage.getItem('cabeceira.vel') || 0, ppm = vel ? Math.round(vel / 5.9) : 0;
  const hojeM = min(H), frac = Math.min(1, hojeM / metaMin), R_ = 30, C = 2 * Math.PI * R_;
  const ativos7 = ult14.slice(7).filter(x => x.m > 0), media = ativos7.length ? ativos7.reduce((s, x) => s + x.m, 0) / 7 : 0;
  // meta do ano
  const metaAno = conf.metaAno || 12, fracAno = Math.min(1, doAno.length / metaAno);
  const diaDoAno = (Date.now() - new Date(ano, 0, 1)) / 864e5, esperado = metaAno * diaDoAno / 365, faltamDias = Math.max(1, Math.ceil(365 - diaDoAno));
  const ritmo = doAno.length >= metaAno ? 'Meta do ano cumprida! 🎉' : doAno.length >= Math.floor(esperado) ? 'Você está no ritmo 👏' : faltamDias <= 20 && metaAno - doAno.length > faltamDias / 7 ? `Em ${plural(faltamDias, 'dia')} começa ${ano + 1}: que tal já pensar na meta do ano que vem? 📚` : `Faltam ${plural(metaAno - doAno.length, 'livro')} em ${plural(faltamDias, 'dia')}`;
  // mapa de calor: últimas 26 semanas, uma coluna por semana
  const SEM = 26, ini = new Date(); ini.setHours(12, 0, 0, 0); ini.setDate(ini.getDate() - ini.getDay() - (SEM - 1) * 7);
  const nivel = m => !m ? 0 : m < metaMin / 2 ? 1 : m < metaMin ? 2 : m < metaMin * 2 ? 3 : 4;
  const meses = []; let calor = '';
  for (let k = 0; k < SEM * 7; k++) {
    const d = new Date(ini); d.setDate(ini.getDate() + k); const futuro = d > new Date();
    if (k % 7 === 0 && (d.getDate() <= 7 || k === 0)) meses.push(`<span style="grid-column:${k / 7 + 1}">${d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</span>`);
    const m = futuro ? 0 : min(hoje(d));
    calor += `<i class="n${nivel(m)}${futuro ? ' fut' : ''}${hoje(d) === H ? ' hj' : ''}" title="${d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })}: ${m} min"></i>`;
  }
  const top = estados.filter(e => e.segundos > 60 && porId[e.id]).sort((a, b) => b.segundos - a.segundos).slice(0, 5);
  let prev = '';
  if (L.aberto && L.livro.chars && L.modo === 'livro') { const faltaMin = L.livro.chars * (1 - L.est.pct) / (L.est.vel || vel || 1000), porDia = Math.max(media, metaMin), dd = Math.ceil(faltaMin / porDia), quando_ = new Date(Date.now() + dd * 864e5); prev = `<p style="margin-top:14px">No seu ritmo (${Math.round(porDia)} min por dia), você termina <b>${esc(L.livro.titulo)}</b> em <b>${dd <= 1 ? '1 dia' : dd + ' dias'}</b>, por volta de ${quando_.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}. Faltam uns ${fmtMin(faltaMin)} de leitura.</p>`; }
  const num = (v, t) => `<div><b>${v}</b><span>${t}</span></div>`;
  const html = `<div class="anel"><svg viewBox="0 0 74 74"><circle cx="37" cy="37" r="${R_}" fill="none" stroke="var(--linha)" stroke-width="7"/><circle cx="37" cy="37" r="${R_}" fill="none" stroke="var(--acento)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - frac)}" transform="rotate(-90 37 37)"/><text x="37" y="42" text-anchor="middle" font-size="15" font-weight="700" fill="currentColor">${Math.round(frac * 100)}%</text></svg><div><b>${hojeM} de ${metaMin} min hoje</b><span>${frac >= 1 ? 'Meta do dia cumprida 🎉' : `Faltam ${metaMin - hojeM} min para a meta`}</span></div></div>
  <div class="estat-num">${num(seq, (seq === 1 ? 'dia seguido lendo' : 'dias seguidos lendo') + (lido(H) ? '' : ` · hoje conta com ${Math.min(5, metaMin)} min`))}${num(rec, 'recorde de dias seguidos')}${num(fmtMin(mesMin || 0).replace(' min', 'min'), 'lidos este mês')}${num(fmtMin(minAno || 0).replace(' min', 'min'), `lidos em ${ano}`)}${num(pagsAno.toLocaleString('pt-BR'), `páginas viradas em ${ano}`)}${num(ppm || '—', 'palavras por minuto')}</div>
  <div class="rot">Meta de livros em ${ano}</div>
  <div class="meta-ano"><div class="meta-ano-n"><b>${doAno.length}</b> de ${metaAno} livros</div><div class="meta-ano-barra"><i style="width:${fracAno * 100}%"></i><u style="left:${Math.min(100, esperado / metaAno * 100)}%" title="onde você deveria estar hoje"></u></div><small>${ritmo}</small></div>
  <div class="segm segm-mini">${[6, 12, 24, 36, 52].map(m => `<button data-meta-ano="${m}" class="${m === metaAno ? 'on' : ''}" type="button">${m}</button>`).join('')}</div>
  ${doAno.length ? `<div class="lidos-ano">${doAno.map(e => { const l = porId[e.id]; return l ? `<div title="${esc(l.titulo)}">${capaHTML(l)}<small>${new Date(fimDe(e)).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })}</small></div>` : ''; }).join('')}</div>` : ''}
  <div class="rot" style="margin-top:22px">Últimos 14 dias</div><div class="barras" style="position:relative"><div class="linha-meta" style="bottom:${metaMin / mx * 100}%"></div>${ult14.map(x => `<div class="${x.m >= metaMin ? 'meta' : ''}" title="${x.d.toLocaleDateString('pt-BR')}: ${x.m} min"><i style="height:${x.m / mx * 100}%"></i><small>${'DSTQQSS'[x.d.getDay()]}</small></div>`).join('')}</div>
  <div class="rot" style="margin-top:32px">Últimos 6 meses</div>
  <div class="calor-meses">${meses.join('')}</div><div class="calor">${calor}</div>
  <div class="calor-leg">menos <i class="n0"></i><i class="n1"></i><i class="n2"></i><i class="n3"></i><i class="n4"></i> mais</div>
  ${top.length ? `<div class="rot" style="margin-top:20px">Onde foi o seu tempo</div><div class="top-livros">${top.map(e => `<div><span>${esc(porId[e.id].titulo)}</span><i style="width:${e.segundos / top[0].segundos * 100}%"></i><b>${fmtMin(e.segundos / 60)}</b></div>`).join('')}</div>` : ''}
  <div class="rot" style="margin-top:22px">Meta diária</div><div class="segm">${[10, 15, 20, 30, 45, 60].map(m => `<button data-meta="${m}" class="${m === metaMin ? 'on' : ''}" type="button">${m} min</button>`).join('')}</div>
  ${window.Lembrete ? `<div class="rot" style="margin-top:22px">Lembrete para ler</div><div class="segm segm-mini">${[[0, 'Não'], [8, '8h'], [12, '12h'], [19, '19h'], [21, '21h'], [22, '22h']].map(([h, t]) => `<button data-lembrete="${h}" class="${(conf.lembrete || 0) === h ? 'on' : ''}" type="button">${t}</button>`).join('')}</div><small class="res" style="display:block;margin-top:6px">${conf.lembrete ? `Todo dia às ${conf.lembrete}h chega um aviso, só se você ainda não tiver cumprido a meta do dia.` : 'Um aviso por dia para não perder o hábito.'}</small>` : ''}
  ${prev}<p style="font-size:12.5px;margin-top:12px">Contamos o tempo só enquanto você está virando páginas. Tudo fica guardado só neste aparelho. Total desde o começo: ${fmtMin(totalSeg / 60)} em ${plural(livros.length, 'livro')}, ${plural(terminados.length, 'terminado')}.</p>`;
  const d = $('#dlg'); d.innerHTML = `<h3>Seu hábito de leitura</h3>${html}<div class="dlg-acoes"><button class="btn pri" data-fecha type="button">Fechar</button></div>`;
  d.onclick = e => {
    const m = e.target.closest('[data-meta]'); if (m) { conf.meta = +m.dataset.meta; salvaConf(); estatisticas(); }
    const a = e.target.closest('[data-meta-ano]'); if (a) { conf.metaAno = +a.dataset.metaAno; salvaConf(); estatisticas(); }
    const lb = e.target.closest('[data-lembrete]'); if (lb) { conf.lembrete = +lb.dataset.lembrete; salvaConf(); window.Lembrete?.agenda(true); estatisticas(); }
    if (e.target.closest('[data-fecha]')) d.close();
  };
  d.onclose = null; if (!d.open) d.showModal();
  d.querySelector('[data-fecha]')?.focus({ preventScroll: true }); // o cursor não começa num botão de meta (parecia escolhido)
}
/* chamado quando um livro chega ao fim */
window.livroTerminado = async () => {
  const ano = new Date().getFullYear(), n = (await DB.todos('estado')).filter(e => e.pct >= .99 && new Date(fimDe(e)).getFullYear() === ano).length;
  toast(`Livro terminado! 🎉 ${n} de ${conf.metaAno || 12} na sua meta de ${ano}`, 5000);
};
