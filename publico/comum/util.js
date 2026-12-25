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
/** O tom clarinho de uma cor escura que ainda se lê grande em cima dela. */
const claro = (c) => { let l = 0.8; while (l < 1 && contraste(comLuz(c, l), c) < 3.4) l += 0.02; return comLuz(c, Math.min(l, 1)); };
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
  // Loja branca ou creme some no papel: ali o botão usa o tom que aparece. Num cartaz grande, amarelo vivo se vê: fica como é, com letra preta.
  const tinta = (() => { const c = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16) / 255); return Math.max(...c) - Math.min(...c); })(), dia = contraste(cor, PAPEL) < 1.3 ? forte : cor, cheia = tinta < 0.5 ? dia : cor, aparece = contraste(cor, NOITE) >= 3;
  // Bloco cheio: branco em cima se a cor quase não precisar mudar; senão a cor de verdade, com letra preta (o amarelo não vira oliva).
  const bloco = quaseIgual ? forte : cheia, sobreBloco = quaseIgual ? '#ffffff' : sobre(cheia);
  const topo = fundo === 'cor' ? (dia === cor ? bloco : cor) : fundo === 'claro' ? PAPEL : NOITE, sobreTopo = letraEm(topo);
  // A frase da tela inicial é enorme (3:1 basta): branca sempre que dá, com o fim em preto. É o contraste de cartaz.
  const grito = fundo === 'cor' && contraste('#ffffff', topo) >= 3 ? '#ffffff' : sobreTopo;
  let k = 0.74; while (k < 1 && contraste(mistura(sobreTopo, topo, k), topo) < 4.6) k = Math.min(1, k + 0.02);
  // No fundo da cor da loja, o botão se inverte: preto com letra branca ou, se a cor é escura, branco com a letra dela.
  const [noite, sobreNoite] = fundo === 'claro' ? [dia, sobre(dia)] : fundo === 'escuro' ? (aparece ? [cor, sobre(cor)] : ['#ffffff', texto]) : sobreTopo === '#ffffff' ? ['#ffffff', texto] : [NOITE, '#ffffff'];
  // Botão em cima do bloco cheio: preto, ou branco quando a cor da loja já é quase preta.
  const [faixa, sobreFaixa] = contraste(NOITE, bloco) >= 2.2 ? [NOITE, '#ffffff'] : ['#ffffff', NOITE];
  // O desenho tem contorno preto: em loja quase preta o miolo clareia, senão vira uma mancha.
  const figura = contraste(NOITE, dia) >= 1.8 ? dia : mistura(dia, '#ffffff', .42);
  const vivo = fundo === 'claro' ? texto : fundo === 'cor' ? sobreTopo : brilho;
  return { cor: dia, sobre: sobre(dia), faixa, sobreFaixa, figura, noite, sobreNoite, texto, forte, aceso: brilho, brilho: vivo, sobreBrilho: letraEm(vivo), suave: comLuz(cor, 0.93), bloco, sobreBloco, contorno: contraste(bloco, PAPEL) < 3 ? forte : bloco,
    miudo: Math.min(contraste('#ffffff', bloco), contraste('#ffffff', dia)) >= 4.5 ? '#ffffff' : Math.min(contraste(NOITE, bloco), contraste(NOITE, dia)) >= 4.5 ? NOITE : '#000000', topo, sobreTopo, fraco: mistura(sobreTopo, topo, k), grito, destaque: fundo === 'claro' ? forte : fundo === 'escuro' && aparece ? cor : fundo === 'cor' && grito === sobreTopo && grito === '#ffffff' ? claro(topo) : sobreTopo, halo: fundo !== 'cor' ? cor : sobreTopo === '#ffffff' ? '#000000' : '#ffffff' };
}
const NOMES = { cor: 'cor', sobre: 'sobre-cor', faixa: 'faixa', sobreFaixa: 'sobre-faixa', figura: 'figura', noite: 'cor-noite', sobreNoite: 'sobre-noite', texto: 'cor-texto', forte: 'forte', aceso: 'aceso', brilho: 'brilho', sobreBrilho: 'sobre-brilho', suave: 'suave', bloco: 'bloco', sobreBloco: 'sobre-bloco', contorno: 'contorno', miudo: 'miudo', topo: 'topo', sobreTopo: 'sobre-topo', fraco: 'fraco-topo', destaque: 'destaque', grito: 'grito', halo: 'halo' };
/** Cantos da loja: multiplica os raios de todas as peças de uma vez. */
const CANTOS = { retos: 0, suaves: 1, redondos: 1.5 };
/** Veste a tela com a identidade da loja. Campo que falta (estado guardado de uma versão antiga) fica no padrão. */
export function aplicarMarca(loja) {
  const raiz = document.documentElement, fundo = ['escuro', 'claro'].includes(loja.fundo) ? loja.fundo : 'cor', p = paleta(loja.cor, fundo);
  for (const [k, nome] of Object.entries(NOMES)) raiz.style.setProperty(`--${nome}`, p[k]);
  raiz.style.setProperty('--canto', CANTOS[loja.cantos] ?? 1); raiz.dataset.fundo = fundo; raiz.dataset.letra = loja.letra === 'moderna' ? 'moderna' : 'cheia';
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

/** A foto já vem sem fundo? O nome dado pelo servidor diz, e assim o totem sabe antes de a foto abrir. */
export const recortada = (src) => /^\/imagens\/[0-9a-f]{32}-r\.(png|webp)$/.test(src ?? '');
/** Ajusta a cada canal uma superfície suave (parede com luz de lado, papel em degradê) pelos pontos da borda, e devolve o tom esperado em cada ponto. */
function tomDoFundo(data, L, A, pontos) {
  const base = (n) => { const x = (n % L) / L - .5, y = Math.floor(n / L) / A - .5; return [1, x, y, x * y, x * x, y * y]; }, M = Array.from({ length: 6 }, () => new Float64Array(9));
  for (const n of pontos) { const b = base(n); for (let i = 0; i < 6; i++) { for (let j = 0; j < 6; j++) M[i][j] += b[i] * b[j]; for (let k = 0; k < 3; k++) M[i][6 + k] += b[i] * data[n * 4 + k]; } }
  for (let i = 0; i < 6; i++) { M[i][i] += 1e-6 * pontos.length; for (let j = 0; j < 6; j++) if (j !== i) { const f = M[j][i] / M[i][i]; for (let k = i; k < 9; k++) M[j][k] -= f * M[i][k]; } }
  const c = M.map((l, i) => [l[6] / l[i], l[7] / l[i], l[8] / l[i]]);
  return (n, k) => { const x = (n % L) / L - .5, y = Math.floor(n / L) / A - .5; return Math.min(255, Math.max(0, c[0][k] + c[1][k] * x + c[2][k] * y + c[3][k] * x * y + c[4][k] * x * x + c[5][k] * y * y)); };
}
/**
 * Tira o fundo de uma foto de produto com fundo liso (parede branca, papel, estúdio): apaga, da borda para dentro, tudo o que é da cor do
 * fundo. Mexe na foto e devolve `caixa`, onde o produto ficou ([x, y, largura, altura]), e `ilhas`, quantos pedaços da cor do fundo há
 * cercados pelo produto. Pode ser o furo da rosquinha ou o rótulo branco da lata, e a cor não diz qual: eles só saem com `furos`, que é escolha
 * de quem está vendo a foto. Se não dá para confiar no resultado, devolve null e não mexe.
 */
export function tirarFundo({ data: foto, width: L, height: A }, { furos = false } = {}) {
  const borda = []; for (let x = 0; x < L; x++) borda.push(x, (A - 1) * L + x); for (let y = 1; y < A - 1; y++) borda.push(y * L, y * L + L - 1);
  // Já veio sem fundo: borda vazia, ou produto aparado rente, que deixa vazios os cantos.
  const vazio = (n) => foto[n * 4 + 3] < 20, transparente = borda.filter(vazio).length > borda.length * 0.4 || [0, L - 1, (A - 1) * L, A * L - 1].filter(vazio).length > 2; let data = foto, luz = null, ilhas = 0; const limpos = [];
  if (!transparente) {
    // Para decidir, uma cópia sem o grão da câmera (média com os vizinhos): com menos grão dá para perdoar menos, e o creme e o vidro ficam.
    data = new Uint8ClampedArray(foto.length); for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) { let a = 0, b = 0, c = 0, q = 0; for (let v = Math.max(0, y - 1); v <= y + 1 && v < A; v++) for (let u = Math.max(0, x - 1); u <= x + 1 && u < L; u++) { const m = (v * L + u) * 4; a += foto[m]; b += foto[m + 1]; c += foto[m + 2]; q++; } const n = (y * L + x) * 4; data[n] = a / q; data[n + 1] = b / q; data[n + 2] = c / q; }
    // O tom do fundo é o do meio da fila, e não a média: o produto que encosta numa borda não puxa a cor. Dali sai o degradê.
    const meio = [0, 1, 2].map((k) => borda.map((n) => data[n * 4 + k]).sort((a, b) => a - b)[borda.length >> 1]);
    let lisos = borda.filter((n) => [0, 1, 2].every((k) => Math.abs(data[n * 4 + k] - meio[k]) < 40)); if (lisos.length < borda.length * 0.85) return null;
    let tom = tomDoFundo(data, L, A, lisos); const erro = (n) => Math.max(...[0, 1, 2].map((k) => Math.abs(data[n * 4 + k] - tom(n, k))));
    const firmes = lisos.filter((n) => erro(n) < 14); if (firmes.length > borda.length * 0.6) { lisos = firmes; tom = tomDoFundo(data, L, A, lisos); }
    // Quanto o próprio fundo varia (grão da câmera, JPG) diz quanto perdoar. Creme, vidro e espuma são quase brancos: perdoar demais come a comida.
    const grao = lisos.map(erro).sort((a, b) => a - b)[Math.floor(lisos.length * 0.9)]; if (borda.filter((n) => erro(n) < grao + 14).length < borda.length * 0.85) return null;
    const perdoa = Math.min(24, Math.max(6, grao * 1.6 + 3)), N = L * A, dif = new Uint8Array(N), queda = new Float32Array(N), neutro = new Uint8Array(N);
    for (let n = 0; n < N; n++) {
      const f0 = tom(n, 0), f1 = tom(n, 1), f2 = tom(n, 2), i = n * 4, r = foto[i], g = foto[i + 1], b = foto[i + 2]; dif[n] = Math.max(Math.abs(data[i] - f0), Math.abs(data[i + 1] - f1), Math.abs(data[i + 2] - f2));
      // Sombra é o próprio fundo mais escuro, por igual nos três canais.
      const q = (r + g + b) / (f0 + f1 + f2 + 1); queda[n] = q * 255; neutro[n] = f0 + f1 + f2 > 330 && q > 0.45 && q < 1.02 && Math.max(Math.abs(r - f0 * q), Math.abs(g - f1 * q), Math.abs(b - f2 * q)) < 8 + grao ? 1 : 0;
    }
    // Declive da luz, em média de 5 pontos para o grão não contar: sombra muda devagar, contorno de copo ou de prato muda de uma vez.
    const manso = (n) => { const x = n % L, y = (n - x) / L; if (x < 4 || y < 4 || x > L - 5 || y > A - 5) return true; let h = 0, v = 0; for (let k = -2; k <= 2; k++) { h += queda[n + 4 + k * L] + queda[n + 3 + k * L] - queda[n - 4 + k * L] - queda[n - 3 + k * L]; v += queda[n + 4 * L + k] + queda[n + 3 * L + k] - queda[n - 4 * L + k] - queda[n - 3 * L + k]; } return Math.hypot(h, v) / 70 < 3.5; };
    const foi = new Uint8Array(N), fila = [], andar = (pode, marca = 1) => { while (fila.length) { const n = fila.pop(), x = n % L; for (const v of [x ? n - 1 : -1, x < L - 1 ? n + 1 : -1, n - L, n + L]) if (v >= 0 && v < N && !foi[v] && pode(v)) { foi[v] = marca; fila.push(v); } } };
    // Onde cabe um quadrado de `raio` pontos para cada lado, com a foto acabando em fundo.
    const largo = (tem, raio) => { const linha = new Uint8Array(N), cabe = new Uint8Array(N); for (let y = 0; y < A; y++) { let q = raio; for (let x = 0; x < L + raio; x++) { q = x >= L || tem[y * L + x] ? q + 1 : 0; if (x >= raio && q > 2 * raio) linha[y * L + x - raio] = 1; } } for (let x = 0; x < L; x++) { let q = raio; for (let y = 0; y < A + raio; y++) { q = y >= A || linha[y * L + x] ? q + 1 : 0; if (y >= raio && q > 2 * raio) cabe[(y - raio) * L + x] = 1; } } return cabe; };
    // Anda `passos` pontos a partir de onde já saiu.
    const rente = (de, passos, pode, marca) => { let onda = []; for (let n = 0; n < N; n++) if (foi[n] === de) onda.push(n); for (let vez = 0; vez < passos && onda.length; vez++) { const nova = []; for (const n of onda) { const x = n % L; for (const v of [x ? n - 1 : -1, x < L - 1 ? n + 1 : -1, n - L, n + L]) if (v >= 0 && v < N && !foi[v] && pode(v, vez)) { foi[v] = marca; nova.push(v); } } onda = nova; } };
    // A cor do fundo não passa por fresta: um ponto falho no contorno do copo não deixa esvaziar o que tem dentro.
    const VAO = 2, igual = new Uint8Array(N); for (let n = 0; n < N; n++) igual[n] = dif[n] <= perdoa ? 1 : 0;
    const cabe = largo(igual, VAO); for (const n of borda) if (cabe[n]) { foi[n] = 1; fila.push(n); } andar((n) => cabe[n]); rente(1, 2 * VAO + 1, (n) => igual[n], 1);
    // A sombra, que muda de tom, só entra por passagem bem mais larga.
    const FRESTA = 8, RENTE = 6, livre = new Uint8Array(N); for (let n = 0; n < N; n++) livre[n] = foi[n] || (neutro[n] && manso(n)) ? 1 : 0; const larga = largo(livre, FRESTA);
    // Sombra encosta no fundo de um lado e no produto do outro. Mancha neutra quase toda cercada por contorno é o miolo de um vidro: fica.
    for (let n = 0; n < N; n++) if (larga[n] && !foi[n]) { let junto = 0, duro = 0; const mancha = [n]; foi[n] = 3; for (let i = 0; i < mancha.length; i++) { const m = mancha[i], x = m % L; for (const v of [x ? m - 1 : -1, x < L - 1 ? m + 1 : -1, m - L, m + L]) if (v >= 0 && v < N) { if (foi[v] === 1) junto++; else if (!foi[v]) { if (larga[v]) { foi[v] = 3; mancha.push(v); } else duro++; } } }
      const sai = junto > (junto + duro) * 0.4; for (const m of mancha) foi[m] = sai ? 2 : 4; }
    for (let n = 0; n < N; n++) if (foi[n] === 4) foi[n] = 0;
    // O que sobrou rente à sombra já tirada: a beirada das passagens e a faixa encostada no produto, onde a luz cai depressa.
    rente(2, FRESTA + RENTE, (n, vez) => neutro[n] && (vez < RENTE || livre[n]), 2);
    // Pedaço cercado, igualzinho ao fundo e liso por inteiro: furo ou rótulo.
    const visto = new Uint8Array(foi); for (let n = 0; n < N; n++) { if (visto[n] || dif[n] > perdoa) continue; const ilha = [n]; visto[n] = 1; let iguais = 0; for (let i = 0; i < ilha.length; i++) { const m = ilha[i], x = m % L; if (dif[m] <= Math.max(grao + 1.5, perdoa * .5)) iguais++; for (const v of [x ? m - 1 : -1, x < L - 1 ? m + 1 : -1, m - L, m + L]) if (v >= 0 && v < N && !visto[v] && dif[v] <= perdoa) { visto[v] = 1; ilha.push(v); } } if (ilha.length > N * 0.001 && iguais > ilha.length * 0.6) { ilhas++; if (furos) for (const m of ilha) foi[m] = 1; } }
    // Contorno de verdade muda de cor de uma vez. Se logo depois da beirada a foto ainda é quase fundo, o corte parou no meio de um prato branco ou de
    // uma garrafa: em pouca parte da volta é normal, em muita é chute, e aí vale mais a foto inteira.
    const perto = new Uint8Array(N); let faixa = []; for (let n = 0; n < N; n++) if (foi[n]) faixa.push(n); for (let passo = 1; passo <= 5; passo++) { const nova = []; for (const n of faixa) { const x = n % L; for (const v of [x ? n - 1 : -1, x < L - 1 ? n + 1 : -1, n - L, n + L]) if (v >= 0 && v < N && !foi[v] && !perto[v]) { perto[v] = passo; nova.push(v); } } faixa = nova; }
    if (faixa.filter((n) => dif[n] < perdoa * 1.6).length > faixa.length * 0.09) return null;
    data = foto;
    // O contorno sai macio: cada ponto fica tão cheio quanto a parte de produto em volta dele.
    luz = new Uint8ClampedArray(N); for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) { const n = y * L + x; if (foi[n]) continue; let c = 0, q = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (x + i >= 0 && x + i < L && y + j >= 0 && y + j < A) { q++; c += foi[n + j * L + i] ? 0 : 1; } luz[n] = Math.max(0, (c / q - 0.3) / 0.7) * 255; }
    // Na beirada a foto já mistura produto e parede, e em cima da cor da loja isso vira um fio claro. Ali a cor vem de dentro, e a mistura vira transparência.
    for (let n = 0; n < N; n++) if (perto[n] && perto[n] < 3) {
      const x = n % L, y = (n - x) / L, dentro = [0, 0, 0]; let q = 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (x + i >= 0 && x + i < L && y + j >= 0 && y + j < A) { const v = n + j * L + i; if (!foi[v] && (!perto[v] || perto[v] > 2)) { q++; for (let k = 0; k < 3; k++) dentro[k] += data[v * 4 + k]; } }
      if (!q) continue; let em = 0, total = 0; for (let k = 0; k < 3; k++) { dentro[k] /= q; const t = tom(n, k); em += (data[n * 4 + k] - t) * (dentro[k] - t); total += (dentro[k] - t) ** 2; }
      if (total > 3000 && em < total * 0.85) limpos.push([n, Math.max(0, em / total), dentro]);
    }
  }
  const cheio = (n) => (luz ? luz[n] : data[n * 4 + 3]) > 40; let a = L, b = A, c = -1, d = -1, quantos = 0;
  for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) if (cheio(y * L + x)) { quantos++; if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }
  // Sobrou quase nada (produto da cor do fundo) ou quase tudo (não havia fundo): melhor a foto como veio.
  if (!quantos || (luz && (quantos < L * A * 0.06 || quantos > L * A * 0.94))) return null;
  // E o que sobrou tem de encher o próprio contorno: produto roído por dentro (prato branco em fundo branco) também não serve.
  if (luz && quantos < (c - a + 1) * (d - b + 1) * 0.32) return null;
  if (luz) { for (const [n, cheia, cor] of limpos) { data.set(cor, n * 4); luz[n] = Math.min(luz[n], cheia * 255); } for (let n = 0; n < L * A; n++) data[n * 4 + 3] = Math.min(data[n * 4 + 3], luz[n]); }
  return { caixa: [a, b, c - a + 1, d - b + 1], ilhas };
}
