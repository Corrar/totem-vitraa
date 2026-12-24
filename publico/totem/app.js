import { $, api, aplicarCor, bruto, ErroApi, html, pintar, preco, realce, reais } from '/comum/util.js';
import { imprimir } from '/comum/cupom.js';
import { calar, dizer, quandoTiverVoz, soletrar, temVoz } from '/comum/voz.js';
import { contar, mandar, naoAchou } from '/totem/contagem.js';
import { dentro, procurar, sugerir } from '/totem/esperteza.js';
import { erroDito, falar, idioma, IDIOMAS, t } from '/totem/idiomas.js';
import { digitar, tecladoLetras, tecladoNumeros } from '/totem/teclado.js';
import { esquecer, estadoGuardado, fila, guardarEstado, porNaFila, proximoNumero, temGuarda, tirarDaFila, usarNumero, uuid } from '/totem/guarda.js';

const palco = $('#palco'), topo = $('#topo'), folha = $('#folha'), ocioso = $('#ocioso'), recado = $('#recado');
let est = null, conectado = true, tela = 'carregando', versao = null, estadoNovo = null;
const zerado = () => ({ itens: [], consumo: null, nome: '', documento: '', busca: '', categoria: null, limite: 90, pagamento: null, id: null, pedido: null, obs: '', cupomTexto: '', cupom: null, sugeridos: null });
let v = zerado();
let escolha = null; // produto aberto: { produto, opcoes:Set, quantidade, indice }

const produto = (id) => est.produtos.find((p) => p.id === id);
const precoItem = (i) => { const p = produto(i.produtoId); return p.preco + p.adicionais.flatMap((g) => g.opcoes).filter((o) => i.opcoes.includes(o.id)).reduce((s, o) => s + o.preco, 0); };
const aPagar = () => total() - (v.cupom?.desconto ?? 0);
const total = () => v.itens.reduce((s, i) => s + precoItem(i) * i.quantidade, 0);
const deLinha = (n) => v.itens.find((i) => i.n === Number(n)); let serie = 0;
const quantos = () => v.itens.reduce((s, i) => s + i.quantidade, 0);
const nomesOpcoes = (i) => produto(i.produtoId).adicionais.flatMap((g) => g.opcoes).filter((o) => i.opcoes.includes(o.id)).map((o) => o.nome);
const temPix = () => est.loja.pix && conectado;
const temCaixa = () => est.loja.caixa || !conectado;

// ── Recados e telas ──
let tRecado;
const calarRecado = () => { clearTimeout(tRecado); recado.hidden = true; try { recado.hidePopover?.(); } catch { /* já estava fechado */ } };
/** A folha aberta cobre a tela toda: o recado entra depois dela na camada de cima, senão ninguém o vê. */
const subirRecado = () => { try { recado.hidePopover?.(); recado.showPopover?.(); } catch { /* navegador sem popover: fica o position fixed */ } };
function avisar(m, ms = 5000) {
  recado.textContent = m; recado.hidden = false; subirRecado(); clearTimeout(tRecado); tRecado = setTimeout(calarRecado, ms);
  ditar();
}
/** Com a folha aberta, o leitor de tela só lê o que está dentro dela. Um instante depois, porque a mudança
 *  que gerou o recado ainda redesenha a folha, e ele só anuncia o que muda num lugar que já existia. */
let tDito;
function ditar() { clearTimeout(tDito); tDito = setTimeout(() => { const d = folha.open && !recado.hidden && $('[data-dito]', folha); if (d) d.textContent = recado.textContent; }, 100); }
const dito = () => html`<p class="so-leitor" role="status" data-dito></p>`;
function abrirFolha(tipo, conteudo) { folha.dataset.tipo = tipo; pintar(folha, conteudo); if (!folha.open) folha.showModal(); if (!recado.hidden) subirRecado(); }
function ir(nova) {
  if (tela === 'busca' && nova !== 'busca' && v.busca.trim().length >= 3 && !procurar(est.produtos, est.categorias, v.busca).length) naoAchou(v.busca);
  if (nova === 'pagamento') v.precoMudou = false;
  tela = nova; document.body.dataset.tela = nova;
  if (folha.open) folha.close();
  desenhar(); palco.scrollTop = 0;
  const h = $('h1', palco); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  if (ouvindo && est) lerTela();
  mexeu();
}
function desenhar() {
  pintar(topo, ['carregando', 'vincular', 'inicio'].includes(tela) ? '' : barraTopo());
  pintar(palco, TELAS[tela]());
  if (tela === 'cardapio') centrarCategoria();
}
/** Atualizou por conta própria: quem está escolhendo não pode voltar para o topo da lista. */
function refazer() { const y = $('#vitrine')?.scrollTop ?? 0, l = $('.tira ul')?.scrollTop ?? 0; desenhar(); if ($('#vitrine')) $('#vitrine').scrollTop = y; const u = $('.tira ul'); if (u) u.scrollTop = l; }
const marca = () => (est.loja.logo ? html`<img class="logo" src="${est.loja.logo}" alt="${est.loja.nome}">` : html`<strong class="marca" data-letra="${est.loja.nome.trim().slice(0, 1).toUpperCase()}"><span>${est.loja.nome}</span></strong>`);
const ajudas = () => html`<div class="ajudas"><button type="button" data-acao="contraste" aria-pressed="${document.body.classList.contains('contraste')}">${icone('contraste')}<span>${t('Contraste')}</span></button><button type="button" data-acao="alcance" aria-pressed="${document.body.classList.contains('alcance')}">${icone('alcance')}<span>${t('Tela baixa')}</span></button>${temVoz() ? html`<button type="button" data-acao="ouvir" aria-pressed="${ouvindo}">${icone('ouvir')}<span>${t('Ouvir')}</span></button>` : ''}</div>`;
const linguas = () => html`<div class="linguas">${IDIOMAS.map(([id, nome, lingua]) => html`<button type="button" data-acao="idioma" data-v="${id}" lang="${lingua}" aria-pressed="${id === idioma}">${nome}</button>`)}</div>`;
// ── Ler em voz alta ──
let ouvindo = false; const lingua = () => IDIOMAS.find((i) => i[0] === idioma)[2];
/** Senha se lê letra por letra; o resto, como está escrito. */
const falado = (e) => { const c = e.cloneNode(true); for (const x of c.querySelectorAll('[aria-label]')) x.textContent = ` ${x.getAttribute('aria-label')} `; for (const x of c.querySelectorAll('.senha')) x.textContent = soletrar(x.textContent); for (const x of c.querySelectorAll('[aria-hidden=true], svg')) x.remove(); return c.textContent.replace(/\s+/g, ' ').trim(); };
const lerTela = () => { const partes = [...palco.querySelectorAll('h1, .valor, .senha, .rotulo, .texto, .grande')].map((e) => (e.matches('.senha') ? soletrar(e.textContent) : falado(e))); dizer(partes.join('. '), lingua()); };
const barraTopo = () => html`<header class="barra">${marca()}${conectado ? '' : html`<span class="sem-rede">${t('Sem internet')}</span>`}${ajudas()}${['fim', 'pix', 'enviando', 'duvida'].includes(tela) ? '' : html`<button type="button" class="recomecar" data-acao="recomecar">${t('Cancelar')}</button>`}</header>`;
const DESENHOS = {
  seta: '<path d="M4 12h16M13 5l7 7-7 7"/>',
  contraste: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>', alcance: '<circle cx="11" cy="4" r="1.8" fill="currentColor"/><path d="M11 8v6h5l3 6M11 10h5M8.500 11.500a5 5 0 1 0 6.500 6.500"/>',
  ouvir: '<path d="M4 9.500v5h4l5 4v-13l-5 4zM16.500 9a4.500 4.500 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/>',
  aqui: '<path d="M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 21V3c-3 1-4 5-4 9h4"/>', levar: '<path d="M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2"/>', busca: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5.500 5.500"/>',
  pix: '<path d="m12 2.800 9.200 9.200-9.200 9.200L2.800 12zM7 7.800l5 5 5-5M7 16.200l5-5 5 5"/>', caixa: '<path d="M3 11h18v9H3zM6 11V4h9v7M9 7h3M7 15h.01M11 15h.01M15 15h2"/>',
};
const icone = (n) => html`<svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${bruto(DESENHOS[n])}</svg>`;

