// Junta as bibliotecas da sincronização num arquivo só, em vendor/sincronia (usado pelo site, pelo Android e pelo Windows).
// Só precisa rodar de novo quando uma delas mudar de versão:  node scripts/monta-vendor.mjs
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), para = join(app, '../vendor/sincronia'); mkdirSync(para, { recursive: true });
await build({
  stdin: { contents: "export { joinRoom, getRelaySockets } from 'trystero'; import q from 'qrcode-generator'; import j from 'jsqr'; export const qrcode = q, jsQR = j.default || j;", resolveDir: app },
  bundle: true, format: 'esm', minify: true, target: 'es2022', legalComments: 'none', outfile: join(para, 'sincronia.mjs')
});
const lic = ['trystero', 'qrcode-generator', 'jsqr'].map(p => { const j = JSON.parse(readFileSync(join(app, 'node_modules', p, 'package.json'), 'utf8')); let t = ''; for (const f of ['LICENSE', 'LICENSE.md']) try { t = readFileSync(join(app, 'node_modules', p, f), 'utf8'); break; } catch { } return `${j.name} ${j.version} (${j.license})\n\n${t}`; });
writeFileSync(join(para, 'LICENCAS.txt'), lic.join('\n\n----------------------------------------\n\n'));
// three.js: só as partes que a estante 3D usa
const p3 = join(app, '../vendor/estante3d'); mkdirSync(p3, { recursive: true });
const usa = [...new Set([...readFileSync(join(app, '../estante3d.mjs'), 'utf8').matchAll(/\bT\.([A-Z]\w+)/g)].map(m => m[1]))];
await build({ stdin: { contents: `export { ${usa.join(', ')} } from 'three';`, resolveDir: app }, bundle: true, format: 'esm', minify: true, target: 'es2022', legalComments: 'none', outfile: join(p3, 'three.mjs') });
writeFileSync(join(p3, 'LICENCA.txt'), 'three.js ' + JSON.parse(readFileSync(join(app, 'node_modules/three/package.json'), 'utf8')).version + '\n\n' + readFileSync(join(app, 'node_modules/three/LICENSE'), 'utf8'));
console.log('vendor/sincronia e vendor/estante3d prontos:', usa.length, 'partes do three.js');
