// Monta a pasta www/ do app Android a partir do site (raiz do repositório).
// Troca as bibliotecas e letras de CDN por cópias locais: o app funciona sem internet desde a primeira vez.
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { poeVoz } from '../../pc-app/scripts/voz.mjs';

const aqui = dirname(fileURLToPath(import.meta.url));
const app = join(aqui, '..'), site = join(app, '..'), www = join(app, 'www'), nm = join(app, 'node_modules');

rmSync(www, { recursive: true, force: true });
mkdirSync(join(www, 'vendor', 'fonts'), { recursive: true });

for (const f of ['index.html', 'estilo.css', 'app.js', 'revisor.js', 'leitor.js', 'extras.js', 'mais.js', 'fala.js', 'cinema.js', 'ia.js', 'sincronia.js', 'estante3d.mjs', 'formatos.js', 'voz-natural.js', 'icone.svg', 'icone-192.png', 'icone-512.png'])
  cpSync(join(site, f), join(www, f));
cpSync(join(site, 'exemplo'), join(www, 'exemplo'), { recursive: true });
// biblioteca grátis: só o catálogo vai no APK; os livros são baixados do GitHub Pages quando escolhidos
mkdirSync(join(www, 'acervo'), { recursive: true });
cpSync(join(site, 'acervo/catalogo.json'), join(www, 'acervo/catalogo.json'));
cpSync(join(app, 'nativo.js'), join(www, 'nativo.js'));
cpSync(join(site, 'vendor'), join(www, 'vendor'), { recursive: true }); // leitores de MOBI/AZW3/FB2 (foliate-js)

// bibliotecas
cpSync(join(nm, 'pdfjs-dist/build/pdf.min.js'), join(www, 'vendor/pdf.min.js'));
cpSync(join(nm, 'pdfjs-dist/build/pdf.worker.min.js'), join(www, 'vendor/pdf.worker.min.js'));
cpSync(join(nm, 'fflate/umd/index.js'), join(www, 'vendor/fflate.js'));
cpSync(join(nm, 'mammoth/mammoth.browser.min.js'), join(www, 'vendor/mammoth.js'));
// núcleo do Capacitor (registerPlugin): sem ele o nativo.js não fala com os plugins do Android
cpSync(join(nm, '@capacitor/core/dist/capacitor.js'), join(www, 'vendor/capacitor.js'));

// letras: copia o .css e a pasta files/ de cada pacote do Fontsource
const html0 = readFileSync(join(site, 'index.html'), 'utf8');
const reFonte = /https:\/\/cdn\.jsdelivr\.net\/npm\/(@fontsource(?:-variable)?\/[a-z0-9-]+)@\d+\/([\w.-]+\.css)/g;
const pacotes = new Set([...html0.matchAll(reFonte)].map(m => m[1]));
for (const p of pacotes) {
  const de = join(nm, p), para = join(www, 'vendor/fonts', p);
  if (!existsSync(de)) throw new Error('Pacote de letra não instalado: ' + p);
  mkdirSync(para, { recursive: true });
  for (const f of readdirSync(de)) if (f.endsWith('.css')) cpSync(join(de, f), join(para, f));
  // só woff2 (o .css aponta woff2 primeiro; woff fica de fora para o APK ficar menor)
  cpSync(join(de, 'files'), join(para, 'files'), { recursive: true, filter: s => !s.endsWith('.woff') });
}

// index.html: letras locais + script nativo
let html = html0.replace(reFonte, (_, p, css) => `vendor/fonts/${p}/${css}`)
  .replace(/<link rel="manifest"[^>]*>\s*/, '')
  .replace(', viewport-fit=cover', '') // no app o Android já afasta o conteúdo das barras do sistema
  .replace('<script src="extras.js"></script>', '<script src="extras.js"></script>\n<script src="vendor/capacitor.js"></script>\n<script src="nativo.js"></script>');
if (!html.includes('vendor/capacitor.js')) throw new Error('Não consegui pôr o Capacitor no index.html');
if (/cdn\.jsdelivr|cdnjs/.test(html)) throw new Error('Sobrou CDN no index.html');
writeFileSync(join(www, 'index.html'), html);

// app.js: bibliotecas locais
let js = readFileSync(join(site, 'app.js'), 'utf8');
js = js.replace(/pdf: 'https:[^']+'/, "pdf: 'vendor/pdf.min.js'")
  .replace(/pdfw: 'https:[^']+'/, "pdfw: 'vendor/pdf.worker.min.js'")
  .replace(/fflate: 'https:[^']+'/, "fflate: 'vendor/fflate.js'");
if (/cdn\.jsdelivr|cdnjs/.test(js)) throw new Error('Sobrou CDN no app.js');
writeFileSync(join(www, 'app.js'), js);
let fmt = readFileSync(join(site, 'formatos.js'), 'utf8').replace(/LIB\.mammoth = 'https:[^']+'/, "LIB.mammoth = 'vendor/mammoth.js'");
if (/cdn\.jsdelivr|cdnjs/.test(fmt)) throw new Error('Sobrou CDN no formatos.js');
writeFileSync(join(www, 'formatos.js'), fmt);

await poeVoz(www, join(app, '.cache'), true);

console.log('www/ pronta:', pacotes.size, 'pacotes de letra');
