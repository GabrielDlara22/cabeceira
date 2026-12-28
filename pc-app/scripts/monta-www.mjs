// Monta a pasta www/ do programa para Windows a partir do site (raiz do repositório).
// Tudo o que o site baixa da internet vai junto: bibliotecas, letras, acervo, OCR e listas de palavras.
// As vozes naturais (uns 125 MB) também vão, conferidas pela impressão digital (SHA-256).
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { poeVoz } from './voz.mjs';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), site = join(app, '..'), www = join(app, 'www'), nm = join(app, 'node_modules'), cache = join(app, '.cache');
rmSync(www, { recursive: true, force: true });
mkdirSync(join(www, 'vendor', 'fonts'), { recursive: true }); mkdirSync(join(www, 'vendor', 'dic')); mkdirSync(cache, { recursive: true });

for (const f of ['estilo.css', 'leitor.js', 'extras.js', 'fala.js', 'cinema.js', 'ia.js', 'sincronia.js', 'estante3d.mjs', 'voz-natural.js', 'icone.svg', 'icone-192.png', 'icone-512.png', 'LICENSE']) cpSync(join(site, f), join(www, f));
for (const p of ['exemplo', 'acervo', 'vendor']) cpSync(join(site, p), join(www, p), { recursive: true });
cpSync(join(app, 'pc.js'), join(www, 'pc.js'));

const LIBS = {
  'pdfjs-dist/build/pdf.min.js': 'pdf.min.js', 'pdfjs-dist/build/pdf.worker.min.js': 'pdf.worker.min.js',
  'fflate/umd/index.js': 'fflate.js', 'mammoth/mammoth.browser.min.js': 'mammoth.js', 'lamejs/lame.min.js': 'lame.js',
  'tesseract.js/dist/tesseract.min.js': 'tess/tesseract.js', 'tesseract.js/dist/worker.min.js': 'tess/worker.js',
  'tesseract.js-core/tesseract-core-simd-lstm.wasm.js': 'tess/tesseract-core-simd-lstm.wasm.js',
  '@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz': 'tess/por.traineddata.gz',
  '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz': 'tess/eng.traineddata.gz'
};
for (const [de, para] of Object.entries(LIBS)) cpSync(join(nm, de), join(www, 'vendor', para));

// troca que confere: se o site mudar e o trecho sumir, a montagem para em vez de gerar um programa quebrado
const troca = (txt, de, para, oque) => { const n = txt.replace(de, para); if (n === txt) throw new Error('Não achei no site: ' + oque); return n; };
const semCDN = (txt, f) => { if (/cdn\.jsdelivr|cdnjs/.test(txt)) throw new Error('Sobrou CDN em ' + f); return txt; };
const le = f => readFileSync(join(site, f), 'utf8'), grava = (f, t) => writeFileSync(join(www, f), semCDN(t, f));

// letras
const html0 = le('index.html');
const reFonte = /https:\/\/cdn\.jsdelivr\.net\/npm\/(@fontsource(?:-variable)?\/[a-z0-9-]+)@\d+\/([\w.-]+\.css)/g;
const pacotes = new Set([...html0.matchAll(reFonte)].map(m => m[1]));
for (const p of pacotes) {
  const de = join(nm, p), para = join(www, 'vendor/fonts', p);
  if (!existsSync(de)) throw new Error('Pacote de letra não instalado: ' + p);
  mkdirSync(para, { recursive: true });
  for (const f of readdirSync(de)) if (f.endsWith('.css')) cpSync(join(de, f), join(para, f));
  cpSync(join(de, 'files'), join(para, 'files'), { recursive: true, filter: s => !s.endsWith('.woff') });
}

let html = html0.replace(reFonte, (_, p, css) => `vendor/fonts/${p}/${css}`);
html = troca(html, /<link rel="manifest"[^>]*>\s*/, '', 'manifest');
html = troca(html, '<script src="sincronia.js"></script>', '<script src="sincronia.js"></script>\n<script src="pc.js"></script>', 'sincronia.js');
html = troca(html, '</head>', `<style>
.app-pc .so-web { display: none }
#pcNova { position: fixed; right: 18px; bottom: 18px; z-index: 90; display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 14px; background: var(--papel, #fffaf0); color: var(--tinta, #2b2620); box-shadow: 0 10px 34px rgba(0,0,0,.28); font-size: 14px }
</style>
</head>`, '</head>');
grava('index.html', html);

let js = le('app.js');
js = troca(js, /pdf: 'https:[^']+'/, "pdf: 'vendor/pdf.min.js'", 'pdf.js');
js = troca(js, /pdfw: 'https:[^']+'/, "pdfw: 'vendor/pdf.worker.min.js'", 'pdf.js worker');
js = troca(js, /fflate: 'https:[^']+'/, "fflate: 'vendor/fflate.js'", 'fflate');
grava('app.js', js);
grava('formatos.js', troca(le('formatos.js'), /LIB\.mammoth = 'https:[^']+'/, "LIB.mammoth = 'vendor/mammoth.js'", 'mammoth'));
grava('mais.js', troca(le('mais.js'), /const LAME = 'https:[^']+'/, "const LAME = 'vendor/lame.js'", 'lamejs'));

// OCR e listas de palavras
let rev = le('revisor.js');
const listas = { freq: 'pt_br_50k.txt', todas: 'palavras.txt' };
await Promise.all(Object.entries(listas).map(async ([k, nome]) => {
  const url = rev.match(new RegExp(`${k}: '(https:[^']+)'`))?.[1]; if (!url) throw new Error('Não achei a lista ' + k);
  const guardado = join(cache, nome);
  if (!existsSync(guardado)) {
    const r = await fetch(url), t = r.ok ? await r.text() : ''; if (t.split('\n').length < 40000) throw new Error(`Lista ${nome} veio incompleta (${r.status})`);
    writeFileSync(guardado, t);
  }
  cpSync(guardado, join(www, 'vendor/dic', nome));
  rev = rev.replace(url, 'vendor/dic/' + nome);
}));
rev = troca(rev, /const c = 'caches' in window \? await caches\.open\('cabeceira-dic'\) : null;/, 'const c = null; // já vem com o programa', 'cache das listas');
rev = troca(rev, /tesseract: 'https:[^']+'/, "tesseract: 'vendor/tess/tesseract.js'", 'tesseract');
const antes = rev.split('{ logger: () => { } }').length - 1; if (antes !== 2) throw new Error('Esperava 2 usos do Tesseract, achei ' + antes);
rev = rev.replaceAll('{ logger: () => { } }', "{ logger: () => { }, workerBlobURL: false, cacheMethod: 'none', workerPath: new URL('vendor/tess/worker.js', location.href).href, corePath: new URL('vendor/tess/tesseract-core-simd-lstm.wasm.js', location.href).href, langPath: new URL('vendor/tess', location.href).href }");
rev = troca(rev, 'baixa o leitor de texto uma vez (~12 MB)', 'só um instante', 'aviso do OCR');
grava('revisor.js', rev);

await poeVoz(www, cache);

console.log('www/ pronta:', pacotes.size, 'pacotes de letra');
