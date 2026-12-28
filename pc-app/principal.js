'use strict';
/* =========================================================
   Cabeceira · programa para Windows (processo principal do Electron)
   Mostra o mesmo site, com tudo embutido, e cuida do que é do Windows:
   janela, "Abrir com", salvar arquivo, lembrete, teclas de mídia e atualização.
   ========================================================= */
const { app, BrowserWindow, protocol, ipcMain, utilityProcess, dialog, shell, Menu, Tray, Notification, globalShortcut, powerSaveBlocker, nativeTheme, screen, session } = require('electron');
const fs = require('node:fs'), path = require('node:path');

const WWW = path.join(__dirname, 'www'), ORIGEM = 'app://cabeceira';
const ICONE = path.join(WWW, 'icone-512.png');
const EXT_LIVRO = /\.(pdf|epub|mobi|azw3?|prc|fb2|docx|txt|cbz|cabeceira)$/i;
const PASTA_PORTATIL = process.env.PORTABLE_EXECUTABLE_DIR;
const TESTE = !!process.env.CABECEIRA_TESTE; // nos testes nada é gravado fora da pasta de dados

app.setAppUserModelId('io.github.gabrieldlara22.cabeceira');

/* ---------------- onde ficam os livros ---------------- */
// versão portátil: os dados ficam ao lado do .exe (dá para levar no pendrive)
if (process.env.CABECEIRA_DADOS) app.setPath('userData', process.env.CABECEIRA_DADOS);
else if (PASTA_PORTATIL) {
  const p = path.join(PASTA_PORTATIL, 'Cabeceira-dados');
  try { fs.mkdirSync(p, { recursive: true }); fs.accessSync(p, fs.constants.W_OK); app.setPath('userData', p); } catch { /* pasta protegida: usa o lugar padrão */ }
}

app.commandLine.appendSwitch('enable-features', 'SharedArrayBuffer'); // vários núcleos para a voz, se o motor nativo falhar
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

const unica = app.requestSingleInstanceLock();
if (!unica) app.quit();

/* ---------------- preferências do programa ---------------- */
const arqPref = () => path.join(app.getPath('userData'), 'programa.json');
let pref = {};
const lePref = () => { try { pref = JSON.parse(fs.readFileSync(arqPref(), 'utf8')) || {}; } catch { pref = {}; } };
const salvaPref = () => { try { fs.writeFileSync(arqPref(), JSON.stringify(pref)); } catch (e) { console.warn('preferências', e.message); } };

/* ---------------- arquivos do app (app://cabeceira/…) ---------------- */
const TIPOS = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', txt: 'text/plain; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', wasm: 'application/wasm', epub: 'application/epub+zip', gz: 'application/octet-stream' };
const CSP = [
  "default-src 'self'", "script-src 'self' blob: 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline' blob:",
  "img-src 'self' blob: data: https:", "font-src 'self' blob: data:", "media-src 'self' blob: data:",
  "connect-src 'self' blob: data: https: wss:", "worker-src 'self' blob:", "frame-src 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'none'"
].join('; ');
async function serve(req) {
  const u = new URL(req.url);
  if (u.host !== 'cabeceira') return new Response('', { status: 404 });
  let alvo; try { alvo = path.normalize(path.join(WWW, decodeURIComponent(u.pathname))); } catch { return new Response('', { status: 400 }); }
  if (alvo !== WWW && !alvo.startsWith(WWW + path.sep)) return new Response('', { status: 403 });
  if (u.pathname === '/') alvo = path.join(WWW, 'index.html');
  try {
    const dados = await fs.promises.readFile(alvo), ext = path.extname(alvo).slice(1).toLowerCase();
    return new Response(dados, { headers: { 'content-type': TIPOS[ext] || 'application/octet-stream', 'content-length': String(dados.length), 'content-security-policy': CSP, 'x-content-type-options': 'nosniff' } });
  } catch { return new Response('', { status: 404 }); }
}

/* ---------------- "Abrir com Cabeceira" ---------------- */
let janela = null, paginaPronta = false;
const fila = [];
const livrosDe = (args, pasta) => args.slice(1).filter(a => !a.startsWith('-') && EXT_LIVRO.test(a)).map(a => path.resolve(pasta || process.cwd(), a)).filter(a => { try { return fs.statSync(a).isFile(); } catch { return false; } });
let abrindo = Promise.resolve();
function mandaArquivos() {
  if (!paginaPronta || !janela) return;
  for (const c of fila.splice(0)) abrindo = abrindo.then(async () => {
    try { const dados = await fs.promises.readFile(c); janela?.webContents.send('arquivo', { nome: path.basename(c), dados }); }
    catch { janela?.webContents.send('falha', `Não consegui abrir ${path.basename(c)}`); }
  });
}

