import { $, api, aplicarMarca, html, pintar, reais, tirarFundo } from '/comum/util.js';
import { comoTexto, identidade } from '/comum/identidade.js';
import { aDescontar, codigos, imprimir } from '/comum/cupom.js';
import { vestirListas } from '/comum/vidro.js';
import { numeros } from '/painel/numeros.js';
import { promocoes } from '/painel/promocoes.js';
import { abrir, avisar, campo, confirmar, emCentavos, emReais, fechar, formulario, hora, horarioDito, horarios, janela, lista, marca, quando, quandoSair } from '/painel/pecas.js';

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
    pintar(app, html`<div class="entrada"><div class="faixa noite"><p class="pilula">Painel do totem</p><h1>Seu totem, <em>no seu PDV.</em></h1><p>Vincule qualquer tela de toque e receba os pedidos no caixa que você já usa.</p></div><form><h2>${criar ? 'Criar a loja' : 'Entrar'}</h2>${criar ? html`${campo('Código de instalação', 'codigoInstalacao', '', { obrigatorio: true, ajuda: 'Aparece no terminal na primeira vez que o servidor liga.' })}${campo('Nome da loja', 'nome', '', { obrigatorio: true, auto: 'organization' })}` : ''}${campo('E-mail', 'email', '', { tipo: 'email', obrigatorio: true, auto: 'username' })}${campo('Senha', 'senha', '', { tipo: 'password', obrigatorio: true, auto: criar ? 'new-password' : 'current-password', ajuda: criar ? 'Pelo menos 10 caracteres.' : '' })}<button class="b p">${criar ? 'Criar a loja' : 'Entrar'}</button><button type="button" class="b" data-troca>${criar ? 'Já tenho loja' : 'Criar outra loja'}</button></form></div>`);
    $('[data-troca]').onclick = () => { criar = !criar; pintarEntrada(); };
    formulario($('form'), async (d) => { await api('POST', P + (criar ? 'cadastro' : 'entrar'), d); if (criar) location.hash = '#/conexao'; await comecar(); });
  };
  pintarEntrada();
}
function sair() { eventos?.close(); eventos = null; loja = null; fechar(); void telaEntrada(); }

quandoSair(() => loja && sair());

