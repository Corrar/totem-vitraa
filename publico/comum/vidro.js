// Peças de vidro: a lista que nasce do botão, a bolha que escorrega de uma aba para a outra, a chave que estica
// e a folha que sai de onde se tocou. Fechar é a mesma animação ao contrário, e dá para mudar de ideia no meio.
// Tudo é enfeite por cima do que já funciona: com "menos movimento" ligado no aparelho, nada se mexe.
import { $, bruto, html, pintar } from '/comum/util.js';

const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const simples = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const px = (r) => ({ left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
const caixa = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
let vez = 0;

/** O borrão com corte: dois pedaços próximos viram um corpo só, com o pescoço entre eles. */
function gosma() {
  if (!$('#vidro-gosma')) { const d = document.createElement('div'); d.className = 'vidro-filtro'; pintar(d, bruto('<svg width="0" height="0" aria-hidden="true"><filter id="vidro-gosma" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur in="SourceGraphic" stdDeviation="7"/><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10"/></filter></svg>')); document.body.append(d); }
  return 'url(#vidro-gosma) drop-shadow(0 10px 22px rgba(10, 10, 10, .2))';
}

// ── A lista ──
/**
 * Veste um `<select>` comum. Ele continua no formulário, com o valor e a validação; por cima ficam um botão e uma lista
 * (o padrão combobox/listbox da WAI-ARIA). `<optgroup>` vira título de grupo; com mais de 8 opções, ou `data-busca`, há busca.
 */
export function vestirLista(sel) {
  if (sel.dataset.vestido) return; sel.dataset.vestido = '1';
  const id = `vl${++vez}`, rotulo = sel.closest('label'); const nome = sel.getAttribute('aria-label') ?? [...(rotulo?.childNodes ?? [])].filter((n) => n.nodeType === 3).map((n) => n.data.trim()).join(' ').trim();
  const casca = document.createElement('span'); casca.className = 'vl'; sel.before(casca);
  pintar(casca, html`<button type="button" class="vl-botao" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}" aria-label="${nome}"><span class="vl-valor"></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>`);
  casca.append(sel); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
  const botao = $('.vl-botao', casca); let camada = null, itens = [], ativo = -1, mexendo = [], fechando = false, letras = '', tLetras, preso = null;
  const mostrar = () => { const o = sel.selectedOptions[0]; $('.vl-valor', botao).textContent = o?.textContent ?? ''; botao.disabled = sel.disabled; botao.classList.toggle('vazio', !sel.value); };
  const opcoes = () => [...sel.options].filter((o) => !o.hidden).map((o) => ({ o, v: o.value, t: o.textContent, g: o.parentElement.label ?? '', fora: o.disabled }));
  const comBusca = () => sel.dataset.busca !== undefined || sel.options.length > 8;

  function pintarItens(busca = '') {
    const b = simples(busca.trim()); let g = null; itens = opcoes().filter((x) => !b || simples(x.t).includes(b) || simples(x.g).includes(b));
    const marcado = (t) => { const i = b ? simples(t).indexOf(b) : -1; return i < 0 || simples(t).length !== t.length ? t : html`${t.slice(0, i)}<mark>${t.slice(i, i + b.length)}</mark>${t.slice(i + b.length)}`; };
    pintar($('[role=listbox]', camada), html`${itens.map((x, i) => { const titulo = x.g && x.g !== g ? html`<li role="presentation" class="vl-grupo">${marcado(x.g)}</li>` : ''; g = x.g; return html`${titulo}<li role="option" id="${id}-${i}" data-i="${i}" aria-selected="${x.v === sel.value}" ${bruto(x.fora ? 'aria-disabled="true"' : '')}><span>${marcado(x.t)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.500 4.500 4.500L19 7"/></svg></li>`; })}${itens.length ? '' : html`<li role="presentation" class="vl-nada">Nada encontrado</li>`}`);
    ir(Math.max(0, itens.findIndex((x) => (b ? !x.fora : x.v === sel.value))), true);
  }
  function ir(i, quieto) {
    if (!itens[i] || itens[i].fora) { ativo = -1; return; } ativo = i;
    camada.querySelectorAll('[role=option]').forEach((e) => e.classList.toggle('ativo', Number(e.dataset.i) === i)); const e = $(`#${id}-${i}`); for (const c of [botao, $('input', camada)]) c?.setAttribute('aria-activedescendant', e.id);
    if (!quieto || itens.length > 6) e.scrollIntoView({ block: 'nearest' });
  }
  const andar = (de, passo) => { for (let i = de; i >= 0 && i < itens.length; i += passo) if (!itens[i].fora) return ir(i); };

  /** Onde a lista pousa: embaixo do botão, ou em cima quando não cabe. */
  function lugar() {
    const a = caixa(botao), vao = 12, margem = 10; const cima = innerHeight - a.y - a.h - vao - margem, sobe = cima < 220 && a.y > cima;
    const l = $('.vl-lista', camada); l.style.maxHeight = `${Math.min(380, sobe ? a.y - vao - margem : cima)}px`; l.style.width = `${Math.min(innerWidth - 2 * margem, Math.max(a.w, 230))}px`;
    const w = l.offsetWidth, h = l.offsetHeight, x = Math.max(margem, Math.min(a.x, innerWidth - w - margem)); const b = { x, y: sobe ? a.y - vao - h : a.y + a.h + vao, w, h }; l.style.left = `${b.x}px`; l.style.top = `${b.y}px`; preso = a; return { a, b, sobe, vao };
  }
  function animar({ a, b, sobe, vao }) {
    // Todas têm a mesma duração: é isso que deixa a volta igual à ida, quadro por quadro.
    const tempo = { duration: 460, fill: 'both' }; const anima = (e, q) => mexendo.push(e.animate(q, tempo)); const s = sobe ? -1 : 1;
    const gota = $('.vl-gota', camada), meio = a.x + a.w / 2, beira = sobe ? a.y : a.y + a.h; const corte = $('.vl-corte', camada); corte.style.clipPath = sobe ? `inset(0 0 ${innerHeight - beira}px 0)` : `inset(${beira}px 0 0 0)`; gota.style.filter = gosma();
    anima($('.vl-corpo', camada), [{ ...px({ x: a.x + 6, y: a.y, w: a.w - 12, h: a.h }), borderRadius: '20px', easing: 'cubic-bezier(.3, 0, .2, 1)' }, { ...px({ x: (a.x + b.x) / 2, y: sobe ? b.y + b.h * .45 : b.y - vao * .5, w: (a.w + b.w) / 2, h: b.h * .55 }), borderRadius: '30px', offset: .42, easing: 'cubic-bezier(.2, .8, .3, 1)' }, { ...px({ ...b, y: b.y + 5 * s }), borderRadius: '20px', offset: .74, easing: 'ease-out' }, { ...px(b), borderRadius: '20px' }]);
    const pesc = (w) => px({ x: meio - w / 2, y: sobe ? b.y + b.h - 14 : beira - 12, w, h: vao + 28 }); anima($('.vl-pescoco', camada), [{ ...pesc(a.w * .7), opacity: 1 }, { ...pesc(a.w * .5), offset: .35 }, { ...pesc(22), offset: .62, opacity: 1 }, { ...pesc(0), offset: .72, opacity: 1 }, { ...pesc(0), opacity: 0 }]);
    anima(gota, [{ opacity: 1 }, { opacity: 1, offset: .78 }, { opacity: 0 }]); anima($('.vl-lista', camada), [{ opacity: 0 }, { opacity: 0, offset: .55 }, { opacity: 1, offset: .82 }, { opacity: 1 }]);
    anima(botao, [{ transform: 'none' }, { transform: `translateY(${2 * s}px) scale(1.012, .97)`, offset: .5 }, { transform: `translateY(${-3 * s}px) scale(.99, 1.03)`, offset: .74 }, { transform: 'none' }]);
    [...camada.querySelectorAll('[role=listbox] > li')].slice(0, 12).forEach((e, i) => { const de = .5 + i * .025; anima(e, [{ opacity: 0, transform: `translateY(${-10 * s}px)` }, { opacity: 0, transform: `translateY(${-10 * s}px)`, offset: de, easing: 'ease-out' }, { opacity: 1, transform: 'none', offset: de + .2 }, { opacity: 1, transform: 'none' }]); });
  }
  const acabou = () => { if (!fechando) { for (const m of mexendo) m.cancel(); mexendo = []; return; } for (const m of mexendo) m.cancel(); mexendo = []; camada?.remove(); camada = null; fechando = false; };
  const virar = (vel) => { for (const m of mexendo) { m.updatePlaybackRate(vel); m.play(); } const ultimo = mexendo[0]; ultimo.onfinish = acabou; };

  function abrir() {
    if (sel.disabled) return; botao.setAttribute('aria-expanded', 'true');
    if (camada) { fechando = false; if (mexendo.length) virar(1); return; }
    camada = document.createElement('div'); camada.className = 'vl-camada'; camada.popover = 'manual';
    pintar(camada, html`<div class="vl-corte" aria-hidden="true"><div class="vl-gota"><i class="vl-corpo"></i><i class="vl-pescoco"></i></div></div><div class="vl-lista vidro">${comBusca() ? html`<input class="vl-busca" type="text" role="combobox" aria-expanded="true" aria-controls="${id}" aria-autocomplete="list" aria-label="Buscar em ${nome}" placeholder="Buscar" autocomplete="off">` : ''}<ul role="listbox" id="${id}" aria-label="${nome}" tabindex="-1"></ul></div>`);
    (rotulo ?? casca).after(camada); camada.showPopover(); pintarItens(); const onde = lugar(); ir(ativo, false);
    const campo = $('input', camada); if (campo) { campo.focus({ preventScroll: true }); campo.oninput = (e) => { e.stopPropagation(); pintarItens(campo.value); }; campo.onchange = (e) => e.stopPropagation(); campo.onkeydown = tecla; }
    camada.onclick = (e) => { e.preventDefault(); const i = e.target.closest('[role=option]')?.dataset.i; if (i !== undefined) escolher(Number(i)); }; camada.onpointermove = (e) => { const i = e.target.closest('[role=option]')?.dataset.i; if (i !== undefined && Number(i) !== ativo) ir(Number(i), true); };
    if (!calmo()) { animar(onde); mexendo[0].onfinish = acabou; }
  }
  function fechar(volta = true) {
    if (!camada || fechando) return; fechando = true; botao.setAttribute('aria-expanded', 'false'); botao.removeAttribute('aria-activedescendant'); if (volta) botao.focus({ preventScroll: true });
    if (calmo()) return acabou(); if (!mexendo.length) { animar(lugar()); for (const m of mexendo) m.finish(); } virar(-1.5);
  }
  function escolher(i) { const x = itens[i]; if (!x || x.fora) return; const mudou = sel.value !== x.v; sel.value = x.v; mostrar(); fechar(); if (mudou) for (const n of ['input', 'change']) sel.dispatchEvent(new Event(n, { bubbles: true })); }
  /** Digitar com a lista fechada ou sem busca leva à opção que começa assim. */
  function pular(c) { clearTimeout(tLetras); letras += simples(c); tLetras = setTimeout(() => { letras = ''; }, 700); const lista = opcoes(); const i = lista.findIndex((x) => !x.fora && simples(x.t).startsWith(letras)); if (i < 0) return; if (camada && !fechando) ir(i); else { itens = lista; const x = lista[i]; if (x.v !== sel.value) { sel.value = x.v; mostrar(); for (const n of ['input', 'change']) sel.dispatchEvent(new Event(n, { bubbles: true })); } } }
  function tecla(e) {
    const aberta = camada && !fechando, busca = e.currentTarget !== botao; if (e.ctrlKey || e.metaKey) return; const k = e.key;
    if (!aberta) { if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(k)) { e.preventDefault(); abrir(); } else if (k.length === 1) pular(k); return; }
    if (k === 'ArrowDown') andar(ativo + 1, 1); else if (k === 'ArrowUp') andar(ativo < 0 ? itens.length - 1 : ativo - 1, -1); else if (k === 'Home' && !busca) andar(0, 1); else if (k === 'End' && !busca) andar(itens.length - 1, -1);
    else if (k === 'Enter' || (k === ' ' && !busca && !letras)) escolher(ativo); else if (k === 'Escape') { e.stopPropagation(); fechar(); } else if (k === 'Tab') return fechar(busca); else if (k.length === 1 && !busca) pular(k); else return;
    e.preventDefault();
  }
  botao.onkeydown = tecla; botao.onclick = () => (camada && !fechando ? fechar() : abrir()); sel.addEventListener('change', mostrar); sel.form?.addEventListener('reset', () => setTimeout(mostrar));
  // O aviso de rolagem chega atrasado: rolar e tocar em seguida não pode fechar a lista que acabou de abrir. Só fecha se o botão saiu do lugar.
  const parado = () => { const r = caixa(botao); return preso && Math.abs(r.x - preso.x) < 2 && Math.abs(r.y - preso.y) < 6 && Math.abs(r.w - preso.w) < 2; };
  const fora = (e) => { if (!botao.isConnected) { for (const n of ['pointerdown', 'scroll']) document.removeEventListener(n, fora, true); removeEventListener('resize', fora); camada?.remove(); return; } if (camada && !fechando && !(e.type === 'scroll' && parado()) && !(e.target instanceof Node && (camada.contains(e.target) || casca.contains(e.target)))) fechar(false); };
  for (const n of ['pointerdown', 'scroll']) document.addEventListener(n, fora, true); addEventListener('resize', fora); mostrar();
}
/** Veste as listas de uma página e as que aparecerem depois. `data-nativo` deixa uma como o navegador faz. */
export function vestirListas(raiz = document.body) {
  const todas = () => { for (const s of raiz.querySelectorAll('select:not([data-vestido], [data-nativo], [multiple])')) vestirLista(s); };
  todas(); new MutationObserver(todas).observe(raiz, { childList: true, subtree: true });
}

// ── A bolha das abas ──
const ondeEstava = new Map();
/** Chame depois de repintar: a marca do escolhido escorrega de onde estava, esticando no caminho. */
export function escorregar(grupo, qual, chave) {
  const e = grupo?.querySelector(qual); if (!e) { ondeEstava.delete(chave); return; }
  const g = grupo.getBoundingClientRect(), r = e.getBoundingClientRect(); const a = ondeEstava.get(chave), b = { x: r.left - g.left + grupo.scrollLeft, y: r.top - g.top + grupo.scrollTop, w: r.width, h: r.height };
  ondeEstava.set(chave, { ...b, v: e.dataset.v }); if (!a || a.v === e.dataset.v || !r.width || !a.w || calmo()) return;
  const bolha = document.createElement('i'); bolha.className = 'vidro-bolha'; bolha.setAttribute('aria-hidden', 'true'); const c = getComputedStyle(e); bolha.style.background = c.backgroundColor; bolha.style.borderRadius = c.borderRadius; const outro = [...grupo.children].find((x) => x !== e && x.matches('button, a')); const tinta = outro ? getComputedStyle(outro).color : c.color, final = c.color; grupo.classList.add('vidro-abas'); grupo.prepend(bolha);
  // A letra só muda de cor quando a marca chega embaixo dela: antes disso, sumiria no fundo.
  e.animate([{ color: tinta }, { color: tinta, offset: .3 }, { color: final, offset: .5 }, { color: final }], { duration: 380 });
  const [i, j] = [Math.min(a.x, b.x), Math.max(a.x + a.w, b.x + b.w)], [k, l] = [Math.min(a.y, b.y), Math.max(a.y + a.h, b.y + b.h)]; const lado = Math.abs(a.x - b.x) >= Math.abs(a.y - b.y);
  const esticada = lado ? { x: i + (j - i) * .06, y: b.y + b.h * .07, w: (j - i) * .88, h: b.h * .86 } : { x: b.x + b.w * .07, y: k + (l - k) * .06, w: b.w * .86, h: (l - k) * .88 };
  bolha.animate([{ ...px(a), easing: 'cubic-bezier(.4, 0, .6, 1)' }, { ...px(esticada), offset: .45, easing: 'cubic-bezier(.2, 1.3, .4, 1)' }, px(b)], { duration: 380 }).onfinish = () => { bolha.remove(); grupo.classList.remove('vidro-abas'); };
}

// ── A chave que liga e desliga ──
/** Chame com a chave já no estado novo: o botão dela sai de onde estava, estica e assenta. */
export function virarChave(trilho, ligada, curso = '1.6em') {
  if (!trilho || calmo()) return; const p = (x, s) => ({ transform: `translateX(${x}) scaleX(${s})` });
  trilho.animate([p(ligada ? '0em' : curso, 1), { ...p(`calc(${curso} / 2)`, 1.45), offset: .45 }, { ...p(ligada ? curso : '0em', .9), offset: .8 }, p(ligada ? curso : '0em', 1)], { duration: 360, easing: 'ease-out', pseudoElement: '::after' });
}

// ── A folha que sai de onde se tocou ──
export function nascer(folha, de) {
  if (!de || calmo()) return; const r = folha.getBoundingClientRect(); if (!de.width || !r.width) return;
  const dx = de.left + de.width / 2 - (r.left + r.width / 2), dy = de.top + de.height / 2 - (r.top + r.height / 2);
  folha.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${Math.max(.08, de.width / r.width)}, ${Math.max(.05, de.height / r.height)})`, opacity: .2, easing: 'cubic-bezier(.2, .9, .25, 1)' }, { transform: 'translate(0, -6px) scale(1.006, 1.004)', opacity: 1, offset: .72, easing: 'ease-out' }, { transform: 'none', opacity: 1 }], { duration: 380 });
}
