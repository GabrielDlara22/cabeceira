'use strict';
/* =========================================================
   Cabeceira · meus aparelhos (sincronização direta, sem conta e sem servidor nosso)
   Os aparelhos com o mesmo código se acham por servidores públicos de encontro (Nostr) e
   depois conversam direto um com o outro (WebRTC, criptografado). O código nunca é enviado:
   dele saem o nome da sala e a senha que protege o encontro.
   ========================================================= */
const Sinc = {
  K: 'cabeceira.sinc', sala: null, pares: new Map(), estado: 'desligada', fazendo: '', _lib: null, _ultimo: '', _fila: Promise.resolve(),
  dados() { try { return JSON.parse(localStorage.getItem(this.K) || 'null'); } catch { return null; } },
  guarda(d) { d ? localStorage.setItem(this.K, JSON.stringify(d)) : localStorage.removeItem(this.K); },
  lib() { return this._lib ||= import('./vendor/sincronia/sincronia.mjs').catch(e => { this._lib = null; throw e; }); }
};
window.Sinc = Sinc;

/* ---------------- código do pareamento ---------------- */
const SINC_ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // sem 0/O e 1/I, para digitar sem erro
const novoCodigo = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => SINC_ABC[b & 31]).join(''); // 120 bits
const formataCodigo = c => c.match(/.{1,4}/g).join('-');
function leCodigo(t) {
  t = String(t || ''); const m = t.match(/parear=([^&\s]+)/); if (m) t = m[1];
  const c = t.toUpperCase().replace(/[^A-Z0-9]/g, ''); return c.length === 24 && [...c].every(x => SINC_ABC.includes(x)) ? c : null;
}
const linkDoCodigo = c => 'https://gabrieldlara22.github.io/cabeceira/#parear=' + formataCodigo(c);
async function derivaDoCodigo(c, para) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`cabeceira:${para}:${c}`)));
  return [...h].map(b => b.toString(16).padStart(2, '0')).join('');
}
function nomeDoAparelho() {
  if (document.documentElement.classList.contains('app-pc')) return 'Computador (programa)';
  const u = navigator.userAgent; return /iPad/.test(u) ? 'iPad' : /iPhone/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Celular Android' : /Windows|Macintosh|Linux/.test(u) ? 'Computador (navegador)' : 'Aparelho';
}

/* ---------------- o que cada aparelho conta para o outro ---------------- */
// mesma montagem do texto? (o PDF pode ter sido refeito, ou a ortografia atualizada, só num dos lados)
const assinatura = l => `${l.temTexto ? 1 : 0}:${l.ncaps}:${l.chars}`;
const removidos = () => { try { return JSON.parse(localStorage.getItem('cabeceira.removidos') || '{}'); } catch { return {}; } };
async function indiceDaqui() {
  const [livros, estados, dias] = await Promise.all([DB.todos('livros'), DB.todos('estado'), DB.todos('dias')]);
  return { v: 1, nome: Sinc.dados()?.nome || nomeDoAparelho(), livros: livros.map(({ capa, aparencia, ...l }) => ({ ...l, ass: assinatura(l) })), estados: estados.map(e => L.aberto && L.id === e.id ? L.est : e), dias, vocab: vocab(), estantes: conf.estantes || [] };
}
async function empacota(id) {
  const Z = await zipLib(), [l, a, c] = await Promise.all([DB.get('livros', id), DB.get('arquivos', id), DB.get('conteudo', id)]);
  if (!l || !a?.blob || !c) return new Uint8Array(0);
  const cru = async b => [await bytesDe(b), { level: 0 }], imgs = Object.keys(c.imgs || {}).filter(k => c.imgs[k]), { capa, aparencia, ...m } = l, arqs = {};
  arqs['livro.json'] = Z.strToU8(JSON.stringify({ livro: m, caps: c.caps, toc: c.toc, tipoArq: a.blob.type || '', imgs: imgs.map(k => [k, c.imgs[k].type || '']) }));
  arqs.arquivo = await cru(a.blob); if (capa) arqs.capa = await cru(capa);
  for (let i = 0; i < imgs.length; i++) arqs['i' + i] = await cru(c.imgs[imgs[i]]);
  return new Promise((ok, erro) => Z.zip(arqs, { level: 6 }, (e, d) => e ? erro(e) : ok(d)));
}
async function desempacota(id, bytes) {
  const Z = await zipLib(), z = await new Promise((ok, erro) => Z.unzip(bytes, (e, d) => e ? erro(e) : ok(d))), j = JSON.parse(Z.strFromU8(z['livro.json']));
  if (j.livro.id !== id || !z.arquivo || await idDe(new Blob([z.arquivo])) !== id) throw new Error('o livro chegou incompleto');
  const imgs = {}; j.imgs.forEach(([k, t], i) => { if (z['i' + i]) imgs[k] = new Blob([z['i' + i]], { type: t }); });
  // o texto vira HTML na página: passa por uma limpeza, porque veio de fora deste aparelho
  const caps = j.caps.map(c => ({ ...c, html: limpaHTML(c.html) })), livro = { ...j.livro, adicionado: Date.now() }; if (z.capa) livro.capa = new Blob([z.capa], { type: 'image/jpeg' });
  await DB.put('arquivos', { id, blob: new File([z.arquivo], livro.nome || livro.titulo, { type: j.tipoArq }) });
  await DB.put('conteudo', { id, caps, toc: j.toc, imgs }); await DB.put('livros', livro);
}
function limpaHTML(h) {
  const t = document.createElement('template'); t.innerHTML = String(h || '');
  t.content.querySelectorAll('script, iframe, object, embed, link, meta, base, form, style').forEach(e => e.remove());
  for (const e of t.content.querySelectorAll('*')) for (const a of [...e.attributes]) if (/^on/i.test(a.name) || (/^(href|src|xlink:href|action|formaction)$/i.test(a.name) && /^\s*(javascript|data:text)/i.test(a.value))) e.removeAttribute(a.name);
  return t.innerHTML;
}