const TELAS = {
  carregando: () => html`<section class="centro"><h1>${realce(t('Só um instante…'))}</h1></section>`,
  vincular: () => html`<section class="vincular noite"><h1>Vincule este <em>aparelho</em></h1>${v.vinculo ? html`<div class="vinculo"><p>No painel da loja, abra <b>Aparelhos</b> e digite:</p><p class="codigo" aria-label="${[...v.vinculo.codigo].join(' ')}">${v.vinculo.codigo.slice(0, 3)}<span></span>${v.vinculo.codigo.slice(3)}</p><p>Ou aponte a câmera do celular:</p><div class="qr">${bruto(v.vinculo.qr)}</div></div>` : html`<p>${v.erro ?? 'Gerando o código…'}</p>`}${fila().length ? html`<p class="alerta">Este aparelho ainda guarda ${fila().length} pedido(s) feitos sem internet.</p>` : ''}</section>`,
  inicio: () => {
    // Na chamada entram primeiro as ofertas da hora, depois os destaques e os mais pedidos.
    const peso = (p) => (p.promocao ? 0 : p.destaque ? 1 : est.populares?.includes(p.id) ? 2 : 3);
    const etiquetas = est.produtos.filter((p) => p.disponivel && p.preco > 0).sort((a, b) => peso(a) - peso(b)).slice(0, 5);
    return html`<section class="inicio noite"><button type="button" class="tocar" data-acao="comecar" aria-label="${est.loja.chamada}. ${t('Toque para começar')}">
      <span class="inicio-marca">${marca()}</span><span class="inicio-texto"><span class="pilula">${t('Autoatendimento')}</span><span class="chamada" role="heading" aria-level="1">${realce(est.loja.chamada)}</span></span>
      ${etiquetas.length ? html`<span class="cardapio-dia" aria-hidden="true"><small>${t('Destaques')}</small>${etiquetas.map((p) => html`<span class="etiqueta"><em>${p.nome}</em>${p.precoCheio ? html`<s>${reais(p.precoCheio)}</s>` : ''}${preco(p.preco)}</span>`)}</span>` : ''}
      <span class="toque">${est.loja.aberto ? est.loja.modo === 'varejo' ? t('Toque aqui ou passe o produto no leitor') : t('Toque para começar') : t('Fechado agora')}${est.loja.aberto ? icone('seta') : ''}</span></button><div class="extras">${linguas()}${ajudas()}</div></section>`;
  },
  consumo: () => html`<section class="centro"><h1>${realce(t('É para comer aqui ou levar?'))}</h1><div class="duas"><button type="button" class="grande" data-acao="consumo" data-v="aqui">${icone('aqui')}<b>${t('Comer aqui')}</b></button><button type="button" class="grande" data-acao="consumo" data-v="levar">${icone('levar')}<b>${t('Para levar')}</b></button></div></section>`,
  cardapio: () => html`<section class="cardapio"><nav class="categorias" aria-label="${t('Categorias')}"><button type="button" data-acao="buscar">${icone('busca')}${t('Buscar')}</button>${categorias().map((c) => html`<button type="button" data-acao="categoria" data-v="${c.id}" aria-current="${c.id === v.categoria}">${c.nome}</button>`)}</nav>
    <div class="vitrine" id="vitrine">${vitrine()}</div><aside class="lado" id="lado" aria-label="${t('Sua sacola')}">${sacola()}</aside><div class="rodape" id="rodape">${rodape()}</div></section>`,
  busca: () => html`<section class="digita"><h1>${realce(t('O que você procura?'))}</h1><p class="campo" id="campo">${v.busca || html`<span>${t('Digite o nome')}</span>`}</p><div class="vitrine achados" id="achados">${achados()}</div>${tecladoLetras()}<div class="acoes"><button type="button" class="segundo" data-acao="cardapio">${t('Voltar ao cardápio')}</button></div></section>`,
  sugestoes: () => html`<section class="centro sugestoes"><h1>${realce(t('Que tal levar também?'))}</h1><ul class="grade">${v.sugeridos.map(produto).filter(Boolean).map((p) => cartao(p))}</ul><div class="acoes"><button type="button" class="segundo" data-acao="cardapio">${t('Voltar')}</button><button type="button" class="principal" data-acao="sugestoes-ok">${v.itens.some((i) => v.sugeridos.includes(i.produtoId)) ? t('Continuar') : t('Não, obrigado')}</button></div></section>`,
  obs: () => html`<section class="digita"><h1>${realce(t('Alguma observação?'))}</h1><p class="campo menor" id="campo">${v.obs || html`<span>${t('Ex.: sem cebola')}</span>`}</p>${tecladoLetras()}<div class="acoes"><button type="button" class="segundo" data-acao="cardapio">${t('Voltar')}</button><button type="button" class="principal" data-acao="obs-ok">${t('Guardar')}</button></div></section>`,
  cupom: () => html`<section class="digita"><h1>${realce(t('Digite o código do cupom'))}</h1><p class="campo" id="campo">${v.cupomTexto || html`<span>${t('Código')}</span>`}</p>${tecladoLetras()}<div class="acoes"><button type="button" class="segundo" data-acao="pagamento">${t('Voltar')}</button><button type="button" class="principal" data-acao="cupom-ok">${t('Usar cupom')}</button></div></section>`,
  nome: () => html`<section class="digita"><h1>${realce(t('Como podemos chamar você?'))}</h1><p class="campo" id="campo">${v.nome || html`<span>${t('Seu primeiro nome')}</span>`}</p>${tecladoLetras()}<div class="acoes"><button type="button" class="segundo" data-acao="cardapio">${t('Voltar')}</button><button type="button" class="principal" data-acao="nome-ok">${v.nome || est.loja.nomeCliente === 'obrigatorio' ? t('Continuar') : t('Pular')}</button></div></section>`,
  documento: () => html`<section class="digita"><h1>${realce(t('Digite seu CPF para pagar com Pix'))}</h1><p class="campo numero" id="campo">${v.documento ? cpf(v.documento) : html`<span>000.000.000-00</span>`}</p>${tecladoNumeros()}<div class="acoes"><button type="button" class="segundo" data-acao="pagamento">${t('Voltar')}</button><button type="button" class="principal" data-acao="documento-ok">${t('Continuar')}</button></div></section>`,
  pagamento: () => html`<section class="centro"><h1>${realce(aPagar() > 0 ? t('Como você quer pagar?') : t('Você não paga nada'))}</h1><p class="valor">${preco(aPagar())}</p>${v.cupom ? html`<p class="texto">${t('Cupom {x}: menos {v}', { x: v.cupom.codigo, v: reais(v.cupom.desconto) })}</p>` : ''}${est.loja.espera ? html`<p class="texto">${t('Fica pronto em cerca de {n} min', { n: est.loja.espera })}</p>` : ''}<div class="duas">${temPix() && aPagar() > 0 ? html`<button type="button" class="grande" data-acao="pagar" data-v="pix">${icone('pix')}<b>Pix</b><small>${t('Pague pelo celular, agora')}</small></button>` : ''}${aPagar() <= 0 ? html`<button type="button" class="principal" data-acao="pagar" data-v="caixa">${t('Concluir pedido')}</button>` : temCaixa() ? html`<button type="button" class="grande" data-acao="pagar" data-v="caixa">${icone('caixa')}<b>${t('No caixa')}</b><small>${t('Leve a senha até o caixa')}</small></button>` : ''}</div><div class="acoes">${v.cupom ? html`<button type="button" class="segundo" data-acao="tirar-cupom">${t('Tirar cupom')}</button>` : est.loja.cupons && conectado ? html`<button type="button" class="segundo" data-acao="cupom">${t('Tenho um cupom')}</button>` : ''}<button type="button" class="segundo" data-acao="cardapio">${t('Voltar ao pedido')}</button></div></section>`,
  enviando: () => html`<section class="centro"><h1>${realce(v.pagamento === 'pix' ? t('Gerando o Pix…') : t('Enviando seu pedido…'))}</h1><div class="espera" aria-hidden="true"></div></section>`,
  pix: () => html`<section class="pix"><h1>${realce(t('Aponte a câmera do app do seu banco'))}</h1><div class="qr">${bruto(v.pedido.pix.qr)}</div><div class="pix-lado"><p class="valor">${preco(v.pedido.total)}</p><p id="pix-tempo" class="tempo"></p><p id="pix-rede" class="alerta" hidden>${t('Sem conexão agora. Se você já pagou, espere: a confirmação aparece aqui.')}</p><button type="button" class="segundo" data-acao="desistir">${t('Cancelar o Pix')}</button></div></section>`,
  duvida: () => html`<section class="centro"><h1>${realce(t('Não consegui confirmar seu Pix'))}</h1><p class="texto">${t('Se você pagou, vá ao caixa e mostre esta senha com o comprovante.')}</p><p class="senha">${v.pedido.senha}</p><div class="acoes"><button type="button" class="principal" data-acao="recomecar">${t('Terminar')}</button></div></section>`,
  fim: () => html`<section class="fim noite"><h1>${realce(v.pedido.pago ? v.pedido.total ? t('Pago! Seu pedido já foi.') : t('Pronto! Seu pedido já foi.') : t('Agora é só pagar no caixa'))}</h1><p class="rotulo">${t('Sua senha')}${v.pedido.nome ? html`, ${v.pedido.nome}` : ''}</p><p class="senha">${v.pedido.senha}</p>${v.pedido.pago ? '' : html`<p class="valor">${preco(v.pedido.total)}</p>`}<p class="texto">${est.aparelho.imprime ? t('Pegue o cupom impresso.') : t('Guarde este número ou tire uma foto.')}${est.loja.espera && conectado ? html`<br><b>${t('Fica pronto em cerca de {n} min', { n: est.loja.espera })}</b>` : ''}</p><button type="button" class="principal" data-acao="recomecar">${t('Terminar')}</button></section>`,
};

