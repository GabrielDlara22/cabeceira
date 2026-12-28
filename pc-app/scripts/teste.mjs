// Testa o programa de verdade. Cada parte usa a sua própria pasta de dados, e as partes rodam ao mesmo tempo.
//   node scripts/teste.mjs                 todas as partes
//   node scripts/teste.mjs leitura pdf     só algumas
//   CABECEIRA_EXE=caminho\Cabeceira.exe    testa o programa já compilado
import { _electron } from 'playwright-core';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), telas = join(app, 'telas'); mkdirSync(telas, { recursive: true });
const require = createRequire(import.meta.url), fflate = require('fflate');
const EXE = process.env.CABECEIRA_EXE, binario = EXE || require('electron'), base = EXE ? [] : [app];
const certo = (c, m) => { if (!c) throw new Error(m); console.log('   ok:', m); };
let ultima = null;
const novaPasta = () => mkdtempSync(join(tmpdir(), 'cabeceira-teste-'));

async function abre(dados, args = [], { internet = false } = {}) {
  const e = await _electron.launch({ executablePath: binario, args: [...base, ...args], env: { ...process.env, CABECEIRA_DADOS: dados, CABECEIRA_TESTE: '1' }, timeout: 40000 });
  const erros = [], pedidos = [];
  if (!internet) await e.context().route(/^https?:/, r => { pedidos.push(r.request().url()); return r.abort(); });
  const p = ultima = await e.firstWindow(); p.setDefaultTimeout(30000);
  p.on('pageerror', x => erros.push(x.message)); p.on('console', m => { if (m.type() === 'error') erros.push(m.text()); });
  await p.waitForFunction(() => typeof conf !== 'undefined' && window.Lembrete && document.readyState === 'complete');
  return { e, p, erros, pedidos };
}
const espera = (p, f, a, t = 30000) => p.waitForFunction(f, a, { timeout: t });
const salvaEm = (e, destino) => e.evaluate(({ dialog }, d) => { dialog.showSaveDialog = async () => d ? { canceled: false, filePath: d } : { canceled: true }; }, destino);
const lendo = (p, t) => espera(p, () => L.aberto && !document.querySelector('#leitor').hidden && document.querySelector('#prep').hidden && document.querySelector('#fluxo').textContent.trim().length > 40, null, t);
const tecla = (e, keyCode) => e.evaluate(({ BrowserWindow }, keyCode) => { const w = BrowserWindow.getAllWindows()[0].webContents; w.sendInputEvent({ type: 'keyDown', keyCode }); w.sendInputEvent({ type: 'keyUp', keyCode }); }, keyCode);
const semErros = (erros, m) => certo(!erros.length, m + (erros.length ? ': ' + erros.slice(0, 4).join(' | ') : ''));
const docx = () => Buffer.from(fflate.zipSync(Object.fromEntries(Object.entries({
  '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  'word/document.xml': `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${Array.from({ length: 30 }, (_, i) => `<w:p><w:r><w:t>Parágrafo ${i + 1} do documento de teste, com texto suficiente para encher algumas páginas do livro.</w:t></w:r></w:p>`).join('')}</w:body></w:document>`
}).map(([k, v]) => [k, fflate.strToU8(v)]))));
const TEXTO = 'O menino abriu a janela e viu que a chuva tinha parado. A casa estava em silêncio e o livro continuava sobre a mesa, aberto na mesma página da noite anterior.';
// faz um PDF com o próprio Electron: com texto, ou só com a foto da página (como um livro escaneado)
const fazPDF = (e, foto) => e.evaluate(async ({ BrowserWindow }, { foto, TEXTO }) => {
  const w = new BrowserWindow({ show: false, width: 900, height: 1200 });
  const corpo = `<body style="font:24px Georgia;margin:60px;background:#fff;color:#000">${foto ? '' : '<h1>Capítulo 1</h1>'}${`<p style="line-height:1.6">${TEXTO}</p>`.repeat(foto ? 4 : 25)}</body>`;
  const vai = h => w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<!doctype html><meta charset=utf-8>' + h));
  await vai(corpo);
  if (foto) { // desenha o texto num canvas: não depende da placa de vídeo, como dependeria uma foto da janela
    const img = await w.webContents.executeJavaScript(`(() => { const c = document.createElement('canvas'); c.width = 1800; c.height = 2400; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1800, 2400); g.fillStyle = '#000'; g.font = '46px Georgia'; let y = 160, l = ''; for (const p of ${JSON.stringify(Array(5).fill(TEXTO))}) { for (const s of p.split(' ')) { if (g.measureText(l + s).width > 1500) { g.fillText(l, 140, y); y += 74; l = ''; } l += s + ' '; } g.fillText(l, 140, y); y += 110; l = ''; } return c.toDataURL(); })()`);
    const fs = process.getBuiltinModule('node:fs'), t = process.getBuiltinModule('node:path').join(process.env.CABECEIRA_DADOS, 'foto.html'); fs.writeFileSync(t, `<body style="margin:0"><img style="width:100%" src="${img}">`); await w.loadFile(t); }
  const pdf = await w.webContents.printToPDF({ printBackground: true }); w.destroy(); return pdf.toString('base64');
}, { foto, TEXTO }).then(b => Buffer.from(b, 'base64'));

