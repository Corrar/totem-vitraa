import { $, api, aplicarMarca, html, pintar, reais } from '/comum/util.js';
import { identidade } from '/comum/identidade.js';
import { aDescontar, codigos, imprimir } from '/comum/cupom.js';
import { vestirListas } from '/comum/vidro.js';
import { comeco, releComeco } from '/painel/comeco.js';
import { menuDeBaixo } from '/painel/menu.js';
import { numeros } from '/painel/numeros.js';
import { editarProduto } from '/painel/produto.js';
import { promocoes } from '/painel/promocoes.js';
import { abrir, avisar, campo, confirmar, fechar, formulario, hora, horarioDito, horarios, icone, janela, lista, marca, quando, quandoSair, semPerderFoco } from '/painel/pecas.js';
import { ICONES } from '/totem/icones.js';

const app = $('#app');
let loja = null, eventos = null, dados = {}, problemas = 0;
const P = '/api/painel/';
const lerLoja = async () => { const l = await api('GET', P + 'loja'); return { ...l.config, ...l }; };
// ── Entrar ──
async function comecar() {
  try { loja = await lerLoja(); } catch (e) { if (e.status === 401) return telaEntrada(); pintar(app, html`<p class="carregando falha">${e.message}</p>`); setTimeout(comecar, 4000); return; }
  aplicarMarca(loja); ouvir(); await contar(); rota();
}
async function telaEntrada() {
  const { primeiraVez } = await api('GET', P + 'inicio'); let criar = primeiraVez;
  const pintarEntrada = () => {
    pintar(app, html`<div class="entrada"><div class="faixa noite"><p class="pilula">Painel do totem</p><h1>Seu totem, <em>pronto para vender.</em></h1><p>Ligue qualquer tela de toque e receba os pedidos aqui, ou no caixa que você já usa.</p></div><form><h2>${criar ? 'Criar a loja' : 'Entrar'}</h2>${criar ? campo('Nome da loja', 'nome', '', { obrigatorio: true, auto: 'organization' }) : ''}${campo('E-mail', 'email', '', { tipo: 'email', obrigatorio: true, auto: 'username' })}${campo('Senha', 'senha', '', { tipo: 'password', obrigatorio: true, auto: criar ? 'new-password' : 'current-password', ajuda: criar ? 'Pelo menos 10 caracteres.' : '' })}${criar ? campo('Código de instalação', 'codigoInstalacao', '', { obrigatorio: true, ajuda: 'O código que você recebeu com o sistema. Não achou? Peça a quem instalou.' }) : ''}<button class="b p">${criar ? 'Criar a loja' : 'Entrar'}</button><button type="button" class="b" data-troca>${criar ? 'Já tenho loja' : 'Criar outra loja'}</button></form></div>`);
    $('[data-troca]').onclick = () => { criar = !criar; pintarEntrada(); };
    formulario($('form'), async (d) => { await api('POST', P + (criar ? 'cadastro' : 'entrar'), d); if (criar) location.hash = '#/pedidos'; await comecar(); });
  };
  pintarEntrada();
}
function sair() { eventos?.close(); eventos = null; loja = null; fechar(); void telaEntrada(); }

quandoSair(() => loja && sair());

// ── Casca ──
const PAGINAS = { pedidos: ['Pedidos', pedidos], numeros: ['Números e dicas', numeros], produtos: ['Produtos', produtos], promocoes: ['Promoções', (c) => promocoes(c, loja, rota)], aparelhos: ['Aparelhos', aparelhos], conexao: ['Conexão com o PDV', conexao], pix: ['Pix', pix], identidade: ['Identidade visual', aIdentidade], loja: ['Loja e atendimento', aLoja] };
const pagina = () => (location.hash.slice(2).split('?')[0] in PAGINAS ? location.hash.slice(2).split('?')[0] : 'pedidos');
let vez = 0, busca = '', soAcabou = false;
/** `quieta`: atualiza sem apagar a tela antes, para quem está usando. */
async function rota(quieta = false) {
  if (!loja) return; const id = pagina(), minha = ++vez;
  if (!$('.casca')) { pintar(app, html`<div class="casca"><nav class="menu" aria-label="Painel"></nav><main class="conteudo"></main><nav class="baixo" aria-label="Atalhos"></nav></div>`); }
  menu();
  const c = $('.conteudo'); if (quieta !== true) c.replaceChildren(); document.title = `${PAGINAS[id][0]} · ${loja.nome}`;
  try { const alvo = document.createElement('div'); alvo.style.display = 'contents'; await PAGINAS[id][1](alvo); if (minha === vez) semPerderFoco(c, () => c.replaceChildren(alvo)); } catch (e) { if (e.status === 401) return sair(); if (minha !== vez) return; /* a rede piscou numa atualização: a tela que já está lá vale mais que o erro no lugar dela */ if (quieta === true && c.firstChild) avisar(e.message); else pintar(c, html`<p class="falha">${e.message}</p>`); }
}
function menu() { const id = pagina(); pintar($('.menu'), html`<strong data-letra="${loja.nome.trim().slice(0, 1).toUpperCase()}">${loja.nome}</strong>${Object.entries(PAGINAS).map(([k, [t]]) => html`<a href="#/${k}" ${k === id ? 'aria-current=page' : ''}>${t}${k === 'pedidos' && problemas ? html`<span class="conta" aria-label="${problemas} com falha">${problemas}</span>` : ''}</a>`)}<button type="button">Sair</button>`); $('.menu button').onclick = despedir; menuDeBaixo($('.baixo'), { id, loja: loja.nome, nomes: Object.fromEntries(Object.entries(PAGINAS).map(([k, [t]]) => [k, t])), falhas: problemas, abertos: dados.pedidos?.pedidos.filter((p) => p.estado === 'confirmado').length ?? 0, sair: despedir }); }
async function despedir() { await api('POST', P + 'sair', {}).catch(() => undefined); sair(); }
addEventListener('hashchange', () => { busca = ''; soAcabou = false; mexendo.clear(); void rota(); });
/** `dados.pedidos` é sempre hoje (o do servidor); `dados.visto`, o dia que está na tela. */
async function contar() { const r = await api('GET', P + 'pedidos'); if (!loja) return; anunciar(r.pedidos); dados.pedidos = r; loja.hoje = r.hoje; if (!diaVisto) dados.visto = r; problemas = r.problemas.length; if ($('.menu')) menu(); }
async function atualizarPedidos() {
  // Sessão vencida não pode parecer um dia sem movimento: volta para a tela de entrar.
  try { await contar(); } catch (e) { if (e.status === 401 && loja) sair(); }
  if (!loja) return; const dia = diaVisto;
  if (dia) { const r = await api('GET', `${P}pedidos?dia=${dia}`).catch(() => null); if (r && diaVisto === dia) dados.visto = r; }
  if (pagina() === 'pedidos') listarPedidos();
}
// Mudou em outro painel com uma janela aberta aqui: a lista atrás dela se acerta quando a janela fecha.
let atrasada = false; janela.addEventListener('close', () => { if (atrasada && loja && pagina() === 'produtos') void rota(true); atrasada = false; });
function ouvir() {
  if (eventos) return; eventos = new EventSource(P + 'eventos'); let t;
  eventos.addEventListener('pedido', (e) => { const { novo, id } = JSON.parse(e.data); if (novo) novos.add(id); clearTimeout(t); t = setTimeout(atualizarPedidos, 150); });
  eventos.addEventListener('loja', async () => { loja = await lerLoja().catch(() => loja); if (pagina() === 'aparelhos') relerAparelhos(); else if (pagina() === 'produtos') { if (janela.open) atrasada = true; else rota(true); } });
  eventos.addEventListener('pedido', (e) => releComeco(JSON.parse(e.data).novo)); eventos.addEventListener('loja', () => releComeco());
  // Conexão que voltou pode ter perdido pedido no meio.
  eventos.onopen = () => { void atualizarPedidos(); releComeco(); };
  // O navegador desiste de vez quando o servidor responde com erro (atualizando, por exemplo): começa outra.
  eventos.onerror = () => { if (eventos?.readyState === 2) { eventos = null; void atualizarPedidos(); setTimeout(() => { if (loja) ouvir(); }, 5_000); } };
}
let som;
function bipe() { if (localStorage.getItem('som') === '0') return; try { som ??= new AudioContext(); for (const [f, t] of [[880, 0], [1175, .16]]) { const o = som.createOscillator(), g = som.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.15, som.currentTime + t); g.gain.exponentialRampToValueAtTime(.001, som.currentTime + t + .3); o.connect(g).connect(som.destination); o.start(som.currentTime + t); o.stop(som.currentTime + t + .3); } } catch { /* sem som */ } }
/** Os pedidos que já apitaram aqui. Quem decide é a lista, e não só o aviso ao vivo: o que chegou com a conexão caída apita e imprime quando ela volta. */
let anunciados = null, anunciadosDe = null; const novos = new Set();
function anunciar(pedidos) {
  const ps = pedidos.filter((p) => p.estado === 'confirmado'); const primeira = anunciadosDe !== loja.email;
  if (primeira) { anunciados = new Set(ps.filter((p) => !novos.has(p.id)).map((p) => p.id)); anunciadosDe = loja.email; }
  const chegaram = ps.filter((p) => !anunciados.has(p.id)).reverse(); novos.clear(); if (!chegaram.length) return;
  for (const p of chegaram) anunciados.add(p.id);
  bipe(); if (localStorage.getItem('imprimir') === '1') for (const p of chegaram) imprimir(p, loja);
}

