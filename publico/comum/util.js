const TROCA = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => TROCA[c]);
class Marcado { constructor(t) { this.t = t; } toString() { return this.t; } }
export const bruto = (t) => new Marcado(t);
const parte = (v) => (v === null || v === undefined || v === false ? '' : v instanceof Marcado ? v.t : Array.isArray(v) ? v.map(parte).join('') : esc(v));
/** Todo valor sai escapado; só outro `html` ou `bruto` entra como marcação. */
export const html = (p, ...v) => new Marcado(p.reduce((s, x, i) => s + parte(v[i - 1]) + x));
export const $ = (s, em = document) => em.querySelector(s);
export const pintar = (el, m) => { el.innerHTML = parte(m); return el; };

export const reais = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const preco = (c) => html`<span class="preco" role="img" aria-label="${reais(c)}"><i aria-hidden="true">R$</i><b aria-hidden="true">${Math.floor(c / 100).toLocaleString('pt-BR')}</b><sup aria-hidden="true">${String(c % 100).padStart(2, '0')}</sup></span>`;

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

/** Preto ou branco, o que lê melhor sobre a cor da loja. */
export function aplicarCor(cor) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const luz = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  document.documentElement.style.setProperty('--cor', cor);
  document.documentElement.style.setProperty('--sobre-cor', 1.05 / (luz + 0.05) >= (luz + 0.05) / 0.055 ? '#fff' : '#14110f');
}