const PARTES = {
  // sem internet: acervo, leitura, salvar, tema e voltar ao mesmo ponto
  async leitura() {
    const d = novaPasta(); let { e, p, erros, pedidos } = await abre(d);
    await p.waitForSelector('.card.acv', { state: 'attached' });
    certo(await p.evaluate(() => getComputedStyle(document.querySelector('.so-web')).display === 'none'), 'propaganda do app Android escondida');
    certo(await p.evaluate(async () => { await document.fonts.load('20px "Literata Variable"'); return document.fonts.check('20px "Literata Variable"'); }), 'letras embutidas');
    await p.screenshot({ path: join(telas, 'estante.png') });
    await p.evaluate(() => { escolheAcervo('o-cortico.epub'); }); await p.click('#dlg .btn.pri');
    await lendo(p); certo(true, 'livro do acervo abriu sem internet');
    await p.evaluate(() => vaiPara(3, 0)); for (let i = 0; i < 4; i++) { await p.evaluate(() => vira(1)); await p.waitForTimeout(900); }
    const lex = await p.evaluate(async () => { const l = await lexicoPT(); return l ? [l.freq.size, l.todas.size] : null; });
    certo(lex && lex[0] > 40000 && lex[1] > 200000, `listas de palavras embutidas (${lex})`);
    await p.screenshot({ path: join(telas, 'leitor.png') });
    await tecla(e, 'F11'); await p.waitForTimeout(900);
    certo(await e.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen()), 'F11 entra em tela cheia');
    await tecla(e, 'Escape'); await p.waitForTimeout(900);
    certo(await e.evaluate(({ BrowserWindow }) => !BrowserWindow.getAllWindows()[0].isFullScreen()) && await p.evaluate(() => !!L.aberto), 'Esc sai da tela cheia sem fechar o livro');
    const alvo = join(d, 'salvo.txt'); await salvaEm(e, alvo);
    await p.evaluate(() => salvaArquivo(new Blob(['olá, livro']), 'a:b?.txt')); certo(readFileSync(alvo, 'utf8') === 'olá, livro', 'salvar arquivo');
    await salvaEm(e, null);
    certo(await p.evaluate(() => Promise.race([salvaArquivo(new Blob(['x']), 'x.txt').then(() => false), new Promise(r => setTimeout(() => r(true), 600))])), 'cancelar o salvar não diz que salvou');
    await p.evaluate(() => { conf.tema = 'noite'; salvaConf(); aplicaTema(); }); await p.waitForTimeout(400);
    certo(await e.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors), 'barra da janela segue o tema');
    const ponto = () => p.evaluate(() => ({ cap: L.cap, off: offInicioPag(), alt: innerHeight })), antes = await ponto();
    certo(antes.off > 0, 'virou páginas (posição ' + antes.off + ')'); semErros(erros, 'nenhum erro na página'); certo(!pedidos.length, 'nenhum pedido à internet' + (pedidos.length ? ': ' + pedidos[0] : ''));
    for (let k = 1; k <= 3; k++) { // várias vezes: um erro pequeno na janela vai somando a cada abertura
      const fechou = new Promise(r => e.process().once('exit', r));
      await e.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); }).catch(() => { }); await fechou;
      ({ e, p } = await abre(d)); await lendo(p); await p.waitForTimeout(900);
      const depois = await ponto(); certo(JSON.stringify(depois) === JSON.stringify(antes), `reabriu no mesmo ponto, ${k}ª vez (${JSON.stringify(antes)} → ${JSON.stringify(depois)})`);
    }
    await e.close();
  },
  // "Abrir com": PDF na abertura e outro livro com o programa já aberto
  async pdf() {
    const d = novaPasta(); let x = await abre(d); const pdf = join(d, 'Livro de teste ção.pdf'); writeFileSync(pdf, await fazPDF(x.e, false)); await x.e.close();
    const { e, p, erros } = await abre(d, [pdf]); await lendo(p);
    certo(await p.evaluate(() => L.livro.tipo === 'pdf' && document.querySelector('#fluxo').textContent.includes('chuva tinha parado')), 'PDF aberto pelo Windows virou livro');
    const w = join(d, 'Documento.docx'); writeFileSync(w, docx());
    const cod = await new Promise(r => spawn(binario, [...base, w], { env: { ...process.env, CABECEIRA_DADOS: d, CABECEIRA_TESTE: '1' }, stdio: 'ignore' }).once('exit', r));
    certo(cod === 0, 'segunda abertura não cria outra janela');
    await espera(p, () => L.aberto && L.livro.nome.includes('Documento') && document.querySelector('#fluxo').textContent.includes('documento de teste')); certo(true, 'Word aberto na janela que já existia');
    semErros(erros, 'nenhum erro na página'); await e.close();
  },
  // PDF escaneado, sem internet
  async ocr() {
    const d = novaPasta(); let x = await abre(d); const pdf = join(d, 'Escaneado.pdf'); writeFileSync(pdf, await fazPDF(x.e, true)); await x.e.close();
    const { e, p, erros, pedidos } = await abre(d, [pdf]);
    // se ele perguntar o que fazer com o escaneado, escolhe a opção principal
    await espera(p, () => document.querySelector('#dlg').open || L.aberto, null, 45000);
    if (await p.evaluate(() => document.querySelector('#dlg').open)) { console.log('   pergunta:', await p.evaluate(() => document.querySelector('#dlg').innerText.replace(/\s+/g, ' ').slice(0, 160))); await p.click('#dlg .btn.pri'); }
    await lendo(p, 90000); const t = await p.evaluate(() => document.querySelector('#fluxo').textContent);
    certo(/janela/.test(t) && /silêncio/.test(t), 'OCR leu a página, com acentos'); certo(!pedidos.length, 'OCR sem internet');
    semErros(erros, 'nenhum erro na página'); await e.close();
  },
  // backup salvo num "aparelho" e aberto em outro com dois cliques
  async backup() {
    const a = novaPasta(), b = novaPasta(), arq = join(b, 'meu.cabeceira'); let { e, p } = await abre(a);
    await p.evaluate(() => exemplo()); await lendo(p); await salvaEm(e, arq);
    await p.evaluate(async () => salvaArquivo(await fazBackup(true), 'x.cabeceira')); certo(existsSync(arq), 'backup salvo'); await e.close();
    ({ e, p } = await abre(b, [arq]));
    await espera(p, async () => { const bt = document.querySelector('#dlg[open] .btn.pri'); if (bt) bt.click(); return (await DB.todos('livros')).length === 1; }); certo(true, 'backup restaurado ao abrir o arquivo');
    await e.close();
  },
  // lembrete: ícone perto do relógio, aviso só quando deve, e desligar desfaz
  async lembrete() {
    const d = novaPasta(), { e, p } = await abre(d);
    await p.evaluate(async () => { conf.lembrete = 21; salvaConf(); await Lembrete.agenda(true); }); await p.waitForTimeout(400);
    certo(await e.evaluate(() => __teste.bandeja()), 'ícone perto do relógio');
    const r = await e.evaluate(() => { const T = __teste, em = (dd, h) => { const x = new Date(); x.setDate(x.getDate() + dd); x.setHours(h, 1, 0, 0); return x; }; return [T.confereLembrete(em(1, 20)), T.confereLembrete(em(1, 21)), T.confereLembrete(em(1, 22))]; });
    certo(JSON.stringify(r) === '[false,true,false]', 'avisa uma vez, só depois da hora');
    await e.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); }); await new Promise(r => setTimeout(r, 2800));
    certo(await e.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length === 0), 'fechou a janela e continuou ligado');
    certo(!(await e.evaluate(({ app }) => app.getLoginItemSettings().openAtLogin)), 'o teste não mexeu na inicialização do Windows');
    await e.close();
  },
  // vozes do Windows e voz natural (esta baixa uns 90 MB)
  async voz() {
    const d = novaPasta(); let { e, p, erros } = await abre(d, [], { internet: true });
    const vs = await p.evaluate(async () => { speechSynthesis.getVoices(); for (let i = 0; i < 20 && !speechSynthesis.getVoices().length; i++) await espera(200); return speechSynthesis.getVoices().map(v => `${v.name} [${v.lang}]`); });
    certo(vs.some(v => /pt/i.test(v)), 'voz do Windows em português: ' + vs.filter(v => /pt/i.test(v)).join(', '));
    const r = await p.evaluate(async () => { conf.voz = 'piper:pt_BR-faber-medium'; VN.liga(); const voz = VN.id(); await VN.pede({ tipo: 'prepara', voz }); const f = await VN.pede({ tipo: 'fala', voz, texto: 'Boa leitura.', vel: 1, gen: VN.seq }); await script(LAME); const m = new lamejs.Mp3Encoder(1, f.sr, 64); return { voz, seg: f.pcm.length / f.sr, guardada: (await VN.tem(voz)).ok, mp3: m.encodeBuffer(new Int16Array(11520)).length }; });
    certo(r.seg > .4 && r.guardada, `voz natural falou e ficou guardada (${r.voz}, ${r.seg.toFixed(1)} s)`); certo(r.mp3 > 0, 'gravador de MP3 embutido');
    await e.context().route(/pt\.wiktionary\.org/, r => r.abort()); // Wikcionário fora do ar: tem que usar o outro
    await p.evaluate(() => { exemplo(); }); await lendo(p); await p.evaluate(() => abreDicionario('casa', new DOMRect(300, 300, 40, 20)));
    await espera(p, () => document.querySelector('#dicCorpo ol li')); certo(await p.evaluate(() => document.querySelector('#dicCorpo').textContent.includes('Dicionário Aberto')), 'dicionário reserva responde quando o Wikcionário falha');
    erros = erros.filter(x => !/ERR_FAILED|Failed to load resource/.test(x));
    semErros(erros, 'nenhum erro na página'); await e.close();
  }
};

