// O vidro líquido por cima dos botões comuns. O totem funciona inteiro sem ele: só acende quando o aparelho
// aguenta, e qualquer problema devolve o botão comum no lugar. As peças ficam em /vidro (veja vidro/LEIA-ME.md).
import { paleta } from '/comum/util.js';

let kit = null, escolher = () => {}, foco = null;
const vivas = new Map(); // chave da peça → { no, el }
const guardado = (k, x) => { try { if (x === undefined) return localStorage.getItem(k); localStorage.setItem(k, x); } catch { /* sem espaço */ } return null; };
const pede = (q) => matchMedia(q).matches;
/** O que a pessoa (ou o sistema) pediu vence o enfeite, na hora. */
const pode = () => kit && !document.body.classList.contains('contraste') && !pede('(prefers-reduced-motion: reduce)') && !pede('(prefers-reduced-transparency: reduce)') && !pede('(forced-colors: active)');

const PROPS = {
  abas: (el) => ({ rotulo: el.getAttribute('aria-label'), valor: el.querySelector('[aria-pressed=true]')?.dataset.v, opcoes: [...el.querySelectorAll('button')].map((b) => ({ value: b.dataset.v, nome: b.textContent, lingua: b.lang })), escolher: (x) => escolher(x) }),
  chave: (el) => ({ ligada: el.closest('button').getAttribute('aria-pressed') === 'true', altura: Math.round(parseFloat(getComputedStyle(el).height)), cor: getComputedStyle(document.documentElement).getPropertyValue('--cor-texto').trim() }),
  total: (el) => ({ valor: Number(el.dataset.valor) }),
  placa: (el) => ({ html: el.innerHTML }),
};
/** Onde a peça entra: o total troca só os algarismos, e o preço continua com o nome que o leitor de tela lê. */
const lugar = (el) => (el.dataset.ilha === 'total' ? el.querySelector('.preco') : el);

/** Chame depois de redesenhar. A peça que já existia muda de lugar em vez de nascer de novo: é por isso que a lente viaja e os números giram. */
export function acender() {
  if (!pode()) { apagar(); return; }
  const agora = new Set();
  try {
    for (const el of document.querySelectorAll('[data-ilha]')) {
      const peca = el.dataset.ilha, chave = `${peca}-${el.dataset.chave ?? (el.closest('dialog') ? 'folha' : 'tela')}`; agora.add(chave);
      if (vivas.get(chave)?.el === el) continue;
      const props = PROPS[peca](el), dentro = lugar(el), no = vivas.get(chave)?.no ?? Object.assign(document.createElement('span'), { className: `ilha ilha-${peca}` });
      if (peca === 'chave') no.inert = true;
      if (peca === 'total') no.setAttribute('aria-hidden', 'true');
      const velha = vivas.get(chave); // a tela que sai ainda aparece um instante: volta a ter o botão comum
      const plano = peca === 'total' ? [...dentro.children].slice(1) : [...dentro.childNodes]; for (const x of plano) x.remove();
      dentro.append(no); if (velha) { velha.dentro.append(...velha.plano); velha.el.classList.remove('acesa'); } el.classList.add('acesa'); vivas.set(chave, { no, el, dentro, plano });
      kit.montar(no, peca, props, quebrou);
    }
    for (const [chave, { no, el, dentro, plano }] of vivas) if (!agora.has(chave)) { kit.desmontar(no); no.remove(); dentro.append(...plano); el.classList.remove('acesa'); vivas.delete(chave); }
  } catch (e) { quebrou(e); }
  if (foco?.isConnected && document.activeElement !== foco) foco.focus({ preventScroll: true }); foco = null;
}
/** Redesenhar tira o foco de quem usa teclado: guarda o botão de vidro antes, e `acender` devolve. */
export function focoNaIlha() { const e = document.activeElement; if (e?.closest?.('.ilha')) foco = e; }
function apagar() {
  for (const { no, el, dentro, plano } of vivas.values()) { try { kit.desmontar(no); } catch { /* já caiu */ } no.remove(); dentro.append(...plano); el.classList.remove('acesa'); }
  vivas.clear(); foco = null;
}
/** Deu erro ou ficou lento: botões comuns agora, e só tenta de novo daqui a uma semana. */
function quebrou(e) { if (!kit) return; console.warn('Sem vidro neste aparelho:', e?.message ?? 'uma peça falhou'); apagar(); kit = null; document.documentElement.classList.remove('com-vidro'); guardado('vidro-descansa', String(Date.now() + 7 * 86_400_000)); }

/** Troca a tela atrás de uma onda da cor da loja. O pedido nunca espera o enfeite: se ele não tocar, ou demorar, a tela troca do mesmo jeito. */
export function virarTela(mudar, loja) {
  let foi = false; const uma = () => { if (!foi) { foi = true; mudar(); } };
  if (!pode()) return uma();
  const limite = setTimeout(uma, 1800); const p = paleta(loja.cor, loja.fundo);
  try { if (kit.virar([p.forte, p.cor, p.noite, p.suave], uma)) return; } catch { /* segue sem a onda */ }
  clearTimeout(limite); uma();
}

function aguenta() {
  if ((navigator.hardwareConcurrency ?? 8) < 4 || (navigator.deviceMemory ?? 8) < 4 || Number(guardado('vidro-descansa')) > Date.now()) return false;
  const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return false;
  const x = gl.getExtension('WEBGL_debug_renderer_info'), placa = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext();
  return !/swiftshader|llvmpipe|software|basic render/i.test(placa);
}
/** `?vidro=0` desliga e `?vidro=1` liga à força neste aparelho; `?vidro=auto` volta a deixar o totem decidir. */
export function ligarVidro(aoEscolher) {
  escolher = aoEscolher; const quer = new URLSearchParams(location.search).get('vidro'); if (quer) { guardado('vidro', quer); guardado('vidro-descansa', '0'); }
  const modo = guardado('vidro'); if (modo === '0' || (modo !== '1' && !aguenta())) return;
  const quando = window.requestIdleCallback ?? ((f) => setTimeout(f, 600));
  quando(async () => {
    try {
      const folha = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/vidro/ilhas.css' }); const pronta = new Promise((ok, no) => { folha.onload = ok; folha.onerror = no; }); document.head.append(folha);
      const [pecas] = await Promise.all([import('/vidro/ilhas.js'), pronta]); if (!pecas.aquecer()) return;
      await new Promise((ok) => setTimeout(ok, 1200)); kit = pecas; document.documentElement.classList.add('com-vidro'); acender();
      if (modo !== '1') medir();
    } catch (e) { console.warn('Sem vidro:', e?.message ?? 'não carregou'); kit = null; }
  });
}
/** Aparelho que passa na lista mas não aguenta na prática: travou mais de 1,2 s ao acender, ou metade dos quadros ficou abaixo de 25 por segundo. */
function medir() {
  const t = []; let antes = 0;
  const quadro = (x) => {
    if (document.hidden || !kit) return; if (antes) t.push(x - antes); antes = x;
    if (t.at(-1) > 1200) quebrou({ message: 'travou ao acender' }); else if (t.length < 150) requestAnimationFrame(quadro); else if (t.slice(-60).sort((a, b) => a - b)[30] > 40) quebrou({ message: 'aparelho lento' });
  };
  requestAnimationFrame(quadro);
}
