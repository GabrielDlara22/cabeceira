'use strict';
/* =========================================================
   Cabeceira · audiolivro de cinema
   A palavra acende no instante em que é falada, e o som de fundo acompanha a cena
   (chuva, mar, noite…). A cena sai do próprio texto, sem internet.
   ========================================================= */
/* ---------------- que cena é esta? ---------------- */
// [som, palavras fortes (valem 2), palavras fracas (valem 1)]. Sem acento, porque os livros antigos variam.
const CENAS = [
  ['tempestade', /\b(trov(ao|oes|oada|oadas|ejava|ejou)|relampag\w*|tempestades?|temporal|temporaes|temporais|tormentas?|procellas?|vendaval)\b/g, /\b(raios?)\b/g],
  ['chuva', /\b(chov(ia|e|eu|er|endo|era)|chuvas?|aguaceiros?|chuvisc\w+|garoa\w*|chuveiros?)\b/g, /\b(guarda-chuvas?|goteiras?|molhad[oa]s?|enxurradas?)\b/g],
  ['mar', /\b(praias?|ondas|marinheiros?|navios?|a bordo|convez|conves|alto mar|beira-?mar|mare|escaler|jangadas?|naufrag\w+|rochedos?)\b/g, /\b(mar|mares|areias?|barcos?|vagas|remos?)\b/g],
  ['lareira', /\b(lareiras?|fogueiras?|fogao acceso|fogao aceso|labaredas?|braseiro|brazeiro|crepit\w+)\b/g, /\b(brasas?|brazas?|lenhas?|chamas)\b/g],
  ['passaros', /\b(passarinhos?|passaros|gorgeio\w*|gorjeio\w*|bem-te-vis?|andorinhas?|arvoredos?|pomar|pomares)\b/g, /\b(bosques?|florestas?|mattas|matas|aves|jardim|jardins|folhagens?|madrugada|amanhec\w+|aurora)\b/g],
  ['vento', /\b(ventanias?|rajadas?|soprava|sopravam|o vento (soprava|zunia|uivava|assobiava|assoviava|gemia|batia)|vento (frio|forte|rijo|gelado)|nortada)\b/g, /\b(ventos?|brisas?|aragem|viracao)\b/g],
  ['rua', /\b(carruagens?|carruagem|seges?|coches?|carrocas?|tilburys?|cocheiros?|bondes?|trot(e|ava|avam)|calcadas?|cascos)\b/g, /\b((na|pela) rua|cavall?os?|esquina)\b/g],
  ['noite', /\b(luar|noite (escura|fechada|alta|velha)|alta noite|meia-?noite|noute|grill?os|anoitec\w+|cahiu a noite|caiu a noite)\b/g, /\b(noites?|lua|estrell?as|escuridao|trevas|vagalumes?|silencio)\b/g]
];
// parece cena, mas é jeito de falar
const FIGURADO = /\b(chuvas? de (?!inverno|verao|pedra)\w+|tempestades? (de|em) \w+|mar(es)? de (?!inverno|verao)\w+|ondas? de \w+|raios? (de|do) (sol|luz)|boas? noites?|(hontem|ontem|hoje|amanha) (a|de) (noite|noute)|nao chov\w+|sem chuva|lua de mel|(em|n)?um relampago|como um raio|chamas? d[oae] \w+|velas de (cera|sebo)|todas as noites|toda a noite)\b/g;
const pesosDaCena = t => { t = semAcento(t).replace(FIGURADO, ' '); return CENAS.map(([, f, w]) => { const n = t.match(f)?.length || 0; return [2 * n + (t.match(w)?.length || 0), n]; }); };
/* anda pelas frases com memória: a cena só troca com sinal claro, e some aos poucos quando o texto muda de assunto */
function cenasDoCap(textos) {
  const P = textos.map(pesosDaCena), acum = CENAS.map(() => 0), forte = CENAS.map(() => 0), out = []; let atual = -1, desde = -99;
  for (let i = 0; i < P.length; i++) {
    for (let c = 0; c < acum.length; c++) { acum[c] = Math.min(6, acum[c] * .86 + P[i][c][0] + (P[i + 1]?.[c][0] || 0) * .5); forte[c] = forte[c] * .86 + P[i][c][1] + (P[i + 1]?.[c][1] || 0) * .5; } // ouve uma frase adiante
    const m = acum.indexOf(Math.max(...acum));
    if (atual >= 0 && acum[atual] < .9) { atual = -1; desde = i; }
    if (m !== atual && acum[m] >= 3 && forte[m] >= .8 && (atual < 0 || (acum[m] > acum[atual] * 1.5 && i - desde >= 5))) { atual = m; desde = i; }
    out.push(atual < 0 ? null : CENAS[atual][0]);
  }
  return out;
}

