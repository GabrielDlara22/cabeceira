'use strict';
/* =========================================================
   Cabeceira · formatos: MOBI, AZW3 (Kindle), FB2 e DOCX
   Cada formato vira um EPUB dentro do aparelho e segue pelo
   leitor de EPUB de sempre (sumário, imagens, capa, divisão).
   MOBI/AZW3/FB2: foliate-js (MIT) · DOCX: mammoth.js (BSD)
   ========================================================= */
LIB.mammoth = 'https://cdn.jsdelivr.net/npm/mammoth@1.13.1/mammoth.browser.min.js';
const FORMATOS_EXTRA = ['mobi', 'azw3', 'azw', 'prc', 'fb2', 'docx'];

const escX = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
const extDeTipo = t => /png/.test(t) ? 'png' : /gif/.test(t) ? 'gif' : /svg/.test(t) ? 'svg' : /webp/.test(t) ? 'webp' : 'jpg';
function tipoDosBytes(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) return 'image/webp';
  if (b[0] === 0x3c) return 'image/svg+xml';
  return 'image/jpeg';
}

/* Monta um EPUB 3 simples: caps = [{ doc (Document XHTML/HTML) }], toc = [{ t, cap, id, n }] */
async function montaEPUB({ titulo, autor, lingua, caps, toc, capa }) {
  const arq = { mimetype: fflate.strToU8('application/epub+zip') }, man = [], imgs = new Map(); let ni = 0;
  const guardaImg = async src => {
    if (!src) return null; if (imgs.has(src)) return imgs.get(src);
    try {
      const b = new Uint8Array(await (await fetch(src)).arrayBuffer()); if (!b.length) return null;
      const tipo = tipoDosBytes(b), nome = `img/i${++ni}.${extDeTipo(tipo)}`;
      arq['OEBPS/' + nome] = b; man.push(`<item id="im${ni}" href="${nome}" media-type="${tipo}"/>`); imgs.set(src, nome); return nome;
    } catch { return null; }
  };
  const ser = new XMLSerializer(), spine = [];
  for (let i = 0; i < caps.length; i++) {
    const d = caps[i].doc, body = d.body || d.getElementsByTagName('body')[0]; if (!body) continue;
    for (const im of [...body.querySelectorAll('img')]) { const n = await guardaImg(im.getAttribute('src')); if (n) im.setAttribute('src', n); else im.remove(); }
    for (const im of [...body.getElementsByTagNameNS('http://www.w3.org/2000/svg', 'image')]) { const h = im.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || im.getAttribute('href'); const n = await guardaImg(h); if (n) { const r = d.createElement('img'); r.setAttribute('src', n); (im.closest('svg') || im).replaceWith(r); } }
    for (const l of [...body.querySelectorAll('link, script, style')]) l.remove();
    const html = `<?xml version="1.0" encoding="utf-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${escX(titulo)}</title></head><body>${[...body.childNodes].map(n => ser.serializeToString(n)).join('')}</body></html>`;
    arq[`OEBPS/s${i}.xhtml`] = fflate.strToU8(html); man.push(`<item id="s${i}" href="s${i}.xhtml" media-type="application/xhtml+xml"/>`); spine.push(`<itemref idref="s${i}"/>`);
  }
  if (!spine.length) throw new Error('Não achei texto dentro desse arquivo');
  let capaItem = '';
  // primeira página que é só uma imagem (a capa do livro): ela mesma vira a capa, e o leitor de EPUB a tira do miolo
  const b0 = caps[0]?.doc.body, so1 = b0 && b0.textContent.replace(/\s+/g, '').length < 40 && b0.querySelectorAll('img').length === 1 ? b0.querySelector('img').getAttribute('src') : null;
  if (capa && so1 && /^img\//.test(so1)) { const i = man.findIndex(m => m.includes(`href="${so1}"`)); if (i >= 0) { man[i] = man[i].replace('/>', ' properties="cover-image"/>'); capa = null; } }
  if (capa) { const b = new Uint8Array(await capa.arrayBuffer()), tipo = tipoDosBytes(b); arq[`OEBPS/img/capa.${extDeTipo(tipo)}`] = b; capaItem = `<item id="capa" href="img/capa.${extDeTipo(tipo)}" media-type="${tipo}" properties="cover-image"/>`; }
  // sumário em lista aninhada
  let nav = '<ol>', nivel = 1;
  toc.forEach((x, j) => { const n = Math.max(1, Math.min(x.n || 1, nivel + 1)); if (j) { if (n > nivel) nav += '<ol>'; else { nav += '</li>'; for (; nivel > n; nivel--) nav += '</ol></li>'; } } nivel = n; nav += `<li><a href="s${x.cap}.xhtml${x.id ? '#' + escX(x.id) : ''}">${escX(x.t)}</a>`; });
  if (toc.length) { nav += '</li>'; for (; nivel > 1; nivel--) nav += '</ol></li>'; }
  nav += '</ol>';
  arq['OEBPS/nav.xhtml'] = fflate.strToU8(`<?xml version="1.0" encoding="utf-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Sumário</title></head><body><nav epub:type="toc">${toc.length ? nav : '<ol></ol>'}</nav></body></html>`);
  arq['META-INF/container.xml'] = fflate.strToU8('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/livro.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  arq['OEBPS/livro.opf'] = fflate.strToU8(`<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">cabeceira</dc:identifier><dc:title>${escX(titulo)}</dc:title>${autor ? `<dc:creator>${escX(autor)}</dc:creator>` : ''}${lingua ? `<dc:language>${escX(lingua)}</dc:language>` : ''}</metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${capaItem}${man.join('')}</manifest><spine>${spine.join('')}</spine></package>`);
  return fflate.zipSync(arq, { level: 0 }).buffer;
}

/* MOBI / AZW3 / FB2 pelo foliate-js */
async function lerFoliate(buf, nome, prog) {
  await script(LIB.fflate);
  const ext = nome.split('.').pop().toLowerCase(), arquivo = new File([buf], nome);
  let livro;
  if (ext === 'fb2') { prog('Abrindo o FB2…', '', .05); livro = await (await import('./vendor/foliate/fb2.js')).makeFB2(arquivo); }
  else {
    prog('Abrindo o livro do Kindle…', '', .05);
    const { MOBI, isMOBI } = await import('./vendor/foliate/mobi.js');
    if (!(await isMOBI(arquivo))) throw new Error('Esse arquivo não parece ser um livro do Kindle (MOBI/AZW3)');
    try { livro = await new MOBI({ unzlib: async a => fflate.unzlibSync(new Uint8Array(a)) }).open(arquivo); }
    catch (e) { throw new Error(/compression|DRM|encrypt/i.test(e.message) ? 'Esse livro tem proteção (DRM) da loja e só abre no aplicativo dela' : e.message); }
  }
  const secs = livro.sections.filter(s => s.load && s.linear !== 'no'), idx = new Map(), caps = [];
  for (let i = 0; i < secs.length; i++) {
    prog('Organizando os capítulos…', `${i + 1} de ${secs.length}`, .1 + i / secs.length * .5);
    const url = await secs[i].load(), s = await (await fetch(url)).text();
    let doc = new DOMParser().parseFromString(s, 'application/xhtml+xml');
    if (doc.querySelector('parsererror')) doc = new DOMParser().parseFromString(s, 'text/html');
    idx.set(livro.sections.indexOf(secs[i]), caps.length); caps.push({ doc });
  }
  // sumário: cada item vira um âncora com id dentro do capítulo
  const toc = []; let nAnc = 0;
  const anda = async (itens, n) => { for (const it of itens || []) {
    try {
      const r = await livro.resolveHref(it.href), cap = idx.get(r?.index);
      if (cap != null && it.label?.trim()) {
        let el = null; try { el = r.anchor?.(caps[cap].doc); } catch { }
        let id = ''; if (el && el.nodeType === 1) { id = el.id || `cab${++nAnc}`; el.id = id; }
        toc.push({ t: it.label.replace(/\s+/g, ' ').trim(), cap, id, n });
      }
    } catch { }
    await anda(it.subitems, n + 1);
  } };
  await anda(livro.toc, 1);
  let capa = null; try { capa = await livro.getCover?.(); } catch { }
  const md = livro.metadata || {}, pessoa = a => typeof a === 'string' ? a : a?.name || '';
  const autor = [].concat(md.author || []).map(pessoa).filter(Boolean).join(', ');
  const titulo = typeof md.title === 'string' ? md.title : Object.values(md.title || {})[0] || '';
  prog('Montando o livro…', '', .65);
  const epub = await montaEPUB({ titulo, autor, lingua: [].concat(md.language || [])[0] || '', caps, toc, capa });
  try { livro.destroy?.(); } catch { }
  const r = await lerEPUB(epub, nome, (t, s, p) => prog(t, s, .7 + p * .3));
  return { ...r, tipo: ext === 'fb2' || ext === 'azw3' ? ext : 'mobi' };
}

/* DOCX (Word) pelo mammoth.js: corta em capítulos nos títulos */
async function lerDOCX(buf, nome, prog) {
  await script(LIB.fflate); prog('Abrindo o documento do Word…', '', .05);
  await script(LIB.mammoth);
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer: buf }, { styleMap: ["p[style-name='Title'] => h1.titulo:fresh", "p[style-name='Título'] => h1.titulo:fresh"] });
  const t = document.createElement('template'); t.innerHTML = html;
  const hT = t.content.querySelector('h1.titulo'), titulo = hT?.textContent.replace(/\s+/g, ' ').trim() || ''; hT?.remove();
  const hs = [...t.content.querySelectorAll('h1, h2')], nivel = hs.some(h => h.localName === 'h1' && !h.classList.contains('titulo')) ? 'h1' : 'h2';
  const caps = [], toc = []; let atual = document.implementation.createHTMLDocument('');
  const fecha = () => { if (atual.body.textContent.trim() || atual.body.querySelector('img')) caps.push({ doc: atual }); atual = document.implementation.createHTMLDocument(''); };
  for (const no of [...t.content.childNodes]) {
    if (no.nodeType === 1 && no.localName === nivel && !no.classList.contains('titulo') && no.textContent.trim()) { fecha(); toc.push({ t: no.textContent.replace(/\s+/g, ' ').trim().slice(0, 120), cap: caps.length, id: '', n: 1 }); }
    else if (no.nodeType === 1 && no.localName === (nivel === 'h1' ? 'h2' : 'h3') && no.textContent.trim()) { const id = 'cab' + toc.length; no.id = id; toc.push({ t: no.textContent.replace(/\s+/g, ' ').trim().slice(0, 120), cap: caps.length, id, n: 2 }); }
    atual.body.append(atual.importNode(no, true));
  }
  fecha();
  prog('Montando o livro…', '', .4);
  const epub = await montaEPUB({ titulo, autor: '', lingua: '', caps, toc: toc.filter(x => x.cap < caps.length), capa: null });
  const r = await lerEPUB(epub, nome, (tx, s, p) => prog(tx, s, .45 + p * .55));
  return { ...r, tipo: 'docx' };
}
