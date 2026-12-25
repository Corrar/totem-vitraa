import { $, api, aplicarMarca, bruto, ErroApi, html, pintar, preco, realce, reais, recortada } from '/comum/util.js';
import { imprimir } from '/comum/cupom.js';
import { calar, dizer, quandoTiverVoz, soletrar, temVoz } from '/comum/voz.js';
import { escorregar, virarChave } from '/comum/vidro.js';
import { acender, focoNaIlha, ligarVidro, virarTela } from '/totem/ilhas.js';
import { abrirDe, avancarPasso, chamarAtencao, chegarDaBorda, deslizar, fecharPara, guardarSaida, mostrarDiferenca, pegarFoto, pousar, pulsar, trocarTela, trocarTexto, voar } from '/totem/movimento.js';
import { girar } from '/totem/vez.js';
import { contar, mandar, naoAchou } from '/totem/contagem.js';
import { dentro, procurar, sugerir, tiraveis } from '/totem/esperteza.js';
import { erroDito, falar, idioma, IDIOMAS, t } from '/totem/idiomas.js';
import { figura, figuraDaOpcao, figuraDe, icone, traco } from '/totem/desenhos.js';
import { digitar, tecladoLetras, tecladoNumeros } from '/totem/teclado.js';
import { esquecer, estadoGuardado, fila, guardarEstado, guardarMarca, porNaFila, proximoNumero, temGuarda, tirarDaFila, usarNumero, uuid } from '/totem/guarda.js';

const palco = $('#palco'), topo = $('#topo'), alto = $('#alto'), folha = $('#folha'), ocioso = $('#ocioso'), recado = $('#recado');
let est = null, conectado = true, tela = 'carregando', versao = null, estadoNovo = null;
const zerado = () => ({ itens: [], consumo: null, nome: '', documento: '', busca: '', categoria: null, limite: 90, pagamento: null, id: null, pedido: null, obs: '', cupomTexto: '', cupom: null, sugeridos: null });
let v = zerado();
let escolha = null; // produto aberto: { produto, opcoes:Set, quantidade, indice }

const produto = (id) => est.produtos.find((p) => p.id === id);
const precoItem = (i) => { const p = produto(i.produtoId); return p.preco + p.adicionais.flatMap((g) => g.opcoes).filter((o) => i.opcoes.includes(o.id)).reduce((s, o) => s + o.preco, 0); };
const aPagar = () => total() - (v.cupom?.desconto ?? 0);
/** O total que gira quando muda, onde houver vidro. Quem ouve a tela continua ouvindo o preço inteiro. */
const totalVivo = (onde) => html`<span class="vivo" data-ilha="total" data-chave="${onde}" data-valor="${total()}">${preco(total())}</span>`;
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
const subirRecado = () => {
  // Fica em cima do guia de passos, onde não há nada para tocar: embaixo, ele tapava o botão de pagar.
  const g = $('.passos', topo)?.getBoundingClientRect(); recado.style.left = g?.height && innerWidth > innerHeight ? `${g.left + g.width / 2}px` : '50%'; recado.style.maxWidth = g?.width > 300 && innerWidth > innerHeight ? `${g.width + 24}px` : ''; recado.style.top = `${Math.max(8, g?.height ? g.top : topo.getBoundingClientRect().bottom + 8)}px`;
  try { recado.hidePopover?.(); recado.showPopover?.(); } catch { /* navegador sem popover: fica o position fixed */ }
  // O que falta escolher se diz junto do botão tocado: no alto do totem, ficaria a meio metro do dedo.
  const a = recado.dataset.perto && $('.acoes', folha.open ? folha : palco)?.getBoundingClientRect(); if (a?.height) { recado.style.left = '50%'; recado.style.maxWidth = ''; recado.style.top = `${Math.max(8, a.top - recado.offsetHeight - 14)}px`; }
};
/** `bom`: deu certo (vem com o ✓); sem ele, é um aviso que pede atenção. */
function avisar(m, ms = 5000, bom = false, perto = false) {
  if (algumaAjuda()) ms *= 2; const estava = !recado.hidden; recado.dataset.tipo = bom ? 'bom' : 'aviso'; if (perto) recado.dataset.perto = 'sim'; else delete recado.dataset.perto; recado.textContent = m; recado.hidden = false; if (estava) pulsar(recado); subirRecado(); clearTimeout(tRecado); tRecado = setTimeout(calarRecado, ms);
  ditar(); if (ouvindo) dizer(bom && v.itens.length ? `${m}. ${t('Total')} ${reais(total())}` : m, lingua(), { fila: Date.now() - leuEm < 400 });
}
/** Com a folha aberta, o leitor de tela só lê o que está dentro dela. Um instante depois, porque a mudança
 *  que gerou o recado ainda redesenha a folha, e ele só anuncia o que muda num lugar que já existia. */
let tDito;
function ditar() { clearTimeout(tDito); tDito = setTimeout(() => { const d = folha.open && !recado.hidden && $('[data-dito]', folha); if (d) d.textContent = recado.textContent; }, 100); }
const dito = () => html`<p class="so-leitor" role="status" data-dito></p>`;
let abriu = null; // o botão que abriu a folha, para quem usa teclado voltar a ele
const endereco = (e) => (e?.dataset?.acao ? `[data-acao="${e.dataset.acao}"]${e.dataset.v === undefined ? '' : `[data-v="${CSS.escape(e.dataset.v)}"]`}` : null);
// Cartão recém-pintado fora da vista ainda não tem posição, mas existe: `offsetParent` diria que não.
const aVista = (x) => !x.disabled && (x.checkVisibility ? x.checkVisibility() : x.offsetParent !== null);
/** Trocar o HTML apaga o foco. Quem usa teclado ou acionador continua no mesmo botão ou, se ele saiu, no título. */
function comFoco(f) {
  focoNaIlha();
  const e = document.activeElement, onde = folha.contains(e) ? folha : document, alvo = endereco(e); f();
  if (alvo && (!e.isConnected || e.closest('[inert]'))) ([...onde.querySelectorAll(alvo)].find(aVista) ?? [...onde.querySelectorAll('h1[tabindex], h2[tabindex]')].find(aVista))?.focus({ preventScroll: true });
}
/** O cartão de onde a folha do produto saiu, se ainda estiver na tela: é para lá que ela volta. */
const doCartao = () => (folha.dataset.tipo === 'produto' && escolha ? $(`.cartao[data-v="${CSS.escape(String(escolha.p.id))}"]`, palco) : null);
const fecharFolha = () => fecharPara(folha, doCartao());
let abriuEm = 0;
function abrirFolha(tipo, conteudo) { if (!folha.open) { abriuEm = performance.now(); pousar(); } if (recado.dataset.tipo === 'bom') calarRecado(); if (!folha.open) abriu = endereco(document.activeElement); folha.dataset.tipo = tipo; folha.scrollTop = 0; pintar(folha, conteudo); if (!folha.open) abrirDe(folha, doCartao(), () => folha.showModal()); if (!recado.hidden) subirRecado(); temMais(); vidros(); if (ouvindo) ler(); }
function ir(nova) {
  if (tela === 'busca' && nova !== 'busca' && v.busca.trim().length >= 3 && !procurar(est.produtos, est.categorias, v.busca).length) naoAchou(v.busca);
  if (nova === 'pagamento') v.precoMudou = false; v.tirado = null;
  pousar(); const de = tela, saida = guardarSaida(palco), veio = $('.passos', topo) ? passo() : null; tela = nova; document.body.dataset.tela = nova; calarRecado();
  if (folha.open) fecharFolha();
  palco.classList.remove('entra'); desenhar(); palco.scrollTop = 0; void palco.offsetWidth; palco.classList.add('entra');
  trocarTela(saida, palco, de, nova); if (veio === null) chegarDaBorda($('.barra', topo)); else avancarPasso($('.passos', topo), veio);
  const h = $('h1', palco); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  if (ouvindo && est) ler();
  mexeu();
}
function desenhar() {
  const mesma = palco.classList.contains('entra');
  comFoco(() => { pintar(topo, ['carregando', 'vincular', 'inicio'].includes(tela) ? '' : barraTopo()); pintar(palco, TELAS[tela]()); });
  if (tela === 'cardapio') centrarCategoria();
  if (tela === 'inicio') girarVitrine(mesma);
  vidros();
  temMais();
}
/** Atualizou por conta própria: quem está escolhendo não pode voltar para o topo da lista. */
function refazer() { const y = $('#vitrine')?.scrollTop ?? 0, l = $('.tira .rola')?.scrollTop ?? 0, k = $('.categorias')?.scrollTop ?? 0; desenhar(); if ($('.categorias')) $('.categorias').scrollTop = k; if ($('#vitrine')) $('#vitrine').scrollTop = y; const u = $('.tira .rola'); if (u) u.scrollTop = l; }
const nomeEscrito = (nome) => html`<strong class="marca" data-letra="${est.loja.nome.trim().slice(0, 1).toUpperCase()}" data-tamanho="${nome.length > 24 ? 'longo' : nome.length > 15 ? 'medio' : 'curto'}"><span>${nome}</span></strong>`;
const marca = (nome = est.loja.nome) => (est.loja.logo ? html`<img class="logo" src="${est.loja.logo}" alt="${est.loja.nome}">` : nomeEscrito(nome));
/** No topo, logo quadrado ou alto fica pequeno demais para se ler: o nome vai do lado (o CSS mostra pela forma do logo). */
const marcaDoTopo = () => { const nome = est.loja.nomeCurto || est.loja.nome; return est.loja.logo ? html`${marca()}<span class="ao-lado" aria-hidden="true">${nomeEscrito(nome)}</span>` : nomeEscrito(nome); };
const linguas = () => html`<div class="linguas" data-ilha="abas" role="group" aria-label="${t('Idioma')}">${IDIOMAS.map(([id, nome, lingua]) => html`<button type="button" data-acao="idioma" data-v="${id}" lang="${lingua}" aria-pressed="${id === idioma}">${nome}</button>`)}</div>`;
// ── Do jeito de cada um: uma porta só, com as opções grandes e explicadas ──
const LIGA = ['letrona', 'contraste', 'alcance']; const ligado = (c) => document.body.classList.contains(c);
const algumaAjuda = () => ouvindo || LIGA.some(ligado);
const botaoAcesso = () => html`<button type="button" class="acesso" data-acao="acesso" aria-haspopup="dialog" data-ligado="${algumaAjuda()}">${icone('acesso')}<span>${t('Acessibilidade')}</span></button>`;
/** Na tela inicial, o que mais ajuda está a um toque, com o nome do que faz: nem todo mundo se vê na palavra "Acessibilidade". */
const atalho = (acao, sim, nome) => html`<button type="button" class="atalho" data-acao="${acao}" aria-pressed="${sim}">${icone(acao)}<span>${nome}</span></button>`;
const chave = (acao, sim, nome, nota) => html`<button type="button" class="chave" data-acao="${acao}" aria-pressed="${sim}">${icone(acao)}<span><b>${nome}</b><small>${nota}</small></span><i aria-hidden="true" data-ilha="chave" data-chave="${acao}"></i></button>`;
const folhaAcesso = () => html`${dito()}<div class="folha-corpo"><h2 id="folha-t" tabindex="-1" autofocus>${realce(t('Como fica melhor para você?'))}</h2><div class="chaves">
  ${chave('letra', ligado('letrona'), t('Letra maior'), t('Aumenta os textos da tela'))}${chave('contraste', ligado('contraste'), t('Contraste'), t('Fundo preto com letras claras'))}${chave('alcance', ligado('alcance'), t('Tela baixa'), t('Traz os botões para baixo, perto de quem está sentado'))}${temVoz() ? chave('ouvir', ouvindo, t('Ouvir'), t('O totem lê a tela em voz alta')) : ''}</div>${linguas()}</div>
  <div class="acoes"><button type="button" class="principal" data-acao="fechar-folha">${icone('certo')}${t('Pronto')}</button></div>`;