// ── Casca ──
const PAGINAS = { pedidos: ['Pedidos', pedidos], numeros: ['Números e dicas', numeros], produtos: ['Produtos', produtos], promocoes: ['Promoções', (c) => promocoes(c, loja, rota)], aparelhos: ['Aparelhos', aparelhos], conexao: ['Conexão com o PDV', conexao], pix: ['Pix', pix], identidade: ['Identidade visual', aIdentidade], loja: ['Loja e atendimento', aLoja] };
const pagina = () => (location.hash.slice(2).split('?')[0] in PAGINAS ? location.hash.slice(2).split('?')[0] : 'pedidos');
let vez = 0, busca = '';
/** `quieta`: atualiza sem apagar a tela antes, para quem está usando. */
async function rota(quieta = false) {
  if (!loja) return; const id = pagina(), minha = ++vez;
  if (!$('.casca')) { pintar(app, html`<div class="casca"><nav class="menu" aria-label="Painel"></nav><main class="conteudo"></main></div>`); }
  menu();
  const c = $('.conteudo'); if (quieta !== true) c.replaceChildren(); document.title = `${PAGINAS[id][0]} · ${loja.nome}`;
  try { const alvo = document.createElement('div'); alvo.style.display = 'contents'; await PAGINAS[id][1](alvo); if (minha === vez) { const procurando = document.activeElement?.matches('.conteudo [type=search]'); c.replaceChildren(alvo); if (procurando) $('[type=search]', c)?.focus(); } } catch (e) { if (e.status === 401) return sair(); if (minha === vez) pintar(c, html`<p class="falha">${e.message}</p>`); }
}
function menu() { const id = pagina(); pintar($('.menu'), html`<strong data-letra="${loja.nome.trim().slice(0, 1).toUpperCase()}">${loja.nome}</strong>${Object.entries(PAGINAS).map(([k, [t]]) => html`<a href="#/${k}" ${k === id ? 'aria-current=page' : ''}>${t}${k === 'pedidos' && problemas ? html`<span class="conta" aria-label="${problemas} com falha">${problemas}</span>` : ''}</a>`)}<button type="button">Sair</button>`); $('.menu button').onclick = async () => { await api('POST', P + 'sair', {}).catch(() => undefined); sair(); }; }
addEventListener('hashchange', () => { busca = ''; void rota(); });
/** `dados.pedidos` é sempre hoje (o do servidor); `dados.visto`, o dia que está na tela. */
async function contar() { const r = await api('GET', P + 'pedidos'); if (!loja) return; anunciar(r.pedidos); dados.pedidos = r; loja.hoje = r.hoje; if (!diaVisto) dados.visto = r; problemas = r.problemas.length; if ($('.menu')) menu(); }
async function atualizarPedidos() {
  // Sessão vencida não pode parecer um dia sem movimento: volta para a tela de entrar.
  try { await contar(); } catch (e) { if (e.status === 401 && loja) sair(); }
  if (!loja) return; const dia = diaVisto;
  if (dia) { const r = await api('GET', `${P}pedidos?dia=${dia}`).catch(() => null); if (r && diaVisto === dia) dados.visto = r; }
  if (pagina() === 'pedidos') listarPedidos();
}
function ouvir() {
  if (eventos) return; eventos = new EventSource(P + 'eventos'); let t;
  eventos.addEventListener('pedido', (e) => { const { novo, id } = JSON.parse(e.data); if (novo) novos.add(id); clearTimeout(t); t = setTimeout(atualizarPedidos, 150); });
  eventos.addEventListener('loja', async () => { loja = await lerLoja().catch(() => loja); const digitando = pagina() === 'aparelhos' && [...document.querySelectorAll('.conteudo form input')].some((i) => (i.type === 'checkbox' ? i.checked !== i.defaultChecked : i.value !== i.defaultValue)); if (['produtos', 'aparelhos'].includes(pagina()) && !janela.open && !digitando) rota(true); });
  // Conexão que voltou pode ter perdido pedido no meio.
  eventos.onopen = () => void atualizarPedidos();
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
async function produtos(c) {
  const cat = dados.catalogo = await api('GET', P + 'catalogo'); const deFora = loja.importa;
  pintar(c, html`<div class="topo"><h1>Produtos</h1><div class="fila">${deFora ? html`<button class="b p" data-sinc>Atualizar agora</button>` : ''}${loja.soDoPdv ? '' : html`<button class="b ${deFora ? '' : 'p'}" data-novo>Novo produto</button><button class="b" data-planilha>Importar planilha</button>`}<button class="b" data-categorias>${loja.soDoPdv ? 'Horário das categorias' : 'Categorias'}</button></div></div>
    ${deFora ? html`<p class="${loja.sincronia?.erro ? 'falha' : 'nota'}">${loja.sincronia?.erro ? `A última atualização falhou: ${loja.sincronia.erro}` : `Os produtos vêm do seu PDV. Preço, nome e adicionais mudam lá.${loja.soDoPdv ? '' : ' O que você cadastra aqui aparece junto, e dá lugar ao do PDV quando o código é o mesmo.'} Última atualização: ${quando(loja.sincronia?.em)}.`}</p>` : ''}
    ${cat.produtos.length ? html`<input type="search" placeholder="Procurar por nome ou código" aria-label="Procurar"><div class="bloco rolar"><table><thead><tr><th></th><th>Produto</th><th>Categoria</th><th>Código</th><th class="fim">Preço</th><th>No totem</th><th></th></tr></thead><tbody></tbody></table></div>` : html`<div class="bloco"><h2>${deFora ? 'Nada veio do PDV ainda' : 'Cadastre ou importe seus produtos'}</h2><p class="nota">${deFora ? 'Confira a conexão com o PDV.' : 'A planilha é o jeito mais rápido: exporte os produtos do seu PDV em CSV, com nome, preço e código de barras.'}</p></div>`}`);
  const vende = (p) => p.disponivel && !p.pausado && p.estoque !== 0;
  const corpo = $('tbody', c); const listar = (q = '') => { const t = q.toLowerCase(); const ps = cat.produtos.filter((p) => !t || p.nome.toLowerCase().includes(t) || p.codigo?.includes(t)); pintar(corpo, html`${ps.slice(0, 300).map((p) => html`<tr class="${vende(p) ? '' : 'fora'}"><td>${p.imagem ? html`<img src="${p.imagem}" alt="" loading="lazy">` : ''}</td><td><b>${p.nome}</b>${p.destaque ? html` <span class="tag">Destaque</span>` : ''}${p.estoque !== null ? html` <span class="tag ${p.estoque ? 'neutra' : 'ruim'}">${p.estoque ? `Restam ${p.estoque}` : 'Acabou'}</span>` : ''}</td><td>${cat.categorias.find((x) => x.id === p.categoria_id)?.nome ?? ''}</td><td>${p.codigo ?? ''}</td><td class="fim">${reais(p.preco)}</td><td>${p.externo && !p.disponivel ? 'Em falta no PDV' : html`<label class="marca"><input type="checkbox" data-disp="${p.id}" ${p.disponivel && !p.pausado ? 'checked' : ''} aria-label="À venda: ${p.nome}">À venda</label>`}</td><td class="fim"><button class="b m" data-editar="${p.id}">Editar</button></td></tr>`)}${ps.length > 300 ? html`<tr><td colspan="7">Mostrando 300 de ${ps.length}. Use a busca.</td></tr>` : ''}`); };
  if (corpo) { const procura = $('[type=search]', c); procura.value = busca; listar(busca); procura.oninput = () => { busca = procura.value; listar(busca); }; corpo.onchange = async (e) => { const i = e.target.closest('[data-disp]'); if (!i) return; const p = cat.produtos.find((x) => x.id === i.dataset.disp); try { await api('PATCH', `${P}produtos/${p.id}`, p.externo ? { pausado: !i.checked } : { disponivel: i.checked, pausado: false }); if (!p.externo) p.disponivel = i.checked ? 1 : 0; p.pausado = p.externo && !i.checked ? 1 : 0; i.closest('tr').classList.toggle('fora', !vende(p)); } catch (erro) { i.checked = !i.checked; avisar(erro.message); } }; corpo.onclick = (e) => { const b = e.target.closest('[data-editar]'); if (b) editarProduto(cat.produtos.find((p) => p.id === b.dataset.editar)); }; }
  c.addEventListener('click', async (e) => {
    if (e.target.closest('[data-novo]')) editarProduto(null); else if (e.target.closest('[data-planilha]')) planilha(); else if (e.target.closest('[data-categorias]')) editarCategorias();
    else if (e.target.closest('[data-sinc]')) { e.target.disabled = true; try { const r = await api('POST', P + 'conector/sincronizar', {}, { tempo: 60_000 }); avisar(`Pronto: ${r.sincronia.produtos} produtos.`); } catch (erro) { avisar(erro.message); } loja = await lerLoja(); rota(); }
  });
}
function editarProduto(p) {
  const deFora = Boolean(p?.externo); const cat = dados.catalogo; let grupos = structuredClone(p?.adicionais ?? []);
  abrir(html`<form><h2>${p ? p.nome : 'Novo produto'}</h2>${deFora ? '' : html`${campo('Nome', 'nome', p?.nome, { obrigatorio: true })}<div class="lado-a-lado">${campo('Preço', 'preco', p ? emReais(p.preco) : '', { obrigatorio: true, dica: '12,90' })}${lista('Categoria', 'categoriaId', p?.categoria_id, [['', 'Sem categoria'], ...cat.categorias.map((x) => [x.id, x.nome])])}${campo('Código de barras', 'codigo', p?.codigo, { ajuda: 'O mesmo do seu PDV.' })}</div>${campo('Descrição', 'descricao', p?.descricao)}<div data-grupos></div><p><button type="button" class="b m" data-mais-grupo>Colocar adicionais ou escolhas</button></p>`}
    <div class="lado-a-lado">${campo('Quantos restam', 'estoque', p?.estoque ?? '', { tipo: 'number', min: '0', ajuda: 'Vazio: não conta. Com número, cada venda desconta e o produto sai sozinho quando acaba.' })}</div>${marca('Dar destaque: aparece primeiro e nas sugestões', 'destaque', p?.destaque)}<fieldset class="fila">${cat.etiquetas.map((e) => marca(e[0].toUpperCase() + e.slice(1), `e_${e}`, p?.etiquetas.includes(e)))}</fieldset>
    <div class="foto-nova"><label>Foto<small>JPG, PNG ou WebP. Em fundo liso, de preferência branco, a comida sai recortada e fica bem maior no totem.</small><input type="file" name="foto" accept="image/jpeg,image/png,image/webp"></label><div data-foto hidden><span class="foto-ve"><img alt="Como a foto vai ficar"></span><span><span data-foto-diz role="status"></span><label class="marca" data-foto-corta><input type="checkbox" name="recortar" checked>Tirar o fundo</label><label class="marca" data-foto-furos><input type="checkbox" name="furos">Tirar também o fundo que aparece dentro dos furos</label></span></div></div><p class="fila"><button class="b p">Salvar</button><button type="button" class="b" data-fechar>Voltar</button>${p && !deFora ? html`<button type="button" class="b perigo" data-apagar>Apagar</button>` : ''}</p></form>`);
  const f = $('form', janela);
  const ler = () => { grupos = [...f.querySelectorAll('.grupo')].map((g) => ({ id: g.dataset.id || undefined, nome: $('[data-n]', g).value, min: Number($('[data-min]', g).value), max: Number($('[data-max]', g).value), opcoes: [...g.querySelectorAll('.opcao')].map((o) => ({ id: o.dataset.id || undefined, nome: $('[data-on]', o).value, texto: $('[data-op]', o).value, codigo: $('[data-oc]', o).value.trim() || null })) })); };
  const desenhar = () => { const d = $('[data-grupos]', f); if (d) pintar(d, grupos.map((g, i) => html`<div class="grupo" data-id="${g.id ?? ''}"><div class="cab"><label>Título<input data-n value="${g.nome}" placeholder="Extras" required></label><label>Mínimo<input data-min type="number" min="0" max="20" value="${g.min}"></label><label>Máximo<input data-max type="number" min="1" max="20" value="${g.max}"></label><button type="button" class="b m perigo" data-tira="${i}">Tirar</button></div>${g.opcoes.map((o, j) => html`<div class="opcao" data-id="${o.id ?? ''}"><input data-on value="${o.nome}" placeholder="Bacon" aria-label="Opção" required><input data-op value="${o.texto ?? emReais(o.preco ?? 0)}" aria-label="Preço a mais"><input data-oc value="${o.codigo ?? ''}" placeholder="Código" aria-label="Código de barras"><button type="button" class="b m" data-tira="${i}" data-op-i="${j}" aria-label="Tirar opção">×</button></div>`)}<p><button type="button" class="b m" data-mais="${i}">Mais uma opção</button></p></div>`)); };
  desenhar();
  f.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if ('maisGrupo' in b.dataset) { ler(); grupos.push({ nome: '', min: 0, max: 1, opcoes: [{ nome: '', preco: 0 }] }); desenhar(); } else if (b.dataset.mais) { ler(); grupos[b.dataset.mais].opcoes.push({ nome: '', preco: 0 }); desenhar(); } else if (b.dataset.tira) { ler(); if (b.dataset.opI !== undefined) grupos[b.dataset.tira].opcoes.splice(b.dataset.opI, 1); else grupos.splice(b.dataset.tira, 1); desenhar(); } else if ('apagar' in b.dataset && await confirmar(`Apagar ${p.nome}?`, 'Ele sai do totem na hora. Os pedidos antigos continuam guardados.', 'Apagar')) { try { await api('DELETE', `${P}produtos/${p.id}`); } catch (erro) { avisar(erro.message); } rota(); }
  });
  let salvo = p?.id, pronta = null, vezFoto = 0; const nova = $('[data-foto]', f);
  /** Mostra a foto como ela vai sair no totem, antes de salvar. Foto grande demora: só vale a última que a pessoa escolheu. */
  const escolhida = (x) => (x.solta && f.elements.recortar.checked ? (f.elements.furos.checked && x.vazada) || x.solta : x.cheia);
  const verFoto = async () => {
    const minha = ++vezFoto, arquivo = f.elements.foto.files[0]; pronta = null; if (!arquivo) { nova.hidden = true; return; }
    const tenta = reduzir(arquivo, 900); tenta.catch(() => undefined); pronta = tenta;
    try { const x = await tenta; if (minha !== vezFoto) return; const usa = escolhida(x), solta = usa !== x.cheia; $('img', nova).src = await comoTexto(usa); nova.hidden = false; nova.dataset.solta = solta; $('[data-foto-corta]', nova).hidden = !x.solta; $('[data-foto-furos]', nova).hidden = !(solta && x.vazada); $('[data-foto-diz]', nova).textContent = !x.solta ? 'Não deu para separar a comida do fundo com segurança, então a foto vai inteira.' : solta ? 'O fundo saiu sozinho. Se o contorno não ficou bom, desligue.' : 'A foto vai inteira, com o fundo.'; } catch (e) { if (minha === vezFoto) { nova.hidden = true; avisar(e.message); } }
  };
  // Foto nova começa sempre pela tentativa de recorte: o "não" valia só para a anterior.
  f.elements.foto.onchange = () => { f.elements.recortar.checked = true; f.elements.furos.checked = false; return verFoto(); }; f.elements.recortar.onchange = f.elements.furos.onchange = verFoto;
  // A venda mudou a contagem com a janela aberta: ao fechar, a lista se atualiza, e abrir de novo mostra o número certo.
  const mudar = (corpo) => api('PATCH', `${P}produtos/${salvo}`, corpo).catch((e) => { if (e.codigo === 'ESTOQUE_MUDOU') janela.addEventListener('close', () => void rota(true), { once: true }); throw e; });
  formulario(f, async (d) => {
    const resta = d.estoque === '' ? null : Number(d.estoque), restava = p?.estoque ?? null;
    // Só manda a contagem se ela foi mexida, e com o número que estava na tela: o totem pode ter vendido enquanto isso.
    const daqui = { destaque: Boolean(d.destaque), ...(resta !== restava ? { estoque: resta, ...(p ? { estoqueVisto: restava } : {}) } : {}), etiquetas: cat.etiquetas.filter((e) => d[`e_${e}`]) };
    // A foto que não abre avisa antes de salvar metade.
    const feita = d.foto?.size ? await (pronta ?? reduzir(d.foto, 900)) : null, foto = feita && escolhida(feita), solta = Boolean(feita) && foto !== feita.cheia;
    if (deFora) await mudar(daqui);
    if (!deFora) { ler(); const corpo = { ...daqui, nome: d.nome, preco: emCentavos(d.preco), categoriaId: d.categoriaId || null, codigo: d.codigo.trim() || null, descricao: d.descricao, adicionais: grupos.map((g) => ({ ...g, opcoes: g.opcoes.map(({ texto, ...o }) => ({ ...o, preco: emCentavos(texto || '0') })) })) }; if (salvo) await mudar(corpo); else salvo = (await api('POST', P + 'produtos', corpo)).id; }
    if (p) p.estoque = resta; // se a foto falhar, a próxima tentativa parte do que já ficou salvo
    if (foto) await api('PUT', `${P}produtos/${salvo}/imagem${solta ? '?recorte=1' : ''}`, foto, { tipo: foto.type, tempo: 60_000 });
    fechar(); avisar('Salvo.'); rota();
  });
}
async function reduzir(arquivo, lado, tipo = 'image/jpeg') {
  const i = await createImageBitmap(arquivo).catch(() => { throw new Error('Não consegui abrir essa foto. Use JPG, PNG ou WebP.'); }); const k = Math.min(1, lado / Math.max(i.width, i.height)); const t = document.createElement('canvas'); t.width = Math.max(1, Math.round(i.width * k)); t.height = Math.max(1, Math.round(i.height * k)); const x = t.getContext('2d'); if (tipo === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height); } x.drawImage(i, 0, 0, t.width, t.height);
  const vira = (c, como, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Não consegui preparar essa foto. Tente outra.'))), como, q));
  const solta = document.createElement('canvas'), y = solta.getContext('2d', { willReadFrequently: true });
  // O Safari não escreve WebP e devolve PNG: serve do mesmo jeito, só é maior.
  const recorta = async (furos) => { solta.width = t.width; solta.height = t.height; y.drawImage(i, 0, 0, t.width, t.height); const pontos = y.getImageData(0, 0, t.width, t.height), onde = tirarFundo(pontos, { furos }); if (!onde) return {}; y.putImageData(pontos, 0, 0); const so = y.getImageData(...onde.caixa); solta.width = so.width; solta.height = so.height; y.putImageData(so, 0, 0); return { foto: await vira(solta, 'image/webp', .88), ilhas: onde.ilhas }; };
  const inteira = await recorta(false), vazada = inteira.ilhas ? await recorta(true) : {};
  return { cheia: await vira(t, tipo, .82), solta: inteira.foto ?? null, vazada: vazada.foto ?? null };
}
function horarioDaCategoria(x) {
  abrir(html`<form><h2>Quando ${x.nome} aparece</h2><div data-h></div><p class="fila"><button class="b p">Salvar</button><button type="button" class="b" data-volta>Voltar</button></p></form>`);
  const ler = horarios($('[data-h]', janela), x.horarios, 'Sempre. Coloque um horário para, por exemplo, o café da manhã sumir depois das 11h.'); $('[data-volta]', janela).onclick = editarCategorias;
  formulario($('form', janela), async () => { await api('PATCH', `${P}categorias/${x.id}`, { horarios: ler() }); dados.catalogo = await api('GET', P + 'catalogo'); editarCategorias(); });
}
function editarCategorias() {
  const cs = dados.catalogo.categorias; const minhas = cs.filter((x) => !x.externo);
  if (loja.soDoPdv) {
    abrir(html`<div class="topo"><h2>Horário das categorias</h2><button class="b" data-fechar>Fechar</button></div><ul class="linhas">${cs.map((x, i) => html`<li class="topo"><span><b>${x.nome}</b><br><small>${x.horarios.length ? horarioDito(x.horarios) : 'sempre'}</small></span><button type="button" class="b m" data-hora="${i}">Mudar</button></li>`)}</ul>`);
    janela.querySelectorAll('[data-hora]').forEach((b) => { b.onclick = () => horarioDaCategoria(cs[b.dataset.hora]); }); return;
  }
  abrir(html`<div class="topo"><h2>Categorias</h2><button class="b" data-fechar>Fechar</button></div><ul>${cs.map((x, i) => (x.externo ? html`<li class="topo"><span><b>${x.nome}</b> <small>do PDV</small></span><button type="button" class="b m" data-hora="${i}">${x.horarios.length ? horarioDito(x.horarios) : 'Horário'}</button></li>` : html`<li class="fila"><form class="fila" data-id="${x.id}"><input name="nome" value="${x.nome}" aria-label="Nome da categoria"><button class="b m">Salvar</button>${minhas.indexOf(x) ? html`<button type="button" class="b m" data-sobe="${minhas.indexOf(x)}" aria-label="Subir ${x.nome}">↑</button>` : ''}<button type="button" class="b m" data-hora="${i}">${x.horarios.length ? horarioDito(x.horarios) : 'Horário'}</button><button type="button" class="b m perigo" data-apaga="${x.id}">Apagar</button></form></li>`))}</ul><form data-nova class="fila"><input name="nome" placeholder="Nova categoria" aria-label="Nova categoria" required><button class="b p">Criar</button></form>`);
  janela.querySelectorAll('[data-hora]').forEach((b) => { b.onclick = () => horarioDaCategoria(cs[b.dataset.hora]); });
  const dePois = async () => { dados.catalogo = await api('GET', P + 'catalogo'); editarCategorias(); rota(); };
  janela.querySelectorAll('form[data-id]').forEach((f) => formulario(f, async (d) => { await api('PATCH', `${P}categorias/${f.dataset.id}`, d); await dePois(); })); formulario($('[data-nova]', janela), async (d) => { await api('POST', P + 'categorias', d); await dePois(); });
  janela.querySelectorAll('[data-apaga]').forEach((b) => { b.onclick = async () => { try { await api('DELETE', `${P}categorias/${b.dataset.apaga}`); await dePois(); } catch (e) { avisar(e.message); } }; });
  janela.querySelectorAll('[data-sobe]').forEach((b) => { b.onclick = async () => { const o = minhas.map((x) => x.id); const i = Number(b.dataset.sobe); [o[i - 1], o[i]] = [o[i], o[i - 1]]; try { await api('PUT', P + 'categorias', { ordem: o }); await dePois(); } catch (e) { avisar(e.message); } }; });
}
function planilha() {
  abrir(html`<form><h2>Importar planilha</h2><p class="nota">Arquivo CSV com as colunas <b>nome</b> e <b>preço</b>. Se tiver, também <b>categoria</b>, <b>código</b> e <b>descrição</b>. Quem tem o mesmo código é atualizado; o resto é criado.</p><label>Arquivo<input type="file" name="arquivo" accept=".csv,.txt,text/csv" required></label><div data-previa></div>${marca('Tirar do totem o que não está na planilha', 'fora', false)}<p class="fila"><button class="b p" disabled>Importar</button><button type="button" class="b" data-fechar>Voltar</button></p></form>`);
  const f = $('form', janela);
  $('[type=file]', f).onchange = async (e) => { const a = e.target.files[0]; const alvo = $('[data-previa]', f); const b = $('.b.p', f); b.disabled = true; if (!a) return; try { const r = await api('POST', P + 'planilha', a, { tipo: 'text/csv' }); b.disabled = r.total === 0; pintar(alvo, html`<p class="${r.quantosProblemas ? 'atencao' : 'bom'}">${r.total} produtos prontos: ${r.novos} novos, ${r.alterados} atualizados${r.quantosProblemas ? `, ${r.quantosProblemas} linhas com problema ficam de fora` : ''}.</p>${r.problemas?.length ? html`<ul class="nota">${r.problemas.slice(0, 8).map((x) => html`<li>Linha ${x.linha}${x.nome ? ` (${x.nome})` : ''}: ${x.motivo}</li>`)}</ul>` : ''}${r.sairiam.quantos ? html`<p class="nota">${r.sairiam.quantos === 1 ? '1 produto do totem não está' : `${r.sairiam.quantos} produtos do totem não estão`} na planilha: ${r.sairiam.nomes.slice(0, 8).join(', ')}${r.sairiam.quantos > 8 ? '…' : ''}. Só saem se você marcar a opção abaixo.</p>` : ''}<div class="rolar"><table>${r.amostra?.map((x) => html`<tr><td>${x.nome}</td><td>${x.categoria ?? ''}</td><td>${x.codigo ?? ''}</td><td class="fim">${reais(x.preco)}</td></tr>`)}</table></div>`); } catch (erro) { pintar(alvo, html`<p class="falha">${erro.message}</p>`); } };
  formulario(f, async (d) => { const r = await api('POST', `${P}planilha?aplicar=1${d.fora ? '&desativarFora=1' : ''}`, d.arquivo, { tipo: 'text/csv', tempo: 60_000 }); fechar(); avisar(`${r.novos} novos, ${r.alterados} atualizados${r.desativados ? `, ${r.desativados} fora do totem` : ''}.`); rota(); });
}

