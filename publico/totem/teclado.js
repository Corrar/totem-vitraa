import { html } from '../comum/util.js';
import { t } from './idiomas.js';
// Teclado na tela: totem com Windows ou Linux não abre o do sistema, e o do Android cobre a página.
const LETRAS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKLÇ', 'ZXCVBNM'];
const tecla = (v, rotulo = v, classe = '') => html`<button type="button" class="tecla ${classe}" data-acao="tecla" data-v="${v}">${rotulo}</button>`;
export const tecladoLetras = () => html`<div class="teclado" role="group" aria-label="${t('Teclado')}">${LETRAS.map((l, i) => html`<div>${[...l].map((c) => tecla(c))}${i === 3 ? html`${tecla('acento', 'Ã Á É', 'larga')}${tecla('apagar', `⌫ ${t('Apagar')}`, 'larga')}` : ''}</div>`)}<div>${tecla(' ', t('Espaço'), 'espaco')}</div></div>`;
export const tecladoNumeros = () => html`<div class="teclado numeros" role="group" aria-label="${t('Teclado numérico')}">${['123', '456', '789'].map((l) => html`<div>${[...l].map((c) => tecla(c))}</div>`)}<div>${tecla('limpar', t('Limpar'))}${tecla('0')}${tecla('apagar', '⌫')}</div></div>`;

const RODA = { A: 'ÁÂÃÀA', E: 'ÉÊE', I: 'ÍI', O: 'ÓÔÕO', U: 'ÚU', C: 'ÇC' };
/** "acento" troca a última letra pela próxima acentuada: A → Á → Â → Ã → À → A. */
export function digitar(texto, v, max) {
  if (v === 'apagar') return texto.slice(0, -1);
  if (v === 'limpar') return '';
  if (v === 'acento') {
    const u = texto.slice(-1).toUpperCase();
    for (const [base, roda] of Object.entries(RODA)) if (u === base || roda.includes(u)) { const i = roda.indexOf(u); const n = roda[u === base ? 0 : (i + 1) % roda.length]; return texto.slice(0, -1) + (texto.length > 1 && texto.at(-2) !== ' ' ? n.toLowerCase() : n); }
    return texto;
  }
  if (texto.length >= max || (v === ' ' && (!texto || texto.endsWith(' ')))) return texto;
  return texto + (texto && !texto.endsWith(' ') ? v.toLowerCase() : v);
}
