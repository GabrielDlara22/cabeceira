'use strict';
/* =========================================================
   Cabeceira · texto pronto para ser falado
   Números, dinheiro, horas e abreviações por extenso, e onde uma frase termina de verdade.
   Usado pela página e pelo worker da voz.
   ========================================================= */
const UNID = 'zero um dois três quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove'.split(' ');
const DEZ = '  vinte trinta quarenta cinquenta sessenta setenta oitenta noventa'.split(' '), CEM = ' cento duzentos trezentos quatrocentos quinhentos seiscentos setecentos oitocentos novecentos'.split(' ');
function porExtenso(n, fem = false) {
  if (!Number.isSafeInteger(n) || n < 0 || n >= 1e12) return String(n);
  const ate999 = (x, f) => { if (x === 100) return 'cem'; const p = [], c = Math.floor(x / 100), r = x % 100; if (c) p.push(f && c > 1 ? CEM[c].replace(/os$/, 'as') : CEM[c]); const u = k => f && k === 1 ? 'uma' : f && k === 2 ? 'duas' : UNID[k]; if (r && r < 20) p.push(u(r)); else if (r) p.push(DEZ[Math.floor(r / 10)] + (r % 10 ? ' e ' + u(r % 10) : '')); return p.join(' e '); };
  if (n < 1000) return n ? ate999(n, fem) : 'zero';
  const g = [[1e9, 'bilhão', 'bilhões'], [1e6, 'milhão', 'milhões'], [1e3, 'mil', 'mil']], p = []; let r = n;
  for (const [v, s, pl] of g) { const q = Math.floor(r / v); r %= v; if (q) p.push(v === 1e3 ? (q === 1 ? 'mil' : ate999(q, fem) + ' mil') : `${ate999(q, false)} ${q === 1 ? s : pl}`); }
  return p.join(', ').replace(/, (?=[^,]*mil$)/, ' e ') + (r ? (r < 100 || r % 100 === 0 ? ' e ' : ' ') + ate999(r, fem) : '');
}
const ORD = [' primeiro segundo terceiro quarto quinto sexto sétimo oitavo nono'.split(' '), ' décimo vigésimo trigésimo quadragésimo quinquagésimo sexagésimo septuagésimo octogésimo nonagésimo'.split(' ')];
const ordinal = (n, f) => { if (n < 1 || n > 99) return porExtenso(n); const s = [ORD[1][Math.floor(n / 10)], ORD[0][n % 10]].filter(Boolean).join(' '); return f ? s.replace(/o\b/g, 'a') : s; };
const romano = s => { const v = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }; let t = 0; for (let i = 0; i < s.length; i++) t += v[s[i]] < (v[s[i + 1]] || 0) ? -v[s[i]] : v[s[i]]; return t; };
const ROMANO_OK = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;
// palavras no masculino que terminam em "a"
const MASC_A = /^(dia|mapa|problema|sistema|programa|tema|poema|drama|clima|planeta|cinema|idioma|diploma|grama|quilograma|telegrama|fantasma|poeta|colega|guarda|real)s?$/i;
const ehFem = p => !!p && /(a|as|ade|ades|ão de |ções|ção|gem|gens|vez|vezes|noites?|mulheres|mães?|mãos?|partes?|pessoas?)$/i.test(p) && !MASC_A.test(p);
const ABREV = [[/\bSrs\.(?=\s)/g, 'senhores'], [/\bSras\.(?=\s)/g, 'senhoras'], [/\bSr\.(?=\s)/g, 'senhor'], [/\bSra\.(?=\s)/g, 'senhora'], [/\bSrta\.(?=\s)/g, 'senhorita'], [/\bDra\.(?=\s)/g, 'doutora'], [/\bDr\.(?=\s)/g, 'doutor'], [/\bProfa\.(?=\s)/g, 'professora'], [/\bProf\.(?=\s)/g, 'professor'], [/\bD\.(?=\s\p{Lu})/gu, 'dom'], [/\bExma?\.(?=\s)/g, 'excelentíssimo'], [/\bV\. ?Ex\.?ª?/g, 'vossa excelência'], [/\betc\./gi, 'et cétera.'], [/\bpágs?\.(?=\s)/gi, 'página'], [/\bcap\.(?=\s)/gi, 'capítulo'], [/\bvol\.(?=\s)/gi, 'volume'], [/\bn[º°.](?=\s?\d)/gi, 'número '], [/\bp\. ?ex\./gi, 'por exemplo'], [/\bAv\.(?=\s)/g, 'avenida'], [/\bvs\.?(?=\s)/gi, 'versus']];
function paraFalar(t) {
  const num = s => parseInt(s.replace(/\./g, ''), 10), N = String.raw`\d{1,3}(?:\.\d{3})+|\d+`, dec = (i, d) => porExtenso(num(i)) + (d && /[1-9]/.test(d) ? ' vírgula ' + (d.startsWith('0') ? [...d].map(x => UNID[+x]).join(' ') : porExtenso(+d)) : '');
  for (const [r, s] of ABREV) t = t.replace(r, s);
  const moeda = (um, mais, cent) => (_, i, d, esc) => { const n = num(i), c = d ? +d.slice(1).padEnd(2, '0') : 0; if (esc) return `${dec(i, d?.slice(1))} ${esc} de ${mais}`; return [n || !c ? `${porExtenso(n)}${n >= 1e6 && n % 1e6 === 0 ? ' de' : ''} ${n === 1 ? um : mais}` : '', c ? `${porExtenso(c)} ${c === 1 ? cent.slice(0, -1) : cent}` : ''].filter(Boolean).join(' e '); }, resto = String.raw`\s?(${N})(,\d{1,2})?(?:\s(mil|milh(?:ão|ões)|bilh(?:ão|ões))\b)?`;
  t = t.replace(new RegExp(String.raw`R\$` + resto, 'g'), (...a) => moeda('real', 'reais', 'centavos')(...a).replace(/ mil de reais/, ' mil reais')).replace(new RegExp(String.raw`(?:US)?\$` + resto, 'g'), (...a) => moeda('dólar', 'dólares', 'centavos')(...a).replace(/ mil de dólares/, ' mil dólares')).replace(new RegExp('€' + resto, 'g'), (...a) => moeda('euro', 'euros', 'centavos')(...a).replace(/ mil de euros/, ' mil euros'));
  t = t.replace(new RegExp(`(${N})(?:,(\\d+))?\\s?%`, 'g'), (_, i, d) => dec(i, d) + ' por cento')
    .replace(/\b([01]?\d|2[0-3])(?:h|:)([0-5]\d)(?:min)?\b/g, (_, h, m) => `${porExtenso(+h, true)} ${+h === 1 ? 'hora' : 'horas'}${+m ? ' e ' + porExtenso(+m) : ''}`).replace(/\b([01]?\d|2[0-3])h\b/g, (_, h) => `${porExtenso(+h, true)} ${+h === 1 ? 'hora' : 'horas'}`)
    .replace(/\b(\d{1,2})([ºª°])/g, (_, n, g) => ordinal(+n, g === 'ª'))
    .replace(/\b([Cc]ap[ií]tulo|[Vv]olume|[Pp]arte|[Ll]ivro|[Tt]omo|[Ss][ée]culo|CAP[IÍ]TULO|PARTE|LIVRO)\s([IVXLCDM]+)\b/g, (m, a, r) => ROMANO_OK.test(r) ? `${a} ${porExtenso(romano(r), /parte/i.test(a))}` : m)
    .replace(new RegExp(`(?<![\\p{L}\\d])(${N})(?:,(\\d+))?(?![\\p{L}\\d])(\\s+(\\p{L}+))?`, 'gu'), (_, i, d, resto2 = '', prox) => (i.length > 12 ? [...i.replace(/\./g, '')].map(x => UNID[+x]).join(' ') : d ? dec(i, d) : porExtenso(num(i), ehFem(prox))) + resto2);
  return t.replace(/&/g, ' e ').replace(/^[\s—–-]+/, '').replace(/\s*[—–]\s*/g, ', ').replace(/,\s*([,.;:!?])/g, '$1').replace(/[«»“”"*_\[\]{}<>|]/g, ' ').replace(/\s+([,.;:!?…])/g, '$1').replace(/\s+/g, ' ').trim();
}
/* onde a frase termina: "1.500", "T. Harv", "Sr. José" e "U.S.A." não são fim de frase */
const NAO_FIM = /(?:^|[\s("“«—–-])(?:\p{Lu}|Sr|Sra|Srs|Sras|Srta|Dr|Dra|Drs|Prof|Profa|Exmo?|Exma|Ilmo?|Av|St|Sto|Sta|Mr|Mrs|Ms|Jr|vs|cap|vol|págs?|pp?|ex|fig|n|art|Cia|Ltda|V\. ?S|V\. ?Ex)$/u;
function cortaFrases(s) {
  const out = []; let a = 0; const re = /[.!?…]+["'”’»)\]]*/g; let m;
  while ((m = re.exec(s))) {
    const fim = m.index + m[0].length, prox = s[fim]; if (prox && !/\s/.test(prox) && !/[—–]/.test(prox)) continue; // 1.500 · 3.0 · site.com
    if (m[0] === '.' && prox && NAO_FIM.test(s.slice(Math.max(a, m.index - 14), m.index))) continue;
    if (prox && /^\s+\p{Ll}/u.test(s.slice(fim)) && !/[.]$/.test(m[0])) { if (/^["'”’»)\]]*$/.test(m[0].slice(1)) && m[0].length > 1) continue; } // "Vai?", disse ele
    out.push([a, fim]); a = fim;
  }
  if (a < s.length) out.push([a, s.length]); return out;
}
if (typeof module !== 'undefined') module.exports = { porExtenso, paraFalar, cortaFrases };