// ── Aparelhos ──
async function aparelhos(c) {
  const r0 = await api('GET', P + 'aparelhos'); const as = r0.aparelhos.map((a) => ({ ...a, online: a.vistoEm > r0.agora - 100_000 })); const codigo = new URLSearchParams(location.hash.split('?')[1]).get('codigo') ?? '';
  pintar(c, html`<h1>Aparelhos</h1><div class="bloco"><h2>Vincular um aparelho</h2><p class="nota">No tablet, computador ou totem, abra <b>${location.origin}/totem/</b> no navegador. Na TV que chama as senhas, abra <b>${location.origin}/senhas/</b>. A tela mostra um código de 6 números.</p><form><div class="lado-a-lado">${campo('Código que aparece na tela', 'codigo', codigo, { obrigatorio: true, dica: '000 000' })}${campo('Nome do aparelho', 'nome', as.length ? '' : 'Entrada', { obrigatorio: true, dica: 'Entrada' })}</div>${marca('Tem impressora: imprimir o cupom em cada pedido', 'imprime', false)}<p><button class="b p">Vincular</button></p></form></div>
    ${as.length ? html`<div class="bloco rolar"><table><thead><tr><th>Letra</th><th>Nome</th><th>Situação</th><th>Impressora</th><th></th></tr></thead><tbody>${as.map((a) => html`<tr><td><b>${a.tipo === 'senhas' ? 'TV' : a.letra}</b></td><td>${a.nome}</td><td>${a.online ? html`<span class="tag ok">Ligado</span>` : html`<span class="tag neutra">Desligado</span> visto ${quando(a.vistoEm)}`}</td><td>${a.tipo === 'senhas' ? '' : html`<label class="marca"><input type="checkbox" data-imp="${a.id}" ${a.imprime ? 'checked' : ''}>Imprime</label>`}</td><td class="fim"><button class="b m" data-nome="${a.id}">Renomear</button> <button class="b m perigo" data-tira="${a.id}">Desvincular</button></td></tr>`)}</tbody></table></div><p class="nota">A letra abre a senha: o primeiro pedido do dia no aparelho A é A001. Assim duas telas nunca dão a mesma senha.</p>` : ''}`);
  formulario($('form', c), async (d) => { const r = await api('POST', P + 'aparelhos', { codigo: d.codigo.replace(/\D/g, ''), nome: d.nome, imprime: Boolean(d.imprime) }); avisar(r.tipo === 'senhas' ? 'TV vinculada. Ela chama a senha quando você marca o pedido como pronto.' : `Vinculado. As senhas dele começam com ${r.letra}.`); if (codigo) history.replaceState(null, '', '#/aparelhos'); rota(); });
  c.addEventListener('change', async (e) => { const i = e.target.closest('[data-imp]'); if (i) await api('PATCH', `${P}aparelhos/${i.dataset.imp}`, { imprime: i.checked }).catch((erro) => { i.checked = !i.checked; avisar(erro.message); }); });
  c.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tira]'), n = e.target.closest('[data-nome]'); const a = as.find((x) => x.id === (t?.dataset.tira ?? n?.dataset.nome));
    if (t && await confirmar(`Desvincular ${a.nome}?`, 'Ele para de vender na hora e volta a mostrar o código. Se estiver sem internet, espere os pedidos dele chegarem antes.', 'Desvincular')) { try { await api('DELETE', `${P}aparelhos/${a.id}`); } catch (erro) { avisar(erro.message); } rota(); }
    if (n) { abrir(html`<form><h2>Nome do aparelho</h2>${campo('Nome', 'nome', a.nome, { obrigatorio: true })}<p class="fila"><button class="b p">Salvar</button><button type="button" class="b" data-fechar>Voltar</button></p></form>`); formulario($('form', janela), async (d) => { await api('PATCH', `${P}aparelhos/${a.id}`, d); fechar(); rota(); }); }
  });
}