/* ---------------- janela ---------------- */
function lugarDaJanela() {
  const j = pref.janela, area = screen.getPrimaryDisplay().workAreaSize;
  const padrao = { width: Math.min(1280, area.width), height: Math.min(860, area.height) };
  if (!j) return padrao;
  // o monitor em que ela estava pode ter sido desligado
  const cabe = screen.getAllDisplays().some(d => j.x < d.workArea.x + d.workArea.width - 80 && j.x + j.width > d.workArea.x + 80 && j.y >= d.workArea.y - 10 && j.y < d.workArea.y + d.workArea.height - 60);
  return cabe ? { x: j.x, y: j.y, width: j.width, height: j.height } : padrao;
}
const paraFora = url => { if (/^(https?|mailto):/i.test(url)) shell.openExternal(url).catch(() => { }); };

function abreJanela() {
  if (janela) { if (janela.isMinimized()) janela.restore(); janela.show(); janela.focus(); return; }
  paginaPronta = false;
  const lugar = lugarDaJanela();
  const j = janela = new BrowserWindow({
    ...lugar, minWidth: 380, minHeight: 480, show: false, title: 'Cabeceira', icon: ICONE,
    backgroundColor: pref.cor || '#f4efe6', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'ponte.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false }
  });
  // com zoom do Windows (125%, 150%) o Electron cria a janela uns pixels maior que o pedido: acerta o tamanho,
  // senão ela cresce a cada abertura, as páginas são refeitas e o ponto da leitura recua
  j.setBounds({ ...j.getBounds(), ...lugar });
  const criada = j.getNormalBounds(), pedida = { x: criada.x, y: criada.y, ...lugar };
  if (pref.janela?.max) j.maximize();
  j.once('ready-to-show', () => j.show());

  const guarda = () => {
    if (j.isDestroyed() || j.isMinimized() || j.isFullScreen()) return;
    const b = j.getNormalBounds(), igual = ['x', 'y', 'width', 'height'].every(k => Math.abs(b[k] - criada[k]) <= 1);
    pref.janela = { ...(igual ? pedida : b), max: j.isMaximized() };
  };
  j.on('resize', guarda); j.on('move', guarda);

  // antes de fechar, a página guarda o ponto exato em que a leitura parou
  let liberada = false;
  j.on('close', e => {
    guarda(); salvaPref();
    if (liberada || !paginaPronta) return;
    e.preventDefault();
    const fim = () => { if (liberada) return; liberada = true; if (!j.isDestroyed()) j.close(); };
    ipcMain.once('podeFechar', fim); setTimeout(fim, 2000);
    j.webContents.send('fechando');
  });
  j.on('closed', () => { ipcMain.removeAllListeners('podeFechar'); janela = null; paginaPronta = false; telaAcesa(false); teclasDeMidia(false); });

  const w = j.webContents;
  w.setWindowOpenHandler(({ url }) => { paraFora(url); return { action: 'deny' }; });
  w.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGEM + '/')) { e.preventDefault(); paraFora(url); } });
  w.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    if (i.key === 'F11') { e.preventDefault(); j.setFullScreen(!j.isFullScreen()); }
    else if (i.key === 'Escape' && j.isFullScreen()) { e.preventDefault(); j.setFullScreen(false); }
    else if (i.key === 'F12' && i.control && i.shift) w.toggleDevTools();
  });
  // botão direito: copiar e colar nos campos de texto e nos trechos selecionados
  w.on('context-menu', (_, p) => {
    const m = [];
    if (p.isEditable) m.push({ role: 'cut', label: 'Recortar', enabled: p.editFlags.canCut }, { role: 'copy', label: 'Copiar', enabled: p.editFlags.canCopy }, { role: 'paste', label: 'Colar', enabled: p.editFlags.canPaste }, { type: 'separator' }, { role: 'selectAll', label: 'Selecionar tudo' });
    else if (p.selectionText.trim()) m.push({ role: 'copy', label: 'Copiar' });
    if (m.length) Menu.buildFromTemplate(m).popup({ window: j });
  });
  w.on('render-process-gone', (_, d) => { if (d.reason !== 'clean-exit' && !j.isDestroyed()) { paginaPronta = false; j.reload(); } });
  j.loadURL(ORIGEM + '/index.html');
}

/* ---------------- pedidos da página ---------------- */
const daPagina = e => !!janela && e.senderFrame?.url.startsWith(ORIGEM + '/');
const recebe = (canal, fn) => ipcMain.on(canal, (e, ...a) => { if (daPagina(e)) fn(...a); });

