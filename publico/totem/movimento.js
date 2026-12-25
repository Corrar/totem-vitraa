// O movimento do totem, todo com a mesma mola: sai rápido, assenta sem quicar. Regras:
// 1. A tela nova já vale no primeiro instante: o movimento nunca faz o toque esperar.
// 2. Só `transform`, `opacity` e corte se mexem, que é o que um aparelho simples aguenta.
// 3. Dá para mudar de ideia no meio: a próxima troca parte de onde a anterior estava.
// 4. Com "menos movimento" ligado no aparelho, tudo troca na hora.
const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const curva = (nome) => { const x = getComputedStyle(document.documentElement).getPropertyValue(nome).trim(); return x && CSS.supports('transition-timing-function', x) ? x : 'cubic-bezier(.2, .8, .3, 1)'; };
const mola = () => curva('--mola'), viva = () => curva('--mola-viva');
const caixa = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const parado = (e) => { const x = getComputedStyle(e).transform; return x === 'none' ? 'translate(0, 0)' : x; };

// ── A tela que sai ──
const ROLA = '.miolo, .vitrine, .lado, .tira .rola, .categorias, .achados, .escolha, .digita';
/** Aparelho que não dá conta de duas telas ao mesmo tempo fica com o movimento leve: só a nova anda, e um pouco. */
let lentas = 0, leveAte = 0;
const leve = () => performance.now() < leveAte;
/** Conta os quadros de uma troca. Duas trocas engasgadas seguidas ligam o modo leve; meia hora depois, tenta de novo. */
function medir(vale) {
  let quadros = 0; const t = performance.now();
  const conta = () => { if (!vale() || document.hidden) return; quadros++; if (performance.now() - t < 500) return void requestAnimationFrame(conta); lentas = quadros < 12 ? lentas + 1 : 0; if (lentas > 1) { lentas = 0; leveAte = performance.now() + 18e5; } };
  requestAnimationFrame(conta);
}
/** Guarda o que está na tela agora. Chame antes de redesenhar; devolve nulo quando não há o que mostrar saindo. */
export function guardarSaida(e) {
  if (!e || calmo()) return null; if (leve()) return { leve: true };
  const rolou = [e, ...e.querySelectorAll(ROLA)].filter((x) => x.scrollTop || x.scrollLeft).map((x) => [x, x.scrollTop, x.scrollLeft]);
  return { onde: caixa(e), nos: [...e.childNodes], filho: e.firstElementChild, de: e.firstElementChild ? parado(e.firstElementChild) : 'none', classe: e.className, tela: document.body.dataset.tela, rolou, casca: e };
}
/** Os mesmos nós que saíram, parados e sem nome: nada neles pode ser tocado, lido em voz alta nem achado pelo código. */
function fantasma(saida, porCima) {
  const f = document.createElement('div'); f.className = `fantasma ${porCima ? 'por-cima' : ''}`; f.inert = true; f.setAttribute('aria-hidden', 'true');
  Object.assign(f.style, { left: `${saida.onde.x}px`, top: `${saida.onde.y}px`, width: `${saida.onde.w}px`, height: `${saida.onde.h}px` });
  const dentro = document.createElement('div'); dentro.className = saida.casca.id === 'palco' ? 'fantasma-tela' : saida.classe; if (saida.tela) dentro.dataset.tela = saida.tela; dentro.append(...saida.nos); f.append(dentro);
  for (const x of dentro.querySelectorAll('[id], [data-acao], [data-ilha], [role=status], [aria-live]')) for (const a of ['id', 'data-acao', 'data-ilha', 'role', 'aria-live']) x.removeAttribute(a);
  document.body.append(f); for (const [x, y, z] of saida.rolou) { const e = x === saida.casca ? dentro : x; e.scrollTop = y; e.scrollLeft = z; }
  return f;
}
const limpar = (f, quando) => { const fim = () => f.remove(); quando.finished.then(fim, fim); return f; };

const ORDEM = ['consumo', 'cardapio', 'busca', 'obs', 'sugestoes', 'nome', 'documento', 'pagamento', 'cupom'];
let andando = 0;
/**
 * Troca de tela. Entre os passos do pedido, a nova empurra a antiga; voltar desfaz o caminho. Início, Pix e senha
 * não são um passo ao lado: abrem por cima, com um leve zoom.
 */