/* ---------------- juntar ---------------- */
async function recebeEstado(id, est, mesma, de) {
  const daqui = L.aberto && L.id === id ? L.est : await DB.get('estado', id); if (!daqui) return false;
  let vindo = est;
  if (!mesma) { // texto montado de outro jeito: só a porcentagem vale; destaques ficariam no lugar errado
    const c = await DB.get('conteudo', id), total = c.caps.reduce((s, x) => s + x.chars, 0) || 1; let g = (est.pct || 0) * total, cap = 0;
    while (cap + 1 < c.caps.length && g >= c.caps[cap].chars) g -= c.caps[cap++].chars;
    vindo = { ...est, cap, off: Math.round(g), modo: daqui.modo, destaques: [], favoritos: [], apagados: {} };
  }
  const aberto = L.aberto && L.id === id, antes = JSON.stringify(daqui), junto = juntaEstado(daqui, vindo);
  if (aberto) {
    // quem está lendo não é arrancado da página: só recebe os destaques e um convite
    const longe = (junto.movido || 0) > (daqui.movido || 0) && L.modo === 'livro' && junto.modo !== 'orig' && (junto.cap !== daqui.cap || Math.abs(junto.off - daqui.off) > 600);
    Object.assign(L.est, junto, { cap: daqui.cap, off: daqui.off, pct: daqui.pct, pagOrig: daqui.pagOrig, modo: daqui.modo, movido: daqui.movido });
    window.lembraMarcas?.();
    if (JSON.stringify(L.est) !== antes) { if (L.modo === 'livro') pintaDestaques(); atualizaInfo(); await DB.put('estado', L.est); }
    if (longe) convidaPular(junto, de);
    return true;
  }
  if (JSON.stringify(junto) === antes) return false;
  await DB.put('estado', junto); return true;
}
function convidaPular(e, de) {
  $('#sincPular')?.remove(); const d = document.createElement('div'); d.id = 'sincPular'; d.className = 'flutua'; d.setAttribute('role', 'status');
  d.innerHTML = `<span>Você parou em <b>${Math.round(e.pct * 100)}%</b> no outro aparelho${de ? ` (${esc(de)})` : ''}.</span><button class="btn pri">Ir para lá</button><button class="btn">Ficar aqui</button>`;
  const [ir, nao] = d.querySelectorAll('button'), id = L.id;
  ir.onclick = async () => { d.remove(); if (!L.aberto || L.id !== id) return; L.hist.push({ cap: L.cap, off: offInicioPag() }); await vaiPara(e.cap, e.off); salvaPos(); };
  nao.onclick = () => { d.remove(); salvaPos(); }; $('#leitor').append(d);
}
async function recebeIndice(I, pede) {
  if (I?.v !== 1) throw new Error('o outro aparelho está com outra versão da Cabeceira: atualize os dois');
  const locais = new Map((await DB.todos('livros')).map(l => [l.id, l])), fora = removidos(); let mudou = false, novos = 0; const falhas = [];
  for (const m of I.livros) { // progresso primeiro: é rápido, e vale mesmo se a conexão cair no meio dos livros
    const l = locais.get(m.id), est = I.estados.find(e => e.id === m.id); if (!l) continue;
    if ((m.estantesEm || 0) > (l.estantesEm || 0)) { l.estantes = m.estantes || []; l.estantesEm = m.estantesEm; await DB.put('livros', l); mudou = true; }
    if (est && await recebeEstado(m.id, est, assinatura(l) === m.ass, I.nome)) mudou = true;
  }
  for (const d of I.dias || []) { const a = await DB.get('dias', d.dia); if (!a || (d.seg || 0) > (a.seg || 0)) { await DB.put('dias', { ...d, livros: [...new Set([...(a?.livros || []), ...(d.livros || [])])] }); mudou = true; } }
  const V = new Map(vocab().map(v => [v.p, v])); let mv = false;
  for (const v of I.vocab || []) if (!V.has(v.p) || (v.quando || 0) > (V.get(v.p).quando || 0)) { V.set(v.p, v); mv = true; } if (mv) salvaVocab([...V.values()]);
  const en = (I.estantes || []).filter(n => !(conf.estantes || []).includes(n)); if (en.length) { conf.estantes = [...(conf.estantes || []), ...en]; salvaConf(); mudou = true; }
  if (mudou && !L.aberto) mostraEstante();
  const faltam = I.livros.filter(m => !locais.has(m.id) && !fora[m.id]);
  for (let k = 0; k < faltam.length; k++) {
    const m = faltam[k], diz = p => sincEstado('trazendo', `${k + 1} de ${faltam.length} · ${m.titulo}${p ? ` · ${Math.round(p * 100)}%` : ''}`); diz(0);
    try {
      const b = await pede(m.id, diz); if (!b.byteLength) throw new Error('o arquivo não está no outro aparelho');
      if (!await DB.get('livros', m.id)) { await desempacota(m.id, b); await DB.put('estado', I.estados.find(e => e.id === m.id) || { id: m.id, cap: 0, off: 0, pct: 0, ultimo: 0, destaques: [], favoritos: [], segundos: 0, modo: m.temTexto ? 'livro' : 'orig', pagOrig: 0 }); novos++; if (!L.aberto) mostraEstante(); }
    } catch (e) { console.warn('sincronia', m.titulo, e); falhas.push(m.titulo); if (/disconnect|leave/i.test(e?.kind || e?.message || '')) break; }
  }
  if (novos) toast(`${plural(novos, 'livro chegou', 'livros chegaram')} de ${I.nome}`, 4000);
  if (falhas.length) toast(`Não consegui trazer: ${falhas.slice(0, 2).join(', ')}${falhas.length > 2 ? '…' : ''}. Tento de novo na próxima conexão`, 5000);
}

