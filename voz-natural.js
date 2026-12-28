/* =========================================================
   Cabeceira · voz natural (roda dentro do aparelho, sem internet depois de baixar)
   Vozes Piper (rhasspy/piper-voices, licença MIT) + ONNX Runtime Web
   + piper-phonemize (espeak-ng) em WebAssembly. Tudo fica guardado no
   Cache Storage do navegador depois do primeiro download.
   ========================================================= */
'use strict';
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/';
const PHON = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/';
const HF = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/';
const CACHE = 'cabeceira-voz-natural';
const TAM = [['.onnx', 63201294], ['.onnx.json', 5000], ['ort-wasm-simd.wasm', 10595041], ['ort.wasm.min.js', 142930], ['piper_phonemize.data', 18077249], ['piper_phonemize.wasm', 635212], ['piper_phonemize.js', 120714]];
const caminho = v => { const [loc, nome, q] = v.split('-'); return `${loc.split('_')[0]}/${loc}/${encodeURIComponent(nome)}/${q}/${encodeURIComponent(v)}.onnx`; };
// motor (igual para todas as vozes) e modelo de cada voz
const motor = () => [ORT + 'ort.wasm.min.js', ORT + 'ort-wasm-simd.wasm', PHON + 'piper_phonemize.js', PHON + 'piper_phonemize.wasm', PHON + 'piper_phonemize.data'];
const daVoz = v => [HF + caminho(v), HF + caminho(v) + '.json'];

let O = null, criaPhon = null, phon = null, sessao = null, cfg = null, vozAtual = '';

