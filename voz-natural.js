/* =========================================================
   Cabeceira · voz natural (roda dentro do aparelho, sem internet)
   Kokoro-82M (hexgrad/Kokoro-82M, Apache 2.0; versão ONNX da onnx-community)
   + ONNX Runtime Web + piper-phonemize (espeak-ng) em WebAssembly.
   No programa do PC e no app Android tudo já vem junto (pasta voz/) e o cálculo usa o motor
   nativo; no site, fica guardado no Cache Storage depois do primeiro download.
   ========================================================= */
'use strict';
importScripts('fala.js');
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/';
const PHON = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/';
const KK = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/';
const CACHE = 'cabeceira-voz-natural', EMBUTIDA = self.location.protocol === 'app:' || self.location.origin === 'https://localhost'; // programa do PC · app Android
const NUCLEOS = typeof SharedArrayBuffer === 'undefined' ? 1 : Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 2) >> 1)); // o programa do PC libera vários núcleos; o site não
const WASM = NUCLEOS > 1 ? 'ort-wasm-simd-threaded.wasm' : 'ort-wasm-simd.wasm';
const VOZES = ['pm_alex', 'pf_dora', 'pm_santa'], MODELO = KK + 'onnx/model_quantized.onnx', SR = 24000;
const MOTOR = [ORT + 'ort.wasm.min.js', ORT + WASM, PHON + 'piper_phonemize.js', PHON + 'piper_phonemize.wasm', PHON + 'piper_phonemize.data'];
const VOZ = [MODELO, KK + 'tokenizer.json', ...VOZES.map(v => `${KK}voices/${v}.bin`)], TUDO = [...MOTOR, ...VOZ];
const TAM = [['model_quantized.onnx', 92361116], ['.bin', 522240], ['tokenizer.json', 3500], ['ort-wasm-simd.wasm', 10595041], ['ort-wasm-simd-threaded.wasm', 10700000], ['ort.wasm.min.js', 142930], ['piper_phonemize.data', 18077249], ['piper_phonemize.wasm', 635212], ['piper_phonemize.js', 120714]];
// idioma do livro → idioma do separador de sons
const ESPEAK = { pt: 'pt-br', en: 'en-us', es: 'es', fr: 'fr', it: 'it' };

let O = null, criaPhon = null, phon = null, phonArgs = null, sessao = null, vocab = null, estilos = null;

/* baixa (ou pega do que já está guardado) vários arquivos, avisando o progresso somado */
async function pegaTodos(urls, avisa) {
  if (EMBUTIDA) return Object.fromEntries(await Promise.all(urls.map(async u => { const r = await fetch('voz/' + u.split('/').pop()); if (!r.ok) throw new Error('faltou um arquivo da voz'); return [u, await r.blob()]; })));
  const c = await caches.open(CACHE), out = {}, falta = [];
  for (const u of urls) { const r = await c.match(u); if (r) out[u] = await r.blob(); else falta.push(u); }
  if (!falta.length) return out;
  const total = falta.reduce((s, u) => s + (TAM.find(([k]) => u.endsWith(k))?.[1] || 0), 0); let feito = 0;
  for (const u of falta) {
    const r = await fetch(u); if (!r.ok) throw new Error(`não consegui baixar (${r.status})`);
    const ler = r.body.getReader(), partes = [];
    for (;;) { const { done, value } = await ler.read(); if (done) break; partes.push(value); feito += value.length; avisa?.({ feito, total: Math.max(total, feito) }); }
    const b = new Blob(partes, { type: r.headers.get('content-type') || 'application/octet-stream' });
    await c.put(u, new Response(b, { headers: { 'content-type': b.type, 'content-length': String(b.size) } }));
    out[u] = b;
  }
  return out;
}

/* O modelo calcula quantos quadros dura cada som, mas não devolve. No formato do ONNX (protobuf), um campo
   repetido no fim do arquivo é somado ao que já existe: estes bytes só acrescentam essa conta à lista de saídas. */
const DURACOES = '/encoder/Clip_output_0';
function comDuracoes(m) {
  const campo = (n, b) => [n << 3 | 2, b.length, ...b], nome = [...new TextEncoder().encode(DURACOES)], extra = campo(7, campo(12, [...campo(1, nome), ...campo(2, campo(1, [8, 1]))]));
  const r = new Uint8Array(m.length + extra.length); r.set(m); r.set(extra, m.length); return r;
}

