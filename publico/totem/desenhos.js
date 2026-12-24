import { bruto, html } from '../comum/util.js';
import { simples } from './esperteza.js';

// ── Ícones de botão: traço, na cor do texto ──
const ICONES = {
  seta: '<path d="M4 12h16M13 5l7 7-7 7"/>', volta: '<path d="M20 12H4M11 5l-7 7 7 7"/>', desce: '<path d="M12 4v16M5 13l7 7 7-7"/>', vai: '<path d="m9 5 7 7-7 7"/>', sobe: '<path d="m5 15 7-7 7 7"/>', certo: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', fecha: '<path d="m6 6 12 12M18 6 6 18"/>', apaga: '<path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7zM12 9.500l5 5M17 9.500l-5 5"/>',
  mais: '<path d="M12 5v14M5 12h14"/>', menos: '<path d="M5 12h14"/>', lixo: '<path d="M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13M10 11v5M14 11v5"/>', lapis: '<path d="m4 20 1-4.500L16 4.500l3.500 3.500L8.500 19z"/>', cupom: '<path d="M3 7h18v3.500a1.500 1.500 0 0 0 0 3V17H3v-3.500a1.500 1.500 0 0 0 0-3zM14 7v10"/>', relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/>',
  contraste: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>', alcance: '<path d="M4 4h16M12 8v11M6.500 13.500 12 19l5.500-5.500"/>', letra: '<path d="M2.500 19 8 5l5.500 14M4.500 14.500h7M15.500 19l3-7.500 3 7.500M16.500 16.500h4"/>',
  acesso: '<circle cx="12" cy="12" r="9.500"/><circle cx="12" cy="7.300" r="1.100" fill="currentColor"/><path d="M7.500 10.200c3 .9 6 .9 9 0M12 11v3l-2.200 4.200M12 14l2.200 4.200"/>',
  ouvir: '<path d="M4 9.500v5h4l5 4v-13l-5 4zM16.500 9a4.500 4.500 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/>', dedo: '<path d="M9 12V5.500a1.500 1.500 0 0 1 3 0V11l5.500 1.200a2 2 0 0 1 1.500 2.300l-.8 4.500a2 2 0 0 1-2 1.600h-4.700a2 2 0 0 1-1.600-.8L5.500 14.500a1.500 1.500 0 0 1 2.300-1.900zM6 7.500a4.500 4.500 0 1 1 9 0"/>',
  sacola: '<path d="M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2"/>', busca: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5.500 5.500"/>',
};
export const icone = (n) => html`<svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${bruto(ICONES[n])}</svg>`;

