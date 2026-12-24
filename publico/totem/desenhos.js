import { bruto, html } from '../comum/util.js';
import { simples } from './esperteza.js';
import { FIGURAS as DELA, ICONES, TRACOS } from './icones.js';

// Os desenhos vêm da biblioteca icons-d2, tirados por scripts/icones.ts. Aqui fica qual deles serve para cada coisa.
// ── Ícones de botão: traço, na cor do texto ──
export const icone = (n) => html`<svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${bruto(ICONES[n])}</svg>`;

// ── Figuras: o que aparece no lugar da foto. a = cor da loja, b = escuro, c = claro, d = cor da loja suave (estilo.css) ──
// Batata frita e cachorro-quente a biblioteca não tem: são nossos, no mesmo jeito dos dela.
const palito = (x, y) => `<rect class="d lb" stroke-width="1.5" x="${x}" y="${y}" width="2.7" height="9" rx=".7"/>`;
const FIGURAS = {
  ...DELA,
  batata: `${palito(5.6, 5.4)}${palito(8.5, 3.6)}${palito(11.4, 4.6)}${palito(14.3, 3.9)}<path class="a lb" stroke-width="1.5" d="M4.2 10.2c2.6 2 12.5 2 15.1 0l-1.3 8.2a1.5 1.5 0 0 1-1.5 1.3H7a1.5 1.5 0 0 1-1.5-1.3Z"/><path class="lc" stroke-width="1" d="m7 14.2.4 2.4"/>`,
  cachorro: '<g transform="rotate(-24 11.75 11.75)"><rect class="d lb" stroke-width="1.5" x="4.2" y="6.9" width="15.1" height="9.7" rx="4.5"/><rect class="a lb" stroke-width="1.5" x="2.9" y="9.5" width="17.7" height="4.5" rx="2.25"/><path class="lc" stroke-width="1" d="m5.8 12.2 1.5-.9 1.5.9 1.5-.9 1.5.9 1.5-.9 1.5.9 1.5-.9 1.3.8"/></g>',
  carneMal: `<g class="mal">${DELA.carne}</g>`, carnePonto: DELA.carne, carneBem: `<g class="bem">${DELA.carne}</g>`,
};
export const figura = (n) => html`<svg class="figura" viewBox="2.25 2.25 19 19" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${bruto(FIGURAS[n])}</svg>`;

// Manda a palavra que vem antes no nome: "Pastel de carne" é pastel, "Bolo de café" é bolo. No empate, a que vem antes aqui.
const PISTAS = [
  ['cachorro', /cachorr\w*[ -]?quente|hot ?-?dog|\bdog(ao|ueiro)?\b|salsich/], ['pizza', /pizza|calzone|esfih|esfirr/], ['acai', /\bacai|smoothie|granola|iogurte/], ['sorvete', /sorvet|gelato|picole|casquinha|sundae|milk[ -]?shake/],
  ['copo', /\bsuco|limonada|vitamina|\bdrink|caipirinha|\bmate\b|laranjada|\bcopo|caldo de cana/], ['cafe', /\bcafe|cappuc|capuc|expresso|espresso|\bcha\b|chocolate quente|\blatte\b|\bmocha/], ['cerveja', /cervej|\bchopp?\b|\bipa\b|pilsen|long ?neck/],
  ['garrafa', /\bagua\b|\bvinho|garrafa|\bazeite|\boleo\b|vinagre|shampoo|xampu|condicionador|detergente|amaciante|desinfetante|perfume|gatorade|isotonic|\bmolho|extrato de|ketchup|maionese|mostarda|xarope/],
  ['lata', /\brefri|guarana|\bcoca|\bpepsi|\bfanta|sprite|\bdolly|tonica|energetic|\blata\b|\bsoda\b|\batum\b|sardinha/],
  ['burger', /^x[- ]|^xis\b|\bx-|hambur|burg|smash|cheese ?(sal|bac)/], ['sanduiche', /sandui|\bmisto|bauru|tostex|baguete|\bwrap|tapioca|beirute|panini|torrada/], ['batata', /batata|\bfritas\b|mandioca|macaxeira|\baipim|polenta|onion|nugget/],
  ['frango', /frango|galinha|\basinha|\bcoxas?\b|churrasc|espet|\bcarne|costela|picanha|linguica|\bbife|coracao de/], ['salgado', /\bsalgad|pastel|pasteis|coxinha|empad|quibe|kibe|risol|enrolad|croissant|bolinho/],
  ['bolo', /\bbolos?\b|\btortas?\b|cheesecake|\bfatias?\b/], ['doce', /brigadeir|trufa|bombom|beijinho|chocolate|\bbalas?\b|cookie|biscoit|donut|rosquinha/], ['pudim', /pudim|sobremesa|mousse|gelatina|\bflan\b|\bpetit/],
  ['pao', /\bpao(zinho)?\b|\bpaes\b|padaria|\bbroa|\brosca/], ['salada', /\bsalada|legume|\bfrutas?\b|verdura|\bbowl|\bpoke|tomate|alface|cenoura|\bcebola/], ['prato', /\bprato|almoc|refeic|\barroz|feij|\bmassas?\b|macarr|lasanha|\bsopa|\bcaldo|risoto|peixe|sushi|temaki|executiv|\bovos?\b|omelete/],
  ['camisa', /camis|\broupas?\b|\bblusa|vestido|\bcalca|bermuda|\bsaia|casaco|jaqueta|\bmoda\b/], ['caixa', /\bsabao|sabonete|\bpapel/], ['estrela', /destaque|novidade|promoc|oferta/],
];
// Palavras que dizem pouco: só valem se nenhuma outra disser o que é ("Porção de frango" é frango).
const VAGAS = [['batata', /porc(ao|oes)|petisco/], ['burger', /lanche|combo/], ['copo', /bebida/], ['pudim', /\bdoces?\b/], ['salada', /vegano|vegetarian/]];
const BICHO = /\bpets?\b|\bracao\b|\bracoes\b|cachorr|\bcaes\b|\bcao\b|\bdogs?\b|\bgat[oa]s?\b|filhote|canin|felin|coleira|petisco|\baquario/;
const achar = (nome, modo) => {
  const x = simples(nome); if (modo === 'varejo' && BICHO.test(x) && !/quente|hot ?-?dog/.test(x)) return 'pata';
  const primeira = (lista) => lista.map(([d, r]) => [d, x.search(r)]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1])[0]?.[0];
  return primeira(PISTAS) ?? (/cachorr/.test(x) ? 'cachorro' : primeira(VAGAS));
};
export const figuraDe = (nome, secao, modo) => achar(nome, modo) ?? achar(secao ?? '', modo) ?? (modo === 'varejo' ? 'caixa' : 'prato');

// ── Traço grande: o desenho dos blocos de escolha, numa cor só ──
export const traco = (n) => html`<svg class="traco" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${bruto(TRACOS[n])}</svg>`;

// ── Nas opções de um produto, o que se põe a mais tem o seu desenho ──
const OPCOES = [
  ['carneMal', /mal passad|malpassad/], ['carnePonto', /ao ponto/], ['carneBem', /bem passad/], ['bacon', /bacon/], ['ovo', /\bovos?\b/], ['queijo', /queijo|cheddar|mussarela|mucarela|catupiry|requeijao/],
];
export const figuraDaOpcao = (nome) => OPCOES.find(([, r]) => r.test(simples(nome)))?.[0] ?? achar(nome, 'comida');