/* no PC e no Android, quem calcula é o motor nativo (motor-voz.js e MotorVoz.java), bem mais rápido; se ele falhar, calcula aqui mesmo */
let nativo = EMBUTIDA, nPed = 0; const pedidos = new Map();
const aoNativo = m => new Promise((ok, erro) => { const n = ++nPed; pedidos.set(n, { ok, erro }); self.postMessage({ nativo: n, ...m }); });
async function calcula(ids, estilo, vel) {
  if (nativo) try { return await aoNativo({ ids, estilo, vel }); } catch (e) { console.warn('motor nativo', e); nativo = false; await prepara(); }
  const r = await sessao.run({ input_ids: new O.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]), style: new O.Tensor('float32', estilo, [1, 256]), speed: new O.Tensor('float32', Float32Array.of(vel), [1]) });
  return { pcm: Float32Array.from(r.waveform.data), dur: r[DURACOES]?.data };
}

async function prepara(avisa) {
  if (sessao || (nativo && estilos)) return;
  const a = await pegaTodos(nativo ? TUDO.filter(u => u !== MODELO && !u.startsWith(ORT)) : TUDO, avisa), url = u => URL.createObjectURL(a[u]);
  if (!O && !nativo) { importScripts(url(ORT + 'ort.wasm.min.js')); O = self.ort; O.env.wasm.numThreads = NUCLEOS; O.env.wasm.wasmPaths = { [WASM]: url(ORT + WASM) }; }
  if (!criaPhon) {
    importScripts(url(PHON + 'piper_phonemize.js')); criaPhon = self.createPiperPhonemize;
    const wasm = await a[PHON + 'piper_phonemize.wasm'].arrayBuffer(), dados = await a[PHON + 'piper_phonemize.data'].arrayBuffer();
    phonArgs = { wasmBinary: wasm, getPreloadedPackage: () => dados.slice(0) };
  }
  vocab = JSON.parse(await a[KK + 'tokenizer.json'].text()).model.vocab;
  estilos = {}; for (const v of VOZES) estilos[v] = new Float32Array(await a[`${KK}voices/${v}.bin`].arrayBuffer());
  if (nativo) { try { await aoNativo({}); return; } catch (e) { console.warn('motor nativo', e); nativo = false; return prepara(avisa); } }
  const modelo = new Uint8Array(await a[MODELO].arrayBuffer()), op = { executionProviders: ['wasm'] };
  try { sessao = await O.InferenceSession.create(comDuracoes(modelo), op); } catch (e) { console.warn('voz sem tempos', e); sessao = await O.InferenceSession.create(modelo, op); }
}

/* texto → sons (espeak-ng). Ele pode devolver a frase em vários pedaços: junta todos, senão a fala sai cortada */
function fonemas(texto, lingua) {
  return new Promise((ok, erro) => {
    const partes = []; let feito = false;
    const fim = () => { if (feito) return; feito = true; if (partes.length) ok(partes.join(' ')); else { phon = null; erro(new Error('sem fonemas')); } };
    self._phonSai = d => { try { const j = JSON.parse(d); if (j.phonemes?.length) partes.push(j.phonemes.join('')); } catch { } };
    const roda = m => { try { m.callMain(['-l', lingua, '--input', JSON.stringify([{ text: texto }]), '--espeak_data', '/espeak-ng-data']); } catch (e) { if (!/ExitStatus|unwind/i.test(e?.name || e)) { phon = null; feito = true; return erro(e); } } partes.length ? fim() : setTimeout(fim, 50); };
    if (phon) return roda(phon);
    criaPhon({ ...phonArgs, noInitialRun: true, print: d => self._phonSai?.(d), printErr: () => { } }).then(m => { phon = m; roda(m); }, erro);
  });
}
// a Kokoro usa um símbolo só para "tch" e "dj" e escreve o til do "ũ" separado
const sons = async (t, l) => { let p; try { p = await fonemas(t, l); } catch { p = await fonemas(t, l); } return [...p.normalize('NFC').replaceAll('ũ', 'u\u0303').replaceAll('dʒ', 'ʤ').replaceAll('tʃ', 'ʧ').replace(/([.!?…;:,])(?=[\p{L}ˈˌ])/gu, '$1 ').replace(/\s+/g, ' ').trim()].filter(c => vocab[c] != null); };

