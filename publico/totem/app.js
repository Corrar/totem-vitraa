import { $, api, aplicarCor, bruto, ErroApi, html, pintar, preco, reais } from '/comum/util.js';
import { imprimir } from '/comum/cupom.js';
import { digitar, tecladoLetras, tecladoNumeros } from '/totem/teclado.js';
import { esquecer, estadoGuardado, fila, guardarEstado, porNaFila, proximoNumero, temGuarda, tirarDaFila, usarNumero, uuid } from '/totem/guarda.js';

const palco = $('#palco'), topo = $('#topo'), folha = $('#folha'), ocioso = $('#ocioso'), recado = $('#recado');
let est = null, conectado = true, tela = 'carregando', versao = null, estadoNovo = null;
const zerado = () => ({ itens: [], consumo: null, nome: '', documento: '', busca: '', categoria: null, limite: 90, pagamento: null, id: null, pedido: null });
let v = zerado();
let escolha = null; // produto aberto: { produto, opcoes:Set, quantidade, indice }

const produto = (id) => est.produtos.find((p) => p.id === id);
const precoItem = (i) => { const p = produto(i.produtoId); return p.preco + p.adicionais.flatMap((g) => g.opcoes).filter((o) => i.opcoes.includes(o.id)).reduce((s, o) => s + o.preco, 0); };
const total = () => v.itens.reduce((s, i) => s + precoItem(i) * i.quantidade, 0);
const quantos = () => v.itens.reduce((s, i) => s + i.quantidade, 0);
const nomesOpcoes = (i) => produto(i.produtoId).adicionais.flatMap((g) => g.opcoes).filter((o) => i.opcoes.includes(o.id)).map((o) => o.nome);
const temPix = () => est.loja.pix && conectado;
const temCaixa = () => est.loja.caixa || !conectado;

// ── Recados e telas ──
let tRecado;
function avisar(m, ms = 5000) { recado.textContent = m; recado.hidden = false; clearTimeout(tRecado); tRecado = setTimeout(() => { recado.hidden = true; }, ms); }
function ir(nova) {
  tela = nova; document.body.dataset.tela = nova;
  if (folha.open) folha.close();
  desenhar(); palco.scrollTop = 0;
  const t = $('h1', palco); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); }
  mexeu();
}
function desenhar() {
  pintar(topo, ['carregando', 'vincular', 'inicio'].includes(tela) ? '' : barraTopo());
  pintar(palco, TELAS[tela]());
  if (tela === 'cardapio') centrarCategoria();
}
const marca = () => (est.loja.logo ? html`<img class="logo" src="${est.loja.logo}" alt="${est.loja.nome}">` : html`<strong class="marca">${est.loja.nome}</strong>`);
const ajudas = () => html`<div class="ajudas"><button type="button" data-acao="contraste" aria-pressed="${document.body.classList.contains('contraste')}">${icone('contraste')}<span>Contraste</span></button><button type="button" data-acao="alcance" aria-pressed="${document.body.classList.contains('alcance')}">${icone('alcance')}<span>Tela baixa</span></button></div>`;
const barraTopo = () => html`<header class="barra">${marca()}${conectado ? '' : html`<span class="sem-rede">Sem internet</span>`}${ajudas()}${['fim', 'pix', 'enviando', 'duvida'].includes(tela) ? '' : html`<button type="button" class="recomecar" data-acao="recomecar">Cancelar</button>`}</header>`;
const DESENHOS = {
  contraste: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>', alcance: '<circle cx="11" cy="4" r="1.8" fill="currentColor"/><path d="M11 8v6h5l3 6M11 10h5M8.500 11.500a5 5 0 1 0 6.500 6.500"/>',
  aqui: '<path d="M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 21V3c-3 1-4 5-4 9h4"/>', levar: '<path d="M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2"/>', busca: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5.500 5.500"/>',
  pix: '<path d="m12 2.800 9.200 9.200-9.200 9.200L2.800 12zM7 7.800l5 5 5-5M7 16.200l5-5 5 5"/>', caixa: '<path d="M3 11h18v9H3zM6 11V4h9v7M9 7h3M7 15h.01M11 15h.01M15 15h2"/>',
};
const icone = (n) => html`<svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${bruto(DESENHOS[n])}</svg>`;