ipcMain.handle('pronto', e => {
  if (!daPagina(e)) return null;
  paginaPronta = true; setImmediate(mandaArquivos);
  return { versao: app.getVersion(), portatil: !!PASTA_PORTATIL };
});
ipcMain.handle('salvar', async (e, nome, dados) => {
  if (!daPagina(e)) return { ok: false };
  const limpo = String(nome).replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').trim() || 'arquivo';
  const ext = path.extname(limpo).slice(1);
  const pasta = pref.pastaSalvar && fs.existsSync(pref.pastaSalvar) ? pref.pastaSalvar : app.getPath('downloads');
  const r = await dialog.showSaveDialog(janela, { title: 'Salvar', defaultPath: path.join(pasta, limpo), filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }, { name: 'Todos os arquivos', extensions: ['*'] }] : [] });
  if (r.canceled || !r.filePath) return { cancelado: true };
  try { await fs.promises.writeFile(r.filePath, Buffer.from(dados)); pref.pastaSalvar = path.dirname(r.filePath); salvaPref(); return { ok: true }; }
  catch (err) { return { erro: err.code === 'EACCES' || err.code === 'EPERM' ? 'sem permissão para salvar nessa pasta' : err.code === 'ENOSPC' ? 'o disco está cheio' : err.message }; }
});

