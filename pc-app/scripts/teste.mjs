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
// o Windows pausa o desenho de janela coberta por outra; nos testes várias ficam abertas ao mesmo tempo
const SEMPAUSA = ['--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows'];
const certo = (c, m) => { if (!c) throw new Error(m); console.log('   ok:', m); };
let ultima = null;
const novaPasta = () => mkdtempSync(join(tmpdir(), 'cabeceira-teste-'));

async function abre(dados, args = [], { internet = false } = {}) {
  const e = await _electron.launch({ executablePath: binario, args: [...SEMPAUSA, ...base, ...args], env: { ...process.env, CABECEIRA_DADOS: dados, CABECEIRA_TESTE: '1' }, timeout: 40000 });
  // se a janela sumir no meio, diz por quê: a página quebrou, ou alguém fechou
  const t0 = Date.now(), diz = x => console.log(`   (${((Date.now() - t0) / 1000).toFixed(1)} s) ${x}`); e.process().stderr.on('data', x => { for (const l of String(x).split('\n')) if (l.includes('[queda]')) diz(l.trim()); });
  await e.evaluate(({ app, BrowserWindow }) => { app.on('render-process-gone', (_, w, d) => console.error('[queda] página', JSON.stringify(d))); app.on('child-process-gone', (_, d) => console.error('[queda] processo', JSON.stringify(d))); const ve = j => j.on('close', () => { if (!globalThis.__fechando) console.error('[queda] janela fechada'); }); BrowserWindow.getAllWindows().forEach(ve); app.on('browser-window-created', (_, j) => ve(j)); });
  const erros = [], pedidos = [];
  if (!internet) await e.context().route(/^https?:/, r => { pedidos.push(r.request().url()); return r.abort(); });
  const p = ultima = await e.firstWindow(); p.setDefaultTimeout(30000);
  p.on('pageerror', x => erros.push(x.message)); p.on('console', m => { if (m.type() === 'error') erros.push(m.text()); });
  await p.waitForFunction(() => typeof conf !== 'undefined' && window.Lembrete && document.readyState === 'complete');
  return { e, p, erros, pedidos };
}
const espera = (p, f, a, t = 30000) => p.waitForFunction(f, a, { timeout: t });
// condição que consulta o banco (assíncrona): o waitForFunction não espera a resposta, então pergunta de novo até dar certo
const esperaBanco = async (p, f, a, t = 30000) => { for (const fim = Date.now() + t; Date.now() < fim; await p.waitForTimeout(250)) if (await p.evaluate(f, a)) return; throw new Error('tempo esgotado: ' + String(f).slice(0, 90)); };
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
    await esperaBanco(p, async () => { const bt = document.querySelector('#dlg[open] .btn.pri'); if (bt) bt.click(); return (await DB.todos('livros')).length === 1; }); certo(await p.evaluate(async () => { const l = (await DB.todos('livros'))[0], c = await DB.get('conteudo', l.id), a = await DB.get('arquivos', l.id); return c.caps.length > 5 && await idDe(a.blob) === l.id; }), 'backup restaurado ao abrir o arquivo, com o livro inteiro');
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
  // dois aparelhos de verdade se achando pela internet: livro, página, destaques e o que foi apagado
  async sincronia() {
    const a = await abre(novaPasta(), [], { internet: true }), b = await abre(novaPasta(), [], { internet: true }), A = a.p, B = b.p;
    await A.evaluate(() => exemplo()); await lendo(A);
    const feito = await A.evaluate(async () => {
      await vaiPara(4, 0); await vira(1); const t = textoCap(L.cap), marca = (i, cor) => { L_sel = { a: i, b: i + 40, txt: t.slice(i, i + 40) }; return novoDestaque(cor).id; };
      const fica = marca(100, 'verde'), sai = marca(400, 'rosa'); salvaPos(); await espera(700); return { id: L.id, cap: L.cap, off: L.est.off, fica, sai };
    });
    const codigo = await A.evaluate(() => { Sinc.guarda({ codigo: novoCodigo(), nome: 'A' }); ligaSinc(); return formataCodigo(Sinc.dados().codigo); });
    certo(await B.evaluate(c => leCodigo(c.toLowerCase()) === leCodigo(linkDoCodigo(leCodigo(c))) && leCodigo('ABCD') === null, codigo), 'código digitado e link do QR dão no mesmo');
    const t0 = Date.now(); await B.evaluate(c => { Sinc.guarda({ codigo: leCodigo(c), nome: 'B' }); ligaSinc(); }, codigo);
    await espera(B, () => Sinc.pares.size > 0, null, 60000); console.log(`   os aparelhos se acharam em ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    await esperaBanco(B, async id => !!(await DB.get('estado', id))?.destaques?.length, feito.id, 60000);
    const veio = await B.evaluate(async id => { const e = await DB.get('estado', id), l = await DB.get('livros', id), q = await DB.get('arquivos', id); return { cap: e.cap, off: e.off, ds: e.destaques.map(d => d.id).sort(), capa: !!l.capa, ok: await idDe(q.blob) === id }; }, feito.id);
    certo(veio.ok && veio.capa, `livro chegou inteiro, com a capa (${((Date.now() - t0) / 1000).toFixed(1)} s no total)`); certo(veio.cap === feito.cap && veio.off === feito.off && veio.ds.length === 2, 'mesma página e os 2 destaques');
    // B abre o livro e fica parado: não pode puxar o A para trás
    await B.evaluate(id => { document.querySelector('#dlg').close(); return abreLivro(id); }, feito.id); await lendo(B); await A.evaluate(async sai => { for (let i = 0; i < 3; i++) { await vira(1); await espera(300); } L.est.destaques = L.est.destaques.filter(d => d.id !== sai); salvaPos(); }, feito.sai);
    await espera(B, () => document.querySelector('#sincPular'), null, 20000); certo(true, 'página virada no A aparece como convite no B, ao vivo'); await B.screenshot({ path: join(telas, 'sinc-convite.png') });
    await espera(B, f => L.est.destaques.length === 1 && L.est.destaques[0].id === f, feito.fica, 10000); certo(true, 'destaque apagado no A some no B');
    await B.click('#sincPular .btn.pri'); await B.waitForTimeout(3500);
    const [pa, pb] = await Promise.all([A, B].map(p => p.evaluate(() => ({ cap: L.cap, off: offInicioPag(), n: L.est.destaques.length })))); certo(JSON.stringify(pa) === JSON.stringify(pb), `os dois na mesma página (${JSON.stringify(pa)})`);
    // B remove o livro: continua no A e não volta sozinho para o B
    await B.evaluate(async id => { await fechaLivro(); localStorage.setItem('cabeceira.removidos', JSON.stringify({ [id]: Date.now() })); for (const s of ['livros', 'conteudo', 'estado', 'arquivos']) await DB.del(s, id); Sinc.troca(); }, feito.id); await B.waitForTimeout(4000);
    certo(await B.evaluate(async () => (await DB.todos('livros')).length === 0) && await A.evaluate(async () => (await DB.todos('livros')).length === 1), 'livro removido num aparelho fica só no outro');
    await A.evaluate(() => { janelaSinc(); }); await A.waitForSelector('.sinc-qr svg'); await a.e.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.moveTop(); w.focus(); }); await A.waitForTimeout(600); await A.screenshot({ path: join(telas, 'sinc-janela.png') });
    semErros([...a.erros, ...b.erros].filter(x => !/WebSocket|ERR_|Failed to load resource/.test(x)), 'nenhum erro na página');
    certo(await A.evaluate(() => { const h = limpaHTML('<p onclick="x()">oi<script>1</scr' + 'ipt><img src="a" onerror="y()"><a href="javascript:z()">b</a></p>'); return !/onclick|onerror|javascript|script/.test(h) && /oi/.test(h); }), 'texto que chega de fora é limpo');
    await a.e.close(); await b.e.close();
  },
  // estante 3D: desenha, para de gastar quando nada se mexe, tira um livro com clique, abre e devolve
  async estante3d() {
    const { e, p, erros } = await abre(novaPasta()); await p.evaluate(() => { if (document.querySelector('#dlg').open) document.querySelector('#dlg').close(); return exemplo(); }); await lendo(p);
    const id = await p.evaluate(async () => { const id = L.id; await fechaLivro(); return id; }); await p.waitForTimeout(700);
    const t0 = Date.now(); await p.click('#bt3d'); await p.waitForSelector('#quarto.pronto'); console.log(`   abriu em ${Date.now() - t0} ms`);
    const espia = () => p.evaluate(async () => (await import('./estante3d.mjs')).espia()), parado = async () => { for (let i = 0; i < 60; i++) { if ((await espia())?.parado) return; await p.waitForTimeout(100); } throw new Error('não parou de desenhar'); };
    await parado(); const s = await espia(); certo(s.livros.length > 10 && s.livros[0].id === id, `${s.livros.length} livros, o meu primeiro (${s.desenhos} desenhos por quadro)`);
    await p.waitForTimeout(800); certo((await espia()).quadros === s.quadros, 'parado não gasta bateria'); await p.screenshot({ path: join(telas, '3d-estante.png') });
    const q = s.livros[0]; await p.mouse.move(q.x, q.y); await p.waitForTimeout(500); certo(await p.evaluate(t => document.querySelector('.q-dica').textContent.includes(t), q.t), 'nome aparece ao passar o mouse');
    await p.mouse.click(q.x, q.y); await parado(); await p.waitForTimeout(300); const f = await espia(); certo(f.fora === q.t && f.sai === 1, 'clique tira o livro certo da estante'); await p.screenshot({ path: join(telas, '3d-livro.png') });
    await p.keyboard.press('Escape'); await parado(); certo((await espia()).fora === null, 'Esc devolve o livro');
    await p.mouse.move(700, 500); await p.mouse.wheel(0, 900); await parado(); const g = await espia(); certo(g.livros[0].y < s.livros[0].y - 50, 'rolar desce a estante'); await p.screenshot({ path: join(telas, '3d-baixo.png') });
    await p.fill('.q-topo input', q.t.slice(0, 6)); await parado(); await p.keyboard.press('Enter'); await parado(); certo((await espia()).fora === q.t, 'busca acha e tira o livro');
    await p.click('[data-q=ler]'); await p.waitForTimeout(650); await p.screenshot({ path: join(telas, '3d-abrindo.png') }); await lendo(p); await p.waitForSelector('#quarto', { state: 'detached' }); certo(await p.evaluate(i => L.id === i, id), 'a capa abre e o livro aparece para ler');
    await p.evaluate(() => fechaLivro()); await p.waitForTimeout(500); await e.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setMinimumSize(300, 400); w.setSize(420, 860); }); await p.waitForTimeout(500);
    await p.click('#bt3d'); await p.waitForSelector('#quarto.pronto'); await parado(); await p.screenshot({ path: join(telas, '3d-celular.png') }); await p.keyboard.press('Escape'); certo(!(await p.$('#quarto')), 'Esc volta para a estante comum');
    semErros(erros, 'nenhum erro na página'); await e.close();
  },
  // perguntar ao livro: acha a resposta no que já foi lido e nunca mostra o que vem depois
  async perguntar() {
    const { e, p, erros, pedidos } = await abre(novaPasta()); await p.evaluate(() => { if (document.querySelector('#dlg').open) document.querySelector('#dlg').close(); return exemplo(); }); await lendo(p);
    const cap = await p.evaluate(async () => { const i = L.cont.caps.findIndex((_, i) => /Escobar/.test(textoCap(i))); await vaiPara(Math.max(5, i - 3), 0); return { escobar: i, aqui: L.cap }; }); certo(cap.aqui < cap.escobar, `parado antes de Escobar aparecer (parte ${cap.aqui} de ${cap.escobar})`);
    await p.evaluate(() => abrePainel('ia')); const pergunta = async q => { await p.fill('.ia-form input', q); await p.click('.ia-form button'); return p.evaluate(() => document.querySelector('#iaResp').innerText); };
    const a = await pergunta('Quem é José Dias?'); certo(/José Dias/.test(a) && /aggregado|agregado/i.test(await p.evaluate(() => trechosPara('Quem é José Dias?', pedacosLidos()).map(x => x.t).join(' '))), 'José Dias: achou o trecho que diz que ele é o agregado'); await p.screenshot({ path: join(telas, 'perguntar.png') });
    certo(/ainda não apareceu/.test(await pergunta('Quem é Escobar?')), 'Escobar: ainda não apareceu, sem spoiler');
    const fim = await p.evaluate(() => { const f = ateOnde(), P = pedacosLidos(); return P.every(x => x.c < f.cap || (x.c === f.cap && x.a + x.t.length <= f.off)); }); certo(fim, 'nenhum trecho passa da página aberta');
    await pergunta('Quem é José Dias?'); await p.click('#iaResp .achado'); await p.waitForTimeout(900); const v = await p.evaluate(() => ({ cap: L.cap, ate: ateOnde().cap })); certo(v.cap < cap.aqui && v.ate === cap.aqui, 'tocar leva ao trecho, e o que já foi lido continua valendo');
    await p.click('[data-resumo]'); certo(/últimas linhas/i.test(await p.evaluate(() => document.querySelector('#iaResp').innerText)), 'onde eu parei');
    semErros(erros, 'nenhum erro na página'); certo(!pedidos.length, 'nenhum pedido à internet'); await e.close();
  },
  // audiolivro de cinema: tempo real de cada palavra, som que muda com a cena, e cada som de fundo
  async cinema() {
    const { e, p, erros } = await abre(novaPasta(), [], { internet: true }); await p.evaluate(() => { document.querySelector('#dlg').close(); conf.voz = 'piper:kk-pm_alex'; salvaConf(); VN.liga(); return Promise.all([VN.pede({ tipo: 'prepara', voz: VN.id() }), exemplo()]); }); await lendo(p);
    // o silêncio de cada vírgula tem que cair entre duas palavras, onde os tempos dizem
    const r = await p.evaluate(async () => {
      const erro = []; let f, todas = true; // a voz fala sempre igual: mede frases diferentes
      for (const txt of ['Primeiro veio a chuva, depois o vento, enfim o silêncio.', 'Ela parou. Depois, tudo ficou escuro; ninguém falou, porque era tarde.', 'O homem chegou, bateu na porta, chamou duas vezes, e foi embora.', 'Se quiser, venha; se puder, traga pão, café, queijo e doce.', 'Primeiro, pense. Então, decida; por fim, comece.', 'A casa era velha, mas bonita; o jardim, enorme, dava para o rio.']) {
        f = await VN.pede({ tipo: 'fala', voz: VN.id(), texto: txt, vel: 1, gen: VN.seq }); const pal = temposDasPalavras(txt, 0, f), n = Math.round(f.sr * .01), en = []; if (f.grupos?.length !== pal.length) todas = false;
        for (let i = 0; i + n <= f.pcm.length; i += n) { let s = 0; for (let k = i; k < i + n; k++) s += f.pcm[k] ** 2; en.push(Math.sqrt(s / n)); }
        const pico = Math.max(...en), pausas = []; for (let i = 0, a = -1; i <= en.length; i++) { if (i < en.length && en[i] < pico * .05) { if (a < 0) a = i; } else if (a >= 0) { if (i - a >= 5) pausas.push([a * .01, i * .01]); a = -1; } }
        // só vale o silêncio que encosta na vírgula: o de dentro da palavra ("de-pois") não é pausa, e em algumas vírgulas a voz passa direto
        pal.forEach((x, k) => { if (!k || !todas || !/[,.;]$/.test(txt.slice(pal[k - 1].a, pal[k - 1].b))) return; const q = pausas.find(([a, b]) => a <= x.t + .04 && b >= f.grupos[k - 1][1]); if (q) erro.push(x.t - q[1]); });
      }
      erro.sort((a, b) => Math.abs(a) - Math.abs(b));
      const tx = textoCap(4), fr = [...tx.matchAll(/[^.!?…]+[.!?…]+/g)].slice(0, 25).map(x => x[0].trim()); let iguais = 0, ordem = true, ms = 0, seg = 0;
      for (const s of fr) { const q = await VN.pede({ tipo: 'fala', voz: VN.id(), texto: s, vel: 1, gen: VN.seq }), w = temposDasPalavras(s, 0, q); ms += q.ms; seg += q.pcm.length / q.sr; if (q.grupos?.length === w.length) iguais++; if (w.some((x, i) => i && x.t < w[i - 1].t) || w.at(-1).t > q.pcm.length / q.sr) ordem = false; }
      return { tem: !!f.grupos, todas, erro, iguais, n: fr.length, ordem, vezes: seg / ms * 1000 };
    });
    certo(r.tem, 'o modelo devolve a duração dos fonemas'); certo(r.todas && r.erro.length >= 9, `cada palavra tem o seu tempo (${r.erro.length} pausas conferidas)`); const ms = r.erro.map(x => Math.round(x * 1000)); const meio = ms[ms.length >> 1], nove = ms[Math.floor(ms.length * .9)]; certo(Math.abs(meio) < 60 && Math.abs(nove) < 150, `palavra acende na hora: erro mediano ${meio} ms, 9 em cada 10 até ${nove} ms (todos: ${ms.join(' ')})`); certo(r.ordem, `tempos em ordem; ${r.iguais} de ${r.n} frases batem palavra por palavra; fala ${r.vezes.toFixed(1)}× mais rápido que o tempo real`);
    const sons = await p.evaluate(async () => { const o = {}; Som.vol = .55; for (const [k] of SONS) { tocaSom(k); const a = Som.ctx.createAnalyser(); a.fftSize = 32768; Som.master.connect(a); const d = new Float32Array(32768); let s = 0, c = 0, mx = 0; for (let i = 0; i < 5; i++) { await espera(700); a.getFloatTimeDomainData(d); for (const v of d) { s += v * v; mx = Math.max(mx, Math.abs(v)); c++; } } o[k] = [+Math.sqrt(s / c).toFixed(4), +mx.toFixed(2)]; } tocaSom(null); return o; });
    certo(Object.values(sons).every(([rms, mx]) => rms > .001 && mx < 1.2), 'todos os sons tocam sem estourar: ' + JSON.stringify(sons));
    await p.evaluate(async () => { // um capítulo com chuva para a cena
      const c = L.cont.caps[L.cap]; c.html = '<h2>Teste</h2><p>Era uma tarde comum na cidade. Ele abriu o livro com calma.</p><p>Lá fora chovia forte. A chuva batia nos vidros e a goteira pingava na sala. O aguaceiro não parava.</p>' + '<p>Depois conversaram sobre negócios e contas da casa, sem pressa nenhuma.</p>'.repeat(20); L.txt.delete(L.cap); await carregaCap(L.cap); L.pag = 0; posiciona(); });
    await p.evaluate(() => { window.__acesas = []; const t0 = performance.now(), ac = Cinema.acende; Cinema.acende = function (a, b) { __acesas.push([Math.round(performance.now() - t0), textoCap(L.cap).slice(a, b)]); return ac.call(this, a, b); }; return Cinema.comeca(); }); await espera(p, () => CSS.highlights.get('palavra')); await p.waitForTimeout(6000); const vistas = await p.evaluate(() => __acesas); console.log('   ' + vistas.map(v => v.join(' ')).join(' | ')); const fala = vistas.map(v => v[1]).join(' '); certo(fala.startsWith('Teste Era uma tarde comum na cidade. Ele abriu o livro'), 'acende todas as palavras, na ordem');
    await espera(p, () => Som.ativo === 'chuva', null, 25000); certo(true, 'começou a chover junto com a história'); await p.waitForTimeout(500); await p.screenshot({ path: join(telas, 'cinema.png') });
    await p.click('#vzPlay'); certo(await p.evaluate(() => !Som.ativo && !CSS.highlights.get('palavra')), 'pausar cala o fundo'); await p.click('#vzPlay'); await espera(p, () => Som.ativo === 'chuva', null, 15000);
    await p.evaluate(() => { Voz.i = Voz.frases.length - 3; falaFrase(); }); await espera(p, () => !Som.ativo, null, 8000); certo(true, 'a chuva para quando o assunto muda');
    certo(await p.evaluate(() => { tocaSom('lareira'); Cinema.poe('mar'); const ok = Som.ativo === 'lareira'; pararVoz(); return ok && Som.ativo === 'lareira'; }), 'som escolhido pela pessoa não é trocado');
    semErros(erros, 'nenhum erro na página'); await e.close();
  },
  // vozes do Windows e voz natural (esta já vem no programa)
  async voz() {
    const d = novaPasta(); let { e, p, erros } = await abre(d, [], { internet: true });
    const vs = await p.evaluate(async () => { speechSynthesis.getVoices(); for (let i = 0; i < 20 && !speechSynthesis.getVoices().length; i++) await espera(200); return speechSynthesis.getVoices().map(v => `${v.name} [${v.lang}]`); });
    certo(vs.some(v => /pt/i.test(v)), 'voz do Windows em português: ' + vs.filter(v => /pt/i.test(v)).join(', '));
    const r = await p.evaluate(async () => { conf.voz = 'piper:kk-pm_alex'; VN.liga(); const voz = VN.id(); await VN.pede({ tipo: 'prepara', voz }); const f = await VN.pede({ tipo: 'fala', voz, texto: 'Boa leitura.', vel: 1, gen: VN.seq }); await script(LAME); const m = new lamejs.Mp3Encoder(1, f.sr, 64); return { voz, seg: f.pcm.length / f.sr, guardada: (await VN.tem(voz)).ok, mp3: m.encodeBuffer(new Int16Array(11520)).length }; });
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
  await Promise.all(Array.from({ length: +process.env.CABECEIRA_JUNTOS || 3 }, roda)); // CABECEIRA_JUNTOS=1: um por vez, para não pesar
  console.log(`\n${ruim ? ruim + ' parte(s) com falha' : 'Tudo certo'} em ${Math.round((Date.now() - t0) / 1000)} s`); process.exit(ruim ? 1 : 0);
}