export function trocarTela(saida, palco, de, para) {
  for (const f of document.querySelectorAll('body > .fantasma')) f.remove();
  const nova = palco.firstElementChild; if (!saida || !nova || calmo()) return;
  const a = ORDEM.indexOf(de), b = ORDEM.indexOf(para), vez = ++andando;
  if (saida.leve) { const lado = a >= 0 && b >= 0 ? Math.sign(b - a) : 0; nova.animate([{ opacity: 0, transform: `translateX(${lado * 6}%)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2, .8, .3, 1)' }); return; }
  if (!saida.filho) return; document.body.classList.add('passando'); medir(() => vez === andando);
  let ultima;
  if (a >= 0 && b >= 0 && a !== b) {
    const vai = b > a, f = fantasma(saida, !vai), jeito = { duration: 560, easing: mola() };
    f.classList.add('passo-ao-lado'); ultima = nova.animate([{ transform: `translateX(${vai ? 100 : -26}%)` }, { transform: 'none' }], jeito);
    limpar(f, f.firstElementChild.firstElementChild.animate([{ transform: saida.de }, { transform: `translateX(${vai ? -26 : 100}%)` }], { ...jeito, fill: 'forwards' }));
    // A de baixo escurece um pouco: é o que dá a profundidade.
    (vai ? f : palco).animate([{ opacity: vai ? 0 : .16 }, { opacity: vai ? .16 : 0 }], { ...jeito, fill: vai ? 'forwards' : 'none', pseudoElement: '::after' });
  } else {
    const abre = para !== 'inicio' && para !== 'carregando', f = fantasma(saida, true);
    limpar(f, f.firstElementChild.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `scale(${abre ? 1.05 : .95})` }], { duration: 240, easing: 'ease-out', fill: 'forwards' }));
    ultima = nova.animate([{ transform: `scale(${abre ? .94 : 1.05})` }, { transform: 'none' }], { duration: 620, easing: mola() });
    // Uma sai antes de a outra chegar: dois textos por cima um do outro ninguém lê.
    nova.animate([{ opacity: 0 }, { opacity: 0, offset: .3 }, { opacity: 1 }], { duration: 360, easing: 'ease-out' });
  }
  const fim = () => { if (vez === andando) document.body.classList.remove('passando'); }; ultima.finished.then(fim, fim);
}
/** Os mesmos botões com outro texto (idioma): o que estava apaga por cima do novo. */
export function trocarTexto(saida) {
  if (!saida || saida.leve || calmo()) return; const f = fantasma(saida, true);
  limpar(f, f.firstElementChild.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-out', fill: 'forwards' }));
}
/** Outra categoria: a lista nova entra do lado certo. Sem cópia da antiga e numa peça só, porque a lista é comprida e isto é o que mais se toca. */
export function deslizar(e, lado) { if (e && lado && !calmo()) { e.animate([{ transform: `translateX(${lado * 6}%)` }, { transform: 'none' }], { duration: 460, easing: mola() }); e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' }); } }
/** Barra que aparece: vem da borda onde mora. Deitada, de cima; em pé (as categorias na tela larga), do lado. */
export function chegarDaBorda(e) { if (e && !calmo()) e.animate([{ opacity: 0, transform: e.offsetHeight > e.offsetWidth ? 'translateX(-60%)' : 'translateY(-60%)' }, { opacity: 1, offset: .5 }, { transform: 'none' }], { duration: 480, easing: mola() }); }

// ── A folha ──
/** Do cartão com foto, a folha nasce da própria foto; do resto, sobe de baixo. Devolve os dois extremos do movimento. */
function origem(folha, cartao) {
  const foto = folha.querySelector('.escolha-topo.com-foto > img'), miniatura = cartao?.querySelector('img'); const w = folha.offsetWidth, h = folha.offsetHeight, longe = { transform: 'translateY(102%)', corte: 'inset(0)', luz: 1 };
  if (!foto || !miniatura || !w || foto.offsetWidth < w * .9) return longe;
  const r = caixa(miniatura), c = caixa(cartao); if (c.y + c.h < 0 || r.y > innerHeight || !r.w) return longe;
  const s = r.w / w; return { transform: `translate(${r.x - folha.offsetLeft}px, ${r.y - folha.offsetTop}px) scale(${s})`, corte: `inset(0 0 ${Math.max(0, h - c.h / s)}px 0 round ${Math.min(60, 18 / s)}px)`, luz: 0 };
}
const inteira = (folha) => `inset(0 round ${getComputedStyle(folha).borderTopLeftRadius} ${getComputedStyle(folha).borderTopRightRadius} 0 0)`;
export function abrirDe(folha, cartao, mostrar) {
  // Reaberta enquanto fechava: continua de onde está.
  const fechando = getComputedStyle(folha).display !== 'none' ? comoEsta(folha) : null; parar(folha); folha.inert = false; mostrar(); folha.style.setProperty('--fica-corte', inteira(folha)); if (calmo()) return;
  const o = fechando ?? origem(folha, cartao);
  folha.animate([{ transform: o.transform, clipPath: o.corte }, { transform: 'none', clipPath: inteira(folha) }], { duration: 560, easing: mola() });
  if (o.luz < 1) folha.animate([{ opacity: o.luz }, { opacity: 1 }], { duration: 140 });
}
const comoEsta = (folha) => { const c = getComputedStyle(folha); return { transform: parado(folha), corte: c.clipPath === 'none' ? 'inset(0)' : c.clipPath, luz: Number(c.opacity) }; };
const nossas = (folha) => folha.getAnimations().filter((x) => !(x instanceof CSSTransition) && !(x instanceof CSSAnimation));
const parar = (folha) => { for (const x of nossas(folha)) x.cancel(); };
/** Fecha já; o CSS mostra o caminho de volta enquanto o que está atrás volta a valer. */
export function fecharPara(folha, cartao) {
  if (!folha.open) return; const o = origem(folha, cartao), abrindo = nossas(folha).length ? comoEsta(folha) : null;
  folha.style.setProperty('--sai', o.transform); folha.style.setProperty('--sai-corte', o.corte); folha.style.setProperty('--sai-luz', o.luz); folha.close(); folha.inert = true; // saindo, já não recebe toque, foco nem leitor de tela
  if (!abrindo) return; parar(folha); // fechada no meio da abertura: volta dali, em vez de acabar de abrir
  const volta = folha.animate([{ transform: abrindo.transform, clipPath: abrindo.corte, opacity: abrindo.luz }, { transform: o.transform, clipPath: o.corte, opacity: o.luz }], { duration: 420, easing: mola(), fill: 'forwards' }); volta.finished.then(() => volta.cancel(), () => {});
}

// ── O item entrando na sacola ──
/** A foto tocada, guardada antes de redesenhar. Fora da vista (folha rolada), quem solta o item é o próprio botão. */
export function pegarFoto(e, senao) {
  if (!e || calmo()) return null; const r = caixa(e), rola = e.closest('.vitrine, .miolo, .escolha, dialog'), q = rola ? caixa(rola) : { y: 0, h: innerHeight }, folha = e.closest('dialog');
  // Só a parte que se vê se solta: o que a lista já escondeu não pode reaparecer por cima do topo da tela.
  const teto = Math.max(q.y, folha ? caixa(folha).y : 0, rola?.matches('.vitrine') ? (rola.querySelector(':scope > h1')?.getBoundingClientRect().bottom ?? 0) : 0), chao = Math.min(q.y + q.h, innerHeight), y0 = Math.max(r.y, teto), y1 = Math.min(r.y + r.h, chao);
  const texto = e.closest('.faixa-oferta')?.querySelector('.faixa-texto')?.getBoundingClientRect(), esq = texto ? Math.min(r.w * .6, Math.max(0, texto.right - r.x)) : 0;
  if (y1 - y0 > r.h * .5) return { e, r, corte: [y0 - r.y, 0, r.y + r.h - y1, esq], raio: parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0, solta: Boolean(texto) };
  const b = caixa(senao ?? e.closest('button') ?? e), l = Math.min(b.w, b.h, 90) * (senao ? 1.3 : 1), meio = senao ? b.y + b.h / 2 : Math.min(Math.max(b.y + b.h / 2, teto + l / 2), chao - l / 2); return { e, r: { x: b.x + b.w / 2 - l / 2, y: meio - l / 2, w: l, h: l }, corte: [0, 0, 0, 0], raio: l / 2 };
}
/** Tira do ar o que ainda voa: a tela para onde ia não é mais esta. */
export function pousar() { for (const x of document.querySelectorAll('.voando, .mais-n, .sacola-viva')) x.remove(); }
/** O lugar final de quem ainda está chegando, e não o do meio do caminho. */
function lugarFinal(e) {
  const x = [e, e.closest('li'), e.closest('#palco > section')].flatMap((q) => q?.getAnimations() ?? []).filter((a) => a.effect.getComputedTiming().endTime < Infinity).map((a) => [a, a.currentTime]); for (const [a] of x) a.currentTime = a.effect.getComputedTiming().endTime - .01; const r = caixa(e); for (const [a, t] of x) a.currentTime = t; return r;
}
function camada(classe) { const x = document.createElement('div'); x.className = classe; x.popover = 'manual'; x.inert = true; x.setAttribute('aria-hidden', 'true'); document.body.append(x); try { x.showPopover(); } catch { /* sem popover: fica o position fixed */ } return x; }
/**
 * A foto se solta, vira uma bolinha e cai em curva na sacola, que reage ao receber. É só enfeite: o item já entrou.
 * `alvo` acha o destino na hora (a tela pode se redesenhar durante o voo); sem destino à vista, `bolsa` aparece para receber.
 */
export function voar({ foto, alvo, bolsa, quantos, nova }) {
  if (calmo()) return; const linha = Boolean(alvo()?.closest('li')), mini = linha && Boolean(alvo().closest('.linha-foto')); let viva = null;
  if (!alvo()) { viva = document.querySelector('.sacola-viva'); const ja = Boolean(viva); if (ja) for (const x of viva.getAnimations()) x.cancel(); viva ??= camada('sacola-viva'); viva.replaceChildren(bolsa); const t = caixa(document.querySelector('.barra')); // em cima do nome da loja: não cobre produto, preço nem teclado
    viva.style.fontSize = ''; viva.style.fontSize = `${Math.min(parseFloat(getComputedStyle(viva).fontSize), (t.h - 8) / 4.6)}px`; viva.style.top = `${Math.max(4, t.y + t.h - viva.offsetHeight - 4)}px`; viva.style.left = `${t.x + Math.max(8, t.w * .04)}px`; if (!ja) viva.animate([{ opacity: 0, transform: 'translateY(60%) scale(.5)' }, { opacity: 1, offset: .5 }, { transform: 'none' }], { duration: 420, easing: curva('--mola-viva') }); }
  const destino = () => (viva ? viva.firstElementChild : alvo());
  const chegou = () => {
    const e = destino(); if (viva && !document.querySelector('.voando')) { const x = viva; x.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(40%) scale(.7)' }], { duration: 260, delay: 520, easing: 'ease-in', fill: 'both' }).finished.then(() => x.remove(), () => {}); }
    if (!e?.isConnected) return; if (linha && !mini) return void e.animate([{ transform: 'translateX(.6em)', opacity: .3 }, { transform: 'none', opacity: 1 }], { duration: 460, easing: mola() });
    e.animate([{ transform: 'scale(.8)' }, { transform: `scale(${linha ? 1.12 : 1.4})`, offset: .35 }, { transform: 'none' }], { duration: 520, easing: 'ease-out' });
    if (linha) return; const r = lugarFinal(e), m = camada('mais-n'); m.textContent = `+${quantos}`; m.style.left = `${r.x + r.w}px`; m.style.top = `${r.y}px`;
    limpar(m, m.animate([{ opacity: 0, transform: 'translate(-50%, -20%) scale(.4)' }, { opacity: 1, transform: 'translate(-50%, -90%) scale(1)', offset: .3 }, { opacity: 1, transform: 'translate(-50%, -100%) scale(1)', offset: .7 }, { opacity: 0, transform: 'translate(-50%, -150%) scale(.9)' }], { duration: 900, easing: 'ease-out', fill: 'forwards' }));
  };
  const e = destino(); if (!foto || !foto.r.w || document.querySelectorAll('.voando').length > 4) return chegou();
  const a = foto.r, b = viva ? { x: viva.offsetLeft + viva.offsetWidth / 2, y: viva.offsetTop + viva.offsetHeight / 2, w: 0, h: 0 } : lugarFinal(e);
  if (linha && !mini) Object.assign(b, { x: b.x + b.h / 2, w: 0 }); // linha sem miniatura: cai no começo do nome
  // Foto comum vira uma rodela no caminho. Comida recortada já tem o contorno dela, e voa inteira.
  const livre = foto.e.matches('.solta'), menor = livre ? Math.max(a.w, a.h) : Math.min(a.w, a.h), s = Math.max(b.w, b.h, 28) / menor, dx = b.x + b.w / 2 - a.x - a.w / 2, dy = b.y + b.h / 2 - a.y - a.h / 2, sobe = Math.min(90, menor * .22);
  const jeito = { duration: Math.round(Math.min(860, 580 + Math.hypot(dx, dy) * .16)), fill: 'forwards' };
  // Três camadas: uma anda de lado, outra cai, outra encolhe. Ritmos diferentes é que fazem a curva.
  const f = camada('voando'), cai = document.createElement('div'), some = document.createElement('div'); Object.assign(f.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${a.w}px`, height: `${a.h}px` }); f.append(cai); cai.append(some);
  const peca = foto.e.isConnected ? foto.e.cloneNode(true) : foto.e; if (peca.matches('img')) { peca.decoding = 'sync'; peca.loading = 'eager'; } if (foto.solta) peca.style.background = 'none'; some.append(peca);
  const redondo = mini ? (parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0) / s : menor / 2, corte = livre ? 'inset(0px round 0px)' : `inset(${(a.h - menor) / 2}px ${(a.w - menor) / 2}px round ${redondo}px)`;
  if (nova && mini) e.animate([{ opacity: 0 }, { opacity: 0 }], { duration: jeito.duration * .92 });
  f.animate([{ transform: 'none' }, { transform: `translateX(${dx}px)` }], { ...jeito, easing: 'cubic-bezier(.35, 0, .5, 1)' });
  cai.animate([{ transform: 'none', easing: 'cubic-bezier(.2, .7, .4, 1)' }, { transform: `translateY(${-sobe}px)`, offset: .3, easing: 'cubic-bezier(.5, 0, .75, .7)' }, { transform: `translateY(${dy}px)` }], jeito);
  some.animate([{ clipPath: `inset(${foto.corte.map((x) => `${x}px`).join(' ')} round ${foto.raio}px)`, transform: 'none' }, { clipPath: corte, transform: `scale(${Math.max(s, .6)})`, offset: .32 }, { clipPath: corte, transform: `scale(${Math.max(s, Math.min(.42, 96 / menor))})`, offset: .8 }, { clipPath: corte, transform: `scale(${s})` }], { ...jeito, easing: 'ease-in-out' });
  const fim = f.animate([{ opacity: 1 }, { opacity: 1, offset: .9 }, { opacity: mini ? 1 : .2 }], jeito); fim.finished.then(() => { if (f.isConnected) { f.remove(); chegou(); } }, () => f.remove());
}

// ── O que muda dentro da mesma tela ──
const chaveDe = (e) => e.closest('li')?.querySelector('[data-v]')?.dataset.v ?? '';
function retrato(raizes) {
  const x = { linhas: new Map(), botoes: new Map(), textos: new Map() };
  raizes.forEach((raiz, n) => {
    for (const e of raiz.querySelectorAll('.tira li:not(.saindo), .grade > li')) x.linhas.set(`${n}/${chaveDe(e)}`, { e, n, topo: e.offsetTop, r: caixa(e) });
    for (const e of raiz.querySelectorAll('[aria-pressed][data-v]')) { const c = getComputedStyle(e), i = e.querySelector('i'), d = i && getComputedStyle(i); x.botoes.set(`${n}/${e.dataset.acao}/${e.dataset.v}`, { e, liga: e.getAttribute('aria-pressed'), cor: { backgroundColor: c.backgroundColor, borderColor: c.borderColor }, i, corDoI: d && { backgroundColor: d.backgroundColor, borderColor: d.borderColor } }); }
    for (const [k, e] of [...raiz.querySelectorAll('.n, .linha-preco, .acoes .principal .preco, .quantos > b, .conta-opcoes')].entries()) x.textos.set(`${n}/${chaveDe(e) || k}/${e.className}`, { e, texto: e.textContent, valor: Number(e.textContent.replace(/\D/g, '')) });
  });
  return x;
}
/** Redesenha com `f` e mostra só a diferença: linhas deslizam até o lugar novo, opções mudam de cor, números rolam. */
export function mostrarDiferenca(quais, f) {
  const antes = calmo() ? null : retrato(quais()); f(); if (!antes) return; const depois = retrato(quais()), m = mola();
  const ver = (r) => r.w && r.y < innerHeight && r.y + r.h > 0;
  for (const [k, b] of depois.linhas) {
    if (!ver(b.r)) continue; const a = antes.linhas.get(k);
    if (!a) { if (antes.linhas.size || b.e.closest('.tira')) b.e.animate([{ opacity: 0, transform: 'translateY(-.6em) scale(.96)' }, { opacity: 1, offset: .5 }, { transform: 'none' }], { duration: 480, easing: m }); } else if (Math.abs(a.r.x - b.r.x) + Math.abs(a.r.y - b.r.y) > 1 && a.r.w) b.e.animate([{ transform: `translate(${a.r.x - b.r.x}px, ${a.r.y - b.r.y}px)` }, { transform: 'none' }], { duration: 480, easing: m });
  }
  // O que foi tirado apaga no lugar enquanto os outros sobem.
  for (const [k, a] of antes.linhas) {
    const lista = !depois.linhas.has(k) && ver(a.r) && !a.e.isConnected && a.e.matches('.tira li') && quais()[a.n]?.querySelector('.tira .itens'); if (!lista) continue;
    a.e.inert = true; a.e.setAttribute('aria-hidden', 'true'); a.e.classList.add('saindo'); for (const x of a.e.querySelectorAll('[data-acao]')) x.removeAttribute('data-acao');
    a.e.style.top = `${a.topo}px`; a.e.style.width = `${a.r.w}px`; lista.append(a.e); limpar(a.e, a.e.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.94)' }], { duration: 200, easing: 'ease-out', fill: 'forwards' }));
  }
  for (const [k, b] of depois.botoes) {
    const a = antes.botoes.get(k); if (!a || a.liga === b.liga) continue; b.e.animate([a.cor, b.cor], { duration: 260, easing: 'ease-out' });
    if (b.i && b.corDoI) { b.i.animate([a.corDoI, b.corDoI], { duration: 200, easing: 'ease-out' }); if (b.liga === 'true') b.i.animate([{ transform: 'scale(.6)' }, { transform: 'none' }], { duration: 460, easing: viva() }); }
  }
  for (const [k, b] of depois.textos) { const a = antes.textos.get(k); if (a && a.texto !== b.texto && b.e.offsetWidth) b.e.animate([{ opacity: 0, transform: `translateY(${b.valor > a.valor ? '' : '-'}.55em)` }, { opacity: 1, offset: .5 }, { transform: 'none' }], { duration: 380, easing: m }); }
}
/** O passo que acabou enche o risco até o próximo, que cresce ao chegar. */
export function avancarPasso(passos, veio) {
  const x = [...(passos?.children ?? [])], n = x.findIndex((e) => e.className === 'agora'); if (veio === null || n === veio || n < 0 || calmo()) return;
  if (n > veio) x[n - 1]?.animate([{ transform: 'scaleX(0)', transformOrigin: 'left' }, { transform: 'none', transformOrigin: 'left' }], { duration: 480, easing: mola(), pseudoElement: '::after' });
  x[n].querySelector('i')?.animate([{ transform: 'scale(.7)' }, { transform: 'none' }], { duration: 520, easing: viva() });
}
/** Recado novo com outro ainda na tela: ele se mexe, para a pessoa notar que mudou. */
export const pulsar = (e) => { if (!calmo()) e.animate([{ transform: 'scale(.94)' }, { transform: 'none' }], { duration: 420, easing: viva() }); };

/** O que falta escolher balança de leve, para o olho achar. */
export const chamarAtencao = (e) => { if (!calmo()) e?.animate([0, -8, 7, -5, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 420, easing: 'ease-out' }); };