let trava = null;
function telaAcesa(liga) {
  if (liga && trava == null) trava = powerSaveBlocker.start('prevent-display-sleep');
  else if (!liga && trava != null) { powerSaveBlocker.stop(trava); trava = null; }
}
recebe('telaAcesa', telaAcesa);
recebe('telaCheia', () => janela.setFullScreen(!janela.isFullScreen()));
recebe('tema', (cor, escuro) => {
  if (!/^#[\da-f]{6}$/i.test(cor)) return;
  pref.cor = cor; pref.escuro = escuro; salvaPref();
  nativeTheme.themeSource = escuro ? 'dark' : 'light'; janela?.setBackgroundColor(cor);
});

// teclas de mídia do teclado e do fone: só enquanto a voz está lendo
const MIDIA = { MediaPlayPause: 'alterna', MediaNextTrack: 'proxima', MediaPreviousTrack: 'anterior', MediaStop: 'parar' };
function teclasDeMidia(liga) {
  for (const [tecla, acao] of Object.entries(MIDIA)) {
    if (!liga) globalShortcut.unregister(tecla);
    else if (!globalShortcut.isRegistered(tecla)) globalShortcut.register(tecla, () => janela?.webContents.send('midia', acao));
  }
}
recebe('voz', teclasDeMidia);

/* ---------------- voz natural ----------------
   O cálculo fica num processo à parte (motor-voz.js), que é encerrado depois de uns minutos sem uso. */
let motor = null, nMotor = 0, folga = null; const falas = new Map();
function ligaMotor() {
  if (motor) return motor;
  const m = motor = utilityProcess.fork(path.join(__dirname, 'motor-voz.js'), [], { serviceName: 'Cabeceira voz' });
  m.on('message', r => { const f = falas.get(r.id); falas.delete(r.id); f?.(r); });
  m.on('exit', () => { if (motor === m) motor = null; for (const f of falas.values()) f({ erro: 'o motor da voz fechou' }); falas.clear(); });
  return m;
}
ipcMain.handle('motorVoz', (e, d) => {
  if (!daPagina(e)) return { erro: 'recusado' };
  const m = {}; if (d?.ids) { m.ids = Array.from(d.ids, Number); m.estilo = Float32Array.from(d.estilo || []); m.vel = Math.max(.5, Math.min(3, +d.vel || 1)); if (m.ids.length > 512 || m.estilo.length !== 256 || m.ids.some(x => !Number.isInteger(x) || x < 0 || x > 177)) return { erro: 'pedido inválido' }; }
  clearTimeout(folga); folga = setTimeout(() => { if (!falas.size) motor?.kill(); }, 5 * 60e3);
  return new Promise(ok => { m.id = ++nMotor; falas.set(m.id, ok); ligaMotor().postMessage(m); });
});

/* ---------------- lembrete diário ----------------
   Com o lembrete ligado, fechar a janela deixa só um ícone perto do relógio, e o programa
   instalado abre escondido junto com o Windows. Desligar o lembrete desfaz as duas coisas. */
let bandeja = null, saindo = false;
const diaDe = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const comLembrete = () => (pref.lembrete?.hora || 0) > 0;
function ajustaLembrete() {
  const liga = comLembrete();
  if (liga && !bandeja) {
    bandeja = new Tray(require('electron').nativeImage.createFromPath(ICONE).resize({ width: 16, height: 16 }));
    bandeja.setToolTip('Cabeceira'); bandeja.on('click', abreJanela);
    bandeja.setContextMenu(Menu.buildFromTemplate([{ label: 'Abrir a Cabeceira', click: abreJanela }, { type: 'separator' }, { label: 'Sair', click: () => { saindo = true; app.quit(); } }]));
  } else if (!liga && bandeja) { bandeja.destroy(); bandeja = null; }
  if (app.isPackaged && !PASTA_PORTATIL && !TESTE) {
    const op = { name: 'Cabeceira', path: process.execPath, args: ['--escondido'] };
    if (app.getLoginItemSettings(op).openAtLogin !== liga) app.setLoginItemSettings({ ...op, openAtLogin: liga });
  }
}
function confereLembrete(agora = new Date()) {
  const l = pref.lembrete; if (!comLembrete()) return false;
  const dia = diaDe(agora);
  if (agora.getHours() < l.hora || pref.avisado === dia || (l.dia === dia && l.cumprida)) return false;
  pref.avisado = dia; salvaPref();
  const n = new Notification({ title: 'Hora de ler 📖', body: l.corpo || 'Que tal ler um pouco hoje?', icon: ICONE });
  n.on('click', abreJanela); n.show();
  return true;
}
recebe('lembrete', d => {
  const hora = Math.max(0, Math.min(23, Math.trunc(+d?.hora) || 0));
  // hora nova que já passou hoje: começa amanhã
  if (hora && hora !== pref.lembrete?.hora) { const a = new Date(); if (a.getHours() >= hora) pref.avisado = diaDe(a); else delete pref.avisado; }
  pref.lembrete = { hora, corpo: String(d?.corpo || '').slice(0, 200), dia: String(d?.dia || ''), cumprida: !!d?.cumprida };
  salvaPref(); ajustaLembrete();
});

/* ---------------- atualização ---------------- */
let atualizador = null;
function procuraAtualizacao() {
  if (!app.isPackaged || TESTE) return;
  try {
    const { autoUpdater } = require('electron-updater'); atualizador = autoUpdater;
    autoUpdater.autoDownload = !PASTA_PORTATIL; autoUpdater.autoInstallOnAppQuit = !PASTA_PORTATIL;
    autoUpdater.on('update-downloaded', i => janela?.webContents.send('atualizacao', { versao: i.version, pronta: true }));
    if (PASTA_PORTATIL) autoUpdater.on('update-available', i => janela?.webContents.send('atualizacao', { versao: i.version, pronta: false }));
    autoUpdater.on('error', e => console.warn('atualização', e?.message));
    const ve = () => autoUpdater.checkForUpdates().catch(() => { });
    setTimeout(ve, 8000); setInterval(ve, 6 * 3600e3);
  } catch (e) { console.warn('atualização', e.message); }
}
recebe('atualizar', () => {
  if (PASTA_PORTATIL || !atualizador) return paraFora('https://github.com/GabrielDlara22/cabeceira/releases/latest');
  const instala = () => atualizador.quitAndInstall(true, true);
  if (janela) { janela.once('closed', () => setImmediate(instala)); saindo = false; atualizando = true; janela.close(); } else instala();
});
let atualizando = false;

/* ---------------- vida do programa ---------------- */
if (unica) {
  lePref(); nativeTheme.themeSource = pref.escuro ? 'dark' : 'light';
  fila.push(...livrosDe(process.argv));
  app.on('second-instance', (_, args, pasta) => { fila.push(...livrosDe(args, pasta)); if (args.includes('--escondido')) return; abreJanela(); mandaArquivos(); });
  app.on('window-all-closed', () => { if (!atualizando && (saindo || !comLembrete())) app.quit(); });
  app.on('before-quit', () => { saindo = true; });
  app.on('will-quit', () => { globalShortcut.unregisterAll(); motor?.kill(); });
  Menu.setApplicationMenu(null);
  app.whenReady().then(() => {
    protocol.handle('app', serve);
    const PODE = new Set(['fullscreen', 'clipboard-sanitized-write', 'persistent-storage', 'screen-wake-lock']);
    session.defaultSession.setPermissionRequestHandler((_, p, ok) => ok(PODE.has(p)));
    session.defaultSession.setPermissionCheckHandler((_, p) => PODE.has(p));
    ajustaLembrete(); setInterval(() => confereLembrete(), 30e3); setTimeout(() => confereLembrete(), 5000);
    if (!process.argv.includes('--escondido') || !comLembrete()) abreJanela();
    procuraAtualizacao();
  });
}
if (TESTE) globalThis.__teste = { confereLembrete, pref: () => pref, fila, mandaArquivos, livrosDe, bandeja: () => !!bandeja };