// ── Ler em voz alta ──
let ouvindo = false; const lingua = () => IDIOMAS.find((i) => i[0] === idioma)[2];
/** Senha se lê letra por letra; o resto, como está escrito. */
const falado = (e) => { const c = e.cloneNode(true); for (const x of c.querySelectorAll('*')) x.before(' '); for (const x of c.querySelectorAll('[aria-label]')) x.textContent = ` ${x.getAttribute('aria-label')} `; for (const x of c.querySelectorAll('.senha')) x.textContent = soletrar(x.textContent); for (const x of c.querySelectorAll('[aria-hidden=true], svg')) x.remove(); return c.textContent.replace(/\s+/g, ' ').trim(); };
let leuEm = 0;
const lerPartes = (onde, quais) => { const partes = [...onde.querySelectorAll(quais)].sort((a, b) => b.matches('h1, .guia') - a.matches('h1, .guia')).map((e) => (e.matches('.senha') ? soletrar(e.textContent) : falado(e))).filter(Boolean); leuEm = Date.now(); dizer(partes.join('. '), lingua()); };
/** Quem não lê precisa ouvir o que há na seção, com o preço, e não só o nome dela. O que está fora da vista se lê ao rolar. */
const lerVitrine = () => { const x = $('#vitrine'); if (!x) return; const r = x.getBoundingClientRect(), ps = [...x.querySelectorAll('.cartao')].filter((c) => { const q = c.getBoundingClientRect(); return q.top < r.bottom - 40 && q.bottom > r.top + 40; }); leuEm = Date.now(); dizer([$('h1', x), ...ps].filter(Boolean).map(falado).join('. '), lingua()); };
/** Com uma folha aberta, é ela que se lê: a pergunta, as escolhas, os itens, o total e os botões. */
const ler = () => (folha.open ? lerPartes(folha, 'h2, .texto, legend, .opcoes button, .chave, .linha-nome, .linha-extras, .linha-preco, .conta-n .n, .soma, .principal, .segundo') : lerPartes(palco, 'h1, .chamada, .toque, .guia, .na-casa .secao, .faixa-texto > b, .valor, .senha, .rotulo, .texto, .grande, .como li'));
// ── Onde a pessoa está: quatro passos, sempre à vista ──
const passo = () => ({ obs: 1, sugestoes: 1, nome: v.nomeDe === 'pagamento' ? 2 : 1, pagamento: 2, cupom: 2, documento: 2, enviando: 2, pix: 2, duvida: 2, fim: v.pedido?.pago ? 3 : 2 }[tela] ?? 0);
const passos = (n = passo()) => { const nomes = [t('Escolher'), t('Conferir'), t('Pagar'), est.loja.modo === 'varejo' ? t('Pronto') : t('Retirar')]; return html`<div class="passos" role="img" aria-label="${t('Passo {n} de {de}: {x}', { n: n + 1, de: 4, x: nomes[n] })}">${nomes.map((x, i) => html`<div class="${i < n ? 'feito' : i === n ? 'agora' : ''}"><i>${i < n ? icone('certo') : i + 1}</i><span>${x}</span></div>`)}</div>`; };
const barraTopo = () => html`<header class="barra">${marcaDoTopo()}${conectado ? '' : html`<span class="sem-rede">${t('Sem internet')}</span>`}${passos()}<div class="ajudas">${ouvindo ? html`<button type="button" class="repetir" data-acao="repetir" aria-label="${t('Ouvir de novo')}">${icone('ouvir')}</button>` : ''}${botaoAcesso()}${['fim', 'pix', 'enviando', 'duvida'].includes(tela) ? '' : html`<button type="button" class="recomecar" data-acao="cancelar">${icone('fecha')}<span>${t('Cancelar')}</span></button>`}</div></header>`;
const folhaCancelar = () => html`${dito()}<div class="folha-corpo"><h2 id="folha-t" tabindex="-1" autofocus>${realce(t('Cancelar o pedido?'))}</h2><p class="texto">${t('A sacola fica vazia e o totem volta ao começo.')}</p></div><div class="acoes"><button type="button" class="principal" data-acao="fechar-folha">${t('Continuar pedindo')}</button><button type="button" class="segundo" data-acao="recomecar">${icone('lixo')}${t('Sim, cancelar')}</button></div>`;

// ── Peças das telas: título com uma instrução, o miolo, e as ações sempre no mesmo lugar ──
const titulo = (h, guia) => html`<header class="titulo"><h1>${realce(h)}</h1>${guia ? html`<p class="guia">${guia}</p>` : ''}</header>`;
const voltar = (acao, texto = t('Voltar')) => html`<button type="button" class="segundo volta" data-acao="${acao}">${icone('volta')}<span>${texto}</span></button>`;
const seguinte = (acao, texto) => html`<button type="button" class="principal" data-acao="${acao}"><span>${texto}</span>${icone('seta')}</button>`;
const grande = (acao, x, desenho, nome, nota, classe = '') => html`<button type="button" class="grande ${classe}" data-acao="${acao}" data-v="${x}">${traco(desenho)}<span class="grande-nome"><b>${nome}</b>${nota ? html`<small>${nota}</small>` : ''}</span></button>`;
/** Comida de verdade da loja, uma de cada seção, para compor a bandeja e a sacola. Com menos de duas recortadas, ficam os traços. */
const comidas = () => { const vistas = new Set(); return est.loja.modo !== 'comida' ? [] : chamarizes(60).filter((p) => solta(p.imagem) && !vistas.has(p.categoria) && vistas.add(p.categoria)).slice(0, 3); };
const cena = (onde, ps) => html`<span class="cena" data-cena="${onde}" data-n="${ps.length}" aria-hidden="true">${ps.map((p) => html`<img src="${p.imagem}" alt="" decoding="async">`)}${onde === 'levar' ? html`<span class="saco"><b>${est.loja.nome.trim().slice(0, 1).toUpperCase()}</b></span>` : html`<span class="bandeja"></span>`}</span>`;
const escolheOnde = (x, desenho, nome) => { const ps = comidas(); return ps.length < 2 ? grande('consumo', x, desenho, nome) : html`<button type="button" class="grande com-cena" data-acao="consumo" data-v="${x}">${cena(x, ps)}<span class="grande-nome"><b>${nome}</b></span></button>`; };
const como = (...ps) => html`<ol class="como">${ps.filter(Boolean).map((x, i) => html`<li><i aria-hidden="true">${i + 1}</i><span>${x}</span></li>`)}</ol>`;
const demora = () => (est.loja.espera && conectado ? html`<p class="texto demora">${icone('relogio')}${t('Fica pronto em cerca de {n} min', { n: est.loja.espera })}</p>` : '');
const vazioOu = (texto, exemplo) => texto || html`<span>${exemplo}</span>`;
const digita = (h, guia, campo, teclado, acoes, meio = '') => html`<section class="tela digita">${titulo(h, guia)}<div class="miolo"><p class="campo" id="campo" aria-live="polite">${campo}</p>${meio}</div>${teclado}<div class="acoes">${acoes}</div></section>`;
// O destaque da tela inicial: ofertas da hora primeiro, depois os destaques e os mais pedidos.
const chamarizes = (quantos = 5) => { const peso = (p) => (p.promocao ? 0 : p.destaque ? 1 : est.populares?.includes(p.id) ? 2 : 3); return est.produtos.filter((p) => p.disponivel && p.preco + aPartir(p).menos > 0).sort((a, b) => peso(a) - peso(b)).slice(0, quantos); };
/** A frase é da loja, com até 60 letras: quanto maior a frase (ou a palavra mais comprida), menor a letra. De 10 (cheia) a 4. */
const tamanhoDaFrase = (f) => Math.max(4, Math.floor(10 * Math.min(1, Math.sqrt(20 / f.length), (est.loja.letra === 'moderna' ? 10 : 8.4) / Math.max(...f.split(/\s+/).map((x) => x.length)))));
/** O que gira na tela inicial: a foto da loja, se ela mandou uma, e depois os produtos. */
const naEntrada = () => (est.loja.capa ? [{ id: 'capa', capa: true, nome: '', imagem: est.loja.capa, preco: 0 }, ...chamarizes()] : chamarizes());
let vezDo = 0;
/** `solta`: foto recortada, sem fundo. Ela não tem moldura: fica em cima da cor, inteira e grande. */
const solta = (src) => (recortada(src) ? 'solta' : '');
const rosto = (p) => (p.imagem ? html`<img class="${solta(p.imagem)}" src="${p.imagem}" alt="" data-desenho="${desenhoDe(p)}">` : figura(desenhoDe(p)));
const jeitoDaFoto = (p) => (!p.imagem ? '' : solta(p.imagem) ? 'com-recorte' : 'com-foto');
/** Em cima da foto, uma placa de vidro; do lado da comida recortada, uma etiqueta de preço torta, de cartaz. */
const etiqueta = (p) => (solta(p.imagem) ? html`<span class="etiqueta cartaz ${p.preco >= 10_000 || p.precoCheio >= 10_000 ? 'larga' : ''}">${dizeres(p)}</span>` : html`<span class="etiqueta vidro ${p.capa ? 'muda' : ''}" data-ilha="placa">${dizeres(p)}</span>`);
const dizeres = (p) => p.capa ? html`<span class="dizeres"></span>` : html`<span class="dizeres"><em>${p.nome}</em>${p.precoCheio ? html`<s>${reais(p.precoCheio + aPartir(p).menos)}</s>` : ''}${aPartir(p).varia ? html`<small class="desde">${t('a partir de')}</small>` : ''}${preco(p.preco + aPartir(p).menos)}</span>`;
const heroi = () => { const ps = naEntrada(); if (!ps.length) return html`<span class="disco">${figura(est.loja.modo === 'varejo' ? 'sacola' : 'burger')}</span>`; const p = ps[vezDo % ps.length];
  return html`<span class="disco ${jeitoDaFoto(p)}">${rosto(p)}</span>${etiqueta(p)}${ps.length > 1 ? html`<span class="pontos vidro-escuro">${ps.map((_, i) => html`<i class="${i === vezDo % ps.length ? 'este' : ''}"><b></b></i>`)}</span>` : ''}`; };
/** A etiqueta é outra a cada vez, mas a placa de vidro é a mesma: `acender` a leva para a nova. */
function trocarDizeres(p) { const e = $('#heroi .etiqueta'); if (!e) return; const x = document.createElement('template'); pintar(x, etiqueta(p)); const nova = x.content.firstElementChild; nova.classList.add('troca'); e.replaceWith(nova); acender(); }
const girarVitrine = (mesma) => girar(est?.loja.aberto ? $('#heroi') : null, { vez: vezDo, mesma, itens: naEntrada, virou: (n) => { vezDo = n; }, refazer: () => { if (tela === 'inicio') desenhar(); }, dizer: trocarDizeres,
  camada: (p, comFoto) => { const x = document.createElement('template'); pintar(x, rosto(comFoto ? p : { ...p, imagem: '' })); return document.importNode(x.content.firstElementChild, true); /* dentro do template a foto não carrega */ } });

