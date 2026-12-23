import { bruto, html, reais } from './util.js';

// Code 128: larguras das barras e espaços de cada símbolo (0 a 106).
const L = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ');

/** Símbolos do Code 128: pares de dígitos no conjunto C (metade da largura), o resto no B. */
export function simbolos(t) {
  if (!/^[\x20-\x7e]{1,40}$/.test(t)) return null;
  const digitos = (i) => /^\d*/.exec(t.slice(i))[0].length;
  const s = []; let i = 0; let conj = digitos(0) >= 4 || (digitos(0) === t.length && t.length % 2 === 0) ? 'C' : 'B';
  s.push(conj === 'C' ? 105 : 104);
  while (i < t.length) {
    if (conj === 'C') {
      if (digitos(i) >= 2) { s.push(Number(t.slice(i, i + 2))); i += 2; } else { conj = 'B'; s.push(100); }
    } else if (digitos(i) >= 4 && digitos(i) % 2 === 0) { conj = 'C'; s.push(99); } else s.push(t.charCodeAt(i++) - 32);
  }
  s.push(s.reduce((a, v, n) => a + v * Math.max(n, 1), 0) % 103, 106);
  return s;
}
export function barras(t, altura = 48) {
  const s = simbolos(t);
  if (!s) return null;
  let x = 10; let d = '';
  for (const v of s) [...L[v]].forEach((w, i) => { if (i % 2 === 0) d += `M${x} 0h${w}v${altura}h-${w}z`; x += Number(w); });
  return bruto(`<svg class="barras" viewBox="0 0 ${x + 10} ${altura}" preserveAspectRatio="none" role="img" aria-label="Código de barras ${t.replace(/[&<>"]/g, '')}" shape-rendering="crispEdges"><path d="${d}"/></svg>`);
}

/** O que o caixa vai ler: o produto e cada adicional que tem código próprio. */
export function linhasDeCodigo(p) {
  return p.itens.flatMap((i) => [{ nome: i.nome, codigo: i.codigo, quantidade: i.quantidade }, ...i.opcoes.filter((o) => o.codigo || o.preco > 0).map((o) => ({ nome: `+ ${o.nome}`, codigo: o.codigo, quantidade: i.quantidade }))]);
}
export function codigos(p, repetir) {
  return linhasDeCodigo(p).map((l) => {
    const b = l.codigo && barras(l.codigo);
    if (!b) return html`<li class="sem-codigo"><strong>${l.quantidade}×</strong> ${l.nome} <em>${l.codigo ? `código ${l.codigo}: digite` : 'sem código: digite no caixa'}</em></li>`;
    return html`<li><strong>${l.quantidade}×</strong> ${l.nome}${Array.from({ length: repetir ? Math.min(l.quantidade, 30) : 1 }, () => b)}<span class="numero">${l.codigo}</span></li>`;
  });
}

/** O PDV vai somar pelo preço dele: quem está no caixa precisa saber quanto tirar para bater com o que o cliente viu. */
export const aDescontar = (p) => (p.desconto ?? 0) + p.itens.reduce((s, i) => s + (i.economia ?? 0), 0);
/** `p`: pedido como a API devolve (totem ou painel). */
export function cupom(p, loja) {
  const tirar = aDescontar(p);
  return html`<article class="cupom">
    <header><h2>${loja.nome}</h2><p>${new Date(p.criadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}${p.consumo ? ` · ${p.consumo === 'aqui' ? 'COMER AQUI' : 'PARA LEVAR'}` : ''}</p></header>
    <p class="rotulo">SENHA</p><p class="senha">${p.senha}</p>${p.nome ? html`<p class="cliente">${p.nome}</p>` : ''}
    <p class="situacao">${!p.total ? 'NADA A PAGAR' : !p.pago ? 'PAGAR NO CAIXA' : p.pagamento === 'pix' ? 'PAGO COM PIX' : 'PAGO NO CAIXA'}</p>
    <ul>${p.itens.map((i) => html`<li><span>${i.quantidade}× ${i.nome}</span><span>${reais(i.total)}</span>${i.opcoes.map((o) => html`<small>${o.nome}</small>`)}${i.obs ? html`<small><b>Obs.: ${i.obs}</b></small>` : ''}</li>`)}</ul>
    ${p.desconto ? html`<p class="desconto"><span>Cupom ${p.cupom}</span><span>− ${reais(p.desconto)}</span></p>` : ''}
    <p class="total"><span>TOTAL</span><span>${reais(p.total)}</span></p>
    ${loja.codigosNoCupom ? html`<h3>Para o caixa</h3>${tirar ? html`<p class="situacao">DAR DESCONTO DE ${reais(tirar)}</p>` : ''}<ol>${codigos(p, loja.repetirCodigo)}</ol>` : ''}
    ${loja.rodape ? html`<footer>${loja.rodape}</footer>` : ''}<p class="aviso">Não é documento fiscal</p></article>`;
}
export function imprimir(p, loja) {
  let el = document.getElementById('impressao');
  if (!el) { el = document.createElement('div'); el.id = 'impressao'; document.body.append(el); }
  el.innerHTML = cupom(p, loja).toString();
  window.print();
}
