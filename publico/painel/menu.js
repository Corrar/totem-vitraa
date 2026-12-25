// O menu no celular: quatro atalhos ao alcance do polegar e, em "Mais", as outras páginas por assunto.
import { $, html, pintar } from '/comum/util.js';
import { ICONES, TRACOS } from '/totem/icones.js';
import { abrir, icone } from '/painel/pecas.js';

const DESENHOS = {
  pedidos: ICONES.sacola, produtos: TRACOS.bandeja, numeros: '<path d="M4 21h16M6.5 17v-5M12 17V4m5.5 13V8.5"/>', mais: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>',
  aparelhos: '<path d="M7.5 2h9A1.5 1.5 0 0 1 18 3.5v11a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 14.5v-11A1.5 1.5 0 0 1 7.5 2M12 16v6m-4 0h8"/>', identidade: '<path d="M12 2.5S5 10 5 14.5a7 7 0 0 0 14 0C19 10 12 2.5 12 2.5m-3.5 12A3.5 3.5 0 0 0 12 18"/>',
  pix: TRACOS.pix, conexao: '<path d="M9 2v5m6-5v5M6 7h12v4a6 6 0 0 1-12 0Zm6 10v5"/>', promocoes: ICONES.cupom, loja: '<path d="M4 10v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9M5 3h14l2 5a3 3 0 0 1-6 0a3 3 0 0 1-6 0a3 3 0 0 1-6 0Zm5 18v-5h4v5"/>', sair: '<path d="M10 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m6 14l5-5l-5-5m5 5H10"/>',
};
const ATALHOS = [['pedidos', 'Pedidos'], ['produtos', 'Produtos'], ['numeros', 'Números']];
const PARTES = [['Totem', ['aparelhos', 'identidade']], ['Pagamento e caixa', ['pix', 'conexao']], ['Loja', ['promocoes', 'loja']]];

/** `nomes`: { página: título }. `abertos` e `falhas`: quantos pedidos esperam a loja e quantos o PDV não recebeu. */
export function menuDeBaixo(el, { id, nomes, loja, abertos, falhas, sair }) {
  const n = falhas || abertos, foraDaqui = !ATALHOS.some(([k]) => k === id);
  const feito = html`${ATALHOS.map(([k, t]) => html`<a href="#/${k}" ${k === id ? 'aria-current=page' : ''}><span class="desenho">${icone(DESENHOS[k])}${k === 'pedidos' && n ? html`<b class="conta ${falhas ? 'ruim' : ''}">${falhas ? '! ' : ''}${n > 99 ? '99+' : n}<span class="oculto">${falhas ? ' com falha' : ' em aberto'}</span></b>` : ''}</span>${t}</a>`)}<button type="button" aria-haspopup="dialog" ${foraDaqui ? 'aria-current=page' : ''}><span class="desenho">${icone(DESENHOS.mais)}</span>Mais</button>`;
  // Redesenhar a cada pedido tiraria o foco de quem anda pelo teclado.
  if (el.dataset.feito !== String(feito)) { el.dataset.feito = String(feito); pintar(el, feito); }
  $('button', el).onclick = () => {
    const f = abrir(html`<div class="cabeca"><h2>${loja}</h2><button type="button" class="b so-icone" data-fechar aria-label="Fechar">${icone(ICONES.fecha)}</button></div><nav class="folha-menu" aria-label="Outras páginas">${PARTES.map(([titulo, ps]) => html`<h3>${titulo}</h3><ul>${ps.map((k) => html`<li><a href="#/${k}" ${k === id ? 'aria-current=page' : ''}>${icone(DESENHOS[k])}<span>${nomes[k]}</span>${icone(ICONES.vai)}</a></li>`)}${titulo === 'Loja' ? html`<li><button type="button" data-sair>${icone(DESENHOS.sair)}<span>Sair</span></button></li>` : ''}</ul>`)}</nav>`, 'folha');
    $('[data-sair]', f).onclick = sair; f.querySelectorAll('a').forEach((a) => { a.onclick = () => f.close(); });
  };
}