const TELAS = {
  carregando: () => html`<section class="tela espere"><div class="miolo"><h1>${realce(t('Só um instante…'))}</h1>${v.erro ? html`<p class="texto">${v.erro}</p>` : ''}<div class="espera" aria-hidden="true"></div></div></section>`,
  vincular: () => html`<section class="vincular noite"><h1>Vincule este <em>aparelho</em></h1>${v.vinculo ? html`<div class="vinculo"><p>No painel da loja, abra <b>Aparelhos</b> e digite:</p><p class="codigo" role="img" aria-label="${[...v.vinculo.codigo].join(' ')}">${v.vinculo.codigo.slice(0, 3)}<span></span>${v.vinculo.codigo.slice(3)}</p><p>Ou aponte a câmera do celular:</p><div class="qr">${bruto(v.vinculo.qr)}</div></div>` : html`<p>${v.erro ?? 'Gerando o código…'}</p>`}${fila().length ? html`<p class="alerta">Este aparelho ainda guarda ${fila().length} pedido(s) feitos sem internet.</p>` : ''}</section>`,
  inicio: () => html`<section class="inicio noite"><h1 class="so-leitor">${est.loja.nome}</h1><button type="button" class="tocar" data-acao="comecar">
      <span class="inicio-marca">${marca()}</span><span class="chamada" data-k="${tamanhoDaFrase(est.loja.chamada)}">${realce(est.loja.chamada)}</span>
      <span class="heroi" id="heroi" aria-hidden="true">${heroi()}</span>
      <span class="toque">${est.loja.aberto ? icone('dedo') : ''}<span>${est.loja.aberto ? est.loja.modo === 'varejo' ? t('Toque aqui ou passe o produto no leitor') : t('Toque para começar') : t('Fechado agora')}</span></span></button><div class="extras">${linguas()}<div class="atalhos">${atalho('letra', ligado('letrona'), t('Letra maior'))}${temVoz() ? atalho('ouvir', ouvindo, t('Ouvir')) : ''}${botaoAcesso()}</div></div></section>`,
  consumo: () => html`<section class="tela consumo">${titulo(t('É para comer aqui ou levar?'), t('Toque em uma das opções'))}<div class="miolo"><div class="duas">${escolheOnde('aqui', 'bandeja', t('Comer aqui'))}${escolheOnde('levar', 'sacola', t('Para levar'))}</div></div><div class="acoes">${voltar('inicio')}</div></section>`,
  cardapio: () => html`<section class="cardapio ${naCasa() ? 'na-casa' : ''}">${naCasa() && capaFixa() && oferta() ? html`<div class="capa">${faixa()}</div>` : ''}<nav class="categorias" aria-label="${t('Categorias')}"><button type="button" class="buscar" data-acao="buscar">${icone('busca')}<span>${t('Buscar')}</span></button>${categorias().map((c) => html`<button type="button" class="secao" data-letras="${Math.min(14, Math.max(...c.nome.split(/[\s/-]+/).map((x) => x.length)))}" data-acao="categoria" data-v="${c.id}" aria-current="${c.id === secaoAtual()?.id}">${rostoDaSecao(c)}<span>${c.nome}</span></button>`)}</nav>
    <div class="vitrine" id="vitrine">${vitrine()}</div><button type="button" class="descer" data-acao="descer" tabindex="-1" aria-hidden="true" hidden><span>${t('Ver mais')}${icone('desce')}</span><span>${t('Voltar ao topo')}${icone('sobe')}</span></button><aside class="lado" id="lado" aria-label="${t('Sua sacola')}">${sacola()}</aside><div class="rodape" id="rodape">${rodape()}</div><div class="fecho" id="fecho">${fecho()}</div></section>`,
  busca: () => digita(t('O que você procura?'), '', vazioOu(v.busca, t('Digite o nome')), tecladoLetras(), voltar('cardapio', t('Voltar ao cardápio')), html`<button type="button" class="limpar" data-acao="tecla" data-v="limpar" aria-label="${t('Apagar tudo')}" ${bruto(v.busca ? '' : 'hidden')}>${icone('fecha')}</button><div class="vitrine achados" id="achados">${achados()}</div>`),
  sugestoes: () => html`<section class="tela sugestoes">${titulo(t('Que tal levar também?'), t('Toque para colocar na sacola'))}<div class="miolo"><ul class="grade">${v.sugeridos.map(produto).filter(Boolean).map((p) => cartao(p))}</ul></div><div class="acoes">${voltar('ver-pedido')}${seguinte('sugestoes-ok', v.itens.some((i) => v.sugeridos.includes(i.produtoId)) ? t('Continuar') : t('Não, obrigado'))}</div></section>`,
  obs: () => digita(t('Alguma observação?'), produto(deLinha(v.obsDe)?.produtoId)?.nome, vazioOu(v.obs, t('Ex.: sem cebola')), tecladoLetras(), html`${voltar('obs-volta')}${seguinte('obs-ok', t('Guardar'))}`, semIngredientes()),
  cupom: () => digita(t('Digite o código do cupom'), '', vazioOu(v.cupomTexto, t('Código')), tecladoLetras(), html`${voltar('pagamento')}${seguinte('cupom-ok', t('Usar cupom'))}`),
  nome: () => digita(t('Como podemos chamar você?'), t('A gente chama por este nome quando ficar pronto'), vazioOu(v.nome, t('Seu primeiro nome')), tecladoLetras(), html`${voltar(v.nomeDe === 'pagamento' ? 'nome-volta' : 'ver-pedido')}${seguinte('nome-ok', v.nome || est.loja.nomeCliente === 'obrigatorio' ? t('Continuar') : t('Pular'))}`),
  documento: () => digita(t('Digite seu CPF para pagar com Pix'), t('O banco pede o CPF de quem paga'), v.documento ? cpf(v.documento) : html`<span>000.000.000-00</span>`, tecladoNumeros(), html`${voltar('pagamento')}${seguinte('documento-ok', t('Continuar'))}`, temCaixa() ? html`<button type="button" class="segundo sem-cpf" data-acao="pagar" data-v="caixa">${t('Não tenho CPF: pagar no caixa')}</button>` : ''),
  pagamento: () => html`<section class="tela pagamento">${titulo(aPagar() > 0 ? t('Como você quer pagar?') : t('Você não paga nada'), aPagar() > 0 ? t('Toque em uma das opções') : '')}<div class="miolo">
    <div class="conta"><p class="valor"><span>${t('Total')}</span>${preco(aPagar())}</p>${v.consumo ? html`<p class="texto onde-dito">${v.consumo === 'aqui' ? t('Comer aqui') : t('Para levar')}</p>` : ''}${v.cupom ? html`<p class="texto">${t('Cupom {x}: menos {v}', { x: v.cupom.codigo, v: reais(v.cupom.desconto) })}</p>` : ''}${demora()}</div>
    <div class="duas">${temPix() && aPagar() > 0 ? grande('pagar', 'pix', 'pix', 'Pix', t('Pague pelo celular, agora')) : ''}${aPagar() > 0 && temCaixa() ? grande('pagar', 'caixa', 'registradora', t('No caixa'), t('Leve a senha até o caixa'), temPix() ? 'clara' : '') : ''}</div>${est.loja.nomeCliente === 'nao' ? '' : html`<button type="button" class="quem" data-acao="nome">${icone('pessoa')}<span>${v.nome.trim() ? html`<small>${t('Vamos chamar por')}</small><b>${v.nome.trim()}</b>` : html`<b>${t('Quer que chamem pelo seu nome?')}</b><small>${t('Toque para escrever. Se preferir, chamamos só pela senha')}</small>`}</span>${icone('vai')}</button>`}</div>
    <div class="acoes">${voltar('ver-pedido', t('Voltar ao pedido'))}${v.cupom ? html`<button type="button" class="segundo" data-acao="tirar-cupom">${icone('fecha')}${t('Tirar cupom')}</button>` : est.loja.cupons && conectado ? html`<button type="button" class="segundo" data-acao="cupom">${icone('cupom')}${t('Tenho um cupom')}</button>` : ''}${aPagar() <= 0 ? html`<button type="button" class="principal" data-acao="pagar" data-v="caixa">${t('Concluir pedido')}</button>` : ''}</div></section>`,
  enviando: () => html`<section class="tela espere"><div class="miolo">${figura(v.pagamento === 'pix' ? 'pix' : 'sacola')}<h1>${realce(v.pagamento === 'pix' ? t('Gerando o Pix…') : t('Enviando seu pedido…'))}</h1><div class="espera" aria-hidden="true"></div></div></section>`,
  pix: () => html`<section class="tela pix">${titulo(t('Aponte a câmera do app do seu banco'))}<div class="miolo"><div class="qr">${bruto(v.pedido.pix.qr)}</div><div class="pix-lado"><p class="valor">${preco(v.pedido.total)}</p>${como(t('Abra o app do seu banco'), t('Escolha pagar com Pix e ler o QR code'), t('Aponte para esta tela e confirme'))}<div class="prazo"><p id="pix-tempo" class="tempo"></p><div class="regua" aria-hidden="true"><i id="pix-regua"></i></div></div><p id="pix-rede" class="alerta" hidden>${t('Sem conexão agora. Se você já pagou, espere: a confirmação aparece aqui.')}</p></div></div><div class="acoes"><button type="button" class="segundo volta" data-acao="desistir">${icone('fecha')}${t('Cancelar o Pix')}</button></div></section>`,
  duvida: () => html`<section class="tela fim noite"><div class="miolo"><h1>${realce(t('Não consegui confirmar seu Pix'))}</h1><p class="texto">${t('Se você pagou, vá ao caixa e mostre esta senha com o comprovante.')}</p><p class="senha">${v.pedido.senha}</p></div><div class="acoes"><button type="button" class="principal" data-acao="recomecar">${t('Terminar')}</button></div></section>`,
  fim: () => html`<section class="tela fim noite"><div class="miolo"><span class="feito-selo" aria-hidden="true">${icone('certo')}</span><h1 aria-describedby="fim-fala">${realce(v.pedido.pago ? v.pedido.total ? t('Pago! Seu pedido já foi.') : t('Pronto! Seu pedido já foi.') : t('Agora é só pagar no caixa'))}</h1><div class="bilhete"><p class="rotulo">${t('Sua senha')}${v.pedido.nome ? html`, ${v.pedido.nome}` : ''}</p><p class="senha">${v.pedido.senha}</p>${v.pedido.pago ? '' : html`<p class="valor">${preco(v.pedido.total)}</p>`}</div>
    ${como(est.aparelho.imprime ? t('Pegue o cupom impresso.') : '', v.pedido.pago ? '' : t('Vá até o caixa, diga a senha e pague'), est.aparelho.imprime ? '' : t('Guarde este número ou tire uma foto.'), est.loja.modo === 'varejo' ? '' : t('Espere chamarem a sua senha'))}${demora()}</div><p class="so-leitor" id="fim-fala">${t('Sua senha')}: ${soletrar(v.pedido.senha)}. ${t('Total')} ${reais(v.pedido.total)}</p><p class="fecha-em" id="fecha-em" aria-hidden="true"></p><div class="acoes"><button type="button" class="segundo" data-acao="mais-tempo">${icone('relogio')}${t('Mais tempo')}</button><button type="button" class="principal" data-acao="recomecar">${t('Terminar')}</button></div></section>`,
};

// ── Cardápio ──
const destaques = () => [...new Set([...est.produtos.filter((p) => p.destaque || p.promocao).map((p) => p.id), ...(est.populares ?? [])])].map(produto).filter((p) => p?.disponivel).slice(0, 12);
function categorias() {
  const cs = est.categorias.filter((c) => est.produtos.some((p) => p.categoria === c.id));
  const soltos = est.produtos.some((p) => !cs.some((c) => c.id === p.categoria));
  const todas = soltos ? [...cs, { id: 'outros', nome: cs.length ? t('Outros') : t('Produtos') }] : cs;
  // A página de entrada só vale a pena com catálogo grande o bastante para alguém se perder nele.
  return todas.length >= 2 && est.produtos.length >= 8 ? [{ id: 'destaques', nome: t('Início') }, ...todas] : todas;
}
const secaoAtual = () => { const cs = categorias(); return cs.find((c) => c.id === v.categoria) ?? cs[0]; };
const naCasa = () => secaoAtual()?.id === 'destaques';
const daSecao = (id) => { const cs = categorias(); return est.produtos.filter((p) => (id === 'outros' ? !cs.some((x) => x.id === p.categoria) : p.categoria === id)); };
/** A oferta da vez: uma faixa com a foto. No totem em pé ela fica no alto o tempo todo; no resto, abre a página de início. */
const oferta = () => { const o = chamarizes()[0]; return o && (o.precoCheio || o.destaque) ? o : null; };
const emPe = matchMedia('(orientation: portrait) and (min-width: 641px) and (min-height: 1100px) and (max-aspect-ratio: 4/5)'); emPe.addEventListener('change', () => { if (est && tela === 'cardapio') refazer(); });
const capaFixa = () => emPe.matches && !ligado('letrona') && !ligado('alcance');
const faixa = () => { const o = oferta(); return o ? html`<button type="button" class="faixa-oferta ${solta(o.imagem) ? 'com-recorte' : ''}" data-acao="produto" data-v="${o.id}">${o.imagem ? html`<img class="${solta(o.imagem)}" src="${o.imagem}" alt="" data-desenho="${desenhoDe(o)}" decoding="async">` : semFoto(desenhoDe(o))}<span class="faixa-texto" ${/\S{11}/.test(o.nome) ? 'data-longa' : ''}><span class="selo">${o.precoCheio ? t('Oferta de agora') : t('Destaque da casa')}</span><b>${o.nome}</b><span class="faixa-fim"><span class="faixa-preco">${valor(o)}</span><span class="quero">${t('Quero este')}${icone('seta')}</span></span></span></button>` : ''; };
/** A seção na coluna: a foto do que mais sai nela ou, sem foto, o desenho. */
function rostoDaSecao(c) {
  if (c.id === 'destaques') return semFoto('loja'); const ps = daSecao(c.id), pop = (est.populares ?? []).map(produto).filter(Boolean);
  const f = pop.find((p) => p.imagem && ps.includes(p)) ?? ps.find((p) => p.imagem && p.disponivel); return f ? html`<img class="${solta(f.imagem)}" src="${f.imagem}" alt="" data-desenho="${desenhoDaSecao(c)}" decoding="async">` : semFoto(desenhoDaSecao(c));
}
/** A entrada do cardápio: a oferta da vez e o que mais sai. As seções estão na coluna do lado, como no cardápio inteiro. */
function casa() {
  const pop = (est.populares ?? []).map(produto).filter((p) => p?.disponivel).slice(0, 6), mais = pop.length >= 3 ? pop : [];
  const resto = destaques().filter((p) => !mais.includes(p)), o = oferta();
  // Quem já está na faixa vai para o fim da fila, para não aparecer duas vezes seguidas.
  const fila = (ps) => (ligado('alcance') ? ps : [...ps].sort((a, b) => (a === o) - (b === o))).map(cartao);
  // Loja nova ainda não tem o que mais sai: a entrada se completa com um pouco de cada seção.
  const ja = new Set([...mais, ...resto, o]), porSecao = est.categorias.map((c) => daSecao(c.id).filter((p) => p.disponivel && !ja.has(p)).sort((a, b) => Boolean(b.imagem) - Boolean(a.imagem)));
  for (let r = 0; mais.length + resto.length < 6 && porSecao.some((ps) => ps[r]); r++) for (const ps of porSecao) if (ps[r] && mais.length + resto.length < 6) resto.push(ps[r]);
  // Em tela baixa a faixa tomaria o lugar dos produtos: a oferta entra na lista, com o preço de/por.
  return html`<h1 class="so-leitor" tabindex="-1">${t('Olá! O que você vai querer?')}</h1>${capaFixa() || ligado('alcance') ? '' : faixa()}
    ${mais.length ? html`<h2>${t('Mais pedidos')}</h2><ul class="grade">${fila(mais)}</ul>` : ''}${resto.length ? html`<h2>${t('Destaques')}</h2><ul class="grade">${fila(resto)}</ul>` : ''}`;
}
const nomeDaSecao = (id) => est.categorias.find((c) => c.id === id)?.nome;
const desenhoDe = (p) => p.capa ? 'loja' : figuraDe(p.nome, nomeDaSecao(p.categoria), est.loja.modo);
const desenhoDaSecao = (c) => (c.id === 'destaques' ? 'loja' : c.id === 'outros' ? est.loja.modo === 'varejo' ? 'caixa' : 'sacola' : figuraDe(c.nome, '', est.loja.modo));
/** Sem foto, um desenho do que é, nas cores da loja. */
const semFoto = (desenho) => html`<span class="sem-foto">${figura(desenho)}</span>`;
const retrato = (p) => (p.imagem ? html`<img class="${solta(p.imagem)}" src="${p.imagem}" alt="" data-desenho="${desenhoDe(p)}" loading="lazy" decoding="async">` : semFoto(desenhoDe(p)));
let recente = null; // o que acabou de entrar na sacola: só o número dele pula
/** O menor preço que a pessoa pode pagar: com escolha obrigatória que custa, o preço da ficha sozinho seria mentira.
 *  Extra é opcional e tem o preço dele: por causa dele, "a partir de" só faria desconfiar do preço certo. */