// ── Pedidos ──
let diaVisto = null;
const ENVIO = { pendente: ['neutra', 'Na fila para o PDV'], enviando: ['neutra', 'Enviando ao PDV'], enviado: ['ok', 'No PDV'], falhou: ['ruim', 'O PDV recusou'], incerto: ['ruim', 'Confira no PDV'], dispensado: null };
const ESTADO = { aguardando_pagamento: ['', 'Esperando o Pix'], cancelando: ['neutra', 'Cancelando o Pix'], cancelado: ['neutra', 'Cancelado'], concluido: ['neutra', 'Concluído'], confirmado: null };
const tag = (x) => (x ? html`<span class="tag ${x[0]}">${x[1]}</span> ` : '');
async function pedidos(c) {
  diaVisto = null; await contar();
  pintar(c, html`<div class="topo"><h1>Pedidos</h1><div class="fila"><input type="date" aria-label="Dia" value="${dados.pedidos.dia}" max="${dados.pedidos.dia}"><span>${marca('Som', 'som', localStorage.getItem('som') !== '0')}</span><span>${marca('Imprimir pedido novo aqui', 'imprimir', localStorage.getItem('imprimir') === '1')}</span></div></div><div data-alertas class="alertas" role="status"></div><div data-lista class="pedidos"></div>`);
  void mostrarAlertas($('[data-alertas]', c));
  void comeco(c, loja);
  $('[type=date]', c).onchange = (e) => { diaVisto = e.target.value && e.target.value !== loja.hoje ? e.target.value : null; void atualizarPedidos(); };
  $('[name=som]', c).onchange = (e) => { localStorage.setItem('som', e.target.checked ? '1' : '0'); if (e.target.checked) bipe(); }; $('[name=imprimir]', c).onchange = (e) => localStorage.setItem('imprimir', e.target.checked ? '1' : '0');
  listarPedidos($('[data-lista]', c));
}
async function mostrarAlertas(el = $('[data-alertas]')) {
  if (!el) return; const { alertas } = await api('GET', P + 'alertas').catch(() => ({ alertas: [] }));
  pintar(el, alertas.map((a) => html`<p class="${a.nivel === 'grave' ? 'falha' : 'atencao'}">${a.texto}${a.onde === 'pedidos' ? '' : html` <a href="#/${a.onde}">Ver</a>`}</p>`));
}
setInterval(() => { if (loja && !document.hidden) { void mostrarAlertas(); void atualizarPedidos(); } }, 60_000);
function listarPedidos(l = $('[data-lista]')) {
  if (!l) return; const doDia = dados.visto.pedidos;
  // Virou a meia-noite com o painel aberto: o calendário anda junto.
  const d = $('.topo [type=date]'); if (d && d.max !== loja.hoje) { d.max = loja.hoje; if (!diaVisto) d.value = loja.hoje; }
  const antigos = diaVisto ? [] : dados.pedidos.problemas.filter((x) => !doDia.some((y) => y.id === x.id)); const ps = [...antigos, ...doDia];
  pintar(l, ps.length ? ps.map(cartaoPedido) : html`<p class="nota">Nenhum pedido neste dia. Eles aparecem aqui na hora.</p>`);
  l.onclick = async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return; const p = ps.find((x) => x.id === b.dataset.id); const a = b.dataset.a;
    if (a === 'imprimir') return imprimir(p, loja);
    if (a === 'codigos') return void abrir(html`<div class="topo"><h2>Senha ${p.senha}</h2><button class="b" data-fechar>Fechar</button></div><p class="nota">Leia os códigos na tela com o leitor do caixa.</p>${aDescontar(p) ? html`<p class="atencao">Dê desconto de <b>${reais(aDescontar(p))}</b> no caixa: o total no totem foi ${reais(p.total)}.</p>` : ''}<ol class="codigos">${codigos(p, loja.repetirCodigo)}</ol>`);
    if (a === 'cancelar' && !await confirmar(`Cancelar o pedido ${p.senha}?`, `${!p.pago || !p.total ? 'O cliente não será avisado.' : p.pagamento === 'pix' ? 'O Pix já foi pago. Cancelar aqui não devolve o dinheiro: faça a devolução no Mercado Pago ou no seu PDV.' : 'O cliente já pagou no caixa: devolva o dinheiro.'}${p.envio === 'enviado' ? ' O pedido já está no PDV: cancele lá também.' : p.envio === 'incerto' ? ' O pedido pode ter chegado ao PDV: confira e cancele lá também.' : ''}`, 'Cancelar o pedido')) return;
    if (a === 'reenviar' && p.envio === 'incerto' && !await confirmar('O pedido já está no PDV?', 'O PDV recebeu este pedido e não respondeu. Procure por ele antes: se já estiver lá, enviar de novo cria outro igual.', 'Não está, enviar de novo')) return;
    b.disabled = true; try { await api('POST', `${P}pedidos/${p.id}/${a}`, {}); } catch (erro) { avisar(erro.message); } await atualizarPedidos(); void mostrarAlertas();
  };
}
function cartaoPedido(p) {
  const ruim = ['falhou', 'incerto'].includes(p.envio), feito = ['concluido', 'cancelado'].includes(p.estado); const b = (a, t, k = '') => html`<button class="b m ${k}" data-a="${a}" data-id="${p.id}">${t}</button>`;
  return html`<article class="pedido ${ruim && !feito ? 'falhou' : ''} ${feito ? 'feito' : ''}"><header><p class="senha">${p.senha}</p><span>${p.dia && p.dia !== loja.hoje ? `${p.dia.split('-').reverse().slice(0, 2).join('/')} ` : ''}${hora(p.criadoEm)}${p.nome ? html`<br>${p.nome}` : ''}${p.consumo ? html`<br>${p.consumo === 'aqui' ? 'Comer aqui' : 'Para levar'}` : ''}</span></header>
    <p>${tag(!p.total && p.pago ? ['ok', 'Nada a pagar'] : p.pago ? ['ok', p.pagamento === 'pix' ? 'Pago com Pix' : 'Pago'] : p.estado === 'confirmado' ? ['', 'Paga no caixa'] : null)}${tag(p.prontoEm && p.estado === 'confirmado' ? ['ok', `Chamado às ${hora(p.prontoEm)}`] : null)}${tag(ESTADO[p.estado])}${p.estado === 'confirmado' || p.pago ? tag(ENVIO[p.envio]) : ''}${p.numeroExterno ? html`<span class="tag neutra">PDV nº ${p.numeroExterno}</span>` : ''}</p>
    <ul>${p.itens.map((i) => html`<li><span>${i.quantidade}× ${i.nome}${i.opcoes.map((o) => html`<small>${o.nome}</small>`)}${i.obs ? html`<strong class="obs">${i.obs}</strong>` : ''}</span><span>${reais(i.total)}</span></li>`)}${p.desconto ? html`<li><span>Cupom ${p.cupom}</span><span>− ${reais(p.desconto)}</span></li>` : ''}</ul><p class="topo"><b>Total</b><b>${reais(p.total)}</b></p>
    ${p.avisos.map((a) => html`<p class="atencao">${a}</p>`)}${p.erro && !feito ? html`<p class="falha">${p.erro}</p>` : ''}
    <p class="fila">${ruim && p.estado !== 'cancelado' ? html`${b('reenviar', 'Enviar de novo', 'p')}${b('ja-esta-no-pdv', 'Já está no PDV')}` : ''}${p.estado === 'confirmado' ? html`${p.pago ? '' : b('receber', 'Recebi no caixa', ruim ? '' : 'p')}${loja.modo === 'comida' ? b('pronto', p.prontoEm ? 'Chamar de novo' : 'Pronto: chamar', p.pago && !ruim && !p.prontoEm ? 'p' : '') : ''}${b('concluir', 'Concluir', p.pago && !ruim && (p.prontoEm || loja.modo !== 'comida') ? 'p' : '')}` : ''}${p.estado === 'cancelado' ? '' : html`${b('imprimir', 'Imprimir')}${loja.codigosNoCupom ? b('codigos', 'Códigos na tela') : ''}`}${feito || ['cancelando', 'aguardando_pagamento'].includes(p.estado) ? '' : b('cancelar', 'Cancelar', 'perigo')}</p></article>`;
}

