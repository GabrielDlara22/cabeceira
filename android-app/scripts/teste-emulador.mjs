// Testa o APK num emulador Android (roda no GitHub Actions).
// Abre o app, lê o livro de exemplo, vira páginas, testa voz, dicionário, tema, tela cheia,
// salvar em Downloads, "Abrir com" e o botão voltar. Tira fotos da tela em telas/.
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const PKG = 'io.github.gabrieldlara22.cabeceira';
const APK = process.argv[2] || 'cabeceira-teste.apk';
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8' });
const espera = ms => new Promise(r => setTimeout(r, ms));
mkdirSync('telas', { recursive: true });
const rel = [];
const log = (...a) => { const s = a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); console.log(s); rel.push(s); };
const foto = n => { const r = spawnSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64e6 }); writeFileSync(`telas/${n}.png`, r.stdout); log('foto', n); };

try {
  adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1'); // o próprio celular simulado às vezes trava e cobre o app com um aviso
  await espera(20000); // deixa o Android terminar de ligar
  log('instala:', adb('install', '-r', APK).trim());
  adb('shell', 'am', 'start', '-W', '-n', `${PKG}/.MainActivity`);
  await espera(15000);
  foto('01-abertura');

  // conecta no WebView pelo DevTools (o APK de teste é "debuggable")
  // (re)conecta: se a página cair ou o app reiniciar, acha o WebView de novo e segue o teste
  let ws = null, aberto = false, pidApp = '';
  let id = 0; const pend = new Map(); const erros = [];
  const pid = () => spawnSync('adb', ['shell', 'pidof', PKG], { encoding: 'utf8' }).stdout.trim();
  const emuladorVivo = () => spawnSync('adb', ['get-state'], { encoding: 'utf8' }).stdout.trim() === 'device';
  async function conecta() {
    let sock = '';
    for (let i = 0; i < 30 && !sock; i++) { const m = adb('shell', 'cat', '/proc/net/unix').match(/webview_devtools_remote_\d+/); if (m) sock = m[0]; else await espera(1000); }
    if (!sock) throw new Error('não achei o DevTools do WebView');
    adb('forward', 'tcp:9222', 'localabstract:' + sock);
    let pg = null;
    for (let i = 0; i < 60 && !pg; i++) { try { pg = (await (await fetch('http://127.0.0.1:9222/json')).json()).find(p => p.type === 'page'); } catch { } if (!pg) await espera(1000); }
    if (!pg) throw new Error('o WebView não tem página aberta');
    ws = new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = erro; });
    aberto = true; ws.onmessage = recebe;
    ws.onclose = () => {
      aberto = false; if (!emuladorVivo()) { log('DevTools desconectou: O EMULADOR DO GITHUB CAIU (não é o app)'); for (const [, r] of pend) r({ result: { exceptionDetails: { text: 'o emulador caiu' } } }); pend.clear(); return; }
      log(`DevTools desconectou (app ${pid() === pidApp ? 'continua o mesmo processo: a página recarregou' : pid() ? 'REINICIOU' : 'FECHOU'})`);
      for (const [, r] of pend) r({ result: { exceptionDetails: { text: 'a conexão caiu no meio do comando' } } }); pend.clear();
    };
    pidApp = pid();
    await cdp('Runtime.enable'); await cdp('Log.enable');
  }
  function recebe(ev) {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') erros.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') erros.push(m.params.args.map(a => a.value ?? (a.preview ? JSON.stringify(Object.fromEntries((a.preview.properties || []).map(p => [p.name, p.value]))) : a.description)).join(' ') + ' @ ' + (m.params.stackTrace?.callFrames?.[0] ? `${m.params.stackTrace.callFrames[0].url.split('/').pop()}:${m.params.stackTrace.callFrames[0].lineNumber + 1}` : '?'));
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') erros.push(m.params.entry.text + ' ' + (m.params.entry.url || ''));
  }
  // cada comando tem prazo: se o app travar ou a página cair, o teste anota e segue (em vez de morrer calado)
  const cdp = (method, params = {}) => new Promise(r => {
    const i = ++id; const t = setTimeout(() => { pend.delete(i); r({ result: { exceptionDetails: { text: `sem resposta em 45 s (${method})` } } }); }, 45000);
    pend.set(i, m => { clearTimeout(t); r(m); }); ws.send(JSON.stringify({ id: i, method, params }));
  });
  const js = async expr => {
    if (!aberto) { try { await espera(3000); if (!emuladorVivo()) return 'ERRO: o emulador do GitHub caiu (não é o app)'; if (!pid()) { log('o app fechou: abrindo de novo'); adb('shell', 'am', 'start', '-W', '-n', `${PKG}/.MainActivity`); await espera(8000); } await conecta(); log('reconectou; o app mostra:', (await cdp('Runtime.evaluate', { expression: `JSON.stringify({ livroAberto: typeof L !== 'undefined' && L.aberto, url: location.href })`, returnByValue: true })).result?.result?.value); } catch (e) { return 'ERRO: não reconectou: ' + e.message; } }
    const r = await cdp('Runtime.evaluate', { expression: `(async()=>{ ${expr} })()`, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) return 'ERRO: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
    return r.result?.result?.value;
  };
  await conecta();
  // recarrega para pegar também os erros do carregamento
  await js('location.reload()'); await espera(8000);

  log('ambiente:', await js(`return { nativo: !!window.Capacitor?.isNativePlatform?.(), android: document.documentElement.classList.contains('app-android'), voz: typeof speechSynthesis, tela: innerWidth + 'x' + innerHeight, webview: navigator.userAgent.match(/Chrome\\/[\\d.]+/)?.[0] }`));
  log('letras:', await js(`await document.fonts.ready; await Promise.all(['Literata Variable','Inter Variable','EB Garamond Variable'].map(f => document.fonts.load('16px "' + f + '"'))); return [...new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => f.family))]`));
  log('bibliotecas:', await js(`await pdfjs(); await script(LIB.fflate); return { pdfjs: typeof pdfjsLib, fflate: typeof fflate, de: LIB.pdf }`));
  log('erros ao abrir:', erros.length ? erros : 'nenhum');
  log('tela inicial:', await js(`return { vazio: !document.querySelector('#vazio')?.hidden, estante: document.querySelectorAll('#grade .livro, #grade > *').length, soWeb: getComputedStyle(document.querySelector('.so-web')).display }`));

  log('exemplo:', await js(`document.querySelector('#btExemplo').click(); for (let i = 0; i < 60 && !L.aberto; i++) await espera(500); await espera(3000); return { aberto: L.aberto, titulo: L.livro?.titulo, caps: L.cont?.caps.length, pag: document.querySelector('#lPag')?.textContent, n: L.n }`));
  foto('02-livro');
  log('vira:', await js(`await vira(1); await espera(1300); await vira(1); await espera(1300); return document.querySelector('#lPag').textContent`));
  foto('03-virou');
  log('barras:', await js(`alternaUI(true); await espera(800); return { topo: getComputedStyle(document.querySelector('#barra-topo')).transform }`));
  foto('04-menu');
  log('dicionario:', await js(`alternaUI(false); await abreDicionario('livro', { top: 300, bottom: 320, left: 100, width: 50, right: 150, height: 20 }); await espera(6000); return document.querySelector('#pop')?.innerText.slice(0, 160)`));
  foto('05-dicionario');
  log('voz:', await js(`document.querySelector('#pop').hidden = true; const v = speechSynthesis.getVoices().length; await iniciaVoz(); await espera(5000); const s = { vozes: v, falando: speechSynthesis.speaking, player: !document.querySelector('#voz').hidden, frase: Voz.i }; await espera(4000); s.fraseDepois = Voz.i; pararVoz(); return s`));
  log('noite:', await js(`conf.tema = 'noite'; salvaConf(); aplicaAparencia(true); await espera(1500); return document.querySelector('meta[name=theme-color]').content`));
  foto('06-noite');
  log('tela cheia:', await js(`telaCheia(); await espera(1500); return innerWidth + 'x' + innerHeight`));
  foto('07-tela-cheia');
  await js(`telaCheia(); await espera(1000); conf.tema = 'papel'; salvaConf(); aplicaAparencia(true); return 1`);
  // novidades da 2.0
  log('perguntar:', await js(`abrePainel('ia'); respondeTrechos('Quem é Machado?'); respondeTrechos(null); const s = document.querySelector('#iaResp').innerText.slice(0, 80); fechaPaineis(); return s`));
  log('sincronia:', await js(`const m = await Sinc.lib(); return { trystero: typeof m.joinRoom, qr: typeof m.qrcode, leitor: typeof m.jsQR, webrtc: typeof RTCPeerConnection, camera: !!navigator.mediaDevices?.getUserMedia, compartilhar: podeCompartilhar(new Blob(['x'])) }`));
  log('estante 3D:', await js(`await fechaLivro(); await espera(800); const m = await import('./estante3d.mjs'); const t0 = performance.now(); await m.abre(); const abriu = Math.round(performance.now() - t0); for (let i = 0; i < 40 && !m.espia().parado; i++) await espera(300); const e = m.espia(); return { ms: abriu, livros: e.livros.length, desenhos: e.desenhos }`));
  await espera(2500); foto('08-estante-3d');
  log('volta ao livro:', await js(`(await import('./estante3d.mjs')).fecha(); const l = (await DB.todos('livros'))[0]; await abreLivro(l.id); await espera(2500); return L.aberto`));
  log('salvar:', await js(`await salvaArquivo(new Blob(['teste da Cabeceira'], { type: 'text/plain' }), 'teste-cabeceira.txt'); await espera(1500); return 'ok'`));
  log('Downloads:', spawnSync('adb', ['shell', 'ls', '/sdcard/Download/Cabeceira/'], { encoding: 'utf8' }).stdout.trim());

  // "Abrir com": coloca um EPUB no cache do app e manda o Android abrir com a Cabeceira
  await js(`await fechaLivro(); return 1`);
  adb('push', '../exemplo/dom-casmurro.epub', '/data/local/tmp/livro.epub');
  adb('shell', 'chmod', '644', '/data/local/tmp/livro.epub');
  adb('shell', `run-as ${PKG} sh -c 'mkdir -p cache/teste && cat /data/local/tmp/livro.epub > cache/teste/Livro\\ aberto\\ pelo\\ sistema.epub'`);
  adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-t', 'application/epub+zip', '-d', `content://${PKG}.fileprovider/my_cache_images/teste/Livro%20aberto%20pelo%20sistema.epub`, '-n', `${PKG}/.MainActivity`);
  await espera(9000);
  log('abrir com:', await js(`return { aberto: L.aberto, titulo: L.livro?.titulo, nome: L.livro?.nome }`));
  foto('08-abrir-com');

  // botão voltar: do livro para a estante (não pode fechar o app)
  adb('shell', 'input', 'keyevent', '4'); await espera(2500);
  log('voltar:', await js(`return { aberto: L.aberto, estante: !document.querySelector('#estante').hidden }`));
  log('app na frente:', /cabeceira/.test(adb('shell', 'dumpsys', 'activity', 'activities').match(/topResumedActivity.*|mResumedActivity.*/)?.[0] || ''));
  foto('09-estante');

  log('erros no console:', erros.length ? erros : 'nenhum');
  ws.close();
} catch (e) {
  log('FALHOU:', e.stack || String(e));
  foto('99-falha');
}
try { log('logcat (erros):', spawnSync('adb', ['logcat', '-d', '-s', 'Capacitor/Console:E', 'chromium:E', 'AndroidRuntime:E'], { encoding: 'utf8', maxBuffer: 16e6 }).stdout.split('\n').slice(-60).join('\n')); } catch { }
writeFileSync('telas/relatorio.txt', rel.join('\n') + '\n');
process.exit(0);