// ── Cardápio ──
const destaques = () => [...new Set([...est.produtos.filter((p) => p.destaque || p.promocao).map((p) => p.id), ...(est.populares ?? [])])].map(produto).filter((p) => p?.disponivel).slice(0, 12);
function categorias() {
  const cs = est.categorias.filter((c) => est.produtos.some((p) => p.categoria === c.id));
  const soltos = est.produtos.some((p) => !cs.some((c) => c.id === p.categoria));
  const todas = soltos ? [...cs, { id: 'outros', nome: cs.length ? t('Outros') : t('Produtos') }] : cs;
  // Só vale a pena com catálogo grande o bastante para alguém se perder nele.
  return destaques().length >= 3 && est.produtos.length >= 8 ? [{ id: 'destaques', nome: t('Destaques') }, ...todas] : todas;
}
/** Sem foto, o nome vira o cartaz. A letra encolhe pela maior palavra, para nenhuma quebrar no meio. */
const semFoto = (nome) => { const ps = nome.split(/\s+/); const m = Math.max(...ps.map((x) => x.length)); return html`<span class="sem-foto ${m > 13 ? 'enorme' : m > 9 ? 'longa' : m > 7 ? 'media' : ''}" aria-hidden="true">${ps.map((x) => html`<span>${x}</span> `)}</span>`; };
const cartao = (p) => {
  const n = v.itens.filter((i) => i.produtoId === p.id).reduce((s, i) => s + i.quantidade, 0);
  return html`<li><button type="button" class="cartao" data-acao="produto" data-v="${p.id}" ${bruto(p.disponivel ? '' : 'disabled')}>${p.imagem ? html`<img src="${p.imagem}" alt="" loading="lazy" decoding="async">` : semFoto(p.nome)}<span class="cartao-nome">${p.nome}</span>${p.descricao ? html`<span class="cartao-desc">${p.descricao}</span>` : ''}${p.etiquetas?.length ? html`<span class="selos">${p.etiquetas.map((e) => html`<i>${t(e)}</i>`)}</span>` : ''}${!p.disponivel ? html`<span class="acabou">${t('Acabou')}</span>` : p.precoCheio ? html`<span class="de-por" role="img" aria-label="${t('De {de} por {por}', { de: reais(p.precoCheio), por: reais(p.preco) })}"><s aria-hidden="true">${reais(p.precoCheio)}</s><span aria-hidden="true">${preco(p.preco)}</span></span>` : preco(p.preco)}${p.disponivel && p.estoque <= 5 ? html`<span class="restam">${p.estoque === 1 ? t('Resta 1') : t('Restam {n}', { n: p.estoque })}</span>` : ''}${n ? html`<span class="tem" aria-label="${t('{n} na sacola', { n })}">${n}</span>` : ''}</button></li>`;
};
function vitrine() {
  const cs = categorias(); const c = cs.find((x) => x.id === v.categoria) ?? cs[0];
  if (!c) return html`<p class="vazio">${t('Ainda não há produtos aqui.')}</p>`;
  const ps = c.id === 'destaques' ? destaques() : est.produtos.filter((p) => (c.id === 'outros' ? !cs.some((x) => x.id === p.categoria) : p.categoria === c.id));
  return html`<h1>${c.nome}</h1><ul class="grade">${ps.slice(0, v.limite).map(cartao)}</ul>${ps.length > v.limite ? html`<button type="button" class="segundo mais" data-acao="mais">${t('Mostrar mais')}</button>` : ''}`;
}
function achados() {
  if (v.busca.trim().length < 2) return '';
  const ps = procurar(est.produtos, est.categorias, v.busca);
  return ps.length ? html`<ul class="grade">${ps.map(cartao)}</ul>` : html`<p class="vazio">${t('Não achei “{x}”.', { x: v.busca.trim() })}</p>`;
}
const linha = (i) => { const n = i.n, p = produto(i.produtoId); return html`<li><div class="linha-nome"><b>${p.nome}</b>${nomesOpcoes(i).map((o) => html`<small>${o}</small>`)}${i.obs ? html`<small class="obs">“${i.obs}”</small>` : ''}</div><span class="linha-preco">${reais(precoItem(i) * i.quantidade)}</span><div class="passo">${est.loja.observacoes && est.loja.modo === 'comida' ? html`<button type="button" class="anotar" data-acao="obs" data-v="${n}">${t('Observação')}</button>` : ''}<button type="button" data-acao="menos" data-v="${n}" aria-label="${i.quantidade === 1 ? t('Tirar') : t('Menos um')}: ${p.nome}">${i.quantidade === 1 ? '×' : '−'}</button><span aria-label="${t('Quantidade')}">${i.quantidade}</span><button type="button" data-acao="mais-um" data-v="${n}" aria-label="${t('Mais um')}: ${p.nome}">+</button></div></li>`; };
const sacola = () => html`<div class="tira"><h2>${t('Seu pedido')}</h2>${v.itens.length ? html`<ul>${v.itens.map(linha)}</ul><p class="soma"><span>${t('Total')}</span>${preco(total())}</p>` : html`<p class="vazio">${t('Toque nos produtos para colocar aqui.')}</p>`}</div><button type="button" class="principal" data-acao="fechar-pedido" ${bruto(v.itens.length ? '' : 'disabled')}>${t('Pagar')}</button>`;
const rodape = () => (v.itens.length ? html`<button type="button" class="principal ver" data-acao="ver-sacola"><span>${quantos()} ${quantos() === 1 ? t('item') : t('itens')}</span><b>${t('Ver pedido')}</b>${preco(total())}</button>` : '');
function mudouSacola() {
  // O desconto foi calculado sobre outra sacola.
  v.cupom = null;
  if (tela === 'cardapio') {
    const y = $('#vitrine').scrollTop, l = $('.tira ul')?.scrollTop ?? 0;
    pintar($('#vitrine'), vitrine()).scrollTop = y; pintar($('#lado'), sacola()); pintar($('#rodape'), rodape());
    const u = $('.tira ul'); if (u) u.scrollTop = l;
  } else if (tela === 'busca') pintar($('#achados'), achados()); else if (tela === 'sugestoes') desenhar();
  if (folha.open && folha.dataset.tipo === 'sacola') { if (v.itens.length) pintarFolhaSacola(); else folha.close(); }
}
/** Tocar em + no fim de uma sacola comprida não pode jogar a lista de volta para o começo. */
function pintarFolhaSacola() { const y = folha.scrollTop, l = $('.tira ul', folha)?.scrollTop ?? 0; pintar(folha, folhaSacola()); folha.scrollTop = y; const u = $('.tira ul', folha); if (u) u.scrollTop = l; if (!recado.hidden) ditar(); }
const folhaSacola = () => html`${dito()}${sacola()}<button type="button" class="segundo" data-acao="fechar-folha">${t('Pedir mais')}</button>`;
const centrarCategoria = () => $('.categorias [aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });

const naSacola = (id) => v.itens.filter((i) => i.produtoId === id).reduce((s, i) => s + i.quantidade, 0);
/** Avisa na hora, e não só na de pagar, quando pedem mais do que resta. */
function cabe(id, mais) { const p = produto(id); if (p.estoque === undefined || naSacola(id) + mais <= p.estoque) return true; avisar(t('Só restam {n} de {x}.', { n: p.estoque, x: p.nome })); return false; }
function por(produtoId, opcoes, quantidade) {
  if (!cabe(produtoId, quantidade)) return false;
  if (!v.itens.length) contar('colocou');
  const chave = (i) => i.produtoId + '|' + [...i.opcoes].sort().join() + '|' + (i.obs ?? '');
  const novo = { n: ++serie, produtoId, opcoes, quantidade };
  const igual = v.itens.find((i) => chave(i) === chave(novo));
  if (igual) igual.quantidade = Math.min(99, igual.quantidade + quantidade); else if (v.itens.length >= 60) { avisar(t('A sacola está cheia. Finalize este pedido e faça outro.')); return false; } else v.itens.push(novo);
  if (v.sugeridos?.includes(produtoId) && !v.aceitou) { v.aceitou = true; contar('sugestao_aceita'); }
  mudouSacola(); return true;
}
function abrirProduto(p) {
  if (!p?.disponivel) return;
  if (!p.adicionais.length) { if (por(p.id, [], 1)) avisar(t('{x} na sacola', { x: p.nome }), 1800); return; }
  escolha = { p, opcoes: new Set(), quantidade: 1 };
  abrirFolha('produto', folhaProduto()); folha.scrollTop = 0;
}
const doGrupo = (g) => g.opcoes.filter((o) => escolha.opcoes.has(o.id)).length;
function folhaProduto() {
  const { p, opcoes, quantidade } = escolha; const falta = p.adicionais.find((g) => doGrupo(g) < g.min);
  return html`${dito()}<div class="escolha"><h2 tabindex="-1" autofocus>${p.nome}</h2>${p.descricao ? html`<p class="texto">${p.descricao}</p>` : ''}${p.adicionais.map((g) => html`<fieldset data-grupo="${g.id}"><legend>${g.nome} <small>${g.min ? (g.min === g.max ? t('escolha {n}', { n: g.min }) : t('de {a} a {b}', { a: g.min, b: g.max })) : t('até {n}', { n: g.max })}</small></legend><div class="opcoes">${g.opcoes.map((o) => html`<button type="button" data-acao="opcao" data-v="${o.id}" data-g="${g.id}" aria-pressed="${opcoes.has(o.id)}">${o.nome}${o.preco ? html`<small>+ ${reais(o.preco)}</small>` : ''}</button>`)}</div></fieldset>`)}</div>
    <div class="acoes fixas"><button type="button" class="segundo" data-acao="fechar-folha">${t('Voltar')}</button><div class="passo"><button type="button" data-acao="qtd" data-v="-1" aria-label="${t('Menos um')}">−</button><span aria-live="polite">${quantidade}</span><button type="button" data-acao="qtd" data-v="1" aria-label="${t('Mais um')}">+</button></div><button type="button" class="principal" data-acao="colocar">${falta ? t('Escolha: {x}', { x: falta.nome }) : html`${t('Colocar')} ${preco(precoItem({ produtoId: p.id, opcoes: [...opcoes] }) * quantidade)}`}</button></div>`;
}
function redesenharProduto(foco) { const y = $('.escolha').scrollTop; pintar(folha, folhaProduto()); $('.escolha').scrollTop = y; foco && $(foco, folha)?.focus({ preventScroll: true }); }

// ── Pagar ──
const cpf = (d) => (d.length > 11 ? d : d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2'));
function seguir() {
  if (est.loja.sugerir && !v.sugeridos) { v.sugeridos = sugerir(est, v.itens, total()); if (v.sugeridos.length) { contar('sugestao_vista'); return ir('sugestoes'); } }
  if (est.loja.nomeCliente !== 'nao' && !v.nomeVisto) return ir('nome'); // Mudou o preço desde a última vez que a pessoa viu: ela confere na tela de pagar, sem ir direto.
  if (!(temPix() && total() > 0) && temCaixa() && !(est.loja.cupons && conectado) && !v.precoMudou) return pagar('caixa'); ir('pagamento'); }
const corpoPedido = () => ({
  itens: v.itens.map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade, opcoes: i.opcoes, ...(i.obs ? { obs: i.obs } : {}), visto: `${i.quantidade}x ${produto(i.produtoId).nome}${nomesOpcoes(i).length ? ` (${nomesOpcoes(i).join(', ')})` : ''}`.slice(0, 400) })),
  consumo: v.consumo, nome: v.nome.trim() || null, documento: v.pagamento === 'pix' ? v.documento || null : null, pagamento: v.pagamento, totalVisto: aPagar(), ...(v.cupom ? { cupom: v.cupom.codigo } : {}), numero: proximoNumero(est),
});
async function pagar(meio) {
  if (v.ocupado) return;
  v.pagamento = meio; v.fimPix = v.incerto = undefined;
  if (meio === 'pix' && est.loja.pedeDocumento && !v.documento) return ir('documento');
  if (v.precoMudou) return ir('pagamento');
  v.ocupado = true; const desta = v;
  v.id ??= uuid(); const corpo = corpoPedido();
  if (meio === 'caixa' && !conectado) { v.ocupado = false; return semInternet(corpo); }
  ir('enviando');
  try {
    const p = await api('PUT', `/api/totem/pedidos/${v.id}`, corpo, { tempo: meio === 'pix' ? 40_000 : 12_000 });
    if (v !== desta) return;
    v.ocupado = false; usarNumero(est, p.numero); chegou(p);
  } catch (e) {
    if (v !== desta) return;
    v.ocupado = false;
    if (e.status === 0) {
      rede(false);
      // Mesmo identificador: se o servidor já tinha recebido, o pedido da fila não entra de novo.
      if (meio === 'caixa') return semInternet(corpo);
      v.id = null; ir('pagamento'); return avisar(t('Sem conexão para gerar o Pix. Você pode pagar no caixa.'), 8000);
    }
    v.id = null;
    if (e.status === 401) return carregar();
    if (['PRECO_MUDOU', 'CUPOM_INVALIDO'].includes(e.codigo)) v.cupom = null;
    if (e.codigo === 'LOJA_FECHADA') { await carregar(true); recomecar(); return avisar(erroDito(e), 9000); }
    if (['PRECO_MUDOU', 'CATALOGO_MUDOU', 'PEDIDO_RECUSADO', 'NAO_ENCONTRADO', 'SEM_PIX', 'SEM_CAIXA', 'PEDE_DOCUMENTO'].includes(e.codigo)) { await carregar(true); ir(e.codigo.startsWith('SEM_') || e.codigo === 'PEDE_DOCUMENTO' ? 'pagamento' : 'cardapio'); } else if (meio === 'pix' && /CPF/.test(e.message)) { v.documento = ''; ir('documento'); } else ir('pagamento');
    avisar(erroDito(e), 9000);
  }
}
function semInternet(corpo) {
  const numero = proximoNumero(est); const agora = Date.now();
  if (!porNaFila({ id: v.id, corpo: { ...corpo, numero, semInternet: true, criadoEm: agora } })) { v.id = null; ir('cardapio'); return avisar(t('Não consegui guardar o pedido. Peça direto no caixa.'), 9000); }
  usarNumero(est, numero);
  chegou({ id: v.id, numero, senha: est.aparelho.letra + String(numero).padStart(3, '0'), estado: 'confirmado', consumo: corpo.consumo, nome: corpo.nome, total: corpo.totalVisto, desconto: v.cupom?.desconto ?? 0, cupom: v.cupom?.codigo ?? null, pagamento: 'caixa', pago: !corpo.totalVisto, criadoEm: agora, pix: null,
    itens: v.itens.map((i) => ({ nome: produto(i.produtoId).nome, quantidade: i.quantidade, total: precoItem(i) * i.quantidade, obs: i.obs, economia: ((produto(i.produtoId).precoCheio ?? produto(i.produtoId).preco) - produto(i.produtoId).preco) * i.quantidade, codigo: produto(i.produtoId).codigo, opcoes: produto(i.produtoId).adicionais.flatMap((g) => g.opcoes).filter((o) => i.opcoes.includes(o.id)) })) });
}
function chegou(p) {
  const antes = v.pedido?.estado; v.pedido = p;
  if (p.estado === 'confirmado' || p.estado === 'concluido') { contar('terminou'); ir('fim'); if (est.aparelho.imprime) setTimeout(() => imprimir(p, est.loja), 300); return; }
  if (p.estado === 'cancelado') { v.id = null; v.pedido = null; v.fimPix = v.incerto = undefined; ir('pagamento'); void carregar(true); if (antes) avisar(v.desistiu ? t('Pix cancelado. Escolha outra forma ou tente de novo.') : t('O tempo do Pix acabou. Tente de novo ou pague no caixa.'), 7000); v.desistiu = false; return; }
  if (p.estado === 'cancelando' || !p.pix) { if (tela !== 'enviando') ir('enviando'); v.incerto ??= Date.now() + 25_000; return; }
  // O relógio do aparelho pode estar errado: conta a partir do que o servidor diz que falta.
  v.fimPix ??= Date.now() + (p.pix.expira - p.pix.agora);
  if (tela !== 'pix') ir('pix');
}
let consultando = false;
async function consultar() {
  if (consultando || !v.pedido || !['pix', 'enviando'].includes(tela)) return;
  consultando = true; const desta = v;
  try { const p = await api('GET', `/api/totem/pedidos/${v.pedido.id}`, undefined, { tempo: 15_000 }); rede(true); if (v === desta && ['pix', 'enviando'].includes(tela)) chegou(p); } catch (e) { if (e.status === 0) rede(false); } finally { consultando = false; }
}
async function desistir() {
  if (!v.pedido || v.ocupado) return;
  const desta = v; v.ocupado = true; v.desistiu = true;
  try { const p = await api('POST', `/api/totem/pedidos/${v.pedido.id}/desistir`, {}, { tempo: 30_000 }); if (v === desta) chegou(p); } catch { if (v === desta) { ir('duvida'); } } finally { desta.ocupado = false; }
}
setInterval(() => {
  if (tela === 'pix') {
    const s = Math.max(0, Math.round((v.fimPix - Date.now()) / 1000)); const e = $('#pix-tempo');
    if (e) e.textContent = s ? t('Vale por mais {t}', { t: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }) : t('Conferindo o pagamento…');
    const r = $('#pix-rede'); if (r) r.hidden = conectado;
    if (Date.now() > v.fimPix + 30_000) ir('duvida');
  } else if (tela === 'enviando' && v.incerto && Date.now() > v.incerto) ir('duvida');
}, 1000);
setInterval(consultar, 2500);