// ── Produtos ──
const CAMERA = '<path d="M9 4h6l1.5 2.5H19a2.5 2.5 0 0 1 2.5 2.5v8.5A2.5 2.5 0 0 1 19 20H5a2.5 2.5 0 0 1-2.5-2.5V9A2.5 2.5 0 0 1 5 6.5h2.5ZM15.5 13a3.5 3.5 0 1 1-7 0a3.5 3.5 0 0 1 7 0"/>';
/** Produtos com a chave a caminho do servidor: o segundo toque de um toque duplo não conta. */
const mexendo = new Set();
const vende = (p) => p.disponivel && !p.pausado && p.estoque !== 0;
/** A chave diz o estado por escrito: "À venda" ou "Acabou". */
const chave = (p) => html`<label class="chave"><input type="checkbox" role="switch" data-disp="${p.id}" ${vende(p) ? 'checked' : ''} aria-label="À venda: ${p.nome}"><span class="trilho" aria-hidden="true"></span><span class="dito" aria-hidden="true">${vende(p) ? 'À venda' : 'Acabou'}</span></label>`;
async function produtos(c) {
  const cat = dados.catalogo = await api('GET', P + 'catalogo'); const deFora = loja.importa, tem = cat.produtos.length > 0;
  const editar = (p, x = {}) => editarProduto(p, { cat, refazer: () => rota(true), ...x });
  pintar(c, html`<div class="topo"><h1>Produtos</h1><div class="fila">${deFora ? html`<button class="b p" data-sinc>Atualizar agora</button>` : ''}${loja.soDoPdv || (!tem && !deFora) ? '' : html`<button class="b ${deFora ? '' : 'p'}" data-novo>Novo produto</button><button class="b" data-planilha>Importar planilha</button>`}<button class="b" data-categorias>${loja.soDoPdv ? 'Horário das categorias' : 'Categorias'}</button></div></div>
    ${deFora ? html`<p class="${loja.sincronia?.erro ? 'falha' : 'nota'}">${loja.sincronia?.erro ? `A última atualização falhou: ${loja.sincronia.erro}` : `Os produtos vêm do seu PDV. Preço, nome e adicionais mudam lá.${loja.soDoPdv ? '' : ' O que você cadastra aqui aparece junto, e dá lugar ao do PDV quando o código é o mesmo.'} Última atualização: ${quando(loja.sincronia?.em)}.`}</p>` : ''}
    ${tem ? html`<div class="procura"><input type="search" placeholder="Procurar por nome ou código" aria-label="Procurar"><button type="button" class="b" data-acabou hidden></button></div><div class="bloco rolar"><table class="produtos"><thead><tr><th></th><th>Produto</th><th class="p-cat">Categoria</th><th class="p-cod">Código</th><th class="fim">Preço</th><th>No totem</th><th></th></tr></thead><tbody></tbody></table></div>`
    : deFora ? html`<div class="bloco"><h2>Nada veio do PDV ainda</h2><p class="nota">Confira a <a href="#/conexao">conexão com o PDV</a>.</p></div>`
    : html`<div class="bloco primeiro"><span class="desenho">${icone(CAMERA)}</span><h2>Cadastre seu primeiro produto</h2><p class="nota">Foto, nome e preço: leva um minuto. Ele aparece no totem assim que você salva.</p><button class="b p" data-novo>Novo produto</button><p class="nota">Já tem tudo numa planilha? <button type="button" class="liga" data-planilha>Importar planilha</button></p></div>`}`);
  const corpo = $('tbody', c), filtro = $('[data-acabou]', c), achar = (id) => cat.produtos.find((p) => p.id === id);
  const linha = (p) => html`<tr class="${vende(p) ? '' : 'fora'}"><td class="p-foto">${p.imagem ? html`<img src="${p.imagem}" alt="" loading="lazy">` : html`<span class="sem-foto">${icone(CAMERA)}</span>`}</td><td class="p-nome"><b>${p.nome}</b>${p.destaque ? html` <span class="tag">Destaque</span>` : ''}${p.estoque ? html` <span class="tag neutra">Restam ${p.estoque}</span>` : ''}</td><td class="p-cat">${cat.categorias.find((x) => x.id === p.categoria_id)?.nome ?? ''}</td><td class="p-cod">${p.codigo ?? ''}</td><td class="p-preco fim">${reais(p.preco)}</td><td class="p-venda">${p.externo && !p.disponivel ? 'Em falta no PDV' : chave(p)}</td><td class="p-edita fim"><button class="b m" data-editar="${p.id}">Editar<span class="oculto"> ${p.nome}</span></button></td></tr>`;
  const contarFora = () => { const n = cat.produtos.filter((p) => !vende(p)).length; filtro.textContent = `Acabou (${n})`; filtro.hidden = !n && !soAcabou; filtro.setAttribute('aria-pressed', soAcabou); filtro.classList.toggle('p', soAcabou); };
  const listar = () => {
    const t = busca.toLowerCase(), ps = cat.produtos.filter((p) => (!soAcabou || !vende(p)) && (!t || p.nome.toLowerCase().includes(t) || p.codigo?.includes(t))); contarFora();
    pintar(corpo, html`${ps.slice(0, 300).map(linha)}${ps.length > 300 ? html`<tr class="aviso"><td colspan="7">Mostrando 300 de ${ps.length}. Use a busca.</td></tr>` : ''}${ps.length ? '' : html`<tr class="aviso"><td colspan="7">${busca ? `Nada encontrado com “${busca}”${soAcabou ? ' entre os que acabaram' : ''}.` : 'Nada em falta: tudo à venda.'}</td></tr>`}`);
  };
  /** Tira do totem ou põe de volta, com "Desfazer". Produto que zerou na contagem volta sem contar: o número certo só a loja sabe. */
  const vender = async (p, sim) => {
    const antes = { pausado: Boolean(p.pausado), ...(p.externo ? {} : { disponivel: Boolean(p.disponivel) }) }, agora = p.externo ? { pausado: !sim } : { disponivel: sim, pausado: false }, zerado = sim && p.estoque === 0;
    await api('PATCH', `${P}produtos/${p.id}`, { ...agora, ...(zerado ? { estoque: null, estoqueVisto: 0 } : {}) }); Object.assign(p, agora, zerado ? { estoque: null } : {});
    avisar(!sim ? `${p.nome} saiu do totem.` : zerado ? `${p.nome} voltou ao totem, sem contar quantos restam.` : `${p.nome} voltou ao totem.`, { texto: 'Desfazer', fazer: () => api('PATCH', `${P}produtos/${p.id}`, { ...antes, ...(zerado ? { estoque: 0, estoqueVisto: null } : {}) }).then(() => { if (pagina() === 'produtos' && !janela.open) void rota(true); }, (erro) => avisar(erro.message)) });
  };
  if (corpo) {
    const procura = $('[type=search]', c); procura.value = busca; listar(); procura.oninput = () => { busca = procura.value; listar(); }; filtro.onclick = () => { soAcabou = !soAcabou; listar(); };
    corpo.onchange = async (e) => {
      const i = e.target.closest('[data-disp]'); if (!i) return; const p = achar(i.dataset.disp), l = i.closest('tr'), mostrar = () => { i.checked = vende(p); l.classList.toggle('fora', !vende(p)); $('.dito', l).textContent = vende(p) ? 'À venda' : 'Acabou'; contarFora(); };
      if (mexendo.has(p.id)) { i.checked = !i.checked; return; }
      mexendo.add(p.id); try { await vender(p, i.checked); } catch (erro) { avisar(erro.message); } mostrar(); setTimeout(() => mexendo.delete(p.id), 400);
    };
    corpo.onclick = (e) => { const b = e.target.closest('[data-editar]'); if (b) editar(achar(b.dataset.editar)); };
  }
  c.addEventListener('click', async (e) => {
    if (e.target.closest('[data-novo]')) editar(null); else if (e.target.closest('[data-planilha]')) planilha(); else if (e.target.closest('[data-categorias]')) editarCategorias();
    else if (e.target.closest('[data-sinc]')) { e.target.disabled = true; try { const r = await api('POST', P + 'conector/sincronizar', {}, { tempo: 60_000 }); avisar(`Pronto: ${r.sincronia.produtos} produtos.`); } catch (erro) { avisar(erro.message); } loja = await lerLoja(); rota(); }
  });
  // Quem veio de "Novo produto", na página de Pedidos, já cai no formulário.
  if (location.hash === '#/produtos?novo') { history.replaceState(null, '', '#/produtos'); if (!loja.soDoPdv) editar(null); }
}
function horarioDaCategoria(x) {
  abrir(html`<form><h2>Quando ${x.nome} aparece</h2><div data-h></div><p class="fila rodape"><button class="b p">Salvar</button><button type="button" class="b" data-volta>Voltar</button></p></form>`);
  const ler = horarios($('[data-h]', janela), x.horarios, 'Sempre. Coloque um horário para, por exemplo, o café da manhã sumir depois das 11h.'); $('[data-volta]', janela).onclick = editarCategorias;
  formulario($('form', janela), async () => { await api('PATCH', `${P}categorias/${x.id}`, { horarios: ler() }); dados.catalogo = await api('GET', P + 'catalogo'); editarCategorias(); });
}
function editarCategorias() {
  const cs = dados.catalogo.categorias; const minhas = cs.filter((x) => !x.externo);
  if (loja.soDoPdv) {
    abrir(html`<div class="topo"><h2>Horário das categorias</h2><button class="b" data-fechar>Fechar</button></div><ul class="linhas">${cs.map((x, i) => html`<li class="topo"><span><b>${x.nome}</b><br><small>${x.horarios.length ? horarioDito(x.horarios) : 'sempre'}</small></span><button type="button" class="b m" data-hora="${i}">Mudar</button></li>`)}</ul>`);
    janela.querySelectorAll('[data-hora]').forEach((b) => { b.onclick = () => horarioDaCategoria(cs[b.dataset.hora]); }); return;
  }
  abrir(html`<div class="topo"><h2>Categorias</h2><button class="b" data-fechar>Fechar</button></div><ul class="categorias">${cs.map((x, i) => (x.externo ? html`<li class="topo"><span><b>${x.nome}</b> <small>do PDV</small></span><button type="button" class="b m" data-hora="${i}">${x.horarios.length ? horarioDito(x.horarios) : 'Horário'}</button></li>` : html`<li class="fila"><form class="fila" data-id="${x.id}"><input name="nome" value="${x.nome}" aria-label="Nome da categoria"><button class="b m">Salvar</button>${minhas.indexOf(x) ? html`<button type="button" class="b m" data-sobe="${minhas.indexOf(x)}" aria-label="Subir ${x.nome}">↑</button>` : ''}<button type="button" class="b m" data-hora="${i}">${x.horarios.length ? horarioDito(x.horarios) : 'Horário'}</button><button type="button" class="b m perigo" data-apaga="${x.id}">Apagar</button></form></li>`))}</ul><form data-nova class="fila"><input name="nome" placeholder="Nova categoria" aria-label="Nova categoria" required><button class="b p">Criar</button></form>`);
  janela.querySelectorAll('[data-hora]').forEach((b) => { b.onclick = () => horarioDaCategoria(cs[b.dataset.hora]); });
  const dePois = async () => { dados.catalogo = await api('GET', P + 'catalogo'); editarCategorias(); rota(); };
  janela.querySelectorAll('form[data-id]').forEach((f) => formulario(f, async (d) => { await api('PATCH', `${P}categorias/${f.dataset.id}`, d); await dePois(); })); formulario($('[data-nova]', janela), async (d) => { await api('POST', P + 'categorias', d); await dePois(); });
  janela.querySelectorAll('[data-apaga]').forEach((b) => { b.onclick = async () => { try { await api('DELETE', `${P}categorias/${b.dataset.apaga}`); await dePois(); } catch (e) { avisar(e.message); } }; });
  janela.querySelectorAll('[data-sobe]').forEach((b) => { b.onclick = async () => { const o = minhas.map((x) => x.id); const i = Number(b.dataset.sobe); [o[i - 1], o[i]] = [o[i], o[i - 1]]; try { await api('PUT', P + 'categorias', { ordem: o }); await dePois(); } catch (e) { avisar(e.message); } }; });
}
function planilha() {
  abrir(html`<form><h2>Importar planilha</h2><p class="nota">Arquivo CSV com as colunas <b>nome</b> e <b>preço</b>. Se tiver, também <b>categoria</b>, <b>código</b> e <b>descrição</b>. Quem tem o mesmo código é atualizado; o resto é criado.</p><label>Arquivo<input type="file" name="arquivo" accept=".csv,.txt,text/csv" required></label><div data-previa></div>${marca('Tirar do totem o que não está na planilha', 'fora', false)}<p class="fila rodape"><button class="b p" disabled>Importar</button><button type="button" class="b" data-fechar>Voltar</button></p></form>`);
  const f = $('form', janela);
  $('[type=file]', f).onchange = async (e) => { const a = e.target.files[0]; const alvo = $('[data-previa]', f); const b = $('.b.p', f); b.disabled = true; if (!a) return; try { const r = await api('POST', P + 'planilha', a, { tipo: 'text/csv' }); b.disabled = r.total === 0; pintar(alvo, html`<p class="${r.quantosProblemas ? 'atencao' : 'bom'}">${r.total} produtos prontos: ${r.novos} novos, ${r.alterados} atualizados${r.quantosProblemas ? `, ${r.quantosProblemas} linhas com problema ficam de fora` : ''}.</p>${r.problemas?.length ? html`<ul class="nota">${r.problemas.slice(0, 8).map((x) => html`<li>Linha ${x.linha}${x.nome ? ` (${x.nome})` : ''}: ${x.motivo}</li>`)}</ul>` : ''}${r.sairiam.quantos ? html`<p class="nota">${r.sairiam.quantos === 1 ? '1 produto do totem não está' : `${r.sairiam.quantos} produtos do totem não estão`} na planilha: ${r.sairiam.nomes.slice(0, 8).join(', ')}${r.sairiam.quantos > 8 ? '…' : ''}. Só saem se você marcar a opção abaixo.</p>` : ''}<div class="rolar"><table>${r.amostra?.map((x) => html`<tr><td>${x.nome}</td><td>${x.categoria ?? ''}</td><td>${x.codigo ?? ''}</td><td class="fim">${reais(x.preco)}</td></tr>`)}</table></div>`); } catch (erro) { pintar(alvo, html`<p class="falha">${erro.message}</p>`); } };
  formulario(f, async (d) => { const r = await api('POST', `${P}planilha?aplicar=1${d.fora ? '&desativarFora=1' : ''}`, d.arquivo, { tipo: 'text/csv', tempo: 60_000 }); fechar(); avisar(`${r.novos} novos, ${r.alterados} atualizados${r.desativados ? `, ${r.desativados} fora do totem` : ''}.`); rota(); });
}