const Cinema = {
  meu: null, cap: null, cenas: [], quadro: 0,
  ligado: () => !!conf.cinema,
  // chamado a cada frase falada
  frase(i) {
    if (!this.ligado() || !Voz.ativo || Voz.pausado) return;
    if (this.cap !== Voz.frases) { const t = textoCap(L.cap); this.cap = Voz.frases; this.cenas = cenasDoCap(Voz.frases.map(f => t.slice(f.a, f.b))); }
    this.poe(this.cenas[i] || null);
  },
  // só mexe no som que ele mesmo ligou: se a pessoa escolheu um som no menu, fica o dela
  poe(som) {
    if (Som.ativo && Som.ativo !== this.meu) return; if ((Som.ativo || null) === som) return;
    this.meu = som; tocaSom(som, .5); this.mostra();
  },
  para() { if (this.meu && Som.ativo === this.meu) tocaSom(null); this.meu = null; this.mostra(); },
  mostra() { const b = $('#vzCine'); if (!b) return; b.classList.toggle('on', this.ligado()); b.setAttribute('aria-pressed', this.ligado()); const s = this.meu && SONS.find(x => x[0] === this.meu); b.querySelector('span').textContent = s ? s[1] : '🎬'; b.title = this.ligado() ? (s ? `Som da cena: ${s[2].toLowerCase()}. Toque para desligar` : 'Som da cena ligado (nada nesta parte)') : 'Ligar o som da cena'; },
  troca() { conf.cinema = !conf.cinema; salvaConf(); if (conf.cinema) { this.frase(Voz.i); toast('Som da cena ligado: o fundo muda com a história 🎬', 3500); } else { this.para(); toast('Som da cena desligado'); } this.mostra(); },
  async comeca() {
    fechaPaineis(); conf.cinema = true; salvaConf();
    if (VN.junto && !VN.usando()) { // cinema pede voz natural: usa a que já foi baixada, ou oferece a primeira
      const tem = await Promise.all(VN.vozes.map(v => VN.tem(v.id).then(r => r.ok, () => false))), v = VN.vozes[Math.max(0, tem.indexOf(true))];
      VN.liga(); if (await VN.baixa(v.id)) { conf.voz = 'piper:' + v.id; salvaConf(); }
    }
    ctxAudio(); if (Voz.ativo) pararVoz(); await iniciaVoz(); this.mostra();
  },
  /* ---- palavra acesa ---- */
  acende(a, b) { try { const h = new Highlight(rangeDe(a, b)); h.priority = 2; CSS.highlights.set('palavra', h); } catch { } },
  apaga() { cancelAnimationFrame(this.quadro); try { CSS.highlights.delete('palavra'); } catch { } },
  // tempos vêm em segundos, um por palavra; "agora" diz quanto do áudio já tocou
  segue(pal, agora, vale) {
    this.apaga(); if (!pal?.length) return; let k = -1;
    const passo = () => { if (!vale()) return; const t = agora(); let n = k; while (n + 1 < pal.length && pal[n + 1].t <= t) n++; if (n !== k) { k = n; this.acende(pal[k].a, pal[k].b); this.acompanha(pal[k].a); } this.quadro = requestAnimationFrame(passo); };
    this.quadro = requestAnimationFrame(passo);
  },
  // frase que atravessa a página: vira quando a voz chega lá, e não antes
  acompanha(off) { if (L.animando) return; const col = colDoOff(off); if (col >= L.pag + L.n) { L.pag = Math.floor(col / L.n) * L.n; anima(1, () => posiciona()).then(() => { registraLeitura(); salvaPos(); }); } }
};
window.Cinema = Cinema;

/* junta as palavras do texto com os tempos que vieram da voz. "grupos" são as palavras como o fonemizador as separou */
function temposDasPalavras(txt, base, r) {
  const pal = [...txt.matchAll(/[^\s—–]*[\p{L}\d][^\s—–]*/gu)].map(m => ({ a: base + m.index, b: base + m.index + m[0].length, n: m[0].length })); if (!pal.length || !r.grupos?.length) return [];
  const G = r.grupos;
  if (G.length === pal.length) return pal.map((p, i) => ({ ...p, t: G[i][0] }));
  // número diferente (12 vira "doze", "d'água" vira uma só): reparte pela posição, usando os tempos reais
  const tl = pal.reduce((s, p) => s + p.n, 0), tf = G.reduce((s, g) => s + g[2], 0); let ac = 0, g = 0, antes = 0;
  return pal.map(p => { const alvo = ac / tl * tf; ac += p.n; while (g + 1 < G.length && antes + G[g][2] <= alvo) antes += G[g++][2]; return { ...p, t: G[g][0] + (G[g][1] - G[g][0]) * Math.min(1, (alvo - antes) / Math.max(1, G[g][2])) }; });
}

document.addEventListener('DOMContentLoaded', () => { $('#vzCine')?.addEventListener('click', () => Cinema.troca()); Cinema.mostra(); });