async function fala(voz, texto, vel, lg) {
  const dito = lg === 'pt' ? paraFalar(texto) : texto.replace(/[«»]/g, '"').replace(/\s*[—–]\s*/g, ', ').replace(/^[\s,]+/, '').replace(/\s+/g, ' ').trim();
  const s = await sons(dito, ESPEAK[lg] || ESPEAK.pt), est = estilos[voz] || estilos.pm_alex, blocos = [], pcms = [], grupos = []; let ini = 0, t = 0, exato = true;
  // o modelo aceita até 510 sons por vez: divide numa pausa ou num espaço
  while (s.length - ini > 480) { let c = -1; for (let k = ini + 480; k > ini + 200; k--) if (/[,;:.!?]/.test(s[k])) { c = k + 1; break; } if (c < 0) c = s.lastIndexOf(' ', ini + 480); if (c <= ini) c = ini + 480; blocos.push(s.slice(ini, c)); ini = c; }
  blocos.push(s.slice(ini));
  for (const b of blocos) {
    if (!b.some(c => /\p{L}/u.test(c))) continue;
    const n = b.length, ids = [0, ...b.map(c => vocab[c]), 0];
    const { pcm, dur } = await calcula(ids, est.slice(n * 256, n * 256 + 256), Math.max(.5, Math.min(3, vel || 1))); pcms.push(pcm);
    if (dur) { const k = 600 / SR; let x = t + dur[0] * k - .04, g = null; /* o som sai uns 40 ms antes do que a conta do modelo diz */ b.forEach((c, i) => { const d = dur[i + 1] * k; if (c === ' ') g = null; else if (/[\p{L}\p{M}ˈˌː]/u.test(c)) { if (!g) grupos.push(g = [x, x, 0]); g[1] = x + d; g[2]++; } x += d; }); } else exato = false;
    t += pcm.length / SR;
  }
  const pcm = new Float32Array(pcms.reduce((x, p) => x + p.length, 0)); let o = 0; for (const p of pcms) { pcm.set(p, o); o += p.length; }
  return { pcm, sr: SR, grupos: exato && grupos.length ? porPalavra(texto, grupos, lg) : null };
}
/* "1998" vira sete palavras faladas: junta os tempos delas numa palavra escrita só */
function porPalavra(texto, G, lg) {
  const q = [...texto.matchAll(/[^\s—–]*[\p{L}\d][^\s—–]*/gu)].map(m => lg === 'pt' ? Math.max(1, paraFalar(m[0]).split(' ').filter(p => /[\p{L}\d]/u.test(p)).length) : 1);
  if (q.reduce((a, b) => a + b, 0) !== G.length) return G;
  let i = 0; return q.map(n => { const g = G.slice(i, i += n); return [g[0][0], g.at(-1)[1], g.reduce((s, x) => s + x[2], 0)]; });
}

// um pedido por vez (o separador de sons é um só); "gen" descarta frases que ficaram para trás
let fila = Promise.resolve(), gen = 0;
self.onmessage = ({ data: m }) => {
  if (m.tipo === 'gen') { gen = m.gen; return; }
  if (m.tipo === 'nativo') { const e = pedidos.get(m.n); pedidos.delete(m.n); return m.erro ? e?.erro(new Error(m.erro)) : e?.ok(m); }
  fila = fila.then(() => trata(m));
};
async function trata(m) {
  const responde = (x, tr) => self.postMessage({ id: m.id, ...x }, tr || []);
  if (m.tipo === 'fala' && m.gen < gen) return responde({ erro: 'cancelado' });
  try {
    if (m.tipo === 'tem') {
      if (EMBUTIDA) { await caches.delete(CACHE); return responde({ ok: true, embutida: true }); } // vozes de versões antigas
      const c = await caches.open(CACHE); for (const k of await c.keys()) if (!TUDO.includes(k.url)) await c.delete(k); // vozes de versões antigas
      let falta = 0; for (const u of TUDO) if (!await c.match(u)) falta += TAM.find(([k]) => u.endsWith(k))?.[1] || 1;
      responde({ ok: !falta, falta });
    } else if (m.tipo === 'prepara') {
      await prepara(p => self.postMessage({ id: m.id, prog: p })); responde({ ok: true });
    } else if (m.tipo === 'fala') {
      await prepara();
      const t0 = performance.now(), { pcm, sr, grupos } = await fala(m.voz.replace(/^kk-/, ''), m.texto, m.vel, m.lingua || 'pt');
      responde({ pcm, sr, grupos, ms: performance.now() - t0 }, [pcm.buffer]);
    } else if (m.tipo === 'apaga') {
      const c = await caches.open(CACHE); for (const u of VOZ) await c.delete(u);
      sessao = null; responde({ ok: true });
    }
  } catch (e) { responde({ erro: String(e?.message || e) }); }
}
