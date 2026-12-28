'use strict';
// Ponte entre a página e o Windows: só estas funções ficam disponíveis para a página.
const { contextBridge, ipcRenderer } = require('electron');
const ouve = canal => fn => { ipcRenderer.on(canal, (_, dado) => fn(dado)); };
contextBridge.exposeInMainWorld('CabeceiraPC', {
  pronto: () => ipcRenderer.invoke('pronto'),
  salvar: (nome, dados) => ipcRenderer.invoke('salvar', nome, dados),
  telaAcesa: ligada => ipcRenderer.send('telaAcesa', !!ligada),
  tema: (cor, escuro) => ipcRenderer.send('tema', String(cor), !!escuro),
  telaCheia: () => ipcRenderer.send('telaCheia'),
  voz: ativa => ipcRenderer.send('voz', !!ativa),
  motorVoz: dados => ipcRenderer.invoke('motorVoz', dados),
  lembrete: dados => ipcRenderer.send('lembrete', dados),
  podeFechar: () => ipcRenderer.send('podeFechar'),
  atualizar: () => ipcRenderer.send('atualizar'),
  aoAbrirArquivo: ouve('arquivo'),
  aoFalhar: ouve('falha'),
  aoFechar: ouve('fechando'),
  aoControlarVoz: ouve('midia'),
  aoAtualizar: ouve('atualizacao')
});