// ── Aparelhos ──
/** O aviso ao vivo e o relógio só refazem a lista: o que está sendo digitado no formulário fica. */
let relerAparelhos = () => undefined;
async function aparelhos(c) {
  const codigo = new URLSearchParams(location.hash.split('?')[1]).get('codigo') ?? ''; let as = [], novo = null, visto = '', ate = Date.now() + 120_000;
  pintar(c, html`<h1>Aparelhos</h1><div class="bloco" data-vincular></div><div data-ligados></div>`); const bloco = $('[data-vincular]', c), ligados = $('[data-ligados]', c);
  // Nunca deu sinal: ainda está abrindo. Passou do prazo do código, não abriu.
  const situacao = (a) => (a.ligado ? html`<span class="tag ok">Ligado</span>` : a.vistoEm ? html`<span class="tag neutra">Desligado</span> <span class="visto">visto ${quando(a.vistoEm)}</span>` : a.velho ? html`<span class="tag neutra">Ainda não abriu</span> <span class="visto">Desvincule e vincule de novo.</span>` : html`<span class="tag neutra">Ligando…</span>`);
  const ver = async () => {
    const r = await api('GET', P + 'aparelhos'); as = r.aparelhos.map((a) => ({ ...a, velho: a.criadoEm < r.agora - 600_000 }));
    const m = html`${as.length ? html`<div class="bloco rolar"><table class="fichas-cel"><thead><tr><th>Letra</th><th>Nome</th><th>Situação</th><th>Impressora</th><th></th></tr></thead><tbody>${as.map((a) => html`<tr><td class="a-letra"><b>${a.tipo === 'senhas' ? 'TV' : a.letra}</b></td><td class="a-nome"><b>${a.nome}</b></td><td class="a-situacao">${situacao(a)}</td><td class="a-imprime">${a.tipo === 'senhas' ? '' : html`<label class="marca"><input type="checkbox" data-imp="${a.id}" ${a.imprime ? 'checked' : ''}>Imprime</label>`}</td><td class="a-acoes fim"><button class="b m" data-nome="${a.id}">Renomear</button> <button class="b m perigo" data-tira="${a.id}">Desvincular</button></td></tr>`)}</tbody></table></div><p class="nota">A letra abre a senha: o primeiro pedido do dia no aparelho A é A001. Assim duas telas nunca dão a mesma senha.</p>` : ''}`;
    if (String(m) !== visto) { visto = String(m); semPerderFoco(ligados, () => pintar(ligados, m)); } if (novo) pronto();
  };
  const pronto = () => {
    const a = as.find((x) => x.id === novo.id); if (!a) return vincular(); const tv = a.tipo === 'senhas';
    const m = html`<p class="vinculado" role="status"><span class="bola ${a.ligado ? 'certa' : ''}">${a.ligado ? icone(ICONES.certo) : icone(ICONES.relogio)}</span><span><b tabindex="-1">${a.ligado ? `Pronto: ${a.nome} está ${tv ? 'ligada' : 'ligado'}.` : `${a.nome}: vinculado, ligando…`}</b><small>${tv ? 'Ela chama a senha quando você marca o pedido como pronto.' : `As senhas dele começam com ${a.letra}.`}</small></span></p><p class="fila">${tv ? '' : html`<a class="b p" href="#/pedidos?teste">Fazer um pedido de teste</a>`}<button type="button" class="b" data-outro>Vincular outro aparelho</button></p>`;
    if (novo.feito === String(m)) return; const nasceu = !novo.feito; novo.feito = String(m); pintar(bloco, m); $('[data-outro]', bloco).onclick = () => { vincular(); $('[name=codigo]', bloco).focus(); }; if (nasceu) $('[tabindex]', bloco).focus({ preventScroll: true });
  };
  const vincular = (codigo = '') => {
    novo = null; pintar(bloco, html`<h2>Vincular um aparelho</h2><p class="nota">No tablet, computador ou totem, abra <b>${location.origin}/totem/</b> no navegador. Na TV que chama as senhas, abra <b>${location.origin}/senhas/</b>. A tela mostra um código de 6 números.</p><form><div class="lado-a-lado">${campo('Código que aparece na tela', 'codigo', codigo, { obrigatorio: true, dica: '000 000', modo: 'numeric' })}${campo('Nome do aparelho', 'nome', as.length ? '' : 'Entrada', { obrigatorio: true, dica: 'Entrada' })}</div>${marca('Tem impressora: imprimir o cupom em cada pedido', 'imprime', false)}<p><button class="b p">Vincular</button></p></form>`);
    formulario($('form', bloco), async (d) => { novo = await api('POST', P + 'aparelhos', { codigo: d.codigo.replace(/\D/g, ''), nome: d.nome, imprime: Boolean(d.imprime) }); ate = Date.now() + 120_000; if (location.hash.includes('?')) history.replaceState(null, '', '#/aparelhos'); await ver().catch(() => undefined); });
  };
  await ver(); vincular(codigo); relerAparelhos = () => { if (c.isConnected) void ver().catch(() => undefined); };
  // Quem acabou de vincular fica olhando: dois minutos de perto, depois de minuto em minuto, para "Ligado" não envelhecer na tela.
  let vezes = 0; const relogio = setInterval(() => { if (!c.isConnected) clearInterval(relogio); else if (!document.hidden && (Date.now() < ate || ++vezes % 6 === 0)) relerAparelhos(); }, 10_000);
  c.addEventListener('change', async (e) => { const i = e.target.closest('[data-imp]'); if (i) await api('PATCH', `${P}aparelhos/${i.dataset.imp}`, { imprime: i.checked }).catch((erro) => { i.checked = !i.checked; avisar(erro.message); }); });
  c.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tira]'), n = e.target.closest('[data-nome]'); const a = as.find((x) => x.id === (t?.dataset.tira ?? n?.dataset.nome));
    if (t && await confirmar(`Desvincular ${a.nome}?`, 'Ele para de vender na hora e volta a mostrar o código. Se estiver sem internet, espere os pedidos dele chegarem antes.', 'Desvincular')) { try { await api('DELETE', `${P}aparelhos/${a.id}`); } catch (erro) { avisar(erro.message); } relerAparelhos(); }
    if (n) { abrir(html`<form><h2>Nome do aparelho</h2>${campo('Nome', 'nome', a.nome, { obrigatorio: true })}<p class="fila"><button class="b p">Salvar</button><button type="button" class="b" data-fechar>Voltar</button></p></form>`, 'pergunta'); formulario($('form', janela), async (d) => { await api('PATCH', `${P}aparelhos/${a.id}`, d); fechar(); relerAparelhos(); }); }
  });
}