// ── Figuras: o que aparece no lugar da foto. a = cor da loja, b = escuro, c = claro, d = cor da loja suave (estilo.css) ──
const FIGURAS = {
  burger: '<path class="a" d="M14 43c0-16 15-26 34-26s34 10 34 26z"/><g class="c"><ellipse cx="34" cy="29" rx="3" ry="2"/><ellipse cx="48" cy="25" rx="3" ry="2"/><ellipse cx="62" cy="30" rx="3" ry="2"/><ellipse cx="42" cy="36" rx="3" ry="2"/><ellipse cx="55" cy="36" rx="3" ry="2"/></g><path class="d" d="M10 47h76c0 6-7 8-12 4-4 5-10 5-14 0-4 5-9 5-13 0-4 5-10 5-14 0-4 5-10 5-13 0-5 3-10 1-10-4z"/><rect class="b" x="12" y="57" width="72" height="11" rx="5.500"/><path class="a" d="M14 72h68v2c0 6-5 9-10 9H24c-5 0-10-3-10-9z"/>',
  sanduiche: '<path class="a" d="M12 33c0-9 8-14 16-14h40c8 0 16 5 16 14 0 5-3 8-6 9H18c-3-1-6-4-6-9z"/><path class="c" d="M22 32c0-4 4-6 8-6h36c4 0 8 2 8 6 0 2-2 4-4 4H26c-2 0-4-2-4-4z" opacity=".45"/><path class="d" d="M12 45h72l-9 11-9-7-10 9-10-9-9 7-9-7-8 7z"/><rect class="b" x="14" y="59" width="68" height="7" rx="3.500"/><path class="a" d="M14 70h68v3c0 5-4 8-9 8H23c-5 0-9-3-9-8z"/>',
  cachorro: '<g transform="rotate(-24 48 48)"><rect class="a" x="12" y="30" width="72" height="36" rx="18"/><rect class="b" x="5" y="40" width="86" height="16" rx="8"/><path d="m16 50 7-5 8 6 8-6 8 6 8-6 8 6 8-6 8 5" fill="none" class="lc" stroke-width="3.500"/></g>',
  pizza: '<path class="d" d="M19 36c18-9 40-9 58 0L48 87z"/><path class="a" d="M12 27c22-14 50-14 72 0 3 2 3 5 1 8l-2 3c-22-12-48-12-70 0l-2-3c-2-3-2-6 1-8z"/><g class="b"><circle cx="38" cy="45" r="6"/><circle cx="57" cy="48" r="6"/><circle cx="47" cy="64" r="5.500"/></g>',
  batata: '<g class="d"><rect x="26" y="18" width="8" height="40" rx="2"/><rect x="44" y="12" width="8" height="46" rx="2"/><rect x="62" y="19" width="8" height="40" rx="2"/></g><g class="a"><rect x="35" y="22" width="8" height="38" rx="2"/><rect x="53" y="21" width="8" height="38" rx="2"/></g><path class="b" d="M20 42c8 9 48 9 56 0l-7 39c-.500 3-2 4-5 4H32c-3 0-4.500-1-5-4z"/><circle class="a" cx="48" cy="66" r="8"/>',
  salgado: '<path class="a" d="M8 62c0-24 18-40 40-40s40 16 40 40c0 7-4 10-10 10H18c-6 0-10-3-10-10z"/><path class="d" d="M22 60c0-15 12-25 26-25s26 10 26 25z"/><path d="M14 52l7 3M20 41l6 5M29 32l4 6M41 27l2 7M55 27l-2 7M67 32l-4 6M76 41l-6 5M82 52l-7 3" fill="none" class="lb" stroke-width="3.500"/>',
  lata: '<path class="b" d="M34 13h28l5 9H29z"/><rect class="a" x="27" y="20" width="42" height="58" rx="5"/><path class="c" d="M27 42c14-9 28 9 42 0v17c-14 9-28-9-42 0z"/><path class="b" d="M29 76h38l-5 8H34z"/>',
  copo: '<path d="m52 26 6-18 11-2" fill="none" class="lb" stroke-width="4.500"/><path class="a" d="M25 36h46l-6 44c-.500 4-3 6-6 6H37c-3 0-5.500-2-6-6z"/><rect class="b" x="21" y="27" width="54" height="10" rx="5"/><circle class="c" cx="48" cy="59" r="11"/><path d="M48 50v18M39 59h18M42 53l12 12M54 53 42 65" class="la" fill="none" stroke-width="2"/>',
  garrafa: '<rect class="b" x="40" y="8" width="16" height="11" rx="3"/><path class="d" d="M42 21h12v6c0 6 11 9 11 20v34c0 4-2 6-6 6H37c-4 0-6-2-6-6V47c0-11 11-14 11-20z"/><rect class="a" x="31" y="50" width="34" height="21"/><path class="c" d="M48 53c4 5 6 7 6 10a6 6 0 0 1-12 0c0-3 2-5 6-10z"/>',
  cerveja: '<path d="M66 42h9c5 0 8 3 8 8v14c0 5-3 8-8 8h-9" fill="none" class="lb" stroke-width="6"/><path class="a" d="M22 36h46v44c0 4-2 6-6 6H28c-4 0-6-2-6-6z"/><path class="c" d="M17 34c0-7 6-11 12-9 3-7 14-9 19-3 6-4 14-1 15 5 6-1 10 3 10 8 0 6-6 9-11 7v8c0 6-8 6-8 0v-5H27c-6 0-10-4-10-11z"/><path d="M35 58v18M47 62v14" fill="none" class="lb" stroke-width="4"/>',
  cafe: '<path d="M34 10c-6 7 5 9-1 17M48 10c-6 7 5 9-1 17M62 10c-6 7 5 9-1 17" fill="none" class="lb" stroke-width="4"/><path d="M68 45h7c12 0 12 20-2 20h-7" fill="none" class="lb" stroke-width="6"/><path class="a" d="M16 36h56v16c0 14-10 24-21 24H37c-11 0-21-10-21-24z"/><rect class="b" x="12" y="79" width="66" height="7" rx="3.500"/>',
  sorvete: '<path class="d" d="M30 50h36L48 90z"/><path d="m37 56 16 18M59 56 43 74" fill="none" class="lb" stroke-width="2.500"/><path class="a" d="M24 44c0-14 10-25 24-25s24 11 24 25c0 8-8 9-12 5-4 6-11 6-13 0-3 5-10 5-12 0-4 4-11 2-11-5z"/><circle class="b" cx="48" cy="15" r="6"/><path class="c" d="M34 36c1-6 5-9 10-10" fill="none" stroke-width="0"/>',
  pudim: '<ellipse class="d" cx="48" cy="79" rx="42" ry="7"/><path class="a" d="M29 32h38l11 40c1 4-1 6-4 6H22c-3 0-5-2-4-6z"/><path class="b" d="M29 28h38c3 0 4 2 5 5l4 15c-3 7-9 4-11-1-2 9-10 9-12 1-2 6-9 6-11 0-2 9-10 8-12 0-2 5-8 6-10-1l4-14c1-3 2-5 5-5z"/>',
  bolo: '<path class="d" d="M12 40 60 20c14 3 24 11 24 20z"/><rect class="a" x="12" y="40" width="72" height="13"/><rect class="b" x="12" y="53" width="72" height="8"/><path class="a" d="M12 61h72v13c0 3-2 5-5 5H17c-3 0-5-2-5-5z"/><circle class="b" cx="56" cy="16" r="7"/>',
  doce: '<circle class="b" cx="48" cy="42" r="27"/><g class="d"><rect x="34" y="28" width="9" height="3.500" rx="1.700" transform="rotate(25 38 30)"/><rect x="52" y="24" width="9" height="3.500" rx="1.700" transform="rotate(-35 56 26)"/><rect x="45" y="38" width="9" height="3.500" rx="1.700" transform="rotate(70 49 40)"/><rect x="60" y="40" width="9" height="3.500" rx="1.700" transform="rotate(20 64 42)"/><rect x="29" y="43" width="9" height="3.500" rx="1.700" transform="rotate(-40 33 45)"/></g><path class="a" d="m17 52 8 5 7-6 8 6 8-6 8 6 8-6 7 6 8-5-9 27c-1 3-3 5-6 5H32c-3 0-5-2-6-5z"/>',
  salada: '<circle class="a" cx="33" cy="37" r="13"/><circle class="d" cx="52" cy="30" r="15"/><circle class="a" cx="67" cy="40" r="11"/><path d="M52 20v18M45 26l7 6 7-6" fill="none" class="lb" stroke-width="2.500"/><path class="b" d="M8 46h80c0 20-14 35-32 37v3H40v-3C22 81 8 66 8 46z"/>',
  acai: '<path class="b" d="M16 45c2-15 16-25 32-25s30 10 32 25z"/><g class="d"><circle cx="35" cy="34" r="6.500"/><circle cx="50" cy="28" r="6.500"/><circle cx="63" cy="36" r="6.500"/></g><path class="a" d="M8 45h80c0 20-14 34-31 36v4H39v-4C22 79 8 65 8 45z"/>',
  prato: '<circle class="d" cx="48" cy="50" r="28"/><circle class="c" cx="48" cy="50" r="19"/><path class="a" d="M35 53c0-9 7-15 14-13 8 1 14 7 12 14-2 8-10 9-16 8-6 0-10-4-10-9z"/><path d="M11 20v14M5 20v9c0 8 12 8 12 0v-9M11 37v42" fill="none" class="lb" stroke-width="4"/><path class="b" d="M89 18v61c0 3-5 3-5 0V56h-5c-1-18 2-34 10-38z"/>',
  frango: '<path class="a" d="M44 60C28 57 24 38 34 26c10-13 32-16 42-4 11 13 4 35-12 37-7 1-13 3-20 1z"/><path class="d" d="M42 36c4-8 13-12 21-9-9 1-16 6-19 14z"/><path class="b" d="m43 55 6 6-19 18c2 5-2 10-7 8-1-3-3-5-6-6-2-5 3-9 8-7z"/>',
  pao: '<path class="a" d="M8 54c0-15 17-27 40-27s40 12 40 27c0 10-7 16-16 16H24c-9 0-16-6-16-16z"/><path d="M28 38c5 4 7 9 7 15M45 35c5 4 7 10 7 17M62 38c4 4 6 9 6 14" fill="none" class="lc" stroke-width="5"/>',
  camisa: '<path class="a" d="m34 14-24 13 8 21 10-4v38c0 2 1 3 3 3h34c2 0 3-1 3-3V44l10 4 8-21-24-13c-3 7-8 10-14 10s-11-3-14-10z"/><path d="M34 14c3 7 8 10 14 10s11-3 14-10" fill="none" class="lb" stroke-width="5"/>',
  caixa: '<path class="d" d="M10 32 48 16l38 16-38 16z"/><path class="a" d="M10 32v38l38 17V48z"/><path class="b" d="M86 32v38L48 87V48z"/><path class="c" d="m24 26 38 16v13l9-4V38L33 22z"/>',
  pata: '<path class="a" d="M48 46c14 0 25 13 25 24 0 9-8 13-15 10-7-3-13-3-20 0-7 3-15-1-15-10 0-11 11-24 25-24z"/><g class="b"><ellipse cx="19" cy="45" rx="8" ry="11"/><ellipse cx="37" cy="27" rx="8.500" ry="12"/><ellipse cx="59" cy="27" rx="8.500" ry="12"/><ellipse cx="77" cy="45" rx="8" ry="11"/></g>',
  estrela: '<path class="a" d="m48 9 12 25 28 4-20 19 5 28-25-13-25 13 5-28L8 38l28-4z"/>',
  sacola: '<path d="M33 34v-8c0-20 30-20 30 0v8" fill="none" class="lb" stroke-width="5.500"/><path class="a" d="M17 32h62l5 48c.500 4-2 7-6 7H18c-4 0-6.500-3-6-7z"/><path d="M34 46c2 17 26 17 28 0" fill="none" class="lb" stroke-width="5"/>',
  loja: '<path class="d" d="M16 42h64v43H16z"/><path class="a" d="M14 14h68l8 24c0 13-16 13-17 1-1 12-16 12-17 0-1 12-15 12-16 0-1 12-16 12-17 0-1 12-17 12-17-1z"/><path class="b" d="M53 56h18v29H53z"/><path class="c" d="M25 56h19v15H25z"/>',
  pix: '<path class="a" d="m48 6 42 42-42 42L6 48z"/><path d="m27 33 21 21 21-21M27 65l21-21 21 21" fill="none" class="lc" stroke-width="6.500"/>',
  registradora: '<path class="b" d="M10 56h76v25c0 3-2 5-5 5H15c-3 0-5-2-5-5z"/><path class="a" d="M20 34h56l10 22H10z"/><path class="d" d="M30 10h36v24H30z"/><path d="M37 18h22M37 25h13" fill="none" class="lb" stroke-width="3.500"/><path d="M38 70h20" fill="none" class="lc" stroke-width="5"/><g class="c"><circle cx="34" cy="45" r="3"/><circle cx="48" cy="45" r="3"/><circle cx="62" cy="45" r="3"/></g>',
  carneMal: '<path class="b" d="M10 46c0-19 17-31 37-30 24 1 40 14 39 31-1 18-14 32-31 33-13 1-15-9-25-12C18 65 10 60 10 46z"/><path class="a" d="M19 46c0-13 13-22 28-21 19 1 30 10 29 22-1 13-10 23-22 24-9 0-11-8-20-11-8-3-15-5-15-14z"/><path class="d" d="M29 45c1-8 9-12 18-11 12 1 19 6 18 13-1 8-6 13-12 13-6 0-7-5-13-7-6-1-11-3-11-8z"/>',
  carnePonto: '<path class="b" d="M10 46c0-19 17-31 37-30 24 1 40 14 39 31-1 18-14 32-31 33-13 1-15-9-25-12C18 65 10 60 10 46z"/><path class="a" d="M23 45c1-11 12-17 25-16 16 1 24 8 23 17-1 11-8 18-17 19-8 0-9-7-17-9-7-2-14-4-14-11z"/>',
  carneBem: '<path class="b" d="M10 46c0-19 17-31 37-30 24 1 40 14 39 31-1 18-14 32-31 33-13 1-15-9-25-12C18 65 10 60 10 46z"/><path d="M28 34l12 24M44 28l14 30M61 30l8 18" fill="none" class="la" stroke-width="4.500"/>',
  bacon: '<path class="a" d="M8 34c12-14 24 8 38-4s26-6 42 2v14c-14-8-28-10-42 2S20 38 8 50z"/><path class="d" d="M8 40c12-13 24 8 38-4s26-6 42 1v4c-14-8-28-9-42 2S20 34 8 45z"/><path class="b" d="M8 58c12-14 24 8 38-4s26-6 42 2v14c-14-8-28-10-42 2S20 62 8 74z"/><path class="a" d="M8 64c12-13 24 8 38-4s26-6 42 1v4c-14-8-28-9-42 2S20 58 8 69z"/>',
  ovo: '<path class="b" d="M14 50c-6-16 8-22 18-28s24-10 36 0c10 8 22 16 18 32-3 13-12 12-22 18-12 8-22 10-34 2-9-6-13-14-16-24z"/><path class="c" d="M20 49c-4-12 7-17 15-22s20-8 29 0c9 7 18 14 15 26-3 9-10 10-18 15-10 6-18 8-28 1-7-5-11-12-13-20z"/><circle class="a" cx="47" cy="47" r="14"/><path d="M40 43c1-3 4-5 7-5" fill="none" class="lc" stroke-width="3.500"/>',
  queijo: '<path class="d" d="M8 50 62 20c14 4 24 16 26 30z"/><path class="a" d="M8 50h80v24c0 3-2 5-5 5H13c-3 0-5-2-5-5z"/><g class="b"><circle cx="30" cy="66" r="6"/><circle cx="54" cy="62" r="4.500"/><circle cx="72" cy="70" r="5"/><ellipse cx="60" cy="37" rx="7" ry="4"/></g>',
  mesa: '<ellipse class="a" cx="48" cy="40" rx="40" ry="12"/><path class="b" d="M44 50h8v28h-8z"/><path class="b" d="M28 82c0-6 40-6 40 0z"/><ellipse class="c" cx="48" cy="37" rx="19" ry="5.500"/><path class="b" d="M34 34c0-18 28-18 28 0z"/><circle class="b" cx="48" cy="17" r="3.500"/>',
};
export const figura = (n) => html`<svg class="figura" viewBox="0 0 96 96" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${bruto(FIGURAS[n])}</svg>`;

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
const TRACOS = {
  bandeja: '<path d="M4 41h40M8 41l2.500 4h27L40 41"/><path d="M8 25c0-6.500 5-10.500 11-10.500S30 18.500 30 25z"/><path d="M7 29.500c2 0 2 2 4 2s2-2 4-2 2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2"/><path d="M8 35.500h22V37a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z"/><path d="M15 20h.010M20 18.500h.010M24 21h.010"/><path d="M33.500 19h9L41 41h-6zM32.500 19h11M38 19l1.500-10H43"/>',
  sacola: '<path d="M9 16h30l2.500 28h-35z"/><path d="M17 21v-8a7 7 0 0 1 14 0v8"/><path d="M17.500 30.500c1.500 6 11.500 6 13 0"/>',
  pix: '<rect x="13" y="4" width="22" height="40" rx="4"/><path d="M21 39.500h6"/><path d="M18.500 12.500h4v4h-4zM25.500 12.500h4v4h-4zM18.500 19.500h4v4h-4zM25.500 19.500h.010M29.500 19.500v4M25.500 23.500h.010M18.500 30l3 3 6-6"/>',
  registradora: '<path d="M7 31h34v9a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3zM7 31l4-13h26l4 13"/><path d="M17 18V6h14v12M21 10.500h6M20 37h8"/><path d="M17 24h.010M24 24h.010M31 24h.010"/>',
};
export const traco = (n) => html`<svg class="traco" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${bruto(TRACOS[n])}</svg>`;

// ── Nas opções de um produto, o que se põe a mais tem o seu desenho ──
const OPCOES = [
  ['carneMal', /mal passad|malpassad/], ['carnePonto', /ao ponto/], ['carneBem', /bem passad/], ['bacon', /bacon/], ['ovo', /\bovos?\b/], ['queijo', /queijo|cheddar|mussarela|mucarela|catupiry|requeijao/],
];
export const figuraDaOpcao = (nome) => OPCOES.find(([, r]) => r.test(simples(nome)))?.[0] ?? achar(nome, 'comida');