// ── Servidor, fila e internet ──
function rede(ok) { if (conectado === ok) return; conectado = ok; conferirHora(); if (!['pix', 'enviando', 'fim', 'nome', 'documento', 'busca', 'obs', 'cupom'].includes(tela) && est) { const y = $('#vitrine')?.scrollTop ?? 0; desenhar(); if ($('#vitrine')) $('#vitrine').scrollTop = y; } else if (est) pintar(topo, barraTopo()); if (ok) void esvaziarFila(); }
let esvaziando = false;
async function esvaziarFila() {
  if (esvaziando) return; esvaziando = true;
  try {
    for (const p of fila()) {
      if (p.recusado) continue;
      try { await api('PUT', `/api/totem/pedidos/${p.id}`, p.corpo); tirarDaFila(p.id); } catch (e) {
        if (e.status === 0 || e.status === 401 || e.status === 429 || e.status >= 500) break;
        porNaFila({ ...p, recusado: e.message }); console.error('Pedido da fila recusado:', p.id, e.message);
      }
    }
  } finally { esvaziando = false; }
}
/** Sem internet ninguém avisa que abriu ou fechou: o aparelho confere o horário que ele guardou. */
function conferirHora() {
  if (!est || conectado) return; const antes = est.loja.aberto;
  est.loja.aberto = est.loja.abertoPdv !== false && dentro(est.loja.horarios, est.fuso, Date.now());
  if (tela === 'inicio' && antes !== est.loja.aberto) desenhar();
}
/** Devolve se a sacola mudou (saiu item ou preço). */
function aplicar(e) {
  const comprando = !['inicio', 'enviando', 'pix', 'fim', 'duvida'].includes(tela); const antes = est && new Map(v.itens.map((i) => [i, precoItem(i)]));
  est = e; aplicarCor(e.loja.cor); document.title = e.loja.nome;
  // O que saiu do cardápio, ou ganhou uma escolha obrigatória que ela não fez, não pode ficar na sacola de quem está comprando.
  const fora = v.itens.filter((i) => { const p = produto(i.produtoId); return !p?.disponivel || i.opcoes.some((o) => !p.adicionais.some((g) => g.opcoes.some((x) => x.id === o))) || p.adicionais.some((g) => { const n = g.opcoes.filter((o) => i.opcoes.includes(o.id)).length; return n < g.min || n > g.max; }); });
  if (fora.length) v.itens = v.itens.filter((i) => !fora.includes(i));
  const preco = v.itens.some((i) => antes?.has(i) && antes.get(i) !== precoItem(i));
  if (fora.length || preco) { v.cupom = null; v.precoMudou = tela !== 'pagamento'; if (comprando) avisar(t(fora.length ? 'Um item da sacola acabou ou mudou. Confira o pedido.' : 'Um preço mudou agora há pouco. Confira a sacola de novo.'), 7000); }
  if (escolha && folha.open && folha.dataset.tipo === 'produto') {
    const p = produto(escolha.p.id); const oQueVe = (x) => JSON.stringify([x.nome, x.preco, x.adicionais]);
    if (p?.disponivel && oQueVe(p) === oQueVe(escolha.p)) escolha.p = p; else { folha.close(); avisar(t('Este produto mudou agora há pouco. Escolha de novo.'), 7000); }
  }
  v.categoria = categorias().some((c) => c.id === v.categoria) ? v.categoria : categorias()[0]?.id ?? null;
  return comprando && (fora.length > 0 || preco);
}
function sacolaMudou() {
  // A observação era de um item que saiu, ou não sobrou nada para pagar: volta ao cardápio.
  if ((tela === 'obs' && !deLinha(v.obsDe)) || (!v.itens.length && ['sugestoes', 'nome', 'documento', 'pagamento', 'cupom'].includes(tela))) { const m = recado.textContent; ir('cardapio'); avisar(m, 7000); } else if (tela === 'cupom') ir('pagamento'); else if (tela === 'pagamento') desenhar(); else mudouSacola();
}
let carregando = null, outra = false;
/** `quieto`: não troca de tela (quem chamou decide). Pedido que chega no meio de uma busca pode ser de uma mudança que ela não viu: busca de novo. */
function carregar(quieto = false) {
  if (carregando) { outra = true; return carregando; }
  carregando = (async () => { do { outra = false; await buscar(quieto); } while (outra && est && conectado); })().finally(() => { carregando = null; }); return carregando;
}
/** O que aparece na tela. Só redesenha se isto mudou: redesenhar à toa tira o dedo de cima do botão. */
const aMostra = () => est && JSON.stringify([est.loja, est.categorias, est.produtos, est.populares]);
/** No meio do pagamento a sacola não muda: o que está sendo pago é o que a pessoa viu. */
const pagando = () => tela === 'pix' || (tela === 'enviando' && Boolean(v.ocupado || v.pedido));
async function buscar(quieto) {
  let mudou = false; const antes = aMostra();
  try {
    const e = await api('GET', '/api/totem/estado');
    if (pagando()) { rede(true); return; }
    if (versao && versao !== e.versao) estadoNovo = true;
    versao ??= e.versao;
    mudou = aplicar(e); rede(true); void guardarEstado(e); void esvaziarFila(); void mandar(); ouvir();
  } catch (e) {
    if (e.status === 401) { fonte?.close(); fonte = null; est = null; await esquecer(); void vincular(); return; }
    rede(false);
    if (!est) { const g = await estadoGuardado(); if (g) aplicar(g); else { v.erro = 'Sem conexão com o servidor. Tentando de novo…'; ir('carregando'); setTimeout(carregar, 4000); return; } }
    conferirHora();
  }
  if (tela === 'carregando' || tela === 'vincular') ir('inicio');
  else if (tela === 'inicio') { if (estadoNovo) location.reload(); else desenhar(); } else if (aMostra() !== antes) {
    if (tela === 'cardapio') { refazer(); if (folha.open && folha.dataset.tipo === 'sacola') pintarFolhaSacola(); }
    else if (tela === 'busca') { const a = $('#achados'), y = a.scrollTop; pintar(a, achados()).scrollTop = y; } else if (tela === 'pagamento') desenhar();
  }
  if (mudou) sacolaMudou();
}
let fonte = null;
function ouvir() {
  if (fonte) return;
  fonte = new EventSource('/api/totem/eventos');
  fonte.addEventListener('atualizar', () => { if (!['pix', 'enviando', 'fim'].includes(tela)) void carregar(); });
  fonte.addEventListener('pedido', (e) => { if (JSON.parse(e.data).id === v.pedido?.id) void consultar(); });
  fonte.onopen = () => rede(true);
  fonte.onerror = () => { if (fonte?.readyState === 2) { fonte = null; setTimeout(carregar, 5000); } };
}
setInterval(() => { if (est && !['pix', 'enviando', 'fim', 'duvida'].includes(tela)) void carregar(true); }, 60_000);
setInterval(() => { if (est && !conectado && !['pix', 'enviando'].includes(tela)) void carregar(true); }, 8_000);
addEventListener('online', () => est && carregar(true)); addEventListener('offline', () => rede(false));

