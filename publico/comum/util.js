const TROCA = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => TROCA[c]);
class Marcado { constructor(t) { this.t = t; } toString() { return this.t; } }
export const bruto = (t) => new Marcado(t);
const parte = (v) => (v === null || v === undefined || v === false ? '' : v instanceof Marcado ? v.t : Array.isArray(v) ? v.map(parte).join('') : esc(v));
/** Todo valor sai escapado; só outro `html` ou `bruto` entra como marcação. */
// Em aria-pressed e parecidos, "não" se escreve: vazio deixaria o leitor de tela sem saber que o botão liga e desliga.
export const html = (p, ...v) => new Marcado(p.reduce((s, x, i) => s + (v[i - 1] === false && /aria-[a-z]+="$/.test(s) ? 'false' : parte(v[i - 1])) + x));
export const $ = (s, em = document) => em.querySelector(s);
export const pintar = (el, m) => { el.innerHTML = parte(m); return el; };

export const reais = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
/** O que o lojista digita → centavos, com a mesma regra da planilha (`src/csv.ts`): "1.234" é mil, mais de duas casas não passa. */
export function emCentavos(texto) {
  const erro = () => new Error(`“${texto}” não é um preço. Escreva assim: 12,90`); let t = String(texto).replace(/r\$|\s/gi, '');
  if (!/^\d[\d.,]*$/.test(t)) throw erro();
  const v = t.lastIndexOf(','), p = t.lastIndexOf('.');
  if (v >= 0 && p >= 0) t = v > p ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, ''); else if (v >= 0) t = t.replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^\d+(\.\d+)?$/.test(t)) throw erro();
  const [int, dec = ''] = t.split('.'); if (int.length > 8 || dec.replace(/0+$/, '').length > 2) throw erro();
  return Number(int) * 100 + Number(dec.slice(0, 2).padEnd(2, '0'));
}
export const preco = (c) => html`<span class="preco" role="img" aria-label="${reais(c)}"><i aria-hidden="true">R$</i><b aria-hidden="true">${Math.floor(c / 100).toLocaleString('pt-BR')}</b><sup aria-hidden="true">,${String(c % 100).padStart(2, '0')}</sup></span>`;

export class ErroApi extends Error { constructor(status, e = {}) { super(e.mensagem ?? 'Algo deu errado. Tente de novo.'); this.status = status; this.codigo = e.codigo ?? ''; this.extra = e; } }
/** `status` 0 = não houve resposta: sem rede, ou o servidor demorou demais. */
export async function api(metodo, caminho, corpo, { tempo = 20_000, tipo } = {}) {
  let r;
  try {
    r = await fetch(caminho, { method: metodo, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(tempo), headers: { 'x-totem': '1', ...(corpo === undefined ? {} : { 'content-type': tipo ?? 'application/json' }) }, body: corpo === undefined || tipo ? corpo : JSON.stringify(corpo) });
  } catch { throw new ErroApi(0, { codigo: 'SEM_REDE', mensagem: 'Sem conexão. Confira a internet.' }); }
  const j = await r.json().catch(() => null);
  if (!r.ok || j === null) throw new ErroApi(r.ok ? 0 : r.status >= 502 && r.status <= 504 && !j ? 0 : r.status, j?.erro);
  return j;
}

/** A última parte da frase ganha a cor da loja: depois da última vírgula ou, sem vírgula, a última palavra. */
export function realce(frase) {
  const s = String(frase).trim(); const v = s.lastIndexOf(', '); const corte = v > 0 ? v + 2 : s.lastIndexOf(' ') + 1;
  return corte > 0 ? html`${s.slice(0, corte)}<em>${s.slice(corte)}</em>` : html`${s}`;
}

const NOITE = '#0a0a0a', PAPEL = '#ffffff';
const luz = (cor) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
/** Matiz da loja com outra claridade (0 a 1). */
function comLuz(cor, l, vivo = 1) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16) / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, m = (mx + mn) / 2;
  const h = !d ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; const s = d ? (d / (1 - Math.abs(2 * m - 1))) * vivo : 0;
  const a = s * Math.min(l, 1 - l); const canal = (n) => { const k = (n + h * 2) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return `#${canal(0)}${canal(8)}${canal(4)}`;
}
/** Que letra se lê em cima desta cor, mesmo miúda. */
const letraEm = (c) => (contraste('#ffffff', c) >= 4.5 ? '#ffffff' : contraste(NOITE, c) >= 4.5 ? NOITE : '#000000');
const mistura = (a, b, k) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * k + parseInt(b.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('')}`;
/** Da cor da loja saem as outras, cada uma já com contraste de leitura garantido onde é usada.
 *  `fundo` é o da tela inicial, do topo e da senha: 'escuro' (preto), 'cor' (a cor da loja) ou 'claro' (branco). */
export function paleta(cor, fundo = 'escuro') {
  const claridade = (() => { const c = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16) / 255); return (Math.max(...c) + Math.min(...c)) / 2; })();
  let texto = cor, l = claridade; while (Math.min(contraste(texto, PAPEL), contraste(texto, comLuz(cor, 0.93))) < 4.5 && l > 0) { l = Math.max(0, l - 0.01); texto = comLuz(cor, l); }
  // Título grande e contorno no papel: 3:1 basta, e fica a cor da loja, quase sem mudar.
  let forte = cor; l = claridade; while (contraste(forte, PAPEL) < 3.05 && l > 0) { l = Math.max(0, l - 0.005); forte = comLuz(cor, l); }
  const quaseIgual = claridade - l <= 0.04;
  let brilho = cor; l = Math.max(claridade, 0.55); while (contraste(brilho, NOITE) < 6.8 && l < 1) { brilho = comLuz(cor, l, 0.95); l += 0.01; }
  // Clarear demais troca a marca: o marinho virava azul-bebê, e o vermelho, rosa. Aí é branco.
  if (l - claridade > 0.2) brilho = '#ffffff';
  // Branco enquanto der para ler em letra grande (3:1), que é onde a cor da loja vira fundo.
  const sobre = (c) => (contraste('#ffffff', c) >= 3 ? '#ffffff' : NOITE);
  // Loja branca some no papel: ali o botão usa o tom que aparece.
  const dia = contraste(cor, PAPEL) < 1.3 ? forte : cor, aparece = contraste(cor, NOITE) >= 3;
  // Bloco cheio: branco em cima se a cor quase não precisar mudar; senão a cor de verdade, com letra preta (o amarelo não vira oliva).
  const bloco = quaseIgual ? forte : dia, sobreBloco = quaseIgual ? '#ffffff' : sobre(dia);
  const topo = fundo === 'cor' ? cor : fundo === 'claro' ? PAPEL : NOITE, sobreTopo = letraEm(topo);
  let k = 0.74; while (k < 1 && contraste(mistura(sobreTopo, topo, k), topo) < 4.6) k = Math.min(1, k + 0.02);
  // No fundo da cor da loja, o botão se inverte: branco com a letra da cor ou, se a cor é clara, preto.
  const [noite, sobreNoite] = fundo === 'claro' ? [dia, sobre(dia)] : fundo === 'escuro' ? (aparece ? [cor, sobre(cor)] : ['#ffffff', texto]) : sobreTopo === '#ffffff' ? ['#ffffff', texto] : [NOITE, contraste(cor, NOITE) >= 4.5 ? cor : '#ffffff'];
  const vivo = fundo === 'claro' ? texto : fundo === 'cor' ? sobreTopo : brilho;
  return { cor: dia, sobre: sobre(dia), noite, sobreNoite, texto, forte, brilho: vivo, sobreBrilho: letraEm(vivo), suave: comLuz(cor, 0.93), bloco, sobreBloco, contorno: contraste(bloco, PAPEL) < 3 ? forte : bloco,
    miudo: Math.min(contraste('#ffffff', bloco), contraste('#ffffff', dia)) >= 4.5 ? '#ffffff' : Math.min(contraste(NOITE, bloco), contraste(NOITE, dia)) >= 4.5 ? NOITE : '#000000', topo, sobreTopo, fraco: mistura(sobreTopo, topo, k), destaque: fundo === 'claro' ? forte : fundo === 'escuro' && aparece ? cor : sobreTopo, halo: fundo !== 'cor' ? cor : sobreTopo === '#ffffff' ? '#000000' : '#ffffff' };
}
const NOMES = { cor: 'cor', sobre: 'sobre-cor', noite: 'cor-noite', sobreNoite: 'sobre-noite', texto: 'cor-texto', forte: 'forte', brilho: 'brilho', sobreBrilho: 'sobre-brilho', suave: 'suave', bloco: 'bloco', sobreBloco: 'sobre-bloco', contorno: 'contorno', miudo: 'miudo', topo: 'topo', sobreTopo: 'sobre-topo', fraco: 'fraco-topo', destaque: 'destaque', halo: 'halo' };
/** Cantos da loja: multiplica os raios de todas as peças de uma vez. */
const CANTOS = { retos: 0, suaves: 1, redondos: 1.5 };
/** Veste a tela com a identidade da loja. Campo que falta (estado guardado de uma versão antiga) fica no padrão. */
export function aplicarMarca(loja) {
  const raiz = document.documentElement, fundo = ['cor', 'claro'].includes(loja.fundo) ? loja.fundo : 'escuro', p = paleta(loja.cor, fundo);
  for (const [k, nome] of Object.entries(NOMES)) raiz.style.setProperty(`--${nome}`, p[k]);
  raiz.style.setProperty('--canto', CANTOS[loja.cantos] ?? 1); raiz.dataset.fundo = fundo;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', p.topo);
  void vestirLogo(loja.logo, p.topo);
}
/** Lê o logo pixel a pixel: dá para ver em cima do fundo? Se não, diz que cor de placa vai atrás dele.
 *  Logo com fundo próprio (JPG) ganha uma placa da mesma cor, e o retângulo colado vira parte do desenho. */
export function lerLogo({ data, width: L, height: A }, topo) {
  const cor = (i) => `#${[0, 1, 2].map((k) => data[i + k].toString(16).padStart(2, '0')).join('')}`; const borda = [], vistos = [];
  for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) { const i = (y * L + x) * 4; if (!x || !y || x === L - 1 || y === A - 1) borda.push(i); if (data[i + 3] > 127) vistos.push(i); }
  if (!vistos.length) return null;
  const media = [0, 1, 2].map((k) => borda.reduce((s, i) => s + data[i + k], 0) / borda.length);
  if (borda.every((i) => data[i + 3] > 245)) { const lisa = borda.filter((i) => [0, 1, 2].every((k) => Math.abs(data[i + k] - media[k]) < 24)).length > borda.length * 0.9; return lisa ? `#${media.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}` : null; }
  // Basta uma parte sumir (o nome escrito embaixo do desenho) para o logo não servir. A placa só vai se ela resolver.
  // Só conta o que encosta no fundo: a letra branca dentro de um selo colorido não some no branco, porque o selo a separa.
  const some = (fundo) => {
    const foi = new Uint8Array(L * A), fila = [], entra = (n) => { if (foi[n] || (data[n * 4 + 3] > 127 && contraste(cor(n * 4), fundo) >= 2.8)) return; foi[n] = 1; fila.push(n); };
    for (const i of borda) entra(i / 4); for (let n = 0; n < L * A; n++) if (data[n * 4 + 3] <= 127) entra(n);
    while (fila.length) { const n = fila.pop(), x = n % L; if (x) entra(n - 1); if (x < L - 1) entra(n + 1); if (n >= L) entra(n - L); if (n < L * (A - 1)) entra(n + L); }
    return vistos.filter((i) => foi[i / 4]).length / vistos.length;
  };
  const falta = some(topo), claro = some('#ffffff'), escuro = some(NOITE); return falta < 0.08 || Math.min(claro, escuro) > falta * 0.7 ? null : claro <= escuro ? '#ffffff' : NOITE;
}
/** As cores que mais aparecem no logo e servem de cor da loja: nem branco, nem preto, nem cinza. */
export function coresDoLogo({ data }, max = 3) {
  const potes = new Map(); let vistos = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue; vistos++; const [r, g, b] = [data[i], data[i + 1], data[i + 2]], mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx - mn < 40 || mx < 45) continue;
    const h = mx === r ? ((g - b) / (mx - mn) + 6) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4, k = `${Math.round(h * 3) % 18}|${mx + mn > 255 ? 1 : 0}`;
    // Vale o tom que mais se repete: a média puxaria a cor para a borda serrilhada.
    const p = potes.get(k) ?? { n: 0, tons: new Map() }, q = (r >> 3 << 10) | (g >> 3 << 5) | (b >> 3), t = p.tons.get(q) ?? { n: 0, r: 0, g: 0, b: 0 }; p.n++; t.n++; t.r += r; t.g += g; t.b += b; p.tons.set(q, t); potes.set(k, p);
  }
  const cores = [...potes.values()].filter((p) => p.n > vistos * 0.03).sort((a, b) => b.n - a.n).map((p) => [...p.tons.values()].reduce((a, b) => (b.n > a.n ? b : a))).map((p) => `#${[p.r, p.g, p.b].map((x) => Math.round(x / p.n).toString(16).padStart(2, '0')).join('')}`);
  const longe = (a, b) => [1, 3, 5].reduce((s, i) => s + Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)), 0) > 90;
  return cores.reduce((s, c) => (s.length < max && s.every((x) => longe(x, c)) ? [...s, c] : s), []);
}
const lidos = new Map(); let vestindo = null;
/** O logo em miniatura, para ler as cores dele. Cada endereço é lido uma vez. */
export function medirLogo(src) {
  if (!lidos.has(src)) lidos.set(src, (async () => { const img = new Image(); img.src = src; await img.decode(); const k = Math.min(1, 96 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k)); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, c.width, c.height); return { forma: img.naturalWidth / img.naturalHeight, dados: x.getImageData(0, 0, c.width, c.height) }; })());
  return lidos.get(src);
}
async function vestirLogo(src, topo) {
  const raiz = document.documentElement; vestindo = src; if (!src) { delete raiz.dataset.logo; delete raiz.dataset.logoForma; return; }
  try {
    const { forma, dados } = await medirLogo(src); if (vestindo !== src) return;
    const placa = lerLogo(dados, topo); raiz.dataset.logo = placa ? 'placa' : 'solto'; raiz.style.setProperty('--placa', placa ?? 'transparent'); raiz.dataset.logoForma = forma < 1.35 ? 'alto' : 'largo';
  } catch { lidos.delete(src); if (vestindo === src) { delete raiz.dataset.logo; delete raiz.dataset.logoForma; } }
}
