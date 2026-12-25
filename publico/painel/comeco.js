// "Falta pouco para vender": o caminho da loja que acabou de nascer até a primeira venda. Some sozinho quando não falta mais nada.
import { $, api, html, pintar } from '/comum/util.js';
import { ICONES } from '/totem/icones.js';
import { abrir, icone, janela } from '/painel/pecas.js';

const P = '/api/painel/'; let ultimo = null, vendendo = null, faltava = false;
/** Põe o bloco embaixo do título da página de Pedidos. `#/pedidos?teste` abre também o passo a passo do pedido de teste. */
export async function comeco(c, loja) {
  ultimo = { c, loja }; const teste = location.hash.split('?')[1] === 'teste'; if (vendendo === loja.email && !teste) return;
  const f = await api('GET', P + 'comeco').catch(() => null); if (!f || ultimo?.c !== c) return;
  // A conexão caiu bem na hora do teste e o aviso ao vivo se perdeu: a contagem conta que chegou.
  if (faltava && f.pedidos) chegou();
  if (teste && location.hash.split('?')[1] === 'teste') { history.replaceState(null, '', '#/pedidos'); pedidoDeTeste(loja, f); }
  const velho = $('.comeco', c), pode = f.produtos > 0 && f.aparelhos > 0; if (pode && f.pedidos) { vendendo = loja.email; velho?.remove(); return; }
  const passos = [
    [f.produtos > 0, 'Cadastre seus produtos', f.produtos ? `${f.produtos} ${f.produtos === 1 ? 'produto' : 'produtos'} no totem.` : loja.soDoPdv ? 'Eles vêm do Modufy: confira a conexão.' : 'Com foto, nome e preço.', loja.soDoPdv ? ['#/conexao', 'Conferir'] : ['#/produtos?novo', 'Novo produto']],
    [f.identidade, 'Coloque sua cor e seu logo', 'O totem inteiro se veste com eles.', ['#/identidade', 'Escolher']],
    [f.aparelhos > 0, 'Ligue o totem', 'Serve tablet, computador ou qualquer tela de toque.', ['#/aparelhos', 'Vincular']],
    [f.pedidos, 'Faça um pedido de teste', pode ? 'Para ver chegar aqui, com som.' : 'Depois de cadastrar um produto e ligar o totem.', pode ? ['#/pedidos?teste', 'Ver como'] : null],
  ];
  const vez = passos.findIndex(([ok, , , ir]) => !ok && ir), feitos = passos.filter(([ok]) => ok).length;
  const m = html`<div class="comeco-topo"><h2>Falta pouco para vender</h2><p>${feitos} de 4 <span class="oculto">passos feitos</span></p></div>
    <ol>${passos.map(([ok, titulo, texto, ir], i) => html`<li class="${ok ? 'feito' : i === vez ? 'vez' : ''}"><span class="bola" aria-hidden="true">${ok ? icone(ICONES.certo) : i + 1}</span><span class="diz"><b>${titulo}</b><small>${texto}</small></span>${ok ? html`<span class="pronto">Feito</span>` : ir ? html`<a class="b ${i === vez ? 'p' : ''}" href="${ir[0]}">${ir[1]}</a>` : ''}</li>`)}</ol>
    <p class="se-quiser"><span>Se quiser:</span>${loja.pixAtivo ? '' : html`<a href="#/pix">Receber por Pix</a>`}${loja.conector.tipo === 'cupom' ? html`<a href="#/conexao">Já uso um sistema de caixa</a>` : ''}</p>`;
  const el = velho ?? document.createElement('section'); el.className = 'bloco comeco'; if (el.dataset.feito === String(m)) return; el.dataset.feito = String(m); pintar(el, m); if (!velho) $('.topo', c).after(el);
}
/** Chegou pedido, produto ou aparelho: os passos se marcam sozinhos, e o teste que estava esperando comemora. */
export function releComeco(pedidoNovo) {
  if (pedidoNovo) chegou();
  if (ultimo?.c.isConnected) void comeco(ultimo.c, ultimo.loja);
}
function chegou() {
  faltava = false; if (janela.open && $('[data-teste]', janela)) abrir(html`<h2>Chegou!</h2><p class="nota">É assim que cada pedido aparece, com som. Agora toque em <b>Mais</b> e em <b>Cancelar o pedido</b>, para o teste não entrar nas suas contas.</p><p class="fila"><button type="button" class="b p" data-fechar>Ver o pedido</button></p>`, 'pergunta');
}
function pedidoDeTeste(loja, { produtos, aparelhos, pedidos }) {
  faltava = !pedidos;
  const falta = !produtos ? ['Antes, cadastre um produto', 'O totem precisa de pelo menos um para vender.', loja.soDoPdv ? '#/conexao' : '#/produtos?novo', loja.soDoPdv ? 'Conferir a conexão' : 'Novo produto'] : !aparelhos ? ['Antes, ligue o totem', 'O pedido de teste é feito nele, como um cliente faria.', '#/aparelhos', 'Vincular um aparelho'] : null;
  if (falta) return void abrir(html`<h2>${falta[0]}</h2><p class="nota">${falta[1]}</p><p class="fila"><a class="b p" href="${falta[2]}">${falta[3]}</a><button type="button" class="b" data-fechar>Voltar</button></p>`, 'pergunta');
  abrir(html`<h2>Faça um pedido de teste</h2><ol class="passos" data-teste><li>No totem, toque na tela e escolha um produto.</li><li>${loja.caixa ? 'Siga até o fim e escolha pagar no caixa.' : 'Siga até o fim e pague. O Pix é de verdade: escolha um produto barato.'}</li><li>O pedido aparece aqui, com som.</li></ol><p class="esperando" role="status">Esperando o pedido…</p><p class="fila"><button type="button" class="b" data-fechar>Fechar</button></p>`, 'pergunta');
}