let vinculando = false;
async function vincular() {
  if (vinculando) return; vinculando = true; v = zerado(); ir('vincular');
  try {
    while (!est) {
      try {
        v.vinculo = await api('POST', '/api/vinculo', {}); v.erro = null; desenhar();
        const ate = Date.now() + 590_000; let s = 'esperando';
        while (s === 'esperando' && Date.now() < ate) { await new Promise((ok) => setTimeout(ok, 2000)); s = await api('GET', '/api/vinculo').then((r) => r.situacao, (e) => { if (e.status === 0) return 'esperando'; throw e; }); }
        if (s === 'vinculado') { vinculando = false; return void await carregar(); }
      } catch (e) { v.vinculo = null; v.erro = e.message; desenhar(); await new Promise((ok) => setTimeout(ok, 5000)); }
    }
  } finally { vinculando = false; }
}

// ── Tela parada ──
let tOcioso, tContagem;
function mexeu() {
  clearTimeout(tOcioso);
  // Alguém trocou o idioma ou ligou o contraste e foi embora: a próxima pessoa encontra o totem como ele é.
  if (tela === 'inicio' && (idioma !== 'pt' || ouvindo || document.body.matches('.contraste, .alcance'))) tOcioso = setTimeout(recomecar, 30_000);
  if (['carregando', 'vincular', 'inicio', 'enviando', 'pix'].includes(tela) || !est) return;
  tOcioso = setTimeout(perguntar, (tela === 'fim' ? 20 : tela === 'duvida' ? 60 : est.loja.ociosidadeS) * 1000);
}
function perguntar() {
  if (tela === 'fim' || tela === 'duvida') return recomecar();
  let s = 15; const p = () => pintar(ocioso, html`<h2 id="ocioso-t">${realce(t('Ainda está aí?'))}</h2><p class="texto">${t('Seu pedido some em')} <b>${s}</b> ${t('segundos.')}</p><button type="button" class="principal" data-acao="continuo">${t('Estou aqui')}</button>`);
  p(); if (ouvindo) dizer(t('Ainda está aí?'), lingua()); if (!ocioso.open) ocioso.showModal(); clearInterval(tContagem);
  tContagem = setInterval(() => { if (--s <= 0) recomecar(); else $('b', ocioso).textContent = s; }, 1000);
}
function pararPergunta() { clearInterval(tContagem); if (ocioso.open) ocioso.close(); }
function recomecar() {
  if (v.itens.length && !['fim', 'duvida'].includes(tela)) contar('largou');
  pararPergunta(); calar(); ouvindo = false; falar('pt'); v = zerado(); escolha = null; calarRecado(); document.getElementById('impressao')?.replaceChildren();
  document.body.classList.remove('contraste', 'alcance');
  if (!est) return;
  aplicar(est); ir('inicio'); void carregar();
}
// Rolagem da própria tela não conta como gente: só dedo, roda e tecla.
for (const e of ['pointerdown', 'keydown', 'touchmove', 'wheel']) addEventListener(e, () => { if (!ocioso.open) mexeu(); }, { capture: true, passive: true });