const TELAS = {
  carregando: () => html`<section class="centro"><h1>Só um instante…</h1></section>`,
  vincular: () => html`<section class="vincular"><h1>Vincule este aparelho</h1>${v.vinculo ? html`<div class="vinculo"><p>No painel da loja, abra <b>Aparelhos</b> e digite:</p><p class="codigo" aria-label="${[...v.vinculo.codigo].join(' ')}">${v.vinculo.codigo.slice(0, 3)}<span></span>${v.vinculo.codigo.slice(3)}</p><p>Ou aponte a câmera do celular:</p><div class="qr">${bruto(v.vinculo.qr)}</div></div>` : html`<p>${v.erro ?? 'Gerando o código…'}</p>`}${fila().length ? html`<p class="alerta">Este aparelho ainda guarda ${fila().length} pedido(s) feitos sem internet.</p>` : ''}</section>`,
  inicio: () => {
    const etiquetas = est.produtos.filter((p) => p.disponivel && p.preco > 0).slice(0, 5);
    return html`<section class="inicio"><button type="button" class="tocar" data-acao="comecar" aria-label="${est.loja.chamada}. Toque para começar">
      <span class="inicio-marca">${marca()}</span><span class="chamada" role="heading" aria-level="1">${est.loja.chamada}</span>
      <span class="etiquetas" aria-hidden="true">${etiquetas.map((p) => html`<span class="etiqueta"><em>${p.nome}</em>${preco(p.preco)}</span>`)}</span>
      <span class="toque">${est.loja.aberto ? est.loja.modo === 'varejo' ? 'Toque aqui ou passe o produto no leitor' : 'Toque para começar' : 'Fechado agora'}</span></button>${ajudas()}</section>`;
  },
  consumo: () => html`<section class="centro"><h1>É para comer aqui ou levar?</h1><div class="duas"><button type="button" class="grande" data-acao="consumo" data-v="aqui">${icone('aqui')}<b>Comer aqui</b></button><button type="button" class="grande" data-acao="consumo" data-v="levar">${icone('levar')}<b>Para levar</b></button></div></section>`,
  cardapio: () => html`<section class="cardapio"><nav class="categorias" aria-label="Categorias"><button type="button" data-acao="buscar">${icone('busca')}Buscar</button>${categorias().map((c) => html`<button type="button" data-acao="categoria" data-v="${c.id}" aria-current="${c.id === v.categoria}">${c.nome}</button>`)}</nav>
    <div class="vitrine" id="vitrine">${vitrine()}</div><aside class="lado" id="lado" aria-label="Sua sacola">${sacola()}</aside><div class="rodape" id="rodape">${rodape()}</div></section>`,
  busca: () => html`<section class="digita"><h1>O que você procura?</h1><p class="campo" id="campo">${v.busca || html`<span>Digite o nome</span>`}</p><div class="vitrine achados" id="achados">${achados()}</div>${tecladoLetras()}<div class="acoes"><button type="button" class="segundo" data-acao="cardapio">Voltar ao cardápio</button></div></section>`,
  nome: () => html`<section class="digita"><h1>Como podemos chamar você?</h1><p class="campo" id="campo">${v.nome || html`<span>Seu primeiro nome</span>`}</p>${tecladoLetras()}<div class="acoes"><button type="button" class="segundo" data-acao="cardapio">Voltar</button><button type="button" class="principal" data-acao="nome-ok">${v.nome || est.loja.nomeCliente === 'obrigatorio' ? 'Continuar' : 'Pular'}</button></div></section>`,
  documento: () => html`<section class="digita"><h1>Digite seu CPF para pagar com Pix</h1><p class="campo numero" id="campo">${v.documento ? cpf(v.documento) : html`<span>000.000.000-00</span>`}</p>${tecladoNumeros()}<div class="acoes"><button type="button" class="segundo" data-acao="pagamento">Voltar</button><button type="button" class="principal" data-acao="documento-ok">Continuar</button></div></section>`,
  pagamento: () => html`<section class="centro"><h1>Como você quer pagar?</h1><p class="valor">${preco(total())}</p><div class="duas">${temPix() && total() > 0 ? html`<button type="button" class="grande" data-acao="pagar" data-v="pix">${icone('pix')}<b>Pix</b><small>Pague pelo celular, agora</small></button>` : ''}${temCaixa() ? html`<button type="button" class="grande" data-acao="pagar" data-v="caixa">${icone('caixa')}<b>No caixa</b><small>Leve a senha até o caixa</small></button>` : ''}</div><div class="acoes"><button type="button" class="segundo" data-acao="cardapio">Voltar ao pedido</button></div></section>`,
  enviando: () => html`<section class="centro"><h1>${v.pagamento === 'pix' ? 'Gerando o Pix…' : 'Enviando seu pedido…'}</h1><div class="espera" aria-hidden="true"></div></section>`,
  pix: () => html`<section class="pix"><h1>Aponte a câmera do app do seu banco</h1><div class="qr">${bruto(v.pedido.pix.qr)}</div><div class="pix-lado"><p class="valor">${preco(v.pedido.total)}</p><p id="pix-tempo" class="tempo"></p><p id="pix-rede" class="alerta" hidden>Sem conexão agora. Se você já pagou, espere: a confirmação aparece aqui.</p><button type="button" class="segundo" data-acao="desistir">Cancelar o Pix</button></div></section>`,
  duvida: () => html`<section class="centro"><h1>Não consegui confirmar seu Pix</h1><p class="texto">Se você pagou, vá ao caixa e mostre esta senha com o comprovante.</p><p class="senha">${v.pedido.senha}</p><div class="acoes"><button type="button" class="principal" data-acao="recomecar">Terminar</button></div></section>`,
  fim: () => html`<section class="fim"><h1>${v.pedido.pago ? 'Pago! Seu pedido já foi.' : 'Agora é só pagar no caixa'}</h1><p class="rotulo">Sua senha${v.pedido.nome ? html`, ${v.pedido.nome}` : ''}</p><p class="senha">${v.pedido.senha}</p>${v.pedido.pago ? '' : html`<p class="valor">${preco(v.pedido.total)}</p>`}<p class="texto">${est.aparelho.imprime ? 'Pegue o cupom impresso.' : 'Guarde este número ou tire uma foto.'}</p><button type="button" class="principal" data-acao="recomecar">Terminar</button></section>`,
};