async function noCache(url) { const c = await caches.open(CACHE); return c.match(url); }
/* baixa (ou pega do cache) vários arquivos, avisando o progresso somado */
async function pegaTodos(urls, avisa) {
  const c = await caches.open(CACHE), out = {}, falta = [];
  for (const u of urls) { const r = await c.match(u); if (r) out[u] = await r.blob(); else falta.push(u); }
  if (!falta.length) return out;
  // tamanho total (para a barra): os arquivos grandes têm tamanho conhecido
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

async function preparaMotor(avisa) {
  if (O && criaPhon) return;
  const a = await pegaTodos(motor(), avisa);
  const url = b => URL.createObjectURL(b);
  importScripts(url(a[ORT + 'ort.wasm.min.js'])); O = self.ort;
  O.env.wasm.numThreads = 1; // GitHub Pages não libera várias threads
  O.env.wasm.wasmPaths = { 'ort-wasm-simd.wasm': url(a[ORT + 'ort-wasm-simd.wasm']) };
  importScripts(url(a[PHON + 'piper_phonemize.js'])); criaPhon = self.createPiperPhonemize;
  const wasm = await a[PHON + 'piper_phonemize.wasm'].arrayBuffer(), dados = await a[PHON + 'piper_phonemize.data'].arrayBuffer();
  self._phonArgs = { wasmBinary: wasm, getPreloadedPackage: () => dados.slice(0) };
}

/* texto → números de fonemas (espeak-ng) */
function fonemas(texto) {
  return new Promise((ok, erro) => {
    let feito = false;
    // o módulo guarda a função de saída quando nasce: um "despachante" deixa reaproveitar o mesmo módulo
    self._phonSai = d => { if (feito) return; try { const j = JSON.parse(d); feito = true; ok(j.phoneme_ids); } catch { } };
    const roda = m => { try { m.callMain(['-l', cfg.espeak.voice, '--input', JSON.stringify([{ text: texto }]), '--espeak_data', '/espeak-ng-data']); } catch (e) { if (!feito && !/ExitStatus|unwind/i.test(e?.name || e)) erro(e); } if (!feito) setTimeout(() => { if (!feito) { phon = null; erro(new Error('sem fonemas')); } }, 50); };
    if (phon) { roda(phon); return; }
    criaPhon({ ...self._phonArgs, noInitialRun: true, print: d => self._phonSai?.(d), printErr: () => { } }).then(m => { phon = m; roda(m); }, erro);
  });
}

/* O modelo já calcula quantos quadros dura cada fonema, mas não devolve. No formato do ONNX (protobuf), um campo
   repetido no fim do arquivo é somado ao que já existe: estes bytes só acrescentam essa conta à lista de saídas. */
const DURACOES = '/Ceil_output_0';
function comDuracoes(m) {
  const campo = (n, b) => [n << 3 | 2, b.length, ...b], nome = [...new TextEncoder().encode(DURACOES)], extra = campo(7, campo(12, [...campo(1, nome), ...campo(2, campo(1, [8, 1]))]));
  const r = new Uint8Array(m.length + extra.length); r.set(m); r.set(extra, m.length); return r;
}
/* tempos de cada palavra falada: [começo, fim, quantos fonemas], em segundos */
function gruposDe(ids, dur, amostras, sr) {
  const esp = cfg.phoneme_id_map[' ']?.[0], pad = cfg.phoneme_id_map['_']?.[0], total = dur.reduce((s, x) => s + x, 0); if (!total || dur.length !== ids.length) return null;
  const k = amostras / sr / total, out = []; let t = 0, g = null;
  for (let i = 0; i < ids.length; i++) { const d = dur[i] * k, id = ids[i]; if (id === esp) g = null; else if (id !== pad && i > 0 && i < ids.length - 1) { if (!g) out.push(g = [t, t, 0]); g[1] = t + d; g[2]++; } t += d; }
  return out;
}

async function preparaVoz(v, avisa) {
  await preparaMotor(avisa);
  if (vozAtual === v && sessao) return;
  const a = await pegaTodos(daVoz(v), avisa);
  cfg = JSON.parse(await a[HF + caminho(v) + '.json'].text());
  const modelo = new Uint8Array(await a[HF + caminho(v)].arrayBuffer()), opc = { executionProviders: ['wasm'] };
  try { sessao = await O.InferenceSession.create(comDuracoes(modelo), opc); } catch (e) { console.warn('voz sem tempos', e); sessao = await O.InferenceSession.create(modelo, opc); }
  vozAtual = v;
}

async function fala(texto, vel) {
  const t = texto.replace(/\s+/g, ' ').trim();
  let ids; try { ids = await fonemas(t); } catch { phon = null; ids = await fonemas(t); } // módulo novo se o antigo travar
  const inf = cfg.inference || {};
  const feeds = {
    input: new O.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new O.Tensor('int64', BigInt64Array.from([BigInt(ids.length)])),
    scales: new O.Tensor('float32', Float32Array.from([inf.noise_scale ?? .667, (inf.length_scale ?? 1) / Math.max(.5, Math.min(3, vel || 1)), inf.noise_w ?? .8]))
  };
  if (cfg.num_speakers > 1) feeds.sid = new O.Tensor('int64', BigInt64Array.from([0n]));
  const r = await sessao.run(feeds);
  const pcm = r.output.data, sr = cfg.audio.sample_rate, dur = r[DURACOES]?.data; return { pcm, sr, grupos: dur ? gruposDe(ids, Array.from(dur), pcm.length, sr) : null };
}

// um pedido por vez (o fonemizador é um só); "gen" descarta frases que ficaram para trás
let fila = Promise.resolve(), gen = 0;
self.onmessage = ({ data: m }) => {
  if (m.tipo === 'gen') { gen = m.gen; return; }
  fila = fila.then(() => trata(m));
};
async function trata(m) {
  const responde = (x, tr) => self.postMessage({ id: m.id, ...x }, tr || []);
  if (m.tipo === 'fala' && m.gen < gen) return responde({ erro: 'cancelado' });
  try {
    if (m.tipo === 'tem') {
      const urls = [...motor(), ...daVoz(m.voz)]; let ok = true; for (const u of urls) if (!await noCache(u)) { ok = false; break; }
      const vozOk = !!(await noCache(daVoz(m.voz)[0])), motorOk = (await Promise.all(motor().map(noCache))).every(Boolean);
      responde({ ok, vozOk, motorOk });
    } else if (m.tipo === 'prepara') {
      await preparaVoz(m.voz, p => self.postMessage({ id: m.id, prog: p }));
      responde({ ok: true });
    } else if (m.tipo === 'fala') {
      await preparaVoz(m.voz);
      const t0 = performance.now(), { pcm, sr, grupos } = await fala(m.texto, m.vel);
      responde({ pcm, sr, grupos, ms: performance.now() - t0 }, [pcm.buffer]);
    } else if (m.tipo === 'apaga') {
      const c = await caches.open(CACHE); for (const u of daVoz(m.voz)) await c.delete(u);
      if (m.tudo) await caches.delete(CACHE);
      if (vozAtual === m.voz) { sessao = null; vozAtual = ''; }
      responde({ ok: true });
    }
  } catch (e) { responde({ erro: String(e?.message || e) }); }
};
