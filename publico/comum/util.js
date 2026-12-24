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
/** Da cor da loja saem as outras, cada uma já com contraste de leitura garantido onde é usada. */
export function paleta(cor) {
  const claridade = (() => { const c = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16) / 255); return (Math.max(...c) + Math.min(...c)) / 2; })();
  let texto = cor, l = claridade; while (Math.min(contraste(texto, PAPEL), contraste(texto, comLuz(cor, 0.93))) < 4.5 && l > 0) { l = Math.max(0, l - 0.01); texto = comLuz(cor, l); }
  // Título grande e contorno no papel: 3:1 basta, e fica a cor da loja, quase sem mudar.
  let forte = cor; l = claridade; while (contraste(forte, PAPEL) < 3.05 && l > 0) { l = Math.max(0, l - 0.005); forte = comLuz(cor, l); }
  let brilho = cor; l = Math.max(claridade, 0.55); while (contraste(brilho, NOITE) < 6.8 && l < 1) { brilho = comLuz(cor, l, 0.95); l += 0.01; }
  // Branco enquanto der para ler em letra grande (3:1), que é onde a cor da loja vira fundo.
  const sobre = (c) => (contraste('#ffffff', c) >= 3 ? '#ffffff' : NOITE);
  // Loja branca some no papel e loja preta some no escuro: ali o botão usa o tom que aparece.
  const dia = contraste(cor, PAPEL) < 1.3 ? forte : cor, noite = contraste(cor, NOITE) < 3 ? brilho : cor;
  return { cor: dia, sobre: sobre(dia), noite, sobreNoite: sobre(noite), texto, forte, brilho, suave: comLuz(cor, 0.93) };
}
export function aplicarCor(cor) {
  const p = paleta(cor); const e = document.documentElement.style;
  e.setProperty('--cor', p.cor); e.setProperty('--sobre-cor', p.sobre); e.setProperty('--miudo', contraste('#ffffff', p.cor) >= 4.5 ? '#ffffff' : NOITE); e.setProperty('--cor-noite', p.noite); e.setProperty('--sobre-noite', p.sobreNoite); e.setProperty('--cor-texto', p.texto); e.setProperty('--forte', p.forte); e.setProperty('--brilho', p.brilho); e.setProperty('--suave', p.suave);
}
