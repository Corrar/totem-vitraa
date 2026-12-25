// A tela de Pedidos: uma coluna por etapa, do pedido que espera há mais tempo para o mais novo.
import { $, api, html, pintar, reais } from '/comum/util.js';
import { aDescontar, codigos, imprimir } from '/comum/cupom.js';
import { abrir, avisar, confirmar, hora, janela, marca } from '/painel/pecas.js';

const P = '/api/painel/', MIN = 60_000;
const ENVIO = { pendente: ['neutra', 'Na fila para o PDV'], enviando: ['neutra', 'Enviando ao PDV'], enviado: ['ok', 'No PDV'], falhou: ['ruim', 'O PDV recusou'], incerto: ['ruim', 'Confira no PDV'], dispensado: null };
const ESTADO = { aguardando_pagamento: ['', 'Esperando o Pix'], cancelando: ['neutra', 'Cancelando o Pix'], cancelado: ['neutra', 'Cancelado'], concluido: ['neutra', 'Concluído'], confirmado: null };
/** Cada etapa: título, o que dizer vazia, desde quando o pedido espera ali e se a espera vira atraso. */
const ETAPAS = {
  receber: { titulo: 'A receber', vazia: 'Ninguém esperando para pagar.', desde: (p) => p.criadoEm },
  preparar: { titulo: 'Preparar', vazia: 'Nada para preparar agora.', desde: (p) => p.pagoEm ?? p.criadoEm, atrasa: true },
  entregar: { titulo: 'Entregar', vazia: 'Nada para entregar agora.', desde: (p) => p.pagoEm ?? p.criadoEm, atrasa: true },
  chamados: { titulo: 'Chamados', vazia: 'Ninguém foi chamado ainda.', desde: (p) => p.prontoEm, dito: 'chamado' },
};
const encerrado = (p) => ['concluido', 'cancelado'].includes(p.estado), parado = (p) => ['falhou', 'incerto'].includes(p.envio) && p.estado !== 'cancelado';
/** Em que coluna o pedido está. A loja sem preparo (varejo) recebe e entrega: não chama ninguém. */
export function etapaDe(p, comida) {
  if (encerrado(p)) return null;
  if (comida && p.prontoEm) return 'chamados';
  return p.pago ? (comida ? 'preparar' : 'entregar') : 'receber';
}
export function espera(ms) {
  const m = Math.max(0, Math.floor(ms / MIN)); if (!m) return 'agora'; if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60); return h >= 48 ? `há ${Math.floor(h / 24)} dias` : h >= 3 || !(m % 60) ? `há ${h} h` : `há ${h} h ${m % 60} min`;
}
const tag = (x) => (x ? html`<span class="tag ${x[0]}">${x[1]}</span>` : '');
const diaCurto = (d) => d.split('-').reverse().slice(0, 2).join('/');

