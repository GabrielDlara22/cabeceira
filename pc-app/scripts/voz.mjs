// Põe as vozes naturais dentro do programa do PC e do app Android, conferidas pela impressão digital (SHA-256).
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export async function poeVoz(www, cache, semReserva = false) {
  const vn = readFileSync(new URL('../../voz-natural.js', import.meta.url), 'utf8'), base = Object.fromEntries([['H', 'KK'], ['O', 'ORT'], ['P', 'PHON']].map(([k, n]) => [k, vn.match(new RegExp(`const ${n} = '([^']+)'`))[1]])), sha = b => createHash('sha256').update(b).digest('hex');
  const VOZ = {
    'model_quantized.onnx': ['H/onnx/', 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478'],
    'tokenizer.json': ['H/', '77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34'],
    'pm_alex.bin': ['H/voices/', '0175c753f59c54e7fd5a995bedef0c5ff2fb67e0043dd3dcb2ae74ec2acbeb2a'],
    'pf_dora.bin': ['H/voices/', '3da7b5b2d91847ebf5646f57631af6ececae3c29a89cd300f06edf9aa6cfe9ee'],
    'pm_santa.bin': ['H/voices/', '8b012db3185778afe2e45a62cbad69db73021774fe68dda634bcc748a982eede'],
    'ort.wasm.min.js': ['O/', '90533a3fd7006df7f897c0d63c468996da5c8e430e39964d92ebe586c4996614'],
    'ort-wasm-simd-threaded.wasm': ['O/', '86e907409c5a79b7475b6ca690e404fa5c5f5714054a3926f3b0bf40559d7d2e'],
    'piper_phonemize.js': ['P/', 'fef0c2fc442d24fdef5c7c7cc37d5da2314407640fe11ab1bfe347c723dff19b'],
    'piper_phonemize.wasm': ['P/', 'b777cd107a91d2bcc6a1ea46f2c26a662a7407394fe84589198aeaa83dd7a9d6'],
    'piper_phonemize.data': ['P/', '29f1025eb23a5b5c192cd14a6efbce4509402ff265405072ee6f7d1a09b78f8c']
  };
  mkdirSync(join(www, 'voz')); mkdirSync(join(cache, 'voz'), { recursive: true });
  for (const [f, [onde, certo]] of Object.entries(VOZ)) {
    if (semReserva && onde[0] === 'O') continue; // motor reserva, em WebAssembly: só no PC
    const g = join(cache, 'voz', f);
    if (!existsSync(g) || sha(readFileSync(g)) !== certo) {
      const r = await fetch(base[onde[0]] + onde.slice(2) + f); if (!r.ok) throw new Error(`Voz: ${f} (${r.status})`);
      const b = Buffer.from(await r.arrayBuffer()); if (sha(b) !== certo) throw new Error('Voz: arquivo diferente do esperado: ' + f); writeFileSync(g, b);
    }
    cpSync(g, join(www, 'voz', f));
  }
  writeFileSync(join(www, 'voz', 'LICENCAS.txt'), 'Vozes: Kokoro-82M, de hexgrad, Apache 2.0 (https://huggingface.co/hexgrad/Kokoro-82M; licença em https://www.apache.org/licenses/LICENSE-2.0), versão ONNX da onnx-community.\nMotor: ONNX Runtime, da Microsoft, MIT (https://github.com/microsoft/onnxruntime).\nSeparador de sons: piper-phonemize, MIT (https://github.com/rhasspy/piper-phonemize), com espeak-ng, GPL-3.0 ou posterior (código: https://github.com/espeak-ng/espeak-ng; licença em https://www.gnu.org/licenses/gpl-3.0.html), compilação @diffusionstudio/piper-wasm (https://github.com/diffusion-studio/piper-wasm).\n');
}