// ── Conexão com o PDV ──
const MODELO = JSON.stringify({ pedido: '{{pedido.senha}}', cliente: '{{pedido.cliente.nome}}', total: '{{pedido.total}}', produtos: { $cada: 'pedido.itens', $como: 'item', $modelo: { codigo: '{{item.codigo}}', qtde: '{{item.quantidade}}', valor: '{{item.precoUnitario}}' } } }, null, 2);
async function conexao(c) {
  loja = await lerLoja(); const k = loja.conector; const g = k.tipo === 'generico' ? k : {}; const cat = g.catalogo ?? {}, ped = g.pedido ?? {}, cs = cat.campos ?? {}, au = g.autenticacao;
  const op = (v, t, d) => html`<label><span class="fila"><input type="radio" name="tipo" value="${v}" ${k.tipo === v ? 'checked' : ''}><b>${t}</b></span><small>${d}</small></label>`;
  pintar(c, html`<h1>Conexão com o PDV</h1><form data-con><div class="escolhas">${op('cupom', 'Qualquer PDV, pelo cupom', 'O totem imprime ou mostra um código de barras por produto e o caixa lê com o leitor. Funciona hoje, sem depender de ninguém.')}${op('modufy', 'Modufy', 'O cardápio vem sozinho e o pedido cai na cozinha e no caixa. Informe a loja e o cardápio.')}${op('generico', 'PDV com API', 'Informe os endereços que o seu PDV oferece para listar produtos e receber pedidos.')}</div>
    <div class="bloco" data-de="cupom"><h2>Pelo cupom</h2><p class="nota">Cadastre os produtos com o mesmo código de barras do seu PDV, um a um ou pela planilha. Se o aparelho não tem impressora, o caixa abre o pedido neste painel e lê os códigos na tela.</p>${marca('Repetir o código para cada unidade (3 refrigerantes = 3 códigos para ler)', 'repetirCodigo', loja.repetirCodigo)}</div>
    <div class="bloco" data-de="modufy"><h2>Modufy</h2><p class="nota">Copie do link do seu cardápio online: em <b>…/cardapio/minha-loja/principal</b>, a loja é <b>minha-loja</b> e o cardápio é <b>principal</b>.</p>${campo('Endereço da API do Modufy', 'mApi', k.api, { tipo: 'url', dica: 'https://…' })}<div class="lado-a-lado">${campo('Loja', 'mLoja', k.loja)}${campo('Cardápio', 'mCardapio', k.cardapio)}</div>${campo('Código do totem', 'mCodigo', '', { tipo: 'password', auto: 'new-password', dica: k.codigo ? 'guardado: deixe vazio para manter' : 'totem_…', ajuda: 'No Modufy, abra Cardápio e toque em Gerar código.' })}</div>
    <div data-de="generico" class="bloco"><h2>PDV com API</h2><p class="nota">Preencha um dos dois lados ou os dois. Peça os endereços ao suporte do seu PDV${loja.redeLocal ? '' : '. Eles precisam estar na internet: endereço da rede interna só funciona com o totem instalado na loja e PERMITIR_REDE_LOCAL=1'}.</p>
      <div class="lado-a-lado">${campo('Cabeçalho da chave', 'aCab', au?.cabecalho ?? '', { dica: 'Authorization', ajuda: 'Deixe vazio se a API não pede chave.' })}${campo('Chave', 'aVal', '', { tipo: 'password', auto: 'new-password', dica: au ? 'guardada: deixe vazio para manter' : 'Bearer …' })}${lista('Preços em', 'precoEm', g.precoEm ?? 'reais', [['reais', 'Reais (12.90)'], ['centavos', 'Centavos (1290)']])}</div>
      <h3>Produtos que vêm do PDV</h3>${campo('Endereço que lista os produtos', 'cUrl', cat.url, { tipo: 'url', dica: 'https://meupdv.com.br/api/produtos', ajuda: 'Vazio: você cadastra os produtos aqui.' })}<div class="lado-a-lado">${campo('Onde está a lista', 'cLista', cat.lista, { dica: 'dados.itens', ajuda: 'Vazio se a resposta já é a lista.' })}${[['id', 'Identificador', 'id'], ['nome', 'Nome', 'nome'], ['preco', 'Preço', 'preco'], ['categoria', 'Categoria', ''], ['codigo', 'Código de barras', ''], ['descricao', 'Descrição', ''], ['imagem', 'Foto (endereço)', ''], ['disponivel', 'À venda (sim ou não)', '']].map(([n, t, d]) => campo(t, `f_${n}`, cs[n] ?? d, { dica: 'nome do campo' }))}</div>
      <h3>Pedidos que vão para o PDV</h3>${campo('Endereço que recebe os pedidos', 'pUrl', ped.url, { tipo: 'url', dica: 'https://meupdv.com.br/api/pedidos', ajuda: 'Vazio: o caixa lê o cupom.' })}<div class="lado-a-lado">${campo('Onde vem o número do pedido na resposta', 'pNumero', ped.numero, { dica: 'dados.numero' })}${campo('Segredo da assinatura', 'assinatura', '', { tipo: 'password', auto: 'new-password', dica: g.assinatura ? 'guardado: deixe vazio para manter' : 'opcional', ajuda: 'Para o PDV conferir que o pedido veio daqui.' })}</div>${marca('O PDV reconhece pedido repetido pelo identificador (posso tentar de novo sozinho quando ele não responde)', 'pRepete', ped.reconheceRepetido)}
      <details ${ped.modelo ? 'open' : ''}><summary><b>O PDV exige outro formato de pedido</b></summary><label>Modelo<small>JSON com os nomes que o seu PDV usa. Vazio: enviamos o formato padrão.</small><textarea name="pModelo" spellcheck="false">${ped.modelo ? JSON.stringify(ped.modelo, null, 2) : ''}</textarea></label><p><button type="button" class="b m" data-exemplo>Usar um exemplo</button></p></details></div>
    <p><button class="b p">Testar e salvar</button></p></form>`);
  const f = $('form', c); const mostrar = () => { const t = f.elements.tipo.value; f.querySelectorAll('[data-de]').forEach((d) => { d.hidden = d.dataset.de !== t; }); }; mostrar(); f.addEventListener('change', mostrar);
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
  pintar(c, html`<h1>Pix</h1>${loja.pixDoPdv ? html`<div class="bloco"><p class="${loja.pixAtivo ? 'bom' : 'atencao'}">${loja.pixAtivo ? 'O Pix é o do seu PDV. O dinheiro cai na conta configurada lá e a confirmação aparece no totem.' : 'O Pix vem do seu PDV, e ele ainda não está ligado lá. Configure um recebimento que confirme sozinho.'}</p></div>` : html`<div class="bloco"><h2>Mercado Pago</h2>${loja.pix ? html`<p class="${loja.pix.teste ? 'atencao' : 'bom'}">${loja.pix.teste ? 'Credencial de teste: nenhum dinheiro de verdade entra.' : `Ligado na conta ${loja.pix.conta}.`}</p>` : html`<p class="nota">O cliente aponta a câmera, paga, e o totem confirma sozinho. O dinheiro cai na sua conta.</p>`}<form>${campo('Access Token de produção', 'token', '', { tipo: 'password', obrigatorio: true, auto: 'new-password', dica: 'APP_USR-…', ajuda: 'Em mercadopago.com.br, Seu negócio, Configurações, Gestão e administração, Credenciais.' })}<p class="fila"><button class="b p">${loja.pix ? 'Trocar' : 'Ligar o Pix'}</button>${loja.pix ? html`<button type="button" class="b perigo" data-tira>Desligar</button>` : ''}</p></form></div>`}`);
  if ($('form', c)) formulario($('form', c), async (d) => { await api('PUT', P + 'pix', { token: d.token.trim() }, { tempo: 40_000 }); avisar('Pix ligado.'); rota(); });
  if ($('[data-tira]', c)) $('[data-tira]', c).onclick = async () => { if (await confirmar('Desligar o Pix?', 'O totem passa a oferecer só o pagamento no caixa.', 'Desligar')) { try { await api('DELETE', P + 'pix'); } catch (e) { avisar(e.message); } rota(); } };
}

// ── Identidade visual ──
async function aIdentidade(c) {
  loja = await lerLoja(); const previa = await api('GET', P + 'previa');
  pintar(c, html`<div class="topo"><h1>Identidade visual</h1></div><p class="nota">O logo, a cor e as fotos da loja vestem o totem inteiro e a TV de senhas. O que você muda aparece na prévia; o totem só muda quando você salva.</p><div data-editor></div>`);
  identidade($('[data-editor]', c), { loja, previa, aviso: () => avisar('Salvo. O totem já mudou.'), salvar: async (campos, imagens) => {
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