/** `x`: o que é do painel inteiro. `loja()` e `dados()` leem o de agora; `contar` e `atualizar` buscam do servidor. */
export function telaPedidos(x) {
  let dia = null, aba = null, aberto = null, encerradosAbertos = false, adiantado = 0, larga = null, semRede = false;
  const comida = () => x.loja().modo === 'comida', agora = () => Date.now() + adiantado, raiz = () => $('.tela-pedidos');
  const todos = () => [...x.dados().visto.pedidos, ...x.dados().pedidos.problemas], achar = (id) => todos().find((p) => p.id === id);

  async function pagina(c) {
    dia = null; aba = null; aberto = null; encerradosAbertos = false; await x.contar(); const hoje = x.dados().pedidos.dia;
    pintar(c, html`<div class="tela-pedidos"><div class="topo"><h1>Pedidos</h1><div class="fila"><input type="date" aria-label="Dia" value="${hoje}" max="${hoje}"><span>${marca('Som', 'som', localStorage.getItem('som') !== '0')}</span><span>${marca('Imprimir pedido novo aqui', 'imprimir', localStorage.getItem('imprimir') === '1')}</span></div></div>
      <p data-rede class="atencao" role="alert" hidden>Sem conexão: pedido novo não está chegando aqui. Confira a internet.</p><div data-alertas class="alertas" role="status"></div><section data-parados class="parados" aria-label="Pedidos que não chegaram ao PDV"></section>
      <div data-lista class="quadro"><div class="abas" role="group" aria-label="Etapas"></div><div class="etapas"></div></div>
      <details class="encerrados"><summary></summary><div class="pedidos"></div></details></div>`);
    const tela = $('.tela-pedidos', c); void alertas($('[data-alertas]', c));
    $('[type=date]', c).onchange = (e) => { dia = e.target.value && e.target.value !== x.loja().hoje ? e.target.value : null; encerradosAbertos = Boolean(dia); void x.atualizar(); };
    $('[name=som]', c).onchange = (e) => { localStorage.setItem('som', e.target.checked ? '1' : '0'); if (e.target.checked) x.bipe(); }; $('[name=imprimir]', c).onchange = (e) => localStorage.setItem('imprimir', e.target.checked ? '1' : '0');
    tela.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b?.dataset.aba) { aba = b.dataset.aba; redesenhar(tela); } else if (b?.dataset.mais) mais(b.dataset.mais); else if (b?.dataset.a) void tocar(b); });
    tela.addEventListener('keydown', (e) => { if (e.key === 'Escape' && aberto) { const id = aberto; mais(id); $(`[data-mais="${id}"]`, tela)?.focus(); } });
    $('.encerrados', c).addEventListener('toggle', (e) => { encerradosAbertos = e.target.open; listarEncerrados(tela); });
    // As colunas vão até o fim da tela: o que está acima delas (avisos, pedidos parados) muda de altura.
    larga?.disconnect(); larga = new ResizeObserver(() => { const q = $('.quadro', tela); if (q.isConnected) q.style.setProperty('--acima', `${Math.round(q.getBoundingClientRect().top + scrollY)}px`); }); for (const e of tela.children) larga.observe(e);
    listar(tela); await x.comeco(c); for (const e of tela.children) larga.observe(e); // o começo guiado também empurra as colunas
  }
  async function alertas(el = $('[data-alertas]')) {
    if (!el) return; const r = await api('GET', P + 'alertas').catch(() => ({ alertas: [] }));
    // Pedido que não chegou ao PDV já aparece logo abaixo, com os botões.
    semTrocar(() => pintar(el, r.alertas.filter((a) => a.onde !== 'pedidos' || a.nivel !== 'grave').map((a) => html`<p class="${a.nivel === 'grave' ? 'falha' : 'atencao'}">${a.texto}${a.onde === 'pedidos' ? '' : html` <a href="#/${a.onde}">Ver</a>`}</p>`)));
  }

  // ── Desenhar ──
  /** Os botões que agem e estão na tela: em que lugar está cada um. */
  const naTela = () => new Map([...raiz()?.querySelectorAll('[data-a]') ?? []].map((b) => [`${b.dataset.id} ${b.dataset.a}`, b.getBoundingClientRect()]).filter(([, r]) => r.width && r.bottom > 0 && r.top < innerHeight));
  const trocados = new Map(), encosta = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  /** Botão que tomou o lugar de outro (o pedido de cima saiu, por toque daqui ou de outro painel) só vale depois de 400 ms:
   *  antes disso, o dedo já vinha descendo para o outro. */
  function semTrocar(desenhar) {
    const antes = naTela(); desenhar(); const t = performance.now(); for (const [k, ate] of trocados) if (ate < t) trocados.delete(k);
    for (const [k, r] of naTela()) if (!antes.has(k) || !encosta(antes.get(k), r)) { if ([...antes.values()].some((x) => encosta(x, r))) trocados.set(k, t + 400); }
  }
  /** Só mexe no cartão que mudou: quem está com o dedo em cima dos outros não perde o lugar. */
  function encaixar(el, ps, desenhar) {
    const tem = new Map([...el.children].map((e) => [e.dataset.id, e])); let antes = null;
    for (const p of ps) {
      const m = String(desenhar(p)); let e = tem.get(p.id); tem.delete(p.id);
      if (!e) { e = document.createElement('article'); e.dataset.id = p.id; }
      if (e.marcado !== m) { const foco = e.contains(document.activeElement) ? document.activeElement.dataset : null; const t = document.createElement('template'); t.innerHTML = m; const novo = t.content.firstElementChild; e.className = novo.className; e.setAttribute('aria-label', novo.getAttribute('aria-label')); e.replaceChildren(...novo.childNodes); e.marcado = m; if (foco) (foco.mais ? $('[data-mais]', e) : $(`[data-a="${foco.a}"]`, e))?.focus({ preventScroll: true }); }
      const lugar = antes ? antes.nextSibling : el.firstChild; if (lugar !== e) el.insertBefore(e, lugar); antes = e;
    }
    for (const e of tem.values()) e.remove();
  }
  function listar(tela = raiz()) { if (tela) semTrocar(() => redesenhar(tela)); }
  function redesenhar(tela) {
    $('[data-rede]', tela).hidden = !semRede; const loja = x.loja(), d = x.dados(), doDia = d.visto.pedidos; /* o relógio deste computador pode estar errado: vale o do servidor */ adiantado = d.pedidos.agora - d.pedidos.recebidoEm;
    // Virou a meia-noite com o painel aberto: o calendário anda junto.
    const cal = $('.topo [type=date]', tela); if (cal.max !== loja.hoje) { cal.max = loja.hoje; if (!dia) cal.value = loja.hoje; }
    const nomes = comida() ? ['receber', 'preparar', 'chamados'] : ['receber', 'entregar'];
    const grupos = nomes.map((k) => { const E = ETAPAS[k]; const ps = doDia.filter((p) => etapaDe(p, comida()) === k).sort((a, b) => E.desde(a) - E.desde(b)); /* quem ainda está no Pix não tem o que tocar: fica no fim e não conta */ const pix = ps.filter((p) => p.estado !== 'confirmado'); return { k, E, n: ps.length - pix.length, ps: [...ps.filter((p) => p.estado === 'confirmado'), ...pix] }; });
    const nada = !doDia.length, soEncerrados = dia && !grupos.some((g) => g.ps.length);
    if (!aba || !nomes.includes(aba)) aba = (grupos[1].ps.length ? grupos[1] : grupos.find((g) => g.ps.length) ?? grupos[1]).k;
    const q = $('.quadro', tela), abas = $('.abas', q), etapas = $('.etapas', q); q.dataset.colunas = nomes.length; abas.hidden = nada || Boolean(soEncerrados);
    /* sem pedido nenhum, não há aba escolhida: a tela abre na do primeiro que chegar */ if (nada) aba = null;
    if (nada || soEncerrados) { if (etapas.dataset.nada !== String(nada)) { etapas.dataset.nada = nada; pintar(etapas, html`<p class="nota">${nada ? `Nenhum pedido neste dia.${dia ? '' : ' Eles aparecem aqui na hora.'}` : 'Neste dia não ficou nenhum pedido aberto.'}</p>`); } } else {
      const m = abas.contains(document.activeElement);
      pintar(abas, grupos.map((g) => html`<button type="button" data-aba="${g.k}" aria-pressed="${g.k === aba}">${g.E.titulo} <b>${g.n}</b></button>`)); if (m) $('[aria-pressed=true]', abas).focus();
      if (etapas.dataset.nada || [...etapas.children].map((e) => e.dataset.etapa).join() !== nomes.join()) { delete etapas.dataset.nada; pintar(etapas, grupos.map((g) => html`<section class="etapa" data-etapa="${g.k}" aria-labelledby="etapa-${g.k}"><header><h2 id="etapa-${g.k}" tabindex="-1"></h2></header><div class="pedidos"></div><p class="nota vazia">${g.E.vazia}</p></section>`)); }
      for (const [i, g] of grupos.entries()) { const s = etapas.children[i]; s.classList.toggle('na-aba', g.k === aba); pintar($('h2', s), html`${g.E.titulo} <b>${g.n}</b>`); const h = $('header', s); $('.tag', h)?.remove(); if (g.k === 'chamados' && d.pedidos.tvMuda && !dia) h.insertAdjacentHTML('beforeend', String(html`<span class="tag ruim" title="Na TV, aperte OK no controle ou toque na tela">TV sem som</span>`)); $('.vazia', s).hidden = g.ps.length > 0; encaixar($('.pedidos', s), g.ps, cartao); }
    }
    listarParados(tela); listarEncerrados(tela); relogio(tela);
  }
  function listarParados(tela) {
    const ps = [...new Map([...x.dados().pedidos.problemas, ...x.dados().visto.pedidos.filter(parado)].map((p) => [p.id, p])).values()].sort((a, b) => a.criadoEm - b.criadoEm); const el = $('[data-parados]', tela), /* um aviso de cada vez no celular: os pedidos de hoje não podem sair da tela */ cabem = innerWidth < 800 ? 1 : 2, sobra = ps.length - cabem;
    const m = String(html`${ps.slice(0, cabem).map(linhaParada)}${sobra > 0 ? html`<details><summary>Mais ${sobra} ${sobra === 1 ? 'pedido parado' : 'pedidos parados'}</summary>${ps.slice(cabem).map(linhaParada)}</details>` : ''}`);
    el.hidden = !ps.length; if (el.marcado === m) return; const abertos = $('details', el)?.open; el.marcado = m; el.innerHTML = m; if (abertos && $('details', el)) $('details', el).open = true;
  }
  const botao = (p, a, texto, classe = '') => html`<button type="button" class="b ${classe}" data-a="${a}" data-id="${p.id}">${texto}</button>`;
  const doCaixa = (p) => html`<div class="par">${botao(p, 'imprimir', 'Imprimir')}${x.loja().codigosNoCupom ? botao(p, 'codigos', 'Códigos na tela') : ''}</div>`;
  const resumo = (p) => p.itens.map((i) => `${i.quantidade}× ${i.nome}${i.opcoes.length ? ` (${i.opcoes.map((o) => o.nome).join(', ')})` : ''}`).join(', ');
  const quandoFoi = (p) => `${p.dia && p.dia !== x.loja().hoje ? `${diaCurto(p.dia)} ` : ''}${hora(p.criadoEm)}`;
  function linhaParada(p) {
    return html`<article class="parado"><p class="senha">${p.senha}</p><div><p><b>${p.envio === 'incerto' ? 'Pode não ter chegado ao PDV' : 'Não chegou ao PDV'}</b>${p.erro ? html`: <span class="motivo">${p.erro}</span>` : ''}</p><p>${quandoFoi(p)} · ${resumo(p)} · ${reais(p.total)}</p></div><p class="acoes">${botao(p, 'reenviar', 'Enviar de novo', 'p')}${botao(p, 'ja-esta-no-pdv', 'Já está no PDV')}</p></article>`;
  }
  function cartao(p) {
    const k = etapaDe(p, comida()), ruim = parado(p), vivo = p.estado === 'confirmado', mostra = aberto === p.id;
    const principal = !vivo ? '' : !p.pago ? botao(p, 'receber', `Recebi ${reais(p.total)}`, 'p') : k === 'preparar' ? botao(p, 'pronto', 'Pronto: chamar', 'p') : botao(p, 'concluir', 'Entregue', 'p');
    return html`<article class="pedido ${ruim ? 'falhou' : ''} ${vivo ? '' : 'na-espera'}" aria-label="Pedido ${p.senha}"><header><p class="senha">${p.senha}</p><p class="tempo" data-desde="${ETAPAS[k].desde(p)}" data-dito="${ETAPAS[k].dito ?? ''}" ${ETAPAS[k].atrasa ? 'data-atrasa' : ''} title="Pedido às ${quandoFoi(p)}"></p></header>
      ${p.consumo || p.nome ? html`<p class="quem">${p.consumo ? html`<span class="consumo" data-v="${p.consumo}">${p.consumo === 'aqui' ? 'Comer aqui' : 'Para levar'}</span>` : ''}${p.nome ? html`<b>${p.nome}</b>` : ''}</p>` : ''}
      <ul class="itens">${p.itens.map((i) => html`<li><b class="qtd">${i.quantidade}×</b><div><span class="item">${i.nome}</span>${i.opcoes.map((o) => html`<span class="extra">+ ${o.nome}</span>`)}${i.obs ? html`<strong class="obs">${i.obs}</strong>` : ''}</div></li>`)}</ul>
      <p class="conta"><b>${reais(p.total)}</b>${p.desconto ? html`<span>com o cupom ${p.cupom}</span>` : ''}${tag(!p.total && p.pago ? ['neutra', 'Nada a pagar'] : p.pago ? ['neutra', p.pagamento === 'pix' ? 'Pago com Pix' : 'Pago'] : vivo ? ['', 'Falta receber'] : null)}${tag(ESTADO[p.estado])}${vivo || p.pago ? tag(ENVIO[p.envio]) : ''}${p.numeroExterno ? tag(['neutra', `PDV nº ${p.numeroExterno}`]) : ''}</p>
      ${p.avisos.map((a) => html`<p class="atencao">${a}</p>`)}${p.erro && !ruim ? html`<p class="falha">${p.erro}</p>` : ''}
      <div class="acoes">${principal}<button type="button" class="b" data-mais="${p.id}" aria-expanded="${mostra}">${mostra ? 'Menos' : 'Mais'}</button>${vivo && k === 'chamados' ? botao(p, 'pronto', 'Chamar de novo', 'inteiro') : ''}</div>
      ${mostra ? html`<div class="extras">${vivo && comida() && k === 'receber' ? botao(p, 'pronto', 'Chamar antes de receber') : ''}${vivo && k === 'preparar' ? botao(p, 'concluir', 'Entregue sem chamar') : ''}${vivo && !p.pago ? botao(p, 'concluir', 'Concluir sem receber') : ''}${doCaixa(p)}${vivo ? html`<p class="separa">${botao(p, 'cancelar', 'Cancelar o pedido', 'perigo')}</p>` : ''}</div>` : ''}</article>`;
  }
  function listarEncerrados(tela) {
    const ps = x.dados().visto.pedidos.filter(encerrado).sort((a, b) => b.criadoEm - a.criadoEm), d = $('.encerrados', tela); d.hidden = !ps.length;
    pintar($('summary', d), html`Encerrados ${dia ? `em ${diaCurto(dia)}` : 'hoje'} <b>${ps.length}</b>`); if (d.open !== encerradosAbertos) d.open = encerradosAbertos;
    // São centenas no fim do dia: só desenha quando alguém abre.
    encaixar($('.pedidos', d), encerradosAbertos ? ps : [], (p) => html`<article class="pedido feito" aria-label="Pedido ${p.senha}"><header><p class="senha">${p.senha}</p><p>${quandoFoi(p)}</p></header><p>${p.nome ? html`<b>${p.nome}</b> · ` : ''}${resumo(p)}</p><p class="conta"><b>${reais(p.total)}</b>${tag(ESTADO[p.estado])}${tag(!p.pago ? (p.estado === 'concluido' ? ['', 'Não foi pago'] : null) : !p.total ? ['neutra', 'Nada a pagar'] : ['neutra', p.pagamento === 'pix' ? 'Pago com Pix' : 'Pago'])}${tag(p.pago || p.estado === 'concluido' ? ENVIO[p.envio] : null)}${p.numeroExterno ? tag(['neutra', `PDV nº ${p.numeroExterno}`]) : ''}</p>${p.avisos.map((a) => html`<p class="atencao">${a}</p>`)}${p.estado === 'cancelado' ? '' : doCaixa(p)}</article>`);
  }
  /** O tempo anda sem redesenhar o cartão. Passou de 10 min, chama a atenção; de 20, está atrasado, com a palavra escrita. */
  function relogio(tela = raiz()) {
    for (const e of tela?.querySelectorAll('.tempo') ?? []) { const ms = agora() - Number(e.dataset.desde), nivel = !('atrasa' in e.dataset) || ms <= 10 * MIN ? '' : ms <= 20 * MIN ? 'demora' : 'atraso'; const m = String(html`${espera(ms)}<small>${{ demora: 'demorando', atraso: 'atrasado' }[nivel] ?? e.dataset.dito}</small>`); if (e.marcado !== m) { e.marcado = m; e.innerHTML = m; e.dataset.nivel = nivel; } }
  }
  setInterval(() => relogio(), 30_000);

  // ── Tocar ──
  function mais(id) { aberto = aberto === id ? null : id; semTrocar(() => { redesenhar(raiz()); if (aberto) $(`.pedido[data-id="${id}"] .extras`)?.scrollIntoView({ block: 'nearest' }); }); }
  /** A pergunta abre por cima do botão: o segundo toque de um toque duplo não pode responder "sim" sozinho. */
  const perguntar = (b) => (...texto) => {
    const r = b.getBoundingClientRect(), segura = (e) => { if (e.detail && encosta(r, { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY })) e.stopImmediatePropagation(); };
    janela.addEventListener('click', segura, true); setTimeout(() => janela.removeEventListener('click', segura, true), 400); return confirmar(...texto);
  };
  async function tocar(b) {
    const p = achar(b.dataset.id), a = b.dataset.a; if (!p) return;
    if (a === 'imprimir') return imprimir(p, x.loja());
    if (a === 'codigos') return void abrir(html`<div class="topo"><h2>Senha ${p.senha}</h2><button class="b" data-fechar>Fechar</button></div><p class="nota">Leia os códigos na tela com o leitor do caixa.</p>${aDescontar(p) ? html`<p class="atencao">Dê desconto de <b>${reais(aDescontar(p))}</b> no caixa: o total no totem foi ${reais(p.total)}.</p>` : ''}<ol class="codigos">${codigos(p, x.loja().repetirCodigo)}</ol>`);
    if (trocados.get(`${p.id} ${a}`) > performance.now()) return; const confirmar = perguntar(b);
    if (a === 'cancelar' && !await confirmar(`Cancelar o pedido ${p.senha}?`, `${!p.pago || !p.total ? 'O cliente não será avisado.' : p.pagamento === 'pix' ? 'O Pix já foi pago. Cancelar aqui não devolve o dinheiro: faça a devolução no Mercado Pago ou no seu PDV.' : 'O cliente já pagou no caixa: devolva o dinheiro.'}${p.envio === 'enviado' ? ' O pedido já está no PDV: cancele lá também.' : p.envio === 'incerto' ? ' O pedido pode ter chegado ao PDV: confira e cancele lá também.' : ''}`, 'Cancelar o pedido')) return;
    if (a === 'concluir' && !p.pago && !await confirmar('Este pedido não foi pago. Concluir mesmo assim?', `Senha ${p.senha}, ${reais(p.total)}. Ele sai da lista sem marcar o pagamento.`, 'Concluir sem receber')) return;
    if (a === 'reenviar' && p.envio === 'incerto' && !await confirmar('O pedido já está no PDV?', 'O PDV recebeu este pedido e não respondeu. Procure por ele antes: se já estiver lá, enviar de novo cria outro igual.', 'Não está, enviar de novo')) return;
    const coluna = b.closest('.etapa'); b.disabled = true; let r = null;
    try { r = await api('POST', `${P}pedidos/${p.id}/${a}`, {}); if (aberto === p.id) aberto = null; } catch (erro) { avisar(erro.message); }
    if (r) oferecer(p, a, r.desfazMs);
    await x.atualizar(); if (b.isConnected) b.disabled = false; void alertas();
    // O cartão mudou de coluna: quem usa teclado continua de onde estava, no título da coluna.
    if (coluna?.isConnected && document.activeElement === document.body && !janela.open) $('h2', coluna).focus({ preventScroll: true });
  }
  // No teclado, o recado fica longe do cartão: o atalho de sempre também desfaz.
  document.addEventListener('keydown', (e) => { const b = $('.desfazer button'); if (b && (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !janela.open) { e.preventDefault(); b.click(); } });
  const FEITO = { receber: 'recebido', pronto: 'chamado', concluir: 'concluído' };
  let tira;
  function oferecer(p, a, ms) {
    $('.desfazer')?.remove(); clearTimeout(tira); const tela = raiz(); if (!ms || !FEITO[a] || !tela) return;
    const el = document.createElement('div'); el.className = 'desfazer'; el.setAttribute('role', 'status'); tela.append(el);
    // Dentro da região já na página: assim o leitor de tela anuncia.
    pintar(el, html`<span><b>${p.senha}</b> ${FEITO[a]}.</span><button type="button" aria-keyshortcuts="Control+Z">Desfazer</button>`);
    const some = () => { clearTimeout(tira); el.remove(); }, contar = () => { clearTimeout(tira); tira = setTimeout(some, 8_000); }; contar();
    // Enquanto a pessoa está em cima dele, o recado espera, mas não além do prazo do servidor.
    const limite = Date.now() + ms - 1_000; for (const e of ['pointerenter', 'focusin']) el.addEventListener(e, () => { clearTimeout(tira); tira = setTimeout(some, Math.max(0, limite - Date.now())); }); for (const e of ['pointerleave', 'focusout']) el.addEventListener(e, contar);
    $('button', el).onclick = async () => { some(); try { await api('POST', `${P}pedidos/${p.id}/desfazer`, { acao: a }); } catch (erro) { avisar(erro.message); } await x.atualizar(); const e = $(`.pedido[data-id="${p.id}"]`)?.closest('.etapa'); if (e && !e.classList.contains('na-aba')) { aba = e.dataset.etapa; listar(); } };
  }
  return { pagina, listar, alertas, dia: () => dia, rede: (ok) => { semRede = !ok; } };
}