const pedidas = process.argv.slice(2);
if (pedidas.length === 1) {
  try { await PARTES[pedidas[0]](); process.exit(0); } catch (e) {
    console.log('   FALHOU:', e.message);
    try { console.log('   tela:', await ultima.evaluate(() => JSON.stringify({ aberto: !!L.aberto, prep: document.querySelector('#prep').hidden ? '' : document.querySelector('#prep').innerText, dlg: document.querySelector('#dlg').open ? document.querySelector('#dlg').innerText.slice(0, 200) : '', toast: document.querySelector('#toast').textContent, fluxo: document.querySelector('#fluxo').textContent.trim().length }))); await ultima.screenshot({ path: join(telas, 'falha-' + pedidas[0] + '.png') }); } catch { }
    process.exit(1);
  }
} else {
  // no máximo 3 de cada vez, para não pesar no computador
  const lista = pedidas.length ? pedidas : Object.keys(PARTES), t0 = Date.now(); let ruim = 0;
  const roda = async () => {
    for (let n; (n = lista.shift());) await new Promise(ok => {
      const t = Date.now(), f = spawn(process.execPath, [fileURLToPath(import.meta.url), n]); let s = '';
      f.stdout.on('data', x => s += x); f.stderr.on('data', x => s += x);
      const limite = setTimeout(() => { s += '   FALHOU: passou de 3 minutos\n'; f.kill(); }, 180000);
      f.on('exit', c => { clearTimeout(limite); if (c) ruim++; console.log(`${c ? '✗' : '✓'} ${n} (${Math.round((Date.now() - t) / 1000)} s)\n${s.trimEnd()}`); ok(); });
    });
  };
  await Promise.all([roda(), roda(), roda()]);
  console.log(`\n${ruim ? ruim + ' parte(s) com falha' : 'Tudo certo'} em ${Math.round((Date.now() - t0) / 1000)} s`); process.exit(ruim ? 1 : 0);
}
