'use strict';
/* =========================================================
   Cabeceira · ponte com o Android (só roda dentro do app)
   Troca o que o WebView não tem pelo jeito nativo:
   voz, salvar/compartilhar, tela acesa, tela cheia e "Abrir com".
   ========================================================= */
(() => {
  const C = window.Capacitor;
  if (!C?.isNativePlatform?.()) return;
  document.documentElement.classList.add('app-android');
  if (typeof C.registerPlugin !== 'function') { console.error('Cabeceira: núcleo do Capacitor (vendor/capacitor.js) não carregou'); return; }
  const N = C.registerPlugin('Cabeceira'), TTS = C.registerPlugin('TextToSpeech'), App = C.registerPlugin('App');

  // botão "voltar" do Android: fecha o que estiver por cima; no livro, volta à estante; na estante, minimiza
  App.addListener('backButton', () => {
    const q = s => document.querySelector(s), visivel = s => { const e = q(s); return e && !e.hidden; };
    const dlg = q('dialog[open]');
    if (dlg) { dlg.close(); return; } // fechar = "cancelar" (não clica em nenhum botão, que poderia baixar ou apagar algo)
    if (visivel('#visor')) return fechaVisor();
    if (typeof L !== 'undefined' && L.aberto) {
      if (visivel('#rapida')) return fechaRapida();
      if (visivel('#menuSel') || visivel('#pop')) { escondeSel(); q('#pop').hidden = true; return; }
      if (visivel('#painel')) return fechaPaineis();
      fechaLivro(); return;
    }
    App.minimizeApp();
  });

  const paraBase64 = blob => new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = erro; r.readAsDataURL(blob); });

  // salvar: vai para a pasta Downloads do celular
  window.salvaArquivo = async (blob, nome) => {
    try { await N.salvar({ nome: nome.replace(/[\\/:*?"<>|]+/g, ' ').trim(), mime: blob.type || 'application/octet-stream', dados: await paraBase64(blob) }); toast('Salvo em Downloads'); }
    catch (e) { toast('Não consegui salvar: ' + (e?.message || e)); }
  };
  window.podeCompartilhar = () => true;
  window.compartilhaArquivo = async (blob, nome, texto) => {
    try { await N.compartilhar({ nome, mime: blob.type || 'application/octet-stream', dados: await paraBase64(blob), texto: texto || '' }); } catch { }
  };

  // tela acesa enquanto lê
  window.pedeTelaAcesa = () => N.telaAcesa({ ligada: true }).catch(() => { });
  window.soltaTela = () => N.telaAcesa({ ligada: false }).catch(() => { });

  // tela cheia: esconde as barras do Android
  let imersivo = false;
  window.telaCheia = () => { imersivo = !imersivo; N.imersivo({ ligado: imersivo }).catch(() => { }); };

  // voz: o WebView do Android não tem speechSynthesis, então usamos a voz do sistema pelo plugin
  let vozesN = [];
  const carregaVozes = () => TTS.getSupportedVoices().then(r => { vozesN = (r.voices || []).map((v, i) => ({ i, name: v.name || v.voiceURI || `Voz ${i + 1}`, lang: (v.lang || '').replace('_', '-'), voiceURI: v.voiceURI, default: !!v.default })); }).catch(() => { });
  carregaVozes();
  let atual = null;
  class Fala { constructor(t) { this.text = t; this.lang = 'pt-BR'; this.rate = 1; this.voice = null; this.onend = null; this.onerror = null; } }
  const voz = {
    getVoices: () => vozesN,
    onvoiceschanged: null,
    get speaking() { return !!atual; },
    speak(u) {
      atual = u;
      const op = { text: u.text, lang: u.voice?.lang || u.lang || 'pt-BR', rate: u.rate || 1, pitch: 1, volume: 1, queueStrategy: 0 };
      if (u.voice && Number.isInteger(u.voice.i)) op.voice = u.voice.i;
      TTS.speak(op).then(() => { if (atual === u) { atual = null; u.onend?.({}); } })
        .catch(e => { if (atual === u) { atual = null; u.onerror?.({ error: String(e?.message || e) }); } });
    },
    cancel() { const u = atual; atual = null; TTS.stop().catch(() => { }); if (u) u.onerror?.({ error: 'interrupted' }); },
    pause() { this.cancel(); }, resume() { }
  };
  Object.defineProperty(window, 'speechSynthesis', { value: voz, configurable: true });
  window.SpeechSynthesisUtterance = Fala;
  // voz natural: o cálculo roda no motor nativo do Android (MotorVoz.java)
  window.MotorVoz = async ({ ids, estilo, vel }) => {
    const r = await N.motorVoz(ids ? { ids: Array.from(ids), estilo: Array.from(estilo), vel } : {}); if (!ids) return {};
    const b = atob(r.pcm), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return { pcm: Float32Array.from(new Int16Array(u.buffer), v => v / 32768), dur: r.dur };
  };
  // se não tiver voz em português, oferece instalar
  const iniciaVozOrig = window.iniciaVoz;
  window.iniciaVoz = async off => {
    if (!vozesN.length) await carregaVozes();
    if (!vozesN.length && !VN.usando() && localStorage.getItem('cabeceira.vozNova')) { toast('Instale uma voz em Configurações › Acessibilidade › Texto para fala'); TTS.openInstall?.().catch(() => { }); return; }
    return iniciaVozOrig(off);
  };

  // botões de volume viram a página (só com livro aberto, opção ligada e sem a voz lendo: aí o volume volta a ser volume)
  N.addListener('volume', ({ dir }) => { if (typeof L !== 'undefined' && L.aberto) { L.ultAtiv = Date.now(); vira(dir); } });
  let volLigado = null;
  setInterval(() => {
    const quer = typeof L !== 'undefined' && !!L.aberto && conf.volume !== false && !(typeof Voz !== 'undefined' && Voz.ativo && !Voz.pausado) &&!document.querySelector('dialog[open]');
    if (quer !== volLigado) { volLigado = quer; N.teclasVolume({ ligado: quer }).catch(() => { }); }
  }, 400);

  // voz com a tela apagada: serviço do Android + player na notificação, tela de bloqueio e fone Bluetooth
  let vozEstado = '';
  const sincronizaVoz = () => {
    if (typeof Voz === 'undefined' || typeof L === 'undefined') return;
    const ligado = !!(Voz.ativo && L.aberto);
    const titulo = L.livro?.titulo || 'Cabeceira', sub = L.cont?.caps?.[L.cap]?.t || L.livro?.autor || '';
    const est = ligado ? [titulo, sub, !Voz.pausado].join('|') : '';
    if (est === vozEstado) return; vozEstado = est;
    N.vozServico({ ligado, titulo, sub, tocando: !Voz.pausado }).catch(() => { });
  };
  setInterval(sincronizaVoz, 500);
  N.addListener('vozControle', ({ acao }) => {
    if (typeof Voz === 'undefined' || !Voz.ativo) { if (acao === 'parar') sincronizaVoz(); return; }
    const playPausa = () => $('#vzPlay').click();
    if (acao === 'pausar' && !Voz.pausado) playPausa();
    else if (acao === 'tocar' && Voz.pausado) playPausa();
    else if (acao === 'parar') pararVoz();
    else if (acao === 'proxima' || acao === 'anterior') {
      calaVoz(); Voz.i = Math.max(0, Math.min(Voz.frases.length, Voz.i + (acao === 'proxima' ? 1 : -1)));
      Voz.pausado = false; atualizaVozUI(); falaFrase();
    }
    sincronizaVoz();
  });
  // ao fechar o app pela lista de recentes, some com a notificação
  addEventListener('pagehide', () => N.vozServico({ ligado: false }).catch(() => { }));

  // barras do Android com a cor do tema (o site já atualiza a <meta name="theme-color">)
  let corAtual = '';
  const pintaBarras = (forcar) => {
    const cor = document.querySelector('meta[name=theme-color]')?.content || '#f4efe6';
    if (cor === corAtual && !forcar) return; corAtual = cor;
    const m = cor.match(/^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
    const lum = m ? (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255 : 1;
    N.corBarras({ cor: m ? '#' + m.slice(1).join('') : '#f4efe6', escuro: lum < 0.5 }).catch(() => { });
  };
  new MutationObserver(() => pintaBarras()).observe(document.head, { subtree: true, attributes: true, attributeFilter: ['content'] });
  addEventListener('resize', () => setTimeout(() => pintaBarras(true), 300)); // ao girar a tela o Android repinta as barras

  // lembrete diário: agenda os avisos dos próximos 7 dias (pula hoje se a meta já foi cumprida).
  // Reagenda sempre que o app vai para o fundo, com o livro e o tempo que falta atualizados.
  const LN = C.registerPlugin('LocalNotifications'), IDS = [7001, 7002, 7003, 7004, 7005, 7006, 7007];
  window.Lembrete = {
    async agenda(pedir) {
      try {
        await LN.cancel({ notifications: IDS.map(id => ({ id })) }).catch(() => { });
        const h = +conf.lembrete || 0; if (!h) return;
        if (pedir) { const p = await LN.requestPermissions(); if (p.display !== 'granted') { toast('Sem permissão de notificação: ligue em Configurações › Apps › Cabeceira'); return; } }
        const livros = await DB.todos('livros'), estados = await DB.todos('estado');
        const ult = estados.filter(e => e.ultimo && e.pct < .99).sort((a, b) => b.ultimo - a.ultimo)[0], livro = ult && livros.find(l => l.id === ult.id);
        const minHoje = Math.round(((await DB.get('dias', hoje()).catch(() => null))?.seg || 0) / 60), meta = conf.meta || 20;
        const corpo = livro ? `Que tal ${meta} minutos de "${livro.titulo}"? Você está em ${Math.round(ult.pct * 100)}%.` : `Que tal ${meta} minutos de leitura hoje?`;
        const avisos = [];
        for (let k = 0; k < 7; k++) {
          const d = new Date(); d.setDate(d.getDate() + k); d.setHours(h, 0, 0, 0);
          if (d <= new Date() || (k === 0 && minHoje >= meta)) continue;
          avisos.push({ id: IDS[k], title: 'Hora de ler 📖', body: corpo, schedule: { at: d, allowWhileIdle: true }, smallIcon: 'ic_lembrete', iconColor: '#b5542c' });
        }
        if (avisos.length) await LN.schedule({ notifications: avisos });
      } catch (e) { console.warn('lembrete', e); }
    }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && conf.lembrete) Lembrete.agenda(false); });

  // "Abrir com Cabeceira" (PDF/EPUB tocado no gerenciador de arquivos, WhatsApp, Drive…)
  let pronto = false; const fila = [];
  const abreDoSistema = async a => {
    if (!a?.caminho) return;
    if (!pronto) { fila.push(a); return; }
    try {
      const r = await fetch(C.convertFileSrc(a.caminho)); if (!r.ok) throw new Error('não consegui ler o arquivo');
      const b = await r.blob();
      // nome sem extensão (WhatsApp, Drive…): deduz pelo tipo do arquivo
      let nome = a.nome || 'livro';
      const ext = { 'application/pdf': 'pdf', 'application/epub+zip': 'epub', 'text/plain': 'txt', 'application/vnd.comicbook+zip': 'cbz', 'application/x-cbz': 'cbz', 'application/x-mobipocket-ebook': 'mobi', 'application/vnd.amazon.ebook': 'azw3', 'application/x-fictionbook+xml': 'fb2', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx' }[a.mime || b.type];
      if (ext && !/\.(pdf|epub|txt|cbz|mobi|azw3?|prc|fb2|docx)$/i.test(nome)) nome += '.' + ext;
      await importa([new File([b], nome, { type: a.mime || b.type })]);
    } catch (e) { toast('Não consegui abrir: ' + (e?.message || e)); }
  };
  N.addListener('arquivo', abreDoSistema);
  addEventListener('DOMContentLoaded', () => {
    pintaBarras(true);
    setTimeout(async () => {
      pronto = true;
      for (const a of fila.splice(0)) await abreDoSistema(a);
      N.arquivoPendente().then(abreDoSistema).catch(() => { });
    }, 500);
  });
})();