function aPartir(p) {
  let menos = 0, mais = 0; for (const g of p.adicionais.filter((x) => x.min > 0)) { const x = g.opcoes.map((o) => o.preco).sort((a, b) => a - b), soma = (l) => l.reduce((s, y) => s + y, 0); menos += soma(x.slice(0, g.min)); mais += soma(x.slice(-g.max)); }
  return { menos, varia: mais > menos };
}
const valor = (p) => { const { menos, varia } = aPartir(p), de = varia ? html`<small class="desde">${t('a partir de')}</small>` : '';
  return p.precoCheio ? html`<span class="de-por" role="img" aria-label="${varia ? `${t('a partir de')} ` : ''}${t('De {de} por {por}', { de: reais(p.precoCheio + menos), por: reais(p.preco + menos) })}"><s aria-hidden="true">${reais(p.precoCheio + menos)}</s><span aria-hidden="true">${de}${preco(p.preco + menos)}</span></span>` : html`<span class="valor-de">${de}${preco(p.preco + menos)}</span>`; };
const cartao = (p) => {
  const n = v.itens.filter((i) => i.produtoId === p.id).reduce((s, i) => s + i.quantidade, 0);
  return html`<li><button type="button" class="cartao ${p.precoCheio ? 'oferta' : ''} ${n ? 'dentro' : ''}" data-acao="produto" data-v="${p.id}" ${bruto(p.disponivel ? '' : 'disabled')}><span class="cartao-foto">${retrato(p)}${n ? html`<span class="tem ${p.id === recente ? 'pula' : ''}" role="img" aria-label="${t('{n} na sacola', { n })}">${n}</span>` : p.disponivel ? html`<span class="por-mais" aria-hidden="true">${icone('mais')}</span>` : ''}${p.disponivel && p.estoque <= 5 ? html`<span class="restam">${p.estoque === 1 ? t('Resta 1') : t('Restam {n}', { n: p.estoque })}</span>` : ''}</span><span class="cartao-texto"><span class="cartao-nome">${p.nome}</span>${p.descricao ? html`<span class="cartao-desc">${p.descricao}</span>` : ''}${p.etiquetas?.length ? html`<span class="selos">${p.etiquetas.map((e) => html`<i>${t(e)}</i>`)}</span>` : ''}${p.disponivel ? valor(p) : html`<span class="acabou">${t('Acabou')}</span>`}</span></button></li>`;
};
/** Nem todo mundo sabe que a lista rola: enquanto houver produto embaixo, um botão mostra o caminho. */
function temMais() { const x = $('#vitrine'), b = $('.descer'); if (x && b) { const cabe = x.clientHeight + (b.hidden ? 0 : b.offsetHeight), sobra = x.scrollHeight - cabe; b.hidden = cabe < 240 || sobra < 40; x.classList.toggle('rola', !b.hidden); b.toggleAttribute('data-fim', x.scrollHeight - x.scrollTop - x.clientHeight < 24); }
  // Nas outras áreas que rolam, a borda de baixo esmaece enquanto houver o que ver.
  for (const e of document.querySelectorAll('.miolo, .tira .rola, .escolha, .folha-corpo, .achados, .categorias')) e.toggleAttribute('data-mais', e.scrollHeight - e.scrollTop - e.clientHeight > 12);
  // Ninguém paga sem saber que há mais itens embaixo.
  const r = $('.rola', folha), d = $('.descer-pedido', folha); if (r && d) { const fim = r.getBoundingClientRect().bottom - 30, n = [...r.querySelectorAll('.itens > li')].filter((li) => (li.querySelector('.passo') ?? li).getBoundingClientRect().bottom > fim + 32).length; d.hidden = !n || r.scrollHeight - r.scrollTop - r.clientHeight < 12; $('span', d).textContent = n === 1 ? t('Mais 1 item abaixo') : t('Mais {n} itens abaixo', { n }); } }