/* ---------------- conexão ---------------- */
function sincEstado(e, det = '') { Sinc.estado = e; Sinc.fazendo = det; $('#btSinc')?.setAttribute('data-sinc', e); const t = $('#sincSituacao'); if (t) t.innerHTML = textoSinc(); }
const sincRepouso = () => sincEstado(Sinc.pares.size ? 'ligada' : Sinc.sala ? 'procurando' : 'desligada');
async function ligaSinc() {
  const d = Sinc.dados(); if (!d || Sinc.sala) return;
  sincEstado('procurando');
  try {
    const { joinRoom } = await Sinc.lib(), [sala, senha] = await Promise.all([derivaDoCodigo(d.codigo, 'sala'), derivaDoCodigo(d.codigo, 'senha')]);
    if (Sinc.sala || Sinc.dados()?.codigo !== d.codigo) return;
    const S = Sinc.sala = joinRoom({ appId: 'io.github.gabrieldlara22.cabeceira', password: senha, maxReceiveBytes: 512 * 1024 ** 2, relayConfig: { redundancy: 5 } }, sala);
    const indice = S.makeAction('indice', { kind: 'request' }), livro = S.makeAction('livro', { kind: 'request' }), vivo = S.makeAction('vivo');
    indice.onRequest(() => indiceDaqui());
    livro.onRequest(id => empacota(String(id)));
    vivo.onMessage(async (m, { peerId }) => { const l = await DB.get('livros', m?.est?.id); if (l) { await recebeEstado(l.id, m.est, assinatura(l) === m.ass, Sinc.pares.get(peerId)); if (!L.aberto) mostraEstante(); } });
    const novidade = S.makeAction('novidade'); novidade.onMessage((_, { peerId }) => troca(peerId)); Sinc.avisa = () => novidade.send('livro').catch(() => { });
    Sinc.manda = (est, ass) => vivo.send({ est, ass }).catch(() => { });
    const troca = peerId => Sinc._fila = Sinc._fila.then(async () => {
      if (Sinc.sala !== S || !Sinc.pares.has(peerId)) return;
      sincEstado('trazendo', 'comparando as estantes');
      const I = await indice.request('oi', { target: peerId, timeoutMs: 60000 }); Sinc.pares.set(peerId, I.nome);
      await recebeIndice(I, (id, diz) => livro.request(id, { target: peerId, timeoutMs: 15 * 60000, onProgress: diz }));
      const g = Sinc.dados(); if (g) Sinc.guarda({ ...g, ultima: Date.now(), com: I.nome });
    }).catch(e => { console.warn('sincronia', e); if (Sinc.pares.has(peerId)) toast('Sincronização: ' + (e?.message || e), 4000); }).finally(sincRepouso);
    Sinc.troca = () => { for (const p of Sinc.pares.keys()) troca(p); };
    S.onPeerJoin(({ peerId }) => { Sinc.pares.set(peerId, 'outro aparelho'); troca(peerId); });
    S.onPeerLeave(({ peerId }) => { Sinc.pares.delete(peerId); sincRepouso(); });
    S.onError(e => { console.warn('sincronia', e.code, e.message); if (e.code === 'peer-connect-failed') { Sinc._ultimo = 'Os aparelhos se acharam, mas a rede não deixou ligar um no outro. Tente com os dois no mesmo Wi-Fi.'; sincRepouso(); } });
  } catch (e) { console.warn('sincronia', e); Sinc.sala = null; sincEstado('erro', String(e?.message || e)); }
}
async function desligaSinc() { const s = Sinc.sala; Sinc.sala = null; Sinc.manda = Sinc.troca = null; Sinc.pares.clear(); sincEstado('desligada'); await s?.leave().catch(() => { }); }

