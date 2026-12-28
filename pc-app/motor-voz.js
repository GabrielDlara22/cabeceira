'use strict';
/* =========================================================
   Cabeceira · motor da voz natural (processo à parte do programa)
   Recebe os sons da frase, já separados pela página, e devolve o áudio. Roda em código nativo:
   umas quatro vezes mais rápido do que dentro da página.
   ========================================================= */
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ort = require('onnxruntime-node'), DURACOES = '/encoder/Clip_output_0';
let sessao = null;
// soma a duração de cada som à lista de saídas do modelo (explicado em voz-natural.js)
function comDuracoes(m) { const campo = (n, b) => [n << 3 | 2, b.length, ...b]; return Buffer.concat([m, Buffer.from(campo(7, campo(12, [...campo(1, [...Buffer.from(DURACOES)]), ...campo(2, campo(1, [8, 1]))])))]); }
const abre = () => sessao ||= fs.promises.readFile(path.join(__dirname, 'www', 'voz', 'model_quantized.onnx')).then(m => ort.InferenceSession.create(comDuracoes(m), { intraOpNumThreads: Math.max(1, Math.min(6, os.availableParallelism() >> 1)), interOpNumThreads: 1 }));
// se o programa fechar de repente, este processo não pode ficar sozinho gastando memória
const pai = process.ppid; setInterval(() => { try { process.kill(pai, 0); } catch { process.exit(0); } }, 3000);
let fila = Promise.resolve();
process.parentPort.on('message', ({ data: m }) => { fila = fila.then(async () => {
  try {
    const s = await abre(); if (!m.ids) return process.parentPort.postMessage({ id: m.id, ok: true });
    const r = await s.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from(m.ids, BigInt), [1, m.ids.length]), style: new ort.Tensor('float32', Float32Array.from(m.estilo), [1, 256]), speed: new ort.Tensor('float32', Float32Array.of(m.vel), [1]) });
    process.parentPort.postMessage({ id: m.id, pcm: Float32Array.from(r.waveform.data), dur: Float32Array.from(r[DURACOES].data) });
  } catch (e) { process.parentPort.postMessage({ id: m.id, erro: String(e?.message || e) }); }
}); });