if ('ResizeObserver' in window) { const olho = new ResizeObserver(temMais); new MutationObserver(() => { olho.disconnect(); for (const e of [$('#vitrine'), ...document.querySelectorAll('#vitrine > *')]) if (e) olho.observe(e); }).observe(palco, { childList: true, subtree: true }); new MutationObserver(temMais).observe(folha, { childList: true, attributes: true, attributeFilter: ['open'] }); }
for (const e of [palco, folha]) e.addEventListener('scroll', temMais, { capture: true, passive: true }); addEventListener('resize', temMais);
function vitrine() {
  const c = secaoAtual(), velho = trocando(), troca = velho ? html`<div class="trocando"><p tabindex="-1">${t('Escolha o que entra no lugar de {x}', { x: curto(produto(velho.produtoId).nome) })}</p><button type="button" class="segundo" data-acao="nao-trocar">${t('Deixar como está')}</button></div>` : ''; if (!c) return html`<p class="vazio">${t('Ainda não há produtos aqui.')}</p>`;
  if (c.id === 'destaques') return html`${troca}${casa()}`;
  const ps = daSecao(c.id);
  return html`${troca}<h1 tabindex="-1">${c.nome}</h1><ul class="grade">${ps.slice(0, v.limite).map(cartao)}</ul>${ps.length > v.limite ? html`<button type="button" class="segundo mais" data-acao="mais">${t('Mostrar mais')}</button>` : ''}`;
}
function achados() {
  const pop = destaques().slice(0, 6), pedidos = pop.length ? html`<h2>${t('Mais pedidos')}</h2><ul class="grade">${pop.map(cartao)}</ul>` : '';
  if (v.busca.trim().length < 2) return pedidos;
  const ps = procurar(est.produtos, est.categorias, v.busca);
  return ps.length ? html`<ul class="grade">${ps.map(cartao)}</ul>` : html`<p class="vazio">${t('Não achei “{x}”.', { x: v.busca.trim() })}</p>${pedidos}`;
}
const linha = (i) => { const n = i.n, p = produto(i.produtoId); return html`<li><span class="linha-foto">${retrato(p)}</span><div class="linha-nome"><b>${p.nome}</b></div><span class="linha-preco">${reais(precoItem(i) * i.quantidade)}</span><div class="passo">${p.adicionais.length ? html`<button type="button" class="anotar" data-acao="trocar" data-v="${n}" aria-label="${t('Mudar')}: ${p.nome}">${icone('trocar')}${t('Mudar')}</button>` : est.loja.modo === 'comida' ? html`<button type="button" class="anotar" data-acao="trocar-por" data-v="${n}" aria-label="${t('Trocar')}: ${p.nome}">${icone('trocar')}${t('Trocar')}</button>` : ''}${est.loja.observacoes && est.loja.modo === 'comida' ? html`<button type="button" class="anotar" data-acao="obs" data-v="${n}">${icone('recado')}${t('Observação')}</button>` : ''}<span class="conta-n"><button type="button" data-acao="menos" data-v="${n}" aria-label="${i.quantidade === 1 ? t('Tirar') : t('Menos um')}: ${p.nome}">${icone(i.quantidade === 1 ? 'lixo' : 'menos')}</button><span class="n" role="img" aria-label="${t('Quantidade')}: ${i.quantidade}">${i.quantidade}</span><button type="button" data-acao="mais-um" data-v="${n}" aria-label="${t('Mais um')}: ${p.nome}">${icone('mais')}</button></span></div>${nomesOpcoes(i).length || i.obs ? html`<p class="linha-extras">${nomesOpcoes(i).join(', ')}${i.obs ? html`<span class="obs">“${i.obs}”</span>` : ''}</p>` : ''}</li>`; };
/** Comer aqui ou levar, à vista e a um toque: quem errou na primeira tela não precisa recomeçar. */
const onde = () => (est.loja.modo === 'comida' && est.loja.perguntarConsumo ? html`<div class="onde" role="group" aria-label="${t('É para comer aqui ou levar?')}">${[['aqui', t('Comer aqui')], ['levar', t('Para levar')]].map(([x, nome]) => html`<button type="button" data-acao="trocar-consumo" data-v="${x}" aria-pressed="${v.consumo === x}">${nome}</button>`)}</div>` : '');
/** O que combina com o pedido, ali mesmo onde a pessoa confere: não é mais uma tela no caminho de quem tem pressa. */
const combina = () => { const ps = (v.sugeridos ?? []).map(produto).filter((p) => p?.disponivel && !naSacola(p.id) && !v.recusados?.has(p.id)); return ps.length && v.itens.length ? html`<div class="combina"><h3>${t('Combina com o seu pedido')}</h3><ul>${ps.map((p) => html`<li><button type="button" class="mini" data-acao="combina" data-v="${p.id}">${retrato(p)}<span><b>${p.nome}</b><small>${valor(p)}</small></span><i aria-hidden="true">${icone('mais')}</i></button></li>`)}</ul></div>` : ''; };
const desfaz = () => (v.tirado ? html`<p class="desfaz" role="status"><span>${t('{x} saiu do pedido', { x: curto(produto(v.tirado.i.produtoId)?.nome ?? '') })}</span><button type="button" data-acao="desfazer">${icone('desfaz')}${t('Desfazer')}</button></p>` : '');
const sacola = (naFolha) => html`<div class="tira"><div class="tira-topo"><h2 tabindex="-1" ${bruto(naFolha ? 'id="folha-t" autofocus' : '')}>${t('Seu pedido')}${v.itens.length ? html` <small>${quantos()} ${quantos() === 1 ? t('item') : t('itens')}</small>` : ''}</h2>${v.itens.length ? onde() : ''}</div>${v.itens.length ? html`<div class="rola"><ul class="itens">${v.itens.map(linha)}</ul>${naFolha ? combina() : ''}</div>${naFolha ? html`<button type="button" class="descer-pedido" data-acao="descer-pedido" tabindex="-1" aria-hidden="true" hidden><span></span>${icone('desce')}</button>` : ''}<div class="pe">${desfaz()}<p class="soma"><span>${t('Total')}</span>${totalVivo(naFolha ? 'folha' : 'lado')}</p></div>` : html`<div class="vazia">${figura('sacola')}<p>${t('Toque nos produtos para colocar aqui.')}</p></div><div class="pe">${desfaz()}</div>`}</div>`;
/** Com a sacola do lado, dá para conferir ali mesmo, e o botão já leva ao pagamento. */
const semLado = matchMedia('(max-width: 1000px), (orientation: portrait)'); semLado.addEventListener('change', () => { if (est && tela === 'cardapio') { pintar($('#fecho'), fecho()); pintar($('#rodape'), rodape()); } });
/** Em pé, uma barra só: quantos itens, quanto deu e o caminho para seguir. Dois botões que abriam a mesma folha faziam escolher à toa. */
const rodape = () => (!semLado.matches ? '' : v.itens.length ? html`<button type="button" class="principal ver" data-acao="ver-sacola"><span class="quantos">${icone('sacola')}<b aria-hidden="true">${quantos()}</b><span class="so-leitor">${quantos()} ${quantos() === 1 ? t('item') : t('itens')}</span></span><span class="ver-nome">${t('Conferir pedido')}</span><span class="ver-total">${totalVivo('rodape')}</span>${icone('seta')}</button>` : html`<p class="dica">${icone('dedo')}${t('Toque nos produtos para colocar na sacola')}</p>`);
const fecho = () => semLado.matches ? '' : html`<button type="button" class="principal" data-acao="fechar-pedido" ${bruto(v.itens.length ? '' : 'disabled')}><span>${t('Ir para o pagamento')}</span>${icone('seta')}</button>`;
/** `tirado`: o item que acabou de sair. O "Desfazer" fica à vista até a próxima mudança, sem pressa de relógio. */
/** Mexer nos itens derruba o cupom, que é conferido de novo na hora de pagar; mudar só o "comer aqui", não. */
const mudouSacola = (tirado = null, cupom = null) => { v.tirado = tirado; v.cupom = cupom; return comFoco(() => mostrarDiferenca(() => (tela === 'cardapio' ? [$('#lado'), $('#rodape'), $('#fecho')] : [palco]).concat(folha.open ? folha : []), repintarSacola)); };
function repintarSacola() {
  if (tela === 'cardapio') {
    const y = $('#vitrine').scrollTop, l = $('.tira .rola')?.scrollTop ?? 0;
    pintar($('#vitrine'), vitrine()).scrollTop = y; pintar($('#lado'), sacola()); pintar($('#rodape'), rodape()); pintar($('#fecho'), fecho());
    const u = $('.tira .rola'); if (u) u.scrollTop = l;
    temMais();
  } else if (tela === 'busca') { const a = $('#achados'), y = a.scrollTop; pintar(a, achados()).scrollTop = y; } else if (tela === 'sugestoes') desenhar();
  recente = null;
  if (folha.open && folha.dataset.tipo === 'sacola') { if (v.itens.length || v.tirado) pintarFolhaSacola(); else fecharFolha(); }
  acender();
}
/** Tocar em + no fim de uma sacola comprida não pode jogar a lista de volta para o começo. */
function pintarFolhaSacola() { const y = folha.scrollTop, l = $('.tira .rola', folha)?.scrollTop ?? 0; pintar(folha, folhaSacola()); folha.scrollTop = y; const u = $('.tira .rola', folha); if (u) u.scrollTop = l; temMais(); if (!recado.hidden) ditar(); acender(); }
const folhaSacola = () => html`${dito()}${passos(1)}${sacola(true)}<div class="acoes"><button type="button" class="segundo" data-acao="fechar-folha">${icone('mais')}${t('Pedir mais')}</button><button type="button" class="principal" data-acao="fechar-pedido" ${bruto(v.itens.length ? '' : 'disabled')}><span>${t('Pagar')}</span>${icone('seta')}</button></div>`;
const centrarCategoria = () => $('.categorias [aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });


// ── Observação com um toque: o que a descrição do produto diz que vem, a pessoa pode pedir para tirar ──
const MAX_OBS = 80, partesDaObs = (o) => o.split(',').map((x) => x.trim()).filter(Boolean), minha = (x) => `sem ${x}`;
const temNaObs = (o, x) => partesDaObs(o).some((y) => y.toLowerCase() === minha(x));
const comOuSem = (o, x) => { const ps = partesDaObs(o), novo = (temNaObs(o, x) ? ps.filter((y) => y.toLowerCase() !== minha(x)) : [...ps, minha(x)]).join(', '); return novo.length > MAX_OBS ? o : novo.slice(0, 1).toUpperCase() + novo.slice(1); };
const semIngredientes = () => { const xs = tiraveis(produto(deLinha(v.obsDe)?.produtoId)?.descricao); return xs.length ? html`<div class="tiraveis">${xs.map((x) => html`<button type="button" data-acao="sem" data-v="${x}" aria-pressed="${temNaObs(v.obs, x)}">${t('Sem {x}', { x })}</button>`)}</div>` : ''; };
const marcarIngredientes = () => { for (const b of document.querySelectorAll('.tiraveis button')) b.setAttribute('aria-pressed', temNaObs(v.obs, b.dataset.v)); };
const naSacola = (id) => v.itens.filter((i) => i.produtoId === id).reduce((s, i) => s + i.quantidade, 0);
/** Avisa na hora, e não só na de pagar, quando pedem mais do que resta. */
function cabe(id, mais) { const p = produto(id); if (p.estoque === undefined || naSacola(id) + mais <= p.estoque) return true; avisar(t('Só restam {n} de {x}.', { n: p.estoque, x: p.nome })); return false; }
const chaveDe = (i) => i.produtoId + '|' + [...i.opcoes].sort().join() + '|' + (i.obs ?? '');
/** 99 é o que cabe numa linha: melhor avisar do que cortar calado e dizer que entrou. */
const passa = (n) => { if (n <= 99) return false; avisar(t('São no máximo 99 de cada item.')); return true; };
function por(produtoId, opcoes, quantidade, primeiro = !v.itens.length) {
  if (!cabe(produtoId, quantidade)) return false;
  const novo = { n: ++serie, produtoId, opcoes, quantidade };
  const igual = v.itens.find((i) => chaveDe(i) === chaveDe(novo));
  if (igual ? passa(igual.quantidade + quantidade) : v.itens.length >= 60) { if (!igual) avisar(t('A sacola está cheia. Finalize este pedido e faça outro.')); return false; }
  if (igual) igual.quantidade += quantidade; else v.itens.push(novo);
  if (primeiro) contar('colocou'); v.recusados?.delete(produtoId);
  if (v.sugeridos?.includes(produtoId) && !v.aceitou) { v.aceitou = true; contar('sugestao_aceita'); }
  recente = produtoId; mudouSacola(); return igual ?? novo;
}
/** Onde a sacola está à vista agora: a foto da linha do item, na tela com a sacola do lado, ou o ícone da barra de baixo. */
function ondeEntrou(n) {
  if (tela !== 'cardapio') return null; const li = $(`#lado [data-acao=menos][data-v="${n}"]`)?.closest('li');
  return li?.offsetWidth ? [$('.linha-foto > *', li), $('.linha-nome', li)].find((x) => x?.offsetWidth) : $('#rodape .quantos .icone');
}
/** Põe na sacola mostrando: a foto sai de onde a pessoa tocou e cai na sacola. */
function porMostrando(p, opcoes, quantidade, foto, daFolha) {
  const i = por(p.id, opcoes, quantidade); if (!i) return false;
  const li = $(`#lado [data-acao=menos][data-v="${i.n}"]`)?.closest('li'), u = li?.closest('.rola'); if (li?.offsetWidth) u.scrollTop = Math.min(li.offsetTop, Math.max(u.scrollTop, li.offsetTop + li.offsetHeight - u.clientHeight)); // sacola comprida: rola até a linha que mudou
  if (daFolha) fecharPara(folha, null);
  // Leitor de código com uma folha aberta: o item entra, e quem estava escolhendo ou conferindo continua onde estava.
  const bolsa = document.createElement('span'); pintar(bolsa, icone('sacola')); if (!folha.open) voar({ foto, alvo: () => ondeEntrou(i.n), bolsa, quantos: quantidade, nova: i.quantidade === quantidade });
  avisar(t('{x} na sacola', { x: curto(p.nome) }), 2200, true); return true;
}
const curto = (s) => (s.length > 28 ? `${s.slice(0, 26).trimEnd()}…` : s);
const fotoEm = (e) => $('img, .sem-foto', e);
function abrirProduto(p, b) {
  if (!p?.disponivel) return;
  if (!p.adicionais.length) { if (trocando()) porNoLugar(p, [], trocando().quantidade); else porMostrando(p, [], 1, b && pegarFoto(fotoEm(b))); return; }
  escolha = { p, opcoes: new Set(), quantidade: trocando()?.quantidade ?? 1, etapa: 0 };
  abrirFolha('produto', folhaProduto()); folha.scrollTop = 0;
}
/** Trocar um item por outro: o escolhido entra no lugar do que sai, na mesma linha e na mesma quantidade. */
const trocando = () => (v.trocando && ['cardapio', 'busca'].includes(tela) ? deLinha(v.trocando) : null);
/** Quem abre a sacola ou vai pagar desistiu da troca: dali em diante, tocar num produto soma. */
const largarTroca = () => { if (!v.trocando) return; v.trocando = null; if (tela === 'cardapio') refazer(); };
function porNoLugar(p, opcoes, quantidade) {
  const velho = trocando(); v.trocando = null; if (velho.produtoId === p.id && !opcoes.length) { mudouSacola(); return verPedido(velho.n); }
  // O que sai libera o lugar antes: com a sacola cheia ou o estoque no fim, trocar continua cabendo.
  const antes = v.itens, lugar = antes.indexOf(velho); v.itens = antes.filter((x) => x !== velho); const i = por(p.id, opcoes, quantidade, false); if (!i) { v.itens = antes; v.trocando = velho.n; return; }
  (v.recusados ??= new Set()).add(velho.produtoId); v.recusados.delete(p.id); if (v.itens.indexOf(i) >= lugar) v.itens.splice(lugar, 0, ...v.itens.splice(v.itens.indexOf(i), 1));
  mudouSacola(); verPedido(i.n); avisar(t('{x} no lugar de {y}', { x: curto(p.nome), y: curto(produto(velho.produtoId).nome) }), 2600, true);
}
/** Volta para onde o pedido se confere: a folha ou, se a sacola está do lado, o próprio cardápio. A linha que mudou pisca. */
function verPedido(n) {
  if (tela !== 'cardapio') ir('cardapio'); if ($('#lado')?.offsetWidth) { if (folha.open) fecharFolha(); } else if (v.itens.length) ACOES['ver-sacola'](); else if (folha.open) fecharFolha();
  const li = n && [...document.querySelectorAll(`[data-acao=mais-um][data-v="${n}"]`)].map((b) => b.closest('li')).find((x) => x.offsetWidth); if (li) { li.scrollIntoView({ block: 'nearest' }); li.classList.add('mudou'); }
}
/** Guarda o que foi trocado num item que já estava na sacola. */
function trocarItem() {
  const { linha: n, p, opcoes, quantidade } = escolha; let i = deLinha(n); if (!i) return fecharFolha();
  const vai = soUm() ? 1 : quantidade, par = v.itens.find((x) => x !== i && chaveDe(x) === chaveDe({ ...i, opcoes: [...opcoes] })); if (par && passa(par.quantidade + vai)) return;
  // De dois iguais, só um muda: ele sai da linha e ganha a dele, logo embaixo.
  if (soUm()) { if (v.itens.length >= 60) return avisar(t('A sacola está cheia. Finalize este pedido e faça outro.')); i.quantidade--; const novo = { ...i, n: ++serie, opcoes: [...opcoes], quantidade: 1 }; v.itens.splice(v.itens.indexOf(i) + 1, 0, novo); i = novo; }
  else { if (quantidade > i.quantidade && !cabe(p.id, quantidade - i.quantidade)) return; i.opcoes = [...opcoes]; i.quantidade = quantidade; }
  i = juntar(i); mudouSacola(); verPedido(i.n);
}
/** Duas linhas que ficaram iguais viram uma só. */
function juntar(i) { const igual = v.itens.find((x) => x !== i && chaveDe(x) === chaveDe(i)); if (!igual || igual.quantidade + i.quantidade > 99) return i; igual.quantidade += i.quantidade; v.itens = v.itens.filter((x) => x !== i); return igual; }
/** Mudando uma linha com mais de um: quantos são, e se é para mudar só um deles (é o que se quer quase sempre). */
const quantosIguais = () => (escolha.linha ? deLinha(escolha.linha)?.quantidade ?? 1 : 1), soUm = () => quantosIguais() > 1 && escolha.quais !== 'todos';
const doGrupo = (g) => g.opcoes.filter((o) => escolha.opcoes.has(o.id)).length;
const falta = (g) => doGrupo(g) < g.min;
/** O tamanho obrigatório pode ser quem tem o preço: antes da resposta, soma o mais barato dela. Preço que não existe não se mostra. */
const oQueFalta = (gs) => gs.filter(falta).reduce((s, g) => { const x = g.opcoes.filter((o) => !escolha.opcoes.has(o.id)).map((o) => o.preco).sort((a, b) => a - b); for (const y of x.slice(0, g.min - doGrupo(g))) s.menos += y; if (x[0] !== x.at(-1)) s.varia = true; return s; }, { menos: 0, varia: false });
/** Uma pergunta por vez: os números no alto dizem quantas são, e quais já foram. */
function folhaProduto() {
  const { p, opcoes, quantidade, etapa } = escolha, gs = p.adicionais, g = gs[etapa], n = doGrupo(g), ultima = etapa === gs.length - 1 || Boolean(escolha.linha), devendo = escolha.linha ? gs.some(falta) : falta(g), iguais = quantosIguais(), vezes = soUm() ? 1 : quantidade, umPreco = precoItem({ produtoId: p.id, opcoes: [...opcoes] }), resta = oQueFalta(gs);
  const respondeu = (x) => x.opcoes.filter((o) => opcoes.has(o.id)).map((o) => o.nome).join(', ');
  const pede = g.min && g.min !== g.max ? t('Escolha de {a} a {b}', { a: g.min, b: g.max }) : g.max === 1 ? t('Escolha 1 opção') : g.min ? t('Escolha {n} opções', { n: g.max }) : t('Escolha até {n} opções', { n: g.max });
  const desenhos = g.opcoes.map((o) => figuraDaOpcao(o.nome)), comDesenho = desenhos.every(Boolean); const travou = gs.findIndex(falta);
  const etapas = gs.length < 2 ? '' : html`<ol class="etapas ${gs.length < 4 ? 'com-nome' : ''}">${gs.map((x, i) => html`<li><button type="button" data-acao="etapa" data-v="${i}" class="${i !== etapa && (i < etapa || escolha.linha) && !falta(x) ? 'feita' : ''}" ${bruto(i === etapa ? 'aria-current="step"' : '')} ${bruto(gs.length < 4 ? '' : 'aria-label="')}${gs.length < 4 ? '' : t('Escolha {n} de {de}: {x}', { n: i + 1, de: gs.length, x: [x.nome, respondeu(x)].filter(Boolean).join(': ') })}${bruto(gs.length < 4 ? '' : '"')} ${bruto(travou >= 0 && i > travou && i !== etapa ? 'disabled' : '')}><i>${i !== etapa && (i < etapa || escolha.linha) && !falta(x) ? icone('certo') : i + 1}</i>${gs.length < 4 ? html`<span><b>${x.nome}</b>${respondeu(x) ? html`<small>${respondeu(x)}</small>` : ''}</span>` : ''}</button></li>`)}</ol>`;
  const quais = iguais < 2 ? '' : html`<div class="onde quais" role="group" aria-label="${t('Mudar quantos?')}">${[['um', t('Só em 1')], ['todos', t('Nos {n}', { n: iguais })]].map(([x, nome]) => html`<button type="button" data-acao="quais" data-v="${x}" aria-pressed="${(x === 'um') === soUm()}">${nome}</button>`)}</div>`;
  return html`${dito()}<div class="escolha"><div class="escolha-topo ${jeitoDaFoto(p)}">${retrato(p)}<div><h2 id="folha-t" tabindex="-1" autofocus>${p.nome}</h2>${p.descricao ? html`<p class="texto">${p.descricao}</p>` : ''}<p class="valor-ja">${resta.varia ? html`<small class="desde">${t('a partir de')}</small>` : ''}${preco(umPreco + resta.menos)}</p></div></div>${quais}${etapas}
    <fieldset data-grupo="${g.id}"><legend tabindex="-1"><span class="pergunta">${g.nome}<small>${pede}</small></span>${g.max > 1 ? html`<span class="conta-opcoes" role="img" aria-label="${t('{n} de {de} escolhidas', { n, de: g.max })}" data-ok="${n > 0 && !falta(g)}">${n}/${g.max}</span>` : ''}<span class="${!g.min ? 'livre' : falta(g) ? 'pede' : 'pede certa'}">${!g.min ? t('Opcional') : falta(g) ? t('Obrigatório') : html`${icone('certo')}${t('Escolhido')}`}</span></legend>
      <div class="opcoes ${comDesenho ? 'com-desenho' : ''}">${g.opcoes.map((o, i) => html`<button type="button" class="${g.max === 1 ? 'uma' : ''}" data-acao="opcao" data-v="${o.id}" data-g="${g.id}" aria-pressed="${opcoes.has(o.id)}"><i aria-hidden="true">${icone('certo')}</i><span>${o.nome}${o.preco ? html`<small>+ ${reais(o.preco)}</small>` : ''}</span>${comDesenho ? figura(desenhos[i]) : ''}</button>`)}</div></fieldset></div>
    <div class="acoes fixas ${ultima && iguais < 2 ? 'com-conta' : ''}">${etapa && !escolha.linha ? voltar('etapa-antes', t('Anterior')) : voltar(escolha.volta ? 'ver-pedido' : 'fechar-folha')}${ultima ? html`${iguais > 1 ? '' : html`<div class="passo"><span class="quantia">${t('Quantidade')}</span><button type="button" data-acao="qtd" data-v="-1" aria-label="${t('Menos um')}" ${bruto(quantidade === 1 ? 'disabled' : '')}>${icone('menos')}</button><span class="n" aria-live="polite">${quantidade}</span><button type="button" data-acao="qtd" data-v="1" aria-label="${t('Mais um')}">${icone('mais')}</button></div>`}<button type="button" class="principal" data-acao="colocar" data-falta="${devendo}"><span>${escolha.linha ? t('Salvar') : t('Colocar')}</span>${resta.menos || resta.varia ? '' : preco(umPreco * vezes)}</button>` : html`<button type="button" class="principal" data-acao="proximo" data-falta="${devendo}"><span>${t('Próximo')}</span>${icone('seta')}</button>`}</div>`;
}
/** Sem a escolha obrigatória não anda: diz o que falta e mostra onde. */
function podeAndar() {
  const g = escolha.p.adicionais[escolha.etapa]; if (!falta(g)) return true;
  avisar(t('Escolha: {x}', { x: g.nome }), 5000, false, true); const e = $('legend', folha), x = $('.escolha', folha), alto = e.getBoundingClientRect().top - x.getBoundingClientRect().top - ($('.etapas', x)?.offsetHeight ?? 0); if (alto < 0) x.scrollBy({ top: alto - 12, behavior: 'smooth' }); chamarAtencao(e); return false;
}
function irParaEtapa(n) {
  const lado = Math.sign(n - escolha.etapa); escolha.etapa = n; const y = $('.escolha', folha).scrollTop; pintar(folha, folhaProduto()); const x = $('.escolha', folha); x.scrollTop = lado > 0 && x.scrollHeight - x.clientHeight > 12 ? $('.etapas', x)?.offsetTop ?? 0 : Math.min(y, $('.etapas', x)?.offsetTop ?? 0); // não coube: a pergunta nova sobe, para ninguém passar sem ver as opções
  deslizar($('fieldset', x), lado); $('legend', x).focus({ preventScroll: true }); calarRecado(); temMais(); if (ouvindo) lerPartes(folha, 'legend, .opcoes button');
}
function redesenharProduto(foco) { mostrarDiferenca(() => [folha], () => { const y = $('.escolha').scrollTop; pintar(folha, folhaProduto()); $('.escolha').scrollTop = y; }); foco && $(foco, folha)?.focus({ preventScroll: true }); }

// ── Pagar ──
const cpf = (d) => (d.length > 11 ? d : d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2'));
function seguir() {
  if (est.loja.sugerir && !v.sugeridos) { v.sugeridos = sugerir(est, v.itens, total(), 3, v.recusados); if (v.sugeridos.length) { contar('sugestao_vista'); return ir('sugestoes'); } }
  // Mudou o preço desde a última vez que a pessoa viu: ela confere na tela de pagar, sem ir direto.
  const direto = !(temPix() && total() > 0) && temCaixa() && !(est.loja.cupons && conectado) && !v.precoMudou;
  // O nome é uma tela a mais só quando a loja exige, ou quando não haverá tela de pagar onde escrevê-lo.
  if (est.loja.nomeCliente === 'obrigatorio' ? !v.nome.trim() : est.loja.nomeCliente === 'opcional' && direto && !v.nomeVisto) { v.nomeDe = null; return ir('nome'); }
  if (direto) return pagar('caixa'); ir('pagamento'); }
const corpoPedido = () => ({
  itens: v.itens.map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade, opcoes: i.opcoes, ...(i.obs ? { obs: i.obs } : {}), visto: `${i.quantidade}x ${produto(i.produtoId).nome}${nomesOpcoes(i).length ? ` (${nomesOpcoes(i).join(', ')})` : ''}`.slice(0, 400) })),
  consumo: v.consumo, nome: v.nome.trim() || null, documento: v.pagamento === 'pix' ? v.documento || null : null, pagamento: v.pagamento, totalVisto: aPagar(), ...(v.cupom ? { cupom: v.cupom.codigo } : {}), numero: proximoNumero(est),
});
async function pagar(meio) {
  if (v.ocupado) return;
  v.pagamento = meio; v.fimPix = v.prazoPix = v.incerto = undefined;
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
  if (p.estado === 'confirmado' || p.estado === 'concluido') { if (v.terminou) return; v.terminou = true; const desta = v; contar('terminou'); virarTela(() => { if (v === desta) ir('fim'); }, est.loja); if (est.aparelho.imprime) setTimeout(() => imprimir(p, est.loja), 300); return; }
  if (p.estado === 'cancelado') { v.id = null; v.pedido = null; v.fimPix = v.incerto = undefined; ir('pagamento'); void carregar(true); if (antes) avisar(v.desistiu ? t('Pix cancelado. Escolha outra forma ou tente de novo.') : t('O tempo do Pix acabou. Tente de novo ou pague no caixa.'), 7000); v.desistiu = false; return; }
  if (p.estado === 'cancelando' || !p.pix) { if (tela !== 'enviando') ir('enviando'); v.incerto ??= Date.now() + 25_000; return; }
  // O relógio do aparelho pode estar errado: conta a partir do que o servidor diz que falta.
  v.fimPix ??= Date.now() + (p.pix.expira - p.pix.agora);
  if (tela !== 'pix') { ir('pix'); relogioPix(); }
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
function relogioPix() {
  if (tela === 'pix') {
    const s = Math.max(0, Math.round((v.fimPix - Date.now()) / 1000)); const e = $('#pix-tempo');
    v.prazoPix ??= Math.max(1, s); const g = $('#pix-regua'); if (g) g.style.width = `${Math.min(100, (s / v.prazoPix) * 100)}%`;
    if (e) e.textContent = s ? t('Vale por mais {t}', { t: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }) : t('Conferindo o pagamento…');
    const r = $('#pix-rede'); if (r) r.hidden = conectado;
    if (Date.now() > v.fimPix + 30_000) ir('duvida');
  } else if (tela === 'enviando' && v.incerto && Date.now() > v.incerto) ir('duvida');
}
setInterval(relogioPix, 1000);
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
  est = e; aplicarMarca(e.loja); void guardarMarca([e.loja.logo, e.loja.capa]); pintar(alto, html`${marca()}<p>${realce(e.loja.chamada)}</p>`); document.title = e.loja.nome;
  // O que saiu do cardápio, ou ganhou uma escolha obrigatória que ela não fez, não pode ficar na sacola de quem está comprando.
  const naoVale = (i) => { const p = produto(i.produtoId); return !p?.disponivel || i.opcoes.some((o) => !p.adicionais.some((g) => g.opcoes.some((x) => x.id === o))) || p.adicionais.some((g) => { const n = g.opcoes.filter((o) => i.opcoes.includes(o.id)).length; return n < g.min || n > g.max; }); }, fora = v.itens.filter(naoVale);
  // O “Desfazer” também sai: devolveria um item que o servidor recusa na hora de pagar.
  if (v.tirado && naoVale(v.tirado.i)) v.tirado = null;
  if (fora.length) v.itens = v.itens.filter((i) => !fora.includes(i));
  const preco = v.itens.some((i) => antes?.has(i) && antes.get(i) !== precoItem(i));
  if (fora.length || preco) { v.cupom = null; v.precoMudou = tela !== 'pagamento'; if (comprando) avisar(t(fora.length ? 'Um item da sacola acabou ou mudou. Confira o pedido.' : 'Um preço mudou agora há pouco. Confira a sacola de novo.'), 7000); }
  const naAjuda = folha.dataset.tipo === 'acesso' && voltaDaAjuda === 'produto'; if (escolha && folha.open && (folha.dataset.tipo === 'produto' || naAjuda)) {
    const p = produto(escolha.p.id); const oQueVe = (x) => JSON.stringify([x.nome, x.preco, x.adicionais]);
    if (p?.disponivel && oQueVe(p) === oQueVe(escolha.p)) escolha.p = p; else { if (naAjuda) voltaDaAjuda = null; else fecharFolha(); avisar(t('Este produto mudou agora há pouco. Escolha de novo.'), 7000); }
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
  else if (tela === 'inicio') { if (estadoNovo && !folha.open) location.reload(); else if (aMostra() !== antes) desenhar(); } else if (aMostra() !== antes) {
    if (tela === 'cardapio') { refazer(); if (folha.open && folha.dataset.tipo === 'sacola') { if (v.itens.length || v.tirado) pintarFolhaSacola(); else fecharFolha(); } }
    else if (tela === 'busca') { const a = $('#achados'), y = a.scrollTop; pintar(a, achados()).scrollTop = y; } else if (tela === 'pagamento') desenhar();
  }
  if (mudou) sacolaMudou();
}
let fonte = null;
function ouvir() {
  if (fonte) return;
  fonte = new EventSource('/api/totem/eventos');
  fonte.addEventListener('atualizar', async () => {
    if (!['pix', 'enviando', 'fim'].includes(tela)) return void carregar();
    // Na prévia da identidade, a tela da senha também veste a marca nova, sem mexer no pedido que ela mostra.
    if (window.ENSAIO) { const { loja } = await api('GET', '/api/totem/estado'); est.loja = { ...est.loja, ...loja }; aplicarMarca(est.loja); if (!topo.hidden && topo.childElementCount) pintar(topo, barraTopo()); }
  });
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
/** Sem cupom impresso, a pessoa ainda vai achar o celular para fotografar a senha. Quem ligou uma ajuda tem o dobro. */
const tempoDoFim = () => (est.aparelho.imprime ? 25 : 45) * (algumaAjuda() ? 2 : 1);
const dizerQuantoFalta = () => { const e = $('#fecha-em'); if (e && v.fecha) e.textContent = t('Esta tela fecha em {n} s', { n: Math.max(0, Math.ceil((v.fecha - Date.now()) / 1000)) }); };
setInterval(dizerQuantoFalta, 1000);
let tOcioso, tContagem;
function mexeu() {
  clearTimeout(tOcioso);
  // Alguém trocou o idioma ou ligou o contraste e foi embora: a próxima pessoa encontra o totem como ele é.
  if (tela === 'inicio' && (v.voltou || idioma !== 'pt' || algumaAjuda() || folha.open)) tOcioso = setTimeout(recomecar, 30_000);
  if (['carregando', 'vincular', 'inicio', 'enviando', 'pix'].includes(tela) || !est) return;
  tOcioso = setTimeout(perguntar, (tela === 'fim' ? tempoDoFim() : tela === 'duvida' ? 60 : est.loja.ociosidadeS * (algumaAjuda() ? 2 : 1)) * 1000);
  if (tela === 'fim') { v.fecha = Date.now() + tempoDoFim() * 1000; dizerQuantoFalta(); }
}
function perguntar() {
  if (tela === 'fim' || tela === 'duvida') return recomecar();
  // Vinte segundos é o mínimo para quem precisa de tempo; com uma ajuda ligada, o dobro.
  let s = algumaAjuda() ? 40 : 20; const p = () => pintar(ocioso, html`<h2 id="ocioso-t">${realce(t('Ainda está aí?'))}</h2><p class="texto">${t('Seu pedido some em')} <b>${s}</b> ${t('segundos.')}</p><div class="regua esvaziando" aria-hidden="true"><i></i></div><button type="button" class="principal" data-acao="continuo">${icone('dedo')}${t('Estou aqui')}</button>`);
  const fala = () => { if (ouvindo) dizer(`${t('Ainda está aí?')} ${t('Seu pedido some em')} ${s} ${t('segundos.')} ${t('Estou aqui')}`, lingua()); };
  p(); $('.regua i', ocioso).style.animationDuration = `${s}s`; fala(); if (!ocioso.open) ocioso.showModal(); clearInterval(tContagem);
  tContagem = setInterval(() => { if (--s <= 0) return recomecar(); $('b', ocioso).textContent = s; if (s === 20 || s === 10) fala(); }, 1000);
}
function pararPergunta() { clearInterval(tContagem); if (ocioso.open) ocioso.close(); }
function recomecar() {
  if (v.itens.length && !['fim', 'duvida'].includes(tela)) contar('largou');
  pararPergunta(); calar(); ouvindo = false; falar('pt'); v = zerado(); escolha = null; calarRecado(); document.getElementById('impressao')?.replaceChildren();
  document.body.classList.remove(...LIGA);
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
  // Depois de um “Sem queijo” marcado no botão, o que se digita começa outra anotação.
  if (k === 'obs' && /^[\p{L}\d]$/u.test(x) && v.obs.length + 3 <= max && !/[,\s]$/.test(v.obs) && v.obsPorBotao) v.obs += ', ';
  v[k] = digitar(v[k], x, max); v.obsPorBotao = false;
  if (k === 'cupomTexto') v[k] = v[k].toUpperCase(); else if (k === 'obs') v[k] = v[k].slice(0, 1).toUpperCase() + v[k].slice(1).toLowerCase();
  if (k === 'busca') { pintar($('#campo'), v.busca || html`<span>${t('Digite o nome')}</span>`); $('.limpar', palco).hidden = !v.busca; mostrarDiferenca(() => [$('#achados')], () => pintar($('#achados'), achados())); return; }
  const vazio = { documento: '000.000.000-00', nome: t('Seu primeiro nome'), obs: t('Ex.: sem cebola'), cupomTexto: t('Código') }[k];
  pintar($('#campo'), (k === 'documento' ? cpf(v.documento) : v[k]) || html`<span>${vazio}</span>`);
  if (k === 'obs') marcarIngredientes(); const b = $('[data-acao=nome-ok] span'); if (b) b.textContent = v.nome.trim() || est.loja.nomeCliente === 'obrigatorio' ? t('Continuar') : t('Pular');
}
async function usarCupom() {
  if (v.ocupado) return; if (v.cupomTexto.length < 3) return avisar(t('Digite o código.'));
  const desta = v; v.ocupado = true;
  try { const c = await api('POST', '/api/totem/cupom', { codigo: v.cupomTexto, total: total() }); if (v === desta && tela === 'cupom') { v.cupom = c; ir('pagamento'); } } catch (e) { if (v === desta) avisar(erroDito(e), 7000); } finally { desta.ocupado = false; }
}

// ── Toques ──
const ACOES = {
  comecar() { if (!est.loja.aberto) return avisar(t('A loja está fechada agora.')); telaCheia(); if (!v.voltou) contar('comecou'); v = { ...zerado(), categoria: categorias()[0]?.id ?? null }; ir(est.loja.modo === 'comida' && est.loja.perguntarConsumo ? 'consumo' : 'cardapio'); },
  consumo(x) { v.consumo = x; ir('cardapio'); }, cardapio() { ir('cardapio'); }, cancelar() { if (v.itens.length) abrirFolha('cancelar', folhaCancelar()); else recomecar(); }, descer(_, b) { const x = $('#vitrine'); if (b.hasAttribute('data-fim')) x.scrollTo({ top: 0, behavior: 'smooth' }); else x.scrollBy({ top: x.clientHeight * .8, behavior: 'smooth' }); if (ouvindo) { const onde = v.categoria; setTimeout(() => { if (ouvindo && tela === 'cardapio' && !folha.open && v.categoria === onde) lerVitrine(); }, 750); } }, buscar() { v.busca = ''; ir('busca'); }, recomecar, continuo() { pararPergunta(); mexeu(); },
  inicio() { v.voltou = true; ir('inicio'); },
  repetir() { if (tela === 'cardapio' && !folha.open) lerVitrine(); else ler(); }, quais(x) { escolha.quais = x; redesenharProduto(`[data-acao=quais][data-v=${x}]`); },
  'descer-pedido'() { const r = $('.rola', folha); r.scrollBy({ top: r.clientHeight * .8, behavior: 'smooth' }); },
  'trocar-por'(n) { const i = deLinha(n); if (!i) return; const p = produto(i.produtoId); v.trocando = i.n; v.categoria = categorias().find((c) => c.id !== 'destaques' && daSecao(c.id).includes(p))?.id ?? v.categoria; if (folha.open) fecharFolha(); if (tela !== 'cardapio') ir('cardapio'); else { refazer(); $('#vitrine').scrollTop = 0; } abriu = null; $('.trocando p')?.focus({ preventScroll: true }); if (ouvindo) lerPartes($('#vitrine'), '.trocando p, .cartao'); },
  'nao-trocar'() { const n = v.trocando; v.trocando = null; mudouSacola(); verPedido(n); },
  categoria(x) { const ids = categorias().map((c) => c.id), lado = Math.sign(ids.indexOf(x) - ids.indexOf(v.categoria ?? ids[0])), y = $('.categorias').scrollTop; v.categoria = x; v.limite = 90; desenhar(); $('.categorias').scrollTop = y; centrarCategoria(); vidros(); deslizar($('#vitrine'), lado); $(`.categorias [data-v="${CSS.escape(x)}"]`)?.focus({ preventScroll: true }); if (ouvindo) lerVitrine(); }, mais() { v.limite += 90; mudouSacola(); }, produto(x, b) { abrirProduto(produto(x), b); },
  menos(n) { const i = deLinha(n); if (!i) return; const tirado = i.quantidade === 1 ? { i, lugar: v.itens.indexOf(i) } : null; i.quantidade--; if (tirado) { v.itens = v.itens.filter((x) => x !== i); (v.recusados ??= new Set()).add(i.produtoId); } mudouSacola(tirado); dizerQuantos(i.quantidade, i); }, 'mais-um'(n) { const i = deLinha(n); if (!i || !cabe(i.produtoId, 1) || passa(i.quantidade + 1)) return; i.quantidade++; mudouSacola(); dizerQuantos(i.quantidade, i); },
  'ver-sacola'() { largarTroca(); if (est.loja.sugerir) { const nunca = !v.sugeridos; v.sugeridos = sugerir(est, v.itens, total(), 3, v.recusados); if (nunca && v.sugeridos.length) contar('sugestao_vista'); } abrirFolha('sacola', folhaSacola()); },
  'ver-pedido'() { verPedido(); }, desfazer() { const x = v.tirado; v.tirado = null; if (!x || !produto(x.i.produtoId)?.disponivel || !cabe(x.i.produtoId, 1)) return mudouSacola(); x.i.quantidade = 1; v.recusados?.delete(x.i.produtoId); v.itens.splice(x.lugar, 0, x.i); mudouSacola(); },
  'trocar-consumo'(x) { v.consumo = x; mudouSacola(v.tirado, v.cupom); }, trocar(n) { const i = deLinha(n); if (!i) return; escolha = { p: produto(i.produtoId), opcoes: new Set(i.opcoes), quantidade: i.quantidade, etapa: 0, linha: i.n, volta: true }; abrirFolha('produto', folhaProduto()); $('#folha-t')?.focus({ preventScroll: true }); },
  combina(x) { const p = produto(x); if (!p?.disponivel) return; if (p.adicionais.length) { escolha = { p, opcoes: new Set(), quantidade: 1, etapa: 0, volta: true }; abrirFolha('produto', folhaProduto()); $('#folha-t')?.focus({ preventScroll: true }); } else if (por(p.id, [], 1)) avisar(t('{x} na sacola', { x: curto(p.nome) }), 2200, true); }, 'fechar-folha'() { sairDaFolha(); if (ouvindo) ler(); },
  opcao(id, b) {
    const g = escolha.p.adicionais.find((x) => x.id === b.dataset.g);
    if (escolha.opcoes.has(id)) { if (g.min < 1 || g.max > 1) escolha.opcoes.delete(id); } else { if (g.max === 1) g.opcoes.forEach((o) => escolha.opcoes.delete(o.id)); if (doGrupo(g) >= g.max) return avisar(t('Em {x}, escolha até {n}.', { x: g.nome, n: g.max })); escolha.opcoes.add(id); if (!recado.hidden && !falta(g)) calarRecado(); }
    redesenharProduto(`[data-v="${CSS.escape(id)}"]`);
    // Uma resposta só, obrigatória: respondeu, anda. Quem ouve a tela ou usa teclado segue no próprio ritmo.
    const desta = escolha, { etapa } = escolha; if (!escolha.linha && g.min === 1 && g.max === 1 && etapa < escolha.p.adicionais.length - 1 && porDedo && !ouvindo) setTimeout(() => { if (escolha === desta && escolha.etapa === etapa && escolha.opcoes.has(id) && folha.open && folha.dataset.tipo === 'produto') { andouEm = performance.now(); irParaEtapa(etapa + 1); } }, 380);
  },
  qtd(d) { escolha.quantidade = Math.min(99, Math.max(1, escolha.quantidade + Number(d))); redesenharProduto(`[data-acao=qtd][data-v="${d}"]`); dizerQuantos(escolha.quantidade); },
  etapa(n) { irParaEtapa(Number(n)); }, 'etapa-antes'() { irParaEtapa(escolha.etapa - 1); }, proximo() { if (podeAndar()) irParaEtapa(escolha.etapa + 1); },
  colocar() { const f = escolha.p.adicionais.findIndex(falta); if (f >= 0 && f !== escolha.etapa) irParaEtapa(f); if (!podeAndar()) return; const { p, opcoes, quantidade } = escolha; if (escolha.linha) return trocarItem(); if (trocando() && !escolha.volta) return porNoLugar(p, [...opcoes], quantidade); if (escolha.volta) { const i = por(p.id, [...opcoes], quantidade); if (i) { verPedido(i.n); avisar(t('{x} na sacola', { x: curto(p.nome) }), 2200, true); } return; } porMostrando(p, [...opcoes], quantidade, pegarFoto(fotoEm($('.escolha-topo', folha)), $('[data-acao=colocar]', folha)), true); },
  'fechar-pedido'() { if (!v.itens.length) return; if (tela === 'cardapio' && !folha.open && !$('#lado').offsetWidth) return ACOES['ver-sacola'](); /* a sacola ainda não foi vista: confere antes */ largarTroca(); if (!v.foiPagar) { v.foiPagar = true; contar('foi_pagar'); } seguir(); }, 'sugestoes-ok'() { seguir(); },
  obs(n) { const i = deLinha(n); if (!i) return; v.obsDe = i.n; v.obs = i.obs ?? ''; v.obsPorBotao = tiraveis(produto(i.produtoId)?.descricao).some((x) => partesDaObs(v.obs).at(-1)?.toLowerCase() === minha(x)); ir('obs'); }, 'obs-ok'() { const i = deLinha(v.obsDe); const o = v.obs.trim().replace(/,$/, ''); if (i) { if (o) i.obs = o; else delete i.obs; } verPedido(i && juntar(i).n); },
  // Voltar não joga fora o que foi digitado tecla por tecla: guarda e diz que guardou.
  'obs-volta'() { const i = deLinha(v.obsDe), antes = i?.obs ?? ''; ACOES['obs-ok'](); if (i && (i.obs ?? '') !== antes) avisar(t('Observação guardada'), 2600, true); },
  sem(x) { const antes = v.obs; v.obs = comOuSem(antes, x); if (v.obs === antes) return avisar(t('A observação está cheia. Apague algo para colocar mais.')); v.obsPorBotao = Boolean(v.obs); pintar($('#campo'), v.obs || html`<span>${t('Ex.: sem cebola')}</span>`); marcarIngredientes(); },
  cupom() { v.cupomTexto = ''; ir('cupom'); }, 'cupom-ok'() { void usarCupom(); }, 'tirar-cupom'() { v.cupom = null; ir('pagamento'); },
  idioma(x) { const saida = guardarSaida(palco); falar(x); refazer(); trocarTexto(saida); mostrarAjudas(`[data-acao=idioma][data-v=${x}]`); if (ouvindo) ler(); }, ouvir() { ouvindo = !ouvindo; if (ouvindo) contar('ajuda_usada'); else calar(); if (topo.childElementCount) pintar(topo, barraTopo()); mostrarAjudas('[data-acao=ouvir]'); virarChave($('[data-acao=ouvir] > i', folha), ouvindo); if (ouvindo) ler(); }, acesso() { voltaDaAjuda = folha.open && ['produto', 'sacola'].includes(folha.dataset.tipo) ? folha.dataset.tipo : null; abrirFolha('acesso', folhaAcesso()); },
  tecla, nome() { v.nomeDe = 'pagamento'; v.nomeAntes = v.nome; ir('nome'); }, 'nome-volta'() { v.nome = v.nomeAntes; ir('pagamento'); }, 'mais-tempo'() { mexeu(); },
  'nome-ok'() { if (!v.nome.trim() && est.loja.nomeCliente === 'obrigatorio') return avisar(t('Digite seu nome para a gente chamar você.')); v.nomeVisto = true; if (v.nomeDe === 'pagamento') ir('pagamento'); else seguir(); v.nomeVisto = false; },
  'documento-ok'() { if (v.documento.length !== 11) return avisar(t('O CPF tem 11 números.')); void pagar('pix'); }, pagamento() { ir('pagamento'); },
  pagar(x) { void pagar(x); }, desistir() { void desistir(); },
  letra() { ligar('letrona', 'letra'); }, contraste() { ligar('contraste', 'contraste'); }, alcance() { ligar('alcance', 'alcance'); },
};
/** Ajuda aberta no meio de uma escolha: ao fechar, a pessoa volta para onde estava, com tudo o que já marcou. */
let voltaDaAjuda = null;
function sairDaFolha() { const d = folha.dataset.tipo === 'acesso' && voltaDaAjuda; voltaDaAjuda = null; if (d === 'produto' && escolha) abrirFolha(d, folhaProduto()); else if (d === 'sacola') abrirFolha(d, folhaSacola()); else if (folha.dataset.tipo === 'produto' && escolha?.volta) verPedido(); else fecharFolha(); }
const dizerQuantos = (n, i) => { if (ouvindo) dizer(`${t('Quantidade')}: ${n}`, lingua()); if (i) setTimeout(() => { const d = folha.open && recado.hidden && $('[data-dito]', folha); if (d) d.textContent = `${produto(i.produtoId)?.nome}: ${n}. ${t('Total')} ${reais(total())}`; }, 120); };
function ligar(classe, acao) { if (document.body.classList.toggle(classe)) contar('ajuda_usada'); mostrarAjudas(`[data-acao=${acao}]`); virarChave($(`[data-acao=${acao}] > i`, folha), ligado(classe)); if (tela === 'cardapio') refazer(); }
/** A marca do idioma e da seção escolhida escorrega até o lugar novo. */
const vidros = () => { escorregar($('.linguas', palco), '[aria-pressed=true]', 'inicio'); escorregar($('.linguas', folha), '[aria-pressed=true]', 'folha'); escorregar($('.categorias', palco), '[aria-current=true]', 'secoes'); acender(); };
/** A folha de acessibilidade continua aberta, já do jeito novo, com o foco onde estava. */
function mostrarAjudas(foco) { focoNaIlha(); for (const b of document.querySelectorAll('.acesso')) b.dataset.ligado = algumaAjuda(); for (const b of document.querySelectorAll('.atalho')) b.setAttribute('aria-pressed', b.dataset.acao === 'letra' ? ligado('letrona') : ouvindo); if (folha.open && folha.dataset.tipo === 'acesso') { const y = $('.folha-corpo', folha).scrollTop; pintar(folha, folhaAcesso()); $('.folha-corpo', folha).scrollTop = y; } $(foco, folha.open ? folha : palco)?.focus({ preventScroll: true }); temMais(); vidros(); }
quandoTiverVoz(() => { if (est) { pintar(topo, ['carregando', 'vincular', 'inicio'].includes(tela) ? '' : barraTopo()); if (tela === 'inicio') desenhar(); } });
// Toque duplo: o segundo cai no botão que acabou de aparecer no mesmo lugar ("Confirmar" vira "Pagar") e andaria sem ninguém ver.
const ANDA = ['proximo', 'etapa-antes', 'fechar-pedido', 'combina']; let toque = { t: -1e9 }, porDedo = false, andouEm = -1e9;
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-acao]'); if (!b || b.disabled) return;
  if (e.detail) { const antes = toque, acao = b.dataset.acao; toque = { t: performance.now(), x: e.clientX, y: e.clientY, acao }; if (toque.t - antes.t < 600 && Math.hypot(toque.x - antes.x, toque.y - antes.y) < 40 && (acao !== antes.acao || ANDA.includes(acao))) { toque = antes; return; } }
  // A etapa acabou de andar sozinha: o dedo que ainda batia na anterior não escolhe nada na nova.
  porDedo = e.detail > 0; if (performance.now() - andouEm < 420 && ['opcao', 'proximo', 'colocar'].includes(b.dataset.acao)) return;
  // Depois do toque, o foco sai do botão: senão o Enter do leitor "clica" nele.
  if (e.detail) b.blur();
  if (ouvindo && !['tecla', 'ouvir', 'repetir', 'descer'].includes(b.dataset.acao)) { leuEm = Date.now(); dizer(b.getAttribute('aria-label') ?? falado(b), lingua()); } else if (ouvindo && b.dataset.acao === 'tecla') dizer(b.textContent, lingua());
  ACOES[b.dataset.acao](b.dataset.v, b);
  if (!ocioso.open) mexeu();
});
folha.addEventListener('cancel', (e) => { if (e.target !== folha) return; e.preventDefault(); sairDaFolha(); });
folha.addEventListener('click', (e) => {
  if (e.target !== folha || performance.now() - abriuEm < 400) return; const r = folha.getBoundingClientRect(); if (e.clientY > r.top && e.clientY < r.bottom && e.clientX > r.left && e.clientX < r.right) return;
  // O botão de acessibilidade continua à vista atrás da folha: quem toca nele quer ajuda, não quer perder o que fez.
  const a = $('.acesso', topo)?.getBoundingClientRect(); if (a?.width && e.clientX > a.left && e.clientX < a.right && e.clientY > a.top && e.clientY < a.bottom && folha.dataset.tipo !== 'acesso') return ACOES.acesso();
  // Escolhas feitas não somem com um toque fora: a folha fica, e o botão de voltar se mostra.
  if (folha.dataset.tipo === 'produto' && escolha && (escolha.opcoes.size || escolha.quantidade !== (deLinha(escolha.linha) ?? trocando() ?? { quantidade: 1 }).quantidade)) return chamarAtencao($('.volta', folha)); sairDaFolha();
}); // toque duplo no cartão: o segundo cai fora da folha, que ainda está subindo
folha.addEventListener('close', () => { const e = document.activeElement; if (abriu && (e === document.body || folha.contains(e))) [...palco.querySelectorAll(abriu)].find(aVista)?.focus({ preventScroll: true }); abriu = null; });
ocioso.addEventListener('click', (e) => { if (!e.target.closest('[data-acao]')) ACOES.continuo(); }); ocioso.addEventListener('cancel', (e) => { e.preventDefault(); ACOES.continuo(); });
for (const e of ['contextmenu', 'gesturestart', 'dragstart']) addEventListener(e, (x) => x.preventDefault());
document.addEventListener('error', (e) => { if (e.target.matches?.('img.logo')) { const x = document.createElement('template'); pintar(x, nomeEscrito(est.loja.nome)); e.target.parentElement.querySelector('.ao-lado')?.remove(); e.target.replaceWith(x.content); return; } if (e.target.matches?.('.cena img')) { e.target.style.visibility = 'hidden'; return; } if (!e.target.matches?.('img[data-desenho]')) return; const x = document.createElement('template'); for (const c of ['.disco', '.escolha-topo']) e.target.closest(c)?.classList.remove('com-foto', 'com-recorte'); e.target.closest('.faixa-oferta')?.classList.remove('com-recorte'); pintar(x, e.target.closest('.disco') ? figura(e.target.dataset.desenho) : semFoto(e.target.dataset.desenho)); e.target.replaceWith(x.content); }, true);

function telaCheia() {
  if (window === parent && !matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches && !document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => undefined);
  acordado();
}
const acordado = () => navigator.wakeLock?.request('screen').catch(() => undefined);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { void acordado(); if (est) void carregar(true); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/totem/sw.js').catch((e) => console.warn('Sem modo sem internet:', e.message));
if (!temGuarda && !globalThis.ENSAIO) console.warn('Sem HTTPS, o totem não funciona sem internet.');
if (navigator.storage?.persist) void navigator.storage.persist();
ligarVidro((x) => { mexeu(); ACOES.idioma(x); });
void ErroApi; void carregar();