// ── Conexão com o PDV ──
const MODELO = JSON.stringify({ pedido: '{{pedido.senha}}', cliente: '{{pedido.cliente.nome}}', total: '{{pedido.total}}', produtos: { $cada: 'pedido.itens', $como: 'item', $modelo: { codigo: '{{item.codigo}}', qtde: '{{item.quantidade}}', valor: '{{item.precoUnitario}}' } } }, null, 2);
async function conexao(c) {
  loja = await lerLoja(); const k = loja.conector; const g = k.tipo === 'generico' ? k : {}; const cat = g.catalogo ?? {}, ped = g.pedido ?? {}, cs = cat.campos ?? {}, au = g.autenticacao;
  const op = (v, t, d) => html`<label><span class="fila"><input type="radio" name="tipo" value="${v}" ${k.tipo === v ? 'checked' : ''}><b>${t}</b></span><small>${d}</small></label>`;
  pintar(c, html`<h1>Conexão com o PDV</h1><form data-con><div class="escolhas">${op('cupom', 'Não uso outro sistema, ou uso com leitor de código', 'Os pedidos chegam neste painel. Se o caixa tem leitor, o totem também imprime ou mostra o código de barras de cada produto.')}${op('modufy', 'Uso o Modufy', 'O cardápio vem sozinho e o pedido cai na cozinha e no caixa. Informe a loja e o cardápio.')}${op('generico', 'Meu sistema tem integração', 'O totem busca os produtos nele e manda os pedidos para ele. Peça ajuda ao suporte dele para preencher.')}</div>
    <div class="bloco" data-de="cupom"><h2>Para quem usa leitor no caixa</h2><p class="nota">Cadastre os produtos com o mesmo código de barras do seu sistema, um a um ou pela planilha. Se o totem não tem impressora, o caixa abre o pedido neste painel e lê os códigos na tela. Não usa leitor? Não precisa mudar nada aqui.</p>${marca('Repetir o código para cada unidade (3 refrigerantes = 3 códigos para ler)', 'repetirCodigo', loja.repetirCodigo)}</div>
    <div class="bloco" data-de="modufy"><h2>Modufy</h2><p class="nota">Copie do link do seu cardápio online: em <b>…/cardapio/minha-loja/principal</b>, a loja é <b>minha-loja</b> e o cardápio é <b>principal</b>.</p>${campo('Endereço do Modufy', 'mApi', k.api, { tipo: 'url', dica: 'https://…' })}<div class="lado-a-lado">${campo('Loja', 'mLoja', k.loja)}${campo('Cardápio', 'mCardapio', k.cardapio)}</div>${campo('Código do totem', 'mCodigo', '', { tipo: 'password', auto: 'new-password', dica: k.codigo ? 'guardado: deixe vazio para manter' : 'totem_…', ajuda: 'No Modufy, abra Cardápio e toque em Gerar código.' })}</div>
    <div data-de="generico" class="bloco"><h2>Integração com o seu sistema</h2><p class="nota">Abra esta página junto com o suporte do seu sistema: é ele quem sabe os endereços e as chaves. Preencha um dos dois lados ou os dois.${loja.redeLocal ? '' : ' Os endereços precisam estar na internet. Se o sistema só funciona dentro da loja, fale com quem instalou o totem.'}</p>
      <div class="lado-a-lado">${campo('Onde vai a chave', 'aCab', au?.cabecalho ?? '', { dica: 'Authorization', ajuda: 'O nome do cabeçalho. Vazio se não pede chave.' })}${campo('Chave', 'aVal', '', { tipo: 'password', auto: 'new-password', dica: au ? 'guardada: deixe vazio para manter' : 'Bearer …' })}${lista('Preços em', 'precoEm', g.precoEm ?? 'reais', [['reais', 'Reais (12.90)'], ['centavos', 'Centavos (1290)']])}</div>
      <h3>Produtos que vêm do PDV</h3>${campo('Endereço que lista os produtos', 'cUrl', cat.url, { tipo: 'url', dica: 'https://meupdv.com.br/api/produtos', ajuda: 'Vazio: você cadastra os produtos aqui.' })}<div class="lado-a-lado">${campo('Onde está a lista', 'cLista', cat.lista, { dica: 'dados.itens', ajuda: 'Vazio se a resposta já é a lista.' })}${[['id', 'Identificador', 'id'], ['nome', 'Nome', 'nome'], ['preco', 'Preço', 'preco'], ['categoria', 'Categoria', ''], ['codigo', 'Código de barras', ''], ['descricao', 'Descrição', ''], ['imagem', 'Foto (endereço)', ''], ['disponivel', 'À venda (sim ou não)', '']].map(([n, t, d]) => campo(t, `f_${n}`, cs[n] ?? d, { dica: 'nome do campo' }))}</div>
      <h3>Pedidos que vão para o PDV</h3>${campo('Endereço que recebe os pedidos', 'pUrl', ped.url, { tipo: 'url', dica: 'https://meupdv.com.br/api/pedidos', ajuda: 'Vazio: o caixa lê o cupom.' })}<div class="lado-a-lado">${campo('Onde vem o número do pedido na resposta', 'pNumero', ped.numero, { dica: 'dados.numero' })}${campo('Segredo da assinatura', 'assinatura', '', { tipo: 'password', auto: 'new-password', dica: g.assinatura ? 'guardado: deixe vazio para manter' : 'opcional', ajuda: 'Para o PDV conferir que o pedido veio daqui.' })}</div>${marca('O PDV reconhece pedido repetido pelo identificador (posso tentar de novo sozinho quando ele não responde)', 'pRepete', ped.reconheceRepetido)}
      <details ${ped.modelo ? 'open' : ''}><summary><b>O PDV exige outro formato de pedido</b></summary><label>Modelo<small>JSON com os nomes que o seu PDV usa. Vazio: enviamos o formato padrão.</small><textarea name="pModelo" spellcheck="false">${ped.modelo ? JSON.stringify(ped.modelo, null, 2) : ''}</textarea></label><p><button type="button" class="b m" data-exemplo>Usar um exemplo</button></p></details></div>
    <p><button class="b p" data-salva>Salvar</button></p></form>`);
  const f = $('form', c); const mostrar = () => { const t = f.elements.tipo.value; f.querySelectorAll('[data-de]').forEach((d) => { d.hidden = d.dataset.de !== t; }); /* Sem outro sistema não há o que testar. */ $('[data-salva]', f).textContent = t === 'cupom' ? 'Salvar' : 'Testar e salvar'; }; mostrar(); f.addEventListener('change', mostrar);
  $('[data-exemplo]', f).onclick = () => { f.elements.pModelo.value = MODELO; };
  formulario(f, async (d) => {
    let corpo = { tipo: d.tipo };
    if (d.tipo === 'cupom') await api('PATCH', P + 'loja', { repetirCodigo: Boolean(d.repetirCodigo) });
    if (d.tipo === 'modufy') corpo = { tipo: 'modufy', api: d.mApi.trim(), loja: d.mLoja.trim(), cardapio: d.mCardapio.trim(), ...(d.mCodigo.trim() ? { codigo: d.mCodigo.trim() } : {}) };
    if (d.tipo === 'generico') {
      let modelo = null; if (d.pModelo.trim()) { try { modelo = JSON.parse(d.pModelo); } catch { throw new Error('O modelo do pedido não é um JSON válido. Confira vírgulas e aspas.'); } }
      const campos = Object.fromEntries(Object.entries(d).filter(([n, v]) => n.startsWith('f_') && v.trim()).map(([n, v]) => [n.slice(2), v.trim()]));
      corpo = { tipo: 'generico', precoEm: d.precoEm, autenticacao: d.aCab.trim() ? { cabecalho: d.aCab.trim(), ...(d.aVal ? { valor: d.aVal } : {}) } : null, ...(d.assinatura ? { assinatura: d.assinatura } : {}), catalogo: d.cUrl.trim() ? { url: d.cUrl.trim(), lista: d.cLista.trim(), campos } : null, pedido: d.pUrl.trim() ? { url: d.pUrl.trim(), modelo, numero: d.pNumero.trim(), reconheceRepetido: Boolean(d.pRepete) } : null };
    }
    if (loja.importa && corpo.tipo !== k.tipo && !await confirmar('Trocar a conexão?', 'Os produtos que vieram do PDV atual saem do totem.', 'Trocar')) return;
    await api('PUT', P + 'conector', corpo, { tempo: 60_000 }); loja = await lerLoja(); avisar(loja.importa ? 'Conectado. Os produtos já estão no totem.' : 'Salvo.'); rota();
  });
}

