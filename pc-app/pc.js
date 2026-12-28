'use strict';
/* =========================================================
   Cabeceira · ponte com o Windows (só roda dentro do programa)
   Troca o que muda no computador: salvar arquivo, tela acesa, "Abrir com",
   lembrete, teclas de mídia, cor da janela e aviso de versão nova.
   ========================================================= */
(() => {
  const P = window.CabeceiraPC; if (!P) return;
  document.documentElement.classList.add('app-pc');

  // salvar: janela "Salvar como" do Windows
  window.salvaArquivo = async (blob, nome) => {
    const r = await P.salvar(nome, new Uint8Array(await blob.arrayBuffer()));
    if (r?.ok) return;
    if (r?.erro) toast('Não consegui salvar: ' + r.erro, 5000);
    // cancelado ou com erro: para aqui, para a tela não dizer "salvo"
    await new Promise(() => { });
  };
  // no Windows o jeito de levar um arquivo é salvar: sem o botão "Enviar…"
  for (const k of ['share', 'canShare']) { try { Object.defineProperty(navigator, k, { value: undefined, configurable: true }); } catch { } }

  window.pedeTelaAcesa = async () => P.telaAcesa(true);
  window.soltaTela = () => P.telaAcesa(false);
  window.telaCheia = () => P.telaCheia(); // F, F11 e o botão do menu; Esc sai
  P.aoFalhar(m => toast(m, 5000));

  // barra da janela clara ou escura, junto com o tema
  let corAtual = '';
  const pinta = () => {
    const cor = document.querySelector('meta[name=theme-color]')?.content || ''; if (cor === corAtual) return; corAtual = cor;
    const m = cor.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i); if (!m) return;
    P.tema(cor, (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255 < .5);
  };
  new MutationObserver(pinta).observe(document.head, { subtree: true, attributes: true, attributeFilter: ['content'] });

  // teclas de mídia do teclado e do fone controlam a leitura em voz alta
  let vozLigada = false;
  setInterval(() => { const v = !!(Voz.ativo && L.aberto); if (v !== vozLigada) { vozLigada = v; P.voz(v); } }, 500);
  P.aoControlarVoz(acao => {
    if (!Voz.ativo) return;
    if (acao === 'alterna') $('#vzPlay').click();
    else if (acao === 'parar') pararVoz();
    else {
      calaVoz(); Voz.i = Math.max(0, Math.min(Voz.frases.length, Voz.i + (acao === 'proxima' ? 1 : -1)));
      Voz.pausado = false; atualizaVozUI(); falaFrase();
    }
  });

  // lembrete diário
  let portatil = false;
  window.Lembrete = {
    async agenda(avisar) {
      const hora = +conf.lembrete || 0, meta = conf.meta || 20;
      let corpo = '', cumprida = false;
      if (hora) try {
        const livros = await DB.todos('livros'), estados = await DB.todos('estado');
        const ult = estados.filter(e => e.ultimo && e.pct < .99).sort((a, b) => b.ultimo - a.ultimo)[0], livro = ult && livros.find(l => l.id === ult.id);
        cumprida = ((await DB.get('dias', hoje()).catch(() => null))?.seg || 0) >= meta * 60;
        corpo = livro ? `Que tal ${meta} minutos de "${livro.titulo}"? Você está em ${Math.round(ult.pct * 100)}%.` : `Que tal ${meta} minutos de leitura hoje?`;
      } catch (e) { console.warn('lembrete', e); }
      P.lembrete({ hora, corpo, dia: hoje(), cumprida });
      if (avisar && hora) toast(portatil ? 'Para o aviso chegar, deixe a Cabeceira aberta perto do relógio' : 'Para avisar na hora, a Cabeceira vai abrir escondida junto com o Windows', 6000);
    }
  };
  setInterval(() => { if (conf.lembrete) Lembrete.agenda(false); }, 60e3);

  // fechar a janela: guarda antes onde a leitura parou
  P.aoFechar(async () => {
    try { if (L.aberto) await salvaPos(true); if (conf.lembrete) await Lembrete.agenda(false); } catch (e) { console.warn(e); }
    P.podeFechar();
  });

  // livro ou backup aberto pelo Windows (dois cliques, "Abrir com", arrastar no ícone)
  let vez = Promise.resolve();
  P.aoAbrirArquivo(({ nome, dados }) => {
    vez = vez.then(async () => {
      const f = new File([dados], nome);
      if (/\.cabeceira$/i.test(nome)) { if (L.aberto) await fechaLivro(); await restauraBackup(f); }
      else await importa([f]);
    }).catch(e => toast('Não consegui abrir: ' + (e?.message || e), 5000));
  });

  P.aoAtualizar(({ versao, pronta }) => {
    document.querySelector('#pcNova')?.remove();
    const d = document.createElement('div'); d.id = 'pcNova'; d.setAttribute('role', 'status');
    const t = document.createElement('span'), ir = document.createElement('button'), x = document.createElement('button');
    t.textContent = pronta ? `Versão ${versao} pronta.` : `Saiu a versão ${versao}.`;
    ir.className = 'btn pri'; ir.textContent = pronta ? 'Reiniciar e atualizar' : 'Baixar'; ir.onclick = () => { d.remove(); P.atualizar(); };
    x.className = 'btn'; x.textContent = 'Depois'; x.onclick = () => d.remove();
    d.append(t, ir, x); document.body.append(d);
  });

  addEventListener('DOMContentLoaded', () => {
    pinta();
    // depois que a estante aparecer, recebe os arquivos que o Windows mandou abrir
    setTimeout(async () => { const i = await P.pronto(); portatil = !!i?.portatil; if (conf.lembrete) Lembrete.agenda(false); }, 400);
  });
})();