// ── Leitor de código de barras: digita rápido e termina com Enter ──
let lido = '', ultimaTecla = 0;
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || !est) return;
  // Leitor Bluetooth e aparelho ocupado deixam pausas no meio do código: 80 ms jogava fora leitura boa.
  const agora = e.timeStamp; if (agora - ultimaTecla > 400) lido = ''; ultimaTecla = agora;
  const digitando = ['nome', 'busca', 'documento', 'obs', 'cupom'].includes(tela);
  if (e.key.length === 1) { lido += e.key; if (digitando) tecla(e.key === ' ' ? ' ' : e.key.toUpperCase()); if (lido.length > 2 || digitando) e.preventDefault(); return; }
  if (e.key === 'Backspace' && digitando) { tecla('apagar'); return; }
  if (e.key !== 'Enter' || lido.length < 3) return;
  e.preventDefault(); e.stopPropagation(); const codigo = lido; lido = '';
  if (digitando && tela !== 'busca') return;
  leu(codigo);
}, true);
function leu(codigo) {
  if (!['inicio', 'consumo', 'cardapio', 'busca', 'sugestoes'].includes(tela) || !est.loja.aberto || ocioso.open) return;
  const p = est.produtos.find((x) => x.codigo === codigo) ?? est.produtos.find((x) => x.codigo && x.codigo.replace(/^0+/, '') === codigo.replace(/^0+/, ''));
  // Teclado de verdade na busca: palavra e Enter não é código, e o que foi digitado fica.
  if (!p && tela === 'busca') return;
  v.busca = '';
  if (tela !== 'cardapio') { if (tela === 'inicio') { contar('comecou'); v = { ...zerado(), categoria: v.categoria }; } ir('cardapio'); }
  if (!p) return avisar(t('Não achei o produto {x}. Chame um atendente.', { x: codigo }), 6000);
  if (!p.disponivel) return avisar(t('{x} está em falta.', { x: p.nome }));
  abrirProduto(p);
}
function tecla(x) {
  const max = { nome: 30, busca: 30, documento: 11, obs: 80, cupom: 20 }[tela]; const k = tela === 'cupom' ? 'cupomTexto' : tela;
  if (k === 'documento' && !/^\d$|^apagar$|^limpar$/.test(x)) return;
  if (k === 'cupomTexto' && !/^[A-Z\d]$|^apagar$/.test(x)) return;
  if (k !== 'documento' && x.length === 1 && !/[\p{L}\d .,'-]/u.test(x)) return;
  v[k] = digitar(v[k], x, max);
  if (k === 'cupomTexto') v[k] = v[k].toUpperCase(); else if (k === 'obs') v[k] = v[k].slice(0, 1).toUpperCase() + v[k].slice(1).toLowerCase();
  if (k === 'busca') { pintar($('#campo'), v.busca || html`<span>${t('Digite o nome')}</span>`); pintar($('#achados'), achados()); return; }
  const vazio = { documento: '000.000.000-00', nome: t('Seu primeiro nome'), obs: t('Ex.: sem cebola'), cupomTexto: t('Código') }[k];
  pintar($('#campo'), (k === 'documento' ? cpf(v.documento) : v[k]) || html`<span>${vazio}</span>`);
  const b = $('[data-acao=nome-ok]'); if (b) b.textContent = v.nome.trim() || est.loja.nomeCliente === 'obrigatorio' ? t('Continuar') : t('Pular');
}
async function usarCupom() {
  if (v.ocupado) return; if (v.cupomTexto.length < 3) return avisar(t('Digite o código.'));
  const desta = v; v.ocupado = true;
  try { const c = await api('POST', '/api/totem/cupom', { codigo: v.cupomTexto, total: total() }); if (v === desta && tela === 'cupom') { v.cupom = c; ir('pagamento'); } } catch (e) { if (v === desta) avisar(erroDito(e), 7000); } finally { desta.ocupado = false; }
}

// ── Toques ──
const ACOES = {
  comecar() { if (!est.loja.aberto) return avisar(t('A loja está fechada agora.')); telaCheia(); contar('comecou'); v = { ...zerado(), categoria: categorias()[0]?.id ?? null }; ir(est.loja.modo === 'comida' && est.loja.perguntarConsumo ? 'consumo' : 'cardapio'); },
  consumo(x) { v.consumo = x; ir('cardapio'); }, cardapio() { ir('cardapio'); }, buscar() { v.busca = ''; ir('busca'); }, recomecar, continuo() { pararPergunta(); mexeu(); },
  categoria(x) { v.categoria = x; v.limite = 90; desenhar(); }, mais() { v.limite += 90; mudouSacola(); }, produto(x) { abrirProduto(produto(x)); },
  menos(n) { const i = deLinha(n); if (!i) return; if (--i.quantidade < 1) v.itens = v.itens.filter((x) => x !== i); mudouSacola(); }, 'mais-um'(n) { const i = deLinha(n); if (!i || !cabe(i.produtoId, 1)) return; i.quantidade = Math.min(99, i.quantidade + 1); mudouSacola(); },
  'ver-sacola'() { abrirFolha('sacola', folhaSacola()); }, 'fechar-folha'() { folha.close(); },
  opcao(id, b) {
    const g = escolha.p.adicionais.find((x) => x.id === b.dataset.g);
    if (escolha.opcoes.has(id)) escolha.opcoes.delete(id); else { if (g.max === 1) g.opcoes.forEach((o) => escolha.opcoes.delete(o.id)); if (doGrupo(g) >= g.max) return avisar(t('Em {x}, escolha até {n}.', { x: g.nome, n: g.max })); escolha.opcoes.add(id); }
    redesenharProduto(`[data-v="${CSS.escape(id)}"]`);
  },
  qtd(d) { escolha.quantidade = Math.min(99, Math.max(1, escolha.quantidade + Number(d))); redesenharProduto(`[data-acao=qtd][data-v="${d}"]`); },
  colocar() { const f = escolha.p.adicionais.find((g) => doGrupo(g) < g.min); if (f) { $(`[data-grupo="${CSS.escape(f.id)}"]`, folha).scrollIntoView({ block: 'center', behavior: 'smooth' }); return; } const { p, opcoes, quantidade } = escolha; if (por(p.id, [...opcoes], quantidade)) { folha.close(); avisar(t('{x} na sacola', { x: p.nome }), 1800); } },
  'fechar-pedido'() { if (!v.itens.length) return; if (!v.foiPagar) { v.foiPagar = true; contar('foi_pagar'); } seguir(); }, 'sugestoes-ok'() { seguir(); },
  obs(n) { const i = deLinha(n); if (!i) return; v.obsDe = i.n; v.obs = i.obs ?? ''; ir('obs'); }, 'obs-ok'() { const i = deLinha(v.obsDe); const o = v.obs.trim(); if (i) { if (o) i.obs = o; else delete i.obs; } ir('cardapio'); },
  cupom() { v.cupomTexto = ''; ir('cupom'); }, 'cupom-ok'() { void usarCupom(); }, 'tirar-cupom'() { v.cupom = null; ir('pagamento'); },
  idioma(x) { falar(x); desenhar(); if (ouvindo) lerTela(); }, ouvir() { ouvindo = !ouvindo; if (ouvindo) { contar('ajuda_usada'); lerTela(); } else calar(); marcarAjudas(); },
  tecla, 'nome-ok'() { if (!v.nome.trim() && est.loja.nomeCliente === 'obrigatorio') return avisar(t('Digite seu nome para a gente chamar você.')); v.nomeVisto = true; seguir(); v.nomeVisto = false; },
  'documento-ok'() { if (v.documento.length !== 11) return avisar(t('O CPF tem 11 números.')); void pagar('pix'); }, pagamento() { ir('pagamento'); },
  pagar(x) { void pagar(x); }, desistir() { void desistir(); },
  contraste() { if (document.body.classList.toggle('contraste')) contar('ajuda_usada'); marcarAjudas(); }, alcance() { if (document.body.classList.toggle('alcance')) contar('ajuda_usada'); marcarAjudas(); },
};
const marcarAjudas = () => { for (const a of ['contraste', 'alcance']) for (const b of document.querySelectorAll(`[data-acao=${a}]`)) b.setAttribute('aria-pressed', document.body.classList.contains(a)); for (const b of document.querySelectorAll('[data-acao=ouvir]')) b.setAttribute('aria-pressed', ouvindo); };
quandoTiverVoz(() => { if (est) { pintar(topo, ['carregando', 'vincular', 'inicio'].includes(tela) ? '' : barraTopo()); if (tela === 'inicio') desenhar(); } });
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-acao]'); if (!b || b.disabled) return;
  // Depois do toque, o foco sai do botão: senão o Enter do leitor "clica" nele.
  if (e.detail) b.blur();
  if (ouvindo && !['tecla', 'ouvir'].includes(b.dataset.acao)) dizer(b.getAttribute('aria-label') ?? falado(b), lingua()); else if (ouvindo && b.dataset.acao === 'tecla') dizer(b.textContent, lingua());
  ACOES[b.dataset.acao](b.dataset.v, b);
  if (!ocioso.open) mexeu();
});
folha.addEventListener('click', (e) => { if (e.target === folha) folha.close(); });
ocioso.addEventListener('cancel', (e) => { e.preventDefault(); ACOES.continuo(); });
for (const e of ['contextmenu', 'gesturestart', 'dragstart']) addEventListener(e, (x) => x.preventDefault());
palco.addEventListener('error', (e) => { if (!e.target.matches?.('.cartao img')) return; const x = document.createElement('template'); pintar(x, semFoto(e.target.closest('.cartao').querySelector('.cartao-nome').textContent)); e.target.replaceWith(x.content); }, true);

function telaCheia() {
  if (!matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches && !document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => undefined);
  acordado();
}
const acordado = () => navigator.wakeLock?.request('screen').catch(() => undefined);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { void acordado(); if (est) void carregar(true); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/totem/sw.js').catch((e) => console.warn('Sem modo sem internet:', e.message));
if (!temGuarda) console.warn('Sem HTTPS, o totem não funciona sem internet.');
if (navigator.storage?.persist) void navigator.storage.persist();
void ErroApi; void carregar();