// ── Pix ──
async function pix(c) {
  loja = await lerLoja();
  pintar(c, html`<h1>Pix</h1>${loja.pixDoPdv ? html`<div class="bloco"><p class="${loja.pixAtivo ? 'bom' : 'atencao'}">${loja.pixAtivo ? 'O Pix é o do seu PDV. O dinheiro cai na conta configurada lá e a confirmação aparece no totem.' : 'O Pix vem do seu PDV, e ele ainda não está ligado lá. Configure um recebimento que confirme sozinho.'}</p></div>` : html`<div class="bloco"><h2>Mercado Pago</h2>${loja.pix ? html`<p class="${loja.pix.teste ? 'atencao' : 'bom'}">${loja.pix.teste ? 'Credencial de teste: nenhum dinheiro de verdade entra.' : `Ligado na conta ${loja.pix.conta}.`}</p>` : html`<p class="nota">O cliente aponta a câmera, paga, e o totem confirma sozinho. O dinheiro cai na sua conta.</p>`}<form>${loja.pix ? '' : html`<ol class="passos"><li><a href="https://www.mercadopago.com.br/developers/panel/app" target="_blank" rel="noopener noreferrer">Abra as suas integrações no Mercado Pago</a> e entre com a conta que vai receber. Ela precisa ter uma chave Pix cadastrada.</li><li>Toque em <b>Criar aplicação</b>, dê o nome Totem e escolha pagamentos online.</li><li>Dentro dela, abra <b>Credenciais de produção</b> e copie o <b>Access Token</b>.</li><li>Cole aqui embaixo e toque em Ligar o Pix.</li></ol>`}${campo('Chave de recebimento do Mercado Pago', 'token', '', { tipo: 'password', obrigatorio: true, auto: 'new-password', dica: 'APP_USR-…', ajuda: 'É comprida e começa com APP_USR. Fica guardada com segredo: ninguém vê de novo.' })}<p class="fila"><button class="b p">${loja.pix ? 'Trocar' : 'Ligar o Pix'}</button>${loja.pix ? html`<button type="button" class="b perigo" data-tira>Desligar</button>` : ''}</p></form></div>`}`);
  if ($('form', c)) formulario($('form', c), async (d) => { await api('PUT', P + 'pix', { token: d.token.trim() }, { tempo: 40_000 }); avisar('Pix ligado.'); rota(); });
  if ($('[data-tira]', c)) $('[data-tira]', c).onclick = async () => { if (await confirmar('Desligar o Pix?', 'O totem passa a oferecer só o pagamento no caixa.', 'Desligar')) { try { await api('DELETE', P + 'pix'); } catch (e) { avisar(e.message); } rota(); } };
}