// cada página virada, destaque ou nota vai para os outros aparelhos (no máximo uma vez a cada 2 s)
let _sincT = 0;
window.sincMudou = est => { if (!Sinc.pares.size || _sincT) return; _sincT = setTimeout(async () => { _sincT = 0; const l = await DB.get('livros', est.id); if (l) Sinc.manda?.(est, assinatura(l)); }, 2000); };
// livro novo na estante: os outros aparelhos vêm buscar
window.sincLivroNovo = () => { if (Sinc.pares.size) { clearTimeout(Sinc._tn); Sinc._tn = setTimeout(() => Sinc.avisa?.(), 1500); } };

/* ---------------- telas ---------------- */
function textoSinc() {
  const d = Sinc.dados(), nomes = [...Sinc.pares.values()].map(esc).join(', ');
  const quandoFoi = d?.ultima ? ` Última vez: ${quando(d.ultima)}${d.com ? `, com ${esc(d.com)}` : ''}.` : '';
  return { ligada: `<b class="s-ok">● Ligado agora</b> com ${nomes}. O que você lê aqui aparece lá.`, trazendo: `<b class="s-ok">● Sincronizando</b> ${esc(Sinc.fazendo)}`, procurando: `<b class="s-esp">● Procurando seus aparelhos…</b> Abra a Cabeceira no outro também.${quandoFoi}${Sinc._ultimo ? `<br>${esc(Sinc._ultimo)}` : ''}`, erro: `<b class="s-mau">● Sem conexão</b> ${esc(Sinc.fazendo)}`, desligada: 'Desligado.' }[Sinc.estado];
}
async function janelaSinc() {
  const d = Sinc.dados();
  if (!d) {
    const v = await dialogo({ titulo: 'Meus aparelhos', html: `<p>Ligue o computador, o celular e o PC de casa: os livros, os destaques e a página em que você parou passam de um para o outro sozinhos.</p><p class="res">Sem conta. Os livros vão direto de um aparelho para o outro, criptografados. A troca acontece quando os dois estão com a Cabeceira aberta.</p>`, botoes: [{ t: 'Já tenho um código', v: 'tenho' }, { t: 'Começar aqui', v: 'novo', pri: true }] });
    if (v === 'novo') { Sinc.guarda({ codigo: novoCodigo(), nome: nomeDoAparelho() }); ligaSinc(); return janelaSinc(); }
    if (v === 'tenho') return entraComCodigo(); return;
  }
  ligaSinc(); let qr = '';
  try { const { qrcode } = await Sinc.lib(), q = qrcode(0, 'M'); q.addData(linkDoCodigo(d.codigo)); q.make(); qr = q.createSvgTag({ cellSize: 4, margin: 12, scalable: true }); } catch { }
  const v = await dialogo({ titulo: 'Meus aparelhos', html: `<p id="sincSituacao">${textoSinc()}</p><div class="sinc-par">${qr ? `<div class="sinc-qr">${qr}</div>` : ''}<div><p><b>Para ligar outro aparelho:</b> abra a Cabeceira nele, toque no ícone de aparelhos e em <i>Já tenho um código</i>.</p><code class="sinc-cod">${formataCodigo(d.codigo)}</code><p class="res">Quem tiver este código recebe os seus livros: não publique nem mande para outras pessoas.</p></div></div>`, botoes: [{ t: 'Desligar neste aparelho', v: 'sai', perigo: true }, { t: 'Copiar o código', v: 'copia' }, { t: 'Pronto', v: true, pri: true }] });
  if (v === 'copia') { await navigator.clipboard?.writeText(formataCodigo(d.codigo)).then(() => toast('Código copiado'), () => toast('Não consegui copiar')); }
  if (v === 'sai' && await dialogo({ titulo: 'Desligar neste aparelho?', texto: 'Os livros que já estão aqui continuam aqui. Este aparelho só deixa de trocar com os outros.', botoes: [{ t: 'Cancelar', v: false }, { t: 'Desligar', v: true, perigo: true }] })) { Sinc.guarda(null); await desligaSinc(); toast('Sincronização desligada neste aparelho'); }
}
async function entraComCodigo(dado) {
  let c = dado && leCodigo(dado);
  if (!c) {
    const camera = !!navigator.mediaDevices?.getUserMedia && matchMedia('(pointer: coarse)').matches;
    const v = await dialogo({ titulo: 'Código do outro aparelho', texto: 'No aparelho que já está ligado, abra "Meus aparelhos": o código e o QR Code aparecem lá.', campo: { ph: 'XXXX-XXXX-XXXX-XXXX-XXXX-XXXX', linha: true }, botoes: [{ t: 'Cancelar', v: false }, ...(camera ? [{ t: 'Ler o QR Code', v: 'camera' }] : []), { t: 'Ligar', v: true, pri: true }] });
    if (!v) return;
    c = v === 'camera' ? await leQR() : leCodigo(v); if (v === 'camera' && !c) return;
    if (!c) { toast('Esse código não está completo. São 6 grupos de 4 letras e números', 4500); return entraComCodigo(); }
  } else if (!await dialogo({ titulo: 'Ligar este aparelho?', texto: 'Os livros, destaques e o progresso vão ser trocados com os aparelhos que usam esse código. Só aceite se o código for seu.', botoes: [{ t: 'Cancelar', v: false }, { t: 'Ligar', v: true, pri: true }] })) return;
  await desligaSinc(); Sinc.guarda({ codigo: c, nome: nomeDoAparelho() }); ligaSinc(); return janelaSinc();
}
async function leQR() {
  let fluxoCam; try { fluxoCam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); } catch { toast('Sem acesso à câmera. Digite o código', 4000); return null; }
  let vivo = true, achou = null; const { jsQR } = await Sinc.lib();
  const fim = dialogo({ titulo: 'Aponte para o QR Code', html: '<video id="sincCam" playsinline muted></video>', botoes: [{ t: 'Cancelar', v: false }] }).then(() => { vivo = false; });
  const v = $('#sincCam'), cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true }); v.srcObject = fluxoCam; await v.play().catch(() => { });
  while (vivo && !achou) { if (v.videoWidth) { const k = Math.min(1, 640 / v.videoWidth); cv.width = v.videoWidth * k; cv.height = v.videoHeight * k; g.drawImage(v, 0, 0, cv.width, cv.height); achou = leCodigo(jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height)?.data); } await espera(120); }
  fluxoCam.getTracks().forEach(t => t.stop()); if (vivo) $('#dlg').close(); await fim; return achou;
}

document.addEventListener('DOMContentLoaded', () => {
  $('#btSinc')?.addEventListener('click', janelaSinc);
  const abreLink = () => { if (!/parear=/.test(location.hash)) return false; const h = location.hash; history.replaceState(null, '', location.pathname); entraComCodigo(h); return true; };
  addEventListener('hashchange', abreLink); if (!abreLink()) setTimeout(ligaSinc, 1500);
});