// ── Cardápio ──
function categorias() {
  const cs = est.categorias.filter((c) => est.produtos.some((p) => p.categoria === c.id));
  const soltos = est.produtos.some((p) => !cs.some((c) => c.id === p.categoria));
  return soltos ? [...cs, { id: 'outros', nome: cs.length ? 'Outros' : 'Produtos' }] : cs;
}
const cartao = (p) => {
  const n = v.itens.filter((i) => i.produtoId === p.id).reduce((s, i) => s + i.quantidade, 0);
  return html`<li><button type="button" class="cartao" data-acao="produto" data-v="${p.id}" ${bruto(p.disponivel ? '' : 'disabled')}>${p.imagem ? html`<img src="${p.imagem}" alt="" loading="lazy" decoding="async">` : html`<span class="sem-foto" aria-hidden="true">${p.nome}</span>`}<span class="cartao-nome">${p.nome}</span>${p.descricao ? html`<span class="cartao-desc">${p.descricao}</span>` : ''}${p.disponivel ? preco(p.preco) : html`<span class="acabou">Acabou</span>`}${n ? html`<span class="tem" aria-label="${n} na sacola">${n}</span>` : ''}</button></li>`;
};
function vitrine() {
  const cs = categorias(); const c = cs.find((x) => x.id === v.categoria) ?? cs[0];
  if (!c) return html`<p class="vazio">Ainda não há produtos aqui.</p>`;
  const ps = est.produtos.filter((p) => (c.id === 'outros' ? !cs.some((x) => x.id === p.categoria) : p.categoria === c.id));
  return html`<h1>${c.nome}</h1><ul class="grade">${ps.slice(0, v.limite).map(cartao)}</ul>${ps.length > v.limite ? html`<button type="button" class="segundo mais" data-acao="mais">Mostrar mais</button>` : ''}`;
}
const simples = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function achados() {
  const t = simples(v.busca.trim()); if (t.length < 2) return '';
  const ps = est.produtos.filter((p) => t.split(/\s+/).every((x) => simples(`${p.nome} ${p.descricao}`).includes(x))).slice(0, 24);
  return ps.length ? html`<ul class="grade">${ps.map(cartao)}</ul>` : html`<p class="vazio">Não achei “${v.busca.trim()}”.</p>`;
}
const linha = (i, n) => { const p = produto(i.produtoId); return html`<li><div class="linha-nome"><b>${p.nome}</b>${nomesOpcoes(i).map((o) => html`<small>${o}</small>`)}</div><span class="linha-preco">${reais(precoItem(i) * i.quantidade)}</span><div class="passo"><button type="button" data-acao="menos" data-v="${n}" aria-label="${i.quantidade === 1 ? 'Tirar' : 'Menos um'}: ${p.nome}">${i.quantidade === 1 ? '×' : '−'}</button><span aria-label="Quantidade">${i.quantidade}</span><button type="button" data-acao="mais-um" data-v="${n}" aria-label="Mais um: ${p.nome}">+</button></div></li>`; };
const sacola = () => html`<div class="tira"><h2>Seu pedido</h2>${v.itens.length ? html`<ul>${v.itens.map(linha)}</ul><p class="soma"><span>Total</span>${preco(total())}</p>` : html`<p class="vazio">Toque nos produtos para colocar aqui.</p>`}</div><button type="button" class="principal" data-acao="fechar-pedido" ${bruto(v.itens.length ? '' : 'disabled')}>Pagar</button>`;
const rodape = () => (v.itens.length ? html`<button type="button" class="principal ver" data-acao="ver-sacola"><span>${quantos()} ${quantos() === 1 ? 'item' : 'itens'}</span><b>Ver pedido</b>${preco(total())}</button>` : '');
function mudouSacola() {
  if (tela === 'cardapio') {
    const y = $('#vitrine').scrollTop, l = $('.tira ul')?.scrollTop ?? 0;
    pintar($('#vitrine'), vitrine()).scrollTop = y; pintar($('#lado'), sacola()); pintar($('#rodape'), rodape());
    const u = $('.tira ul'); if (u) u.scrollTop = l;
  } else if (tela === 'busca') pintar($('#achados'), achados());
  if (folha.open && folha.dataset.tipo === 'sacola') { if (v.itens.length) pintar(folha, folhaSacola()); else folha.close(); }
}
const folhaSacola = () => html`${sacola()}<button type="button" class="segundo" data-acao="fechar-folha">Pedir mais</button>`;
const centrarCategoria = () => $('.categorias [aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });

function por(produtoId, opcoes, quantidade, indice = null) {
  const chave = (i) => i.produtoId + '|' + [...i.opcoes].sort().join();
  const novo = { produtoId, opcoes, quantidade };
  const igual = v.itens.find((i, n) => n !== indice && chave(i) === chave(novo));
  if (igual) igual.quantidade = Math.min(99, igual.quantidade + quantidade); else if (v.itens.length >= 60) { avisar('A sacola está cheia. Finalize este pedido e faça outro.'); return; } else v.itens.push(novo);
  mudouSacola();
}
function abrirProduto(p) {
  if (!p.disponivel) return;
  if (!p.adicionais.length) { por(p.id, [], 1); avisar(`${p.nome} na sacola`, 1800); return; }
  escolha = { p, opcoes: new Set(), quantidade: 1 };
  folha.dataset.tipo = 'produto'; pintar(folha, folhaProduto()); if (!folha.open) folha.showModal(); folha.scrollTop = 0;
}
const doGrupo = (g) => g.opcoes.filter((o) => escolha.opcoes.has(o.id)).length;
function folhaProduto() {
  const { p, opcoes, quantidade } = escolha; const falta = p.adicionais.find((g) => doGrupo(g) < g.min);
  return html`<div class="escolha"><h2 tabindex="-1" autofocus>${p.nome}</h2>${p.descricao ? html`<p class="texto">${p.descricao}</p>` : ''}${p.adicionais.map((g) => html`<fieldset data-grupo="${g.id}"><legend>${g.nome} <small>${g.min ? (g.min === g.max ? `escolha ${g.min}` : `de ${g.min} a ${g.max}`) : `até ${g.max}`}</small></legend><div class="opcoes">${g.opcoes.map((o) => html`<button type="button" data-acao="opcao" data-v="${o.id}" data-g="${g.id}" aria-pressed="${opcoes.has(o.id)}">${o.nome}${o.preco ? html`<small>+ ${reais(o.preco)}</small>` : ''}</button>`)}</div></fieldset>`)}</div>
    <div class="acoes fixas"><button type="button" class="segundo" data-acao="fechar-folha">Voltar</button><div class="passo"><button type="button" data-acao="qtd" data-v="-1" aria-label="Menos um">−</button><span aria-live="polite">${quantidade}</span><button type="button" data-acao="qtd" data-v="1" aria-label="Mais um">+</button></div><button type="button" class="principal" data-acao="colocar">${falta ? `Escolha: ${falta.nome}` : html`Colocar ${preco(precoItem({ produtoId: p.id, opcoes: [...opcoes] }) * quantidade)}`}</button></div>`;
}
function redesenharProduto(foco) { const y = $('.escolha').scrollTop; pintar(folha, folhaProduto()); $('.escolha').scrollTop = y; foco && $(foco, folha)?.focus({ preventScroll: true }); }

// ── Pagar ──
const cpf = (d) => (d.length > 11 ? d : d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2'));
function seguir() { if (est.loja.nomeCliente !== 'nao' && !v.nomeVisto) return ir('nome'); if (!(temPix() && total() > 0) && temCaixa()) return pagar('caixa'); ir('pagamento'); }
const corpoPedido = () => ({
  itens: v.itens.map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade, opcoes: i.opcoes, visto: `${i.quantidade}x ${produto(i.produtoId).nome}${nomesOpcoes(i).length ? ` (${nomesOpcoes(i).join(', ')})` : ''}`.slice(0, 400) })),
  consumo: v.consumo, nome: v.nome.trim() || null, documento: v.pagamento === 'pix' ? v.documento || null : null, pagamento: v.pagamento, totalVisto: total(), numero: proximoNumero(est),
});
async function pagar(meio) {
  if (v.ocupado) return;
  v.pagamento = meio;
  if (meio === 'pix' && est.loja.pedeDocumento && !v.documento) return ir('documento');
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
      v.id = null; ir('pagamento'); return avisar('Sem conexão para gerar o Pix. Você pode pagar no caixa.', 8000);
    }
    v.id = null;
    if (e.status === 401) return carregar();
    if (['PRECO_MUDOU', 'CATALOGO_MUDOU', 'PEDIDO_RECUSADO', 'NAO_ENCONTRADO', 'SEM_PIX', 'SEM_CAIXA', 'PEDE_DOCUMENTO'].includes(e.codigo)) { await carregar(true); ir(e.codigo.startsWith('SEM_') || e.codigo === 'PEDE_DOCUMENTO' ? 'pagamento' : 'cardapio'); } else if (meio === 'pix' && /CPF/.test(e.message)) { v.documento = ''; ir('documento'); } else ir('pagamento');
    avisar(e.message, 9000);
  }
}
function semInternet(corpo) {
  const numero = proximoNumero(est); const agora = Date.now();
  if (!porNaFila({ id: v.id, corpo: { ...corpo, numero, semInternet: true, criadoEm: agora } })) { v.id = null; ir('cardapio'); return avisar('Não consegui guardar o pedido. Peça direto no caixa.', 9000); }
  usarNumero(est, numero);
  chegou({ id: v.id, numero, senha: est.aparelho.letra + String(numero).padStart(3, '0'), estado: 'confirmado', consumo: corpo.consumo, nome: corpo.nome, total: corpo.totalVisto, pagamento: 'caixa', pago: false, criadoEm: agora, pix: null,
    itens: v.itens.map((i) => ({ nome: produto(i.produtoId).nome, quantidade: i.quantidade, total: precoItem(i) * i.quantidade, codigo: produto(i.produtoId).codigo, opcoes: produto(i.produtoId).adicionais.flatMap((g) => g.opcoes).filter((o) => i.opcoes.includes(o.id)) })) });
}
function chegou(p) {
  const antes = v.pedido?.estado; v.pedido = p;
  if (p.estado === 'confirmado' || p.estado === 'concluido') { ir('fim'); if (est.aparelho.imprime) setTimeout(() => imprimir(p, est.loja), 300); return; }
  if (p.estado === 'cancelado') { v.id = null; v.pedido = null; ir('pagamento'); if (antes) avisar(v.desistiu ? 'Pix cancelado. Escolha outra forma ou tente de novo.' : 'O tempo do Pix acabou. Tente de novo ou pague no caixa.', 7000); v.desistiu = false; return; }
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
    const s = Math.max(0, Math.round((v.fimPix - Date.now()) / 1000)); const t = $('#pix-tempo');
    if (t) t.textContent = s ? `Vale por mais ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Conferindo o pagamento…';
    const r = $('#pix-rede'); if (r) r.hidden = conectado;
    if (Date.now() > v.fimPix + 30_000) ir('duvida');
  } else if (tela === 'enviando' && v.incerto && Date.now() > v.incerto) ir('duvida');
}, 1000);
setInterval(consultar, 2500);

// ── Servidor, fila e internet ──
function rede(ok) { if (conectado === ok) return; conectado = ok; if (!['pix', 'enviando', 'fim', 'nome', 'documento', 'busca'].includes(tela) && est) { const y = $('#vitrine')?.scrollTop ?? 0; desenhar(); if ($('#vitrine')) $('#vitrine').scrollTop = y; } else if (est) pintar(topo, barraTopo()); if (ok) void esvaziarFila(); }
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
function aplicar(e) {
  est = e; aplicarCor(e.loja.cor); document.title = e.loja.nome;
  // O que saiu do cardápio não pode ficar na sacola de quem está comprando.
  const fora = v.itens.filter((i) => { const p = produto(i.produtoId); return !p?.disponivel || i.opcoes.some((o) => !p.adicionais.some((g) => g.opcoes.some((x) => x.id === o))); });
  if (fora.length) { v.itens = v.itens.filter((i) => !fora.includes(i)); avisar('Um item da sacola acabou ou mudou. Confira o pedido.', 7000); }
  if (escolha && folha.open && folha.dataset.tipo === 'produto') { folha.close(); }
  v.categoria = categorias().some((c) => c.id === v.categoria) ? v.categoria : categorias()[0]?.id ?? null;
}
let carregando = null;
/** `quieto`: não troca de tela (quem chamou decide). */
function carregar(quieto = false) { carregando ??= buscar(quieto).finally(() => { carregando = null; }); return carregando; }
async function buscar(quieto) {
  try {
    const e = await api('GET', '/api/totem/estado');
    if (versao && versao !== e.versao) estadoNovo = true;
    versao ??= e.versao;
    aplicar(e); rede(true); void guardarEstado(e); void esvaziarFila(); ouvir();
  } catch (e) {
    if (e.status === 401) { fonte?.close(); fonte = null; est = null; await esquecer(); void vincular(); return; }
    rede(false);
    if (!est) { const g = await estadoGuardado(); if (g) aplicar(g); else { v.erro = 'Sem conexão com o servidor. Tentando de novo…'; ir('carregando'); setTimeout(carregar, 4000); return; } }
  }
  if (tela === 'carregando' || tela === 'vincular') ir('inicio');
  else if (tela === 'inicio') { if (estadoNovo) location.reload(); else desenhar(); } else if (tela === 'cardapio' && !quieto) { desenhar(); if (folha.open && folha.dataset.tipo === 'sacola') mudouSacola(); }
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
  if (['carregando', 'vincular', 'inicio', 'enviando', 'pix'].includes(tela) || !est) return;
  tOcioso = setTimeout(perguntar, (tela === 'fim' ? 20 : tela === 'duvida' ? 60 : est.loja.ociosidadeS) * 1000);
}
function perguntar() {
  if (tela === 'fim' || tela === 'duvida') return recomecar();
  let s = 15; const p = () => pintar(ocioso, html`<h2 id="ocioso-t">Ainda está aí?</h2><p class="texto">Seu pedido some em <b>${s}</b> segundos.</p><button type="button" class="principal" data-acao="continuo">Estou aqui</button>`);
  p(); if (!ocioso.open) ocioso.showModal(); clearInterval(tContagem);
  tContagem = setInterval(() => { if (--s <= 0) recomecar(); else $('b', ocioso).textContent = s; }, 1000);
}
function pararPergunta() { clearInterval(tContagem); if (ocioso.open) ocioso.close(); }
function recomecar() {
  pararPergunta(); v = zerado(); escolha = null; recado.hidden = true; document.getElementById('impressao')?.replaceChildren();
  document.body.classList.remove('contraste', 'alcance');
  if (!est) return;
  aplicar(est); ir('inicio'); void carregar();
}
for (const e of ['pointerdown', 'keydown', 'scroll']) addEventListener(e, () => { if (!ocioso.open) mexeu(); }, { capture: true, passive: true });

// ── Leitor de código de barras: digita rápido e termina com Enter ──
let lido = '', ultimaTecla = 0;
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || !est) return;
  const agora = performance.now(); if (agora - ultimaTecla > 80) lido = ''; ultimaTecla = agora;
  const digitando = ['nome', 'busca', 'documento'].includes(tela);
  if (e.key.length === 1) { lido += e.key; if (digitando) tecla(e.key === ' ' ? ' ' : e.key.toUpperCase()); if (lido.length > 2 || digitando) e.preventDefault(); return; }
  if (e.key === 'Backspace' && digitando) { tecla('apagar'); return; }
  if (e.key !== 'Enter' || lido.length < 3) return;
  e.preventDefault(); e.stopPropagation(); const codigo = lido; lido = '';
  if (digitando && tela !== 'busca') return;
  leu(codigo);
}, true);
function leu(codigo) {
  if (!['inicio', 'consumo', 'cardapio', 'busca'].includes(tela) || !est.loja.aberto || ocioso.open) return;
  const p = est.produtos.find((x) => x.codigo === codigo) ?? est.produtos.find((x) => x.codigo && x.codigo.replace(/^0+/, '') === codigo.replace(/^0+/, ''));
  v.busca = '';
  if (tela !== 'cardapio') { if (tela === 'inicio') v = { ...zerado(), categoria: v.categoria }; ir('cardapio'); }
  if (!p) return avisar(`Não achei o produto ${codigo}. Chame um atendente.`, 6000);
  if (!p.disponivel) return avisar(`${p.nome} está em falta.`);
  abrirProduto(p);
}
function tecla(t) {
  const max = { nome: 30, busca: 30, documento: 11 }[tela]; const k = tela;
  if (k === 'documento' && !/^\d$|^apagar$|^limpar$/.test(t)) return;
  if (k !== 'documento' && t.length === 1 && !/[\p{L}\d .'-]/u.test(t)) return;
  v[k] = digitar(v[k], t, max);
  if (k === 'busca') { pintar($('#campo'), v.busca || html`<span>Digite o nome</span>`); pintar($('#achados'), achados()); return; }
  pintar($('#campo'), k === 'documento' ? (v.documento ? cpf(v.documento) : html`<span>000.000.000-00</span>`) : v.nome || html`<span>Seu primeiro nome</span>`);
  const b = $('[data-acao=nome-ok]'); if (b) b.textContent = v.nome.trim() || est.loja.nomeCliente === 'obrigatorio' ? 'Continuar' : 'Pular';
}

// ── Toques ──
const ACOES = {
  comecar() { if (!est.loja.aberto) return avisar('A loja está fechada agora.'); telaCheia(); v = { ...zerado(), categoria: categorias()[0]?.id ?? null }; ir(est.loja.modo === 'comida' && est.loja.perguntarConsumo ? 'consumo' : 'cardapio'); },
  consumo(x) { v.consumo = x; ir('cardapio'); }, cardapio() { ir('cardapio'); }, buscar() { v.busca = ''; ir('busca'); }, recomecar, continuo() { pararPergunta(); mexeu(); },
  categoria(x) { v.categoria = x; v.limite = 90; desenhar(); }, mais() { v.limite += 90; mudouSacola(); }, produto(x) { abrirProduto(produto(x)); },
  menos(n) { const i = v.itens[n]; if (--i.quantidade < 1) v.itens.splice(n, 1); mudouSacola(); }, 'mais-um'(n) { v.itens[n].quantidade = Math.min(99, v.itens[n].quantidade + 1); mudouSacola(); },
  'ver-sacola'() { folha.dataset.tipo = 'sacola'; pintar(folha, folhaSacola()); folha.showModal(); }, 'fechar-folha'() { folha.close(); },
  opcao(id, b) {
    const g = escolha.p.adicionais.find((x) => x.id === b.dataset.g);
    if (escolha.opcoes.has(id)) escolha.opcoes.delete(id); else { if (g.max === 1) g.opcoes.forEach((o) => escolha.opcoes.delete(o.id)); if (doGrupo(g) >= g.max) return avisar(`Em ${g.nome}, escolha até ${g.max}.`); escolha.opcoes.add(id); }
    redesenharProduto(`[data-v="${CSS.escape(id)}"]`);
  },
  qtd(d) { escolha.quantidade = Math.min(99, Math.max(1, escolha.quantidade + Number(d))); redesenharProduto(`[data-acao=qtd][data-v="${d}"]`); },
  colocar() { const f = escolha.p.adicionais.find((g) => doGrupo(g) < g.min); if (f) { $(`[data-grupo="${CSS.escape(f.id)}"]`, folha).scrollIntoView({ block: 'center', behavior: 'smooth' }); return; } const { p, opcoes, quantidade } = escolha; folha.close(); por(p.id, [...opcoes], quantidade); avisar(`${p.nome} na sacola`, 1800); },
  'fechar-pedido'() { if (v.itens.length) seguir(); },
  tecla, 'nome-ok'() { if (!v.nome.trim() && est.loja.nomeCliente === 'obrigatorio') return avisar('Digite seu nome para a gente chamar você.'); v.nomeVisto = true; seguir(); v.nomeVisto = false; },
  'documento-ok'() { if (v.documento.length !== 11) return avisar('O CPF tem 11 números.'); void pagar('pix'); }, pagamento() { ir('pagamento'); },
  pagar(x) { void pagar(x); }, desistir() { void desistir(); },
  contraste() { document.body.classList.toggle('contraste'); marcarAjudas(); }, alcance() { document.body.classList.toggle('alcance'); marcarAjudas(); },
};
const marcarAjudas = () => { for (const a of ['contraste', 'alcance']) for (const b of document.querySelectorAll(`[data-acao=${a}]`)) b.setAttribute('aria-pressed', document.body.classList.contains(a)); };
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-acao]'); if (!b || b.disabled) return;
  // Depois do toque, o foco sai do botão: senão o Enter do leitor "clica" nele.
  if (e.detail) b.blur();
  ACOES[b.dataset.acao](b.dataset.v, b);
});
folha.addEventListener('click', (e) => { if (e.target === folha) folha.close(); });
ocioso.addEventListener('cancel', (e) => { e.preventDefault(); ACOES.continuo(); });
for (const e of ['contextmenu', 'gesturestart', 'dragstart']) addEventListener(e, (x) => x.preventDefault());
palco.addEventListener('error', (e) => { if (e.target.matches?.('.cartao img')) { const s = document.createElement('span'); s.className = 'sem-foto'; s.setAttribute('aria-hidden', 'true'); s.textContent = e.target.closest('.cartao').querySelector('.cartao-nome').textContent; e.target.replaceWith(s); } }, true);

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