// ── Identidade visual ──
async function aIdentidade(c) {
  loja = await lerLoja(); const previa = await api('GET', P + 'previa');
  pintar(c, html`<div class="topo"><h1>Identidade visual</h1></div><p class="nota">O logo, a cor e as fotos da loja vestem o totem inteiro e a TV de senhas. O que você muda aparece na prévia; o totem só muda quando você salva.</p><div data-editor></div>`);
  identidade($('[data-editor]', c), { loja, previa, salvar: async (campos, imagens) => {
    const enderecos = {}; for (const [qual, x] of Object.entries(imagens)) enderecos[qual] = x ? (await api('POST', P + 'imagens', x, { tipo: x.type, tempo: 60_000 })).imagem : null;
    await api('PATCH', P + 'loja', { ...campos, ...enderecos }); loja = await lerLoja(); aplicarMarca(loja); menu(); return loja;
  } });
}

// ── Loja ──
async function aLoja(c) {
  loja = await lerLoja();
  pintar(c, html`<h1>Loja e atendimento</h1><form data-loja class="bloco"><p class="nota">Nome, logo, cor e fotos ficam em <a href="#/identidade">Identidade visual</a>.</p>
    <div class="lado-a-lado">${lista('Tipo de loja', 'modo', loja.modo, [['comida', 'Comida: cardápio e senha'], ['varejo', 'Varejo: passa os produtos no leitor']])}${lista('Nome do cliente', 'nomeCliente', loja.nomeCliente, [['nao', 'Não perguntar'], ['opcional', 'Oferecer na hora de pagar'], ['obrigatorio', 'Sempre exigir']])}${campo('Segundos parado até perguntar “Ainda está aí?”', 'ociosidadeS', loja.ociosidadeS, { tipo: 'number', min: 20, max: 600 })}</div>${campo('Mensagem no fim do cupom', 'rodape', loja.rodape)}${marca('Perguntar se é para comer aqui ou levar', 'perguntarConsumo', loja.perguntarConsumo)}${marca('Aceitar pagamento no caixa', 'caixa', loja.caixa)}${marca('Sugerir o que combina com o pedido', 'sugerir', loja.sugerir)}${marca('Deixar o cliente escrever observação (sem cebola)', 'observacoes', loja.observacoes)}${marca('Mostrar o tempo de espera, calculado pelos últimos pedidos prontos', 'mostrarEspera', loja.mostrarEspera)}<h3>Horário de funcionamento</h3><div data-h></div><p><button class="b p">Salvar</button></p></form>
    <div class="bloco"><h2>Trocar a senha</h2><form data-senha><div class="lado-a-lado">${campo('Senha atual', 'atual', '', { tipo: 'password', obrigatorio: true, auto: 'current-password' })}${campo('Senha nova', 'nova', '', { tipo: 'password', obrigatorio: true, auto: 'new-password', ajuda: 'Pelo menos 10 caracteres.' })}</div><p><button class="b">Trocar a senha</button></p></form></div>`);
  const f = $('[data-loja]', c); const lerHorarios = horarios($('[data-h]', f), loja.horarios, 'Sempre aberto. Com horário, o totem fecha e abre sozinho.');
  formulario(f, async (d) => { await api('PATCH', P + 'loja', { modo: d.modo, nomeCliente: d.nomeCliente, ociosidadeS: Number(d.ociosidadeS), rodape: d.rodape, perguntarConsumo: Boolean(d.perguntarConsumo), caixa: Boolean(d.caixa), sugerir: Boolean(d.sugerir), observacoes: Boolean(d.observacoes), mostrarEspera: Boolean(d.mostrarEspera), horarios: lerHorarios() }); loja = await lerLoja(); avisar('Salvo. O totem já mudou.'); rota(); });
  formulario($('[data-senha]', c), async (d, x) => { await api('POST', P + 'senha', d); x.reset(); avisar('Senha trocada. As outras sessões saíram.'); });
}
vestirListas();
void comecar();
