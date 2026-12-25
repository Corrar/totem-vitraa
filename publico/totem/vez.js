// A troca de produto na tela de início. Um relógio só: a cápsula enche e, quando completa, a foto muda. Assim o
// indicador nunca mente. A foto nova já vem carregada e entra por cima da antiga, sem o fundo aparecer no meio.
const DURA = 6000, TROCA = 1200, POUSO = 2400;
const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let relogio = null, marco = { id: null, desde: 0 };

/** Chega perto e pousa devagar. Depois descansa: mexer o tempo todo pesa no totem sem placa de vídeo. */
const pousar = (x, passou = 0) => { if (x?.tagName === 'IMG' && !x.classList.contains('solta')) x.animate([{ transform: 'scale(1.1)' }, { transform: 'none' }], { duration: POUSO, easing: 'cubic-bezier(.16, .8, .24, 1)', fill: 'both' }).currentTime = passou; };
/** Que lugar ela ocupa: foto enche o fundo, comida recortada fica inteira no meio, desenho vai no círculo. */
const jeito = (x) => (x.tagName !== 'IMG' ? '' : x.classList.contains('solta') ? 'com-recorte' : 'com-foto');
/** Carrega antes da hora. Devolve o desenho no lugar quando a foto não abre. */
const preparar = async (p, camada) => { const x = camada(p, true); if (x.tagName !== 'IMG') return x; try { await x.decode(); return x; } catch { return camada(p, false); } };
const some = (x, ms, para = {}) => x?.animate([{}, { opacity: 0, ...para }], { duration: ms, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' }).finished.catch(() => {});

/**
 * Põe a vitrine `h` para girar a partir de `vez`. Chame a cada redesenho: com `mesma`, a contagem segue de onde estava.
 * `camada(p, comFoto)` devolve a foto ou o desenho; `dizer(p)` troca o nome e o preço; `virou(n)` guarda a vez.
 */
export function girar(h, { vez, itens, camada, dizer, virou, refazer, mesma }) {
  relogio?.cancel(); relogio = null; const ps = itens(); if (!h || ps.length < 2 || calmo()) return;
  const agora = performance.now(), atual = ps[vez % ps.length], conta = agora - marco.desde, passou = mesma && marco.id === atual.id && conta < DURA ? conta : 0; marco = { id: atual.id, desde: agora - passou };
  h.classList.toggle('fica', passou > 0); pousar(h.querySelector('.disco > img'), passou); contar(vez, passou);

  function contar(n, passou = 0) {
    const pontos = [...h.querySelectorAll('.pontos i')], i = n % ps.length, pronta = preparar(ps[(n + 1) % ps.length], camada);
    pontos.forEach((x, j) => x.classList.toggle('este', j === i)); if (!pontos[i]) return;
    // Animação criada aqui conta o tempo mesmo onde os pontos não cabem e ficam escondidos.
    const este = relogio = pontos[i].firstElementChild.animate([{ transform: 'translateX(-101%)' }, { transform: 'none' }], { duration: DURA, fill: 'both' }); este.currentTime = passou;
    este.onfinish = async () => {
      // Rede que pendura a foto não pode parar a vitrine: vai o desenho no lugar.
      const nova = await Promise.race([pronta, new Promise((ok) => setTimeout(ok, 2500))]) ?? camada(ps[(n + 1) % ps.length], false); if (relogio !== este || !h.isConnected) return; if (calmo()) return refazer();
      const p = itens()[(n + 1) % ps.length]; if (itens().length !== ps.length || p.id !== ps[(n + 1) % ps.length].id) return refazer();
      virou(n + 1); marco = { id: p.id, desde: performance.now() }; contar(n + 1); mudar(nova, p);
    };
  }
  async function mudar(nova, p) {
    h.classList.add('fica');
    const disco = h.querySelector('.disco'), como = jeito(nova), foto = como === 'com-foto', velhas = [...disco.children], texto = h.querySelector('.dizeres');
    // Com vidro e dois produtos de mesmo nome e preço, o texto que saiu é o mesmo que volta: tem de voltar a aparecer.
    const trocarTexto = () => { const saida = texto?.getAnimations().filter((x) => !(x instanceof CSSAnimation)) ?? []; dizer(p); for (const x of saida) x.cancel(); };
    if (como === 'com-recorte' && disco.classList.contains(como)) {
      // Contornos diferentes não podem se misturar no meio do caminho: a comida que estava sai por um lado enquanto a nova chega pelo outro.
      // Deitada, a frase da loja mora desse lado: ali ela só recua, sem passar por cima do texto.
      const deitada = innerWidth > innerHeight, some1 = deitada ? 'translateX(-12%) scale(.86) rotate(-5deg)' : 'translateX(-115%) rotate(-10deg)';
      for (const x of velhas) x.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: .45 }, { transform: some1, opacity: 0 }], { duration: 520, easing: 'cubic-bezier(.5, 0, .85, .4)', fill: 'forwards' }).finished.then(() => x.remove(), () => {});
      disco.append(nova); nova.animate([{ transform: 'translateX(115%) rotate(12deg)' }, { transform: 'none' }], { duration: 1000, delay: 180, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'backwards' });
      await some(texto?.closest('.etiqueta'), 220, { transform: 'scale(.6)' }); if (h.isConnected) dizer(p);
    } else if (disco.classList.contains(como || 'nada') || (!como && !/com-/.test(disco.className))) {
      if (foto || velhas[0]?.outerHTML !== nova.outerHTML) { // o mesmo desenho não precisa piscar
        disco.append(nova); pousar(nova); nova.animate([{ opacity: 0 }, { opacity: 1 }], { duration: TROCA * .8, easing: 'cubic-bezier(.4, 0, .2, 1)' });
        // A antiga só sai depois que a nova cobriu: o fundo não aparece, e foto sem fundo também não deixa sombra.
        for (const x of velhas) x.animate([{ opacity: 1 }, { opacity: 1, offset: foto ? .7 : .1 }, { opacity: 0, offset: foto ? 1 : .5 }, { opacity: 0 }], { duration: TROCA, fill: 'forwards' }).finished.then(() => x.remove(), () => {});
      }
      await some(texto, 260, { transform: 'translateY(-.35em)' }); if (h.isConnected) trocarTexto();
    } else {
      // Foto e desenho ocupam lugares diferentes: um sai, o outro entra, e os pontos deslizam até o lugar novo.
      const pontos = h.querySelector('.pontos'), y = pontos.getBoundingClientRect().top; await Promise.all([some(disco, 300), some(texto, 260)]); if (!h.isConnected) return;
      disco.getAnimations().forEach((a) => a.cancel()); disco.replaceChildren(nova); disco.classList.remove('com-foto', 'com-recorte'); if (como) disco.classList.add(como); trocarTexto(); pousar(nova);
      disco.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'cubic-bezier(.4, 0, .2, 1)' });
      const dy = y - pontos.getBoundingClientRect().top; if (dy) pontos.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.16, 1, .3, 1)' });
    }
  }
}
