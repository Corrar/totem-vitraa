// Peças que todas as páginas do painel usam.
import { $, bruto, html, pintar } from '/comum/util.js';
export { emCentavos } from '/comum/util.js';

export const janela = $('#janela'); const recado = $('#recado');
let aoSair = () => undefined; export const quandoSair = (f) => { aoSair = f; };
let tRecado;
// Em `popover`, o recado fica por cima até da janela aberta: antes, o erro de uma foto saía atrás dela.
if ('popover' in recado) recado.popover = 'manual';
export const calar = () => { clearTimeout(tRecado); if (recado.hidden) return; if (recado.popover) recado.hidePopover(); recado.hidden = true; };
/** `acao` é { texto, fazer }: um botão no próprio recado, quase sempre "Desfazer". */
export function avisar(m, acao) {
  calar(); pintar(recado, html`<span>${m}</span>${acao ? html`<button type="button">${acao.texto}</button>` : ''}`); recado.hidden = false; if (recado.popover) recado.showPopover();
  if (acao) $('button', recado).onclick = () => { calar(); acao.fazer(); };
  // Não some debaixo do dedo nem do cursor de quem vai tocar em Desfazer. Frase comprida ganha tempo de leitura.
  const some = () => { if (recado.contains(document.activeElement) || (matchMedia('(hover: hover)').matches && recado.matches(':hover'))) tRecado = setTimeout(some, 1500); else calar(); };
  tRecado = setTimeout(some, acao ? 8000 : Math.max(3500, m.length * 55));
}
// O recado é do que acabou de acontecer: numa página nova, ou com outro envio a caminho, ele só tapa.
addEventListener('hashchange', calar); document.addEventListener('submit', calar, true);
export const icone = (tracos) => html`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${bruto(tracos)}</svg>`;
/** Refaz um pedaço da tela sem tirar o foco de quem anda pelo teclado: volta para o mesmo botão, agora novo. */
export function semPerderFoco(el, refazer) {
  const a = el.contains(document.activeElement) ? document.activeElement : null, k = a && ['disp', 'editar', 'acabou', 'nome', 'tira', 'imp'].find((x) => x in a.dataset), volta = a?.type === 'search' ? '[type=search]' : k && `[data-${k}="${a.dataset[k]}"]`;
  refazer(); if (volta) $(volta, el)?.focus({ preventScroll: true });
}
export const emReais = (c) => (c / 100).toFixed(2).replace('.', ',');
export const hora = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
export const quando = (ms) => (ms ? new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca');
export const campo = (rotulo, nome, valor = '', x = {}) => html`<label>${rotulo}${x.ajuda ? html`<small>${x.ajuda}</small>` : ''}<input name="${nome}" type="${x.tipo ?? 'text'}" value="${valor ?? ''}" placeholder="${x.dica ?? ''}" autocomplete="${x.auto ?? 'off'}" ${x.obrigatorio ? 'required' : ''} ${x.min ? html`min="${x.min}"` : ''} ${x.max ? html`max="${x.max}"` : ''} ${x.modo ? html`inputmode="${x.modo}"` : ''}></label>`;
export const marca = (rotulo, nome, ligado) => html`<label class="marca"><input type="checkbox" name="${nome}" ${ligado ? 'checked' : ''}>${rotulo}</label>`;
export const lista = (rotulo, nome, valor, opcoes, ajuda) => html`<label>${rotulo}${ajuda ? html`<small>${ajuda}</small>` : ''}<select name="${nome}">${opcoes.map(([v, t]) => html`<option value="${v}" ${String(v) === String(valor ?? '') ? 'selected' : ''}>${t}</option>`)}</select></label>`;

/** Liga um formulário: um envio por vez, mesmo com dois botões de salvar, e o erro no próprio formulário (no rodapé fixo, se houver, para não ficar atrás dele). */
export function formulario(f, enviar) {
  let indo = false;
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); if (indo) return; indo = true; const b = e.submitter ?? $('button:not([type=button])', f); f.querySelector('.falha')?.remove(); if (b) b.disabled = true;
    try { await enviar(Object.fromEntries(new FormData(f)), f, b); } catch (erro) { calar(); const pe = $('.rodape', f), p = document.createElement(pe ? 'span' : 'p'); p.className = 'falha'; p.setAttribute('role', 'alert'); p.textContent = erro.message; if (pe) pe.prepend(p); else f.append(p); p.scrollIntoView({ block: 'nearest' }); if (erro.status === 401) aoSair(); } finally { indo = false; if (b) b.disabled = false; }
  });
}
/** `jeito`, no celular: vazio enche a tela; 'pergunta' e 'folha' sobem de baixo, para o que é curto. */
export function abrir(m, jeito = '') { calar(); janela.dataset.jeito = jeito; pintar(janela, m); janela.setAttribute('aria-label', $('h2', janela)?.textContent ?? ''); if (!janela.open) janela.showModal(); return janela; }
export const fechar = () => janela.open && janela.close();
/** Pergunta de confirmação; resolve com true ou false. Feita de dentro de uma janela, "Voltar" devolve a janela como estava, com o que já foi digitado. */
export function confirmar(titulo, texto, acao) { return new Promise((ok) => {
  const antes = janela.open ? { nos: [...janela.childNodes], jeito: janela.dataset.jeito, nome: janela.getAttribute('aria-label'), y: janela.scrollTop, foco: document.activeElement } : null;
  abrir(html`<h2>${titulo}</h2><p class="nota">${texto}</p><p class="fila"><button class="b p" data-ok>${acao}</button><button class="b" data-fechar>Voltar</button></p>`, 'pergunta'); $('[data-ok]', janela).onclick = () => { ok(true); fechar(); }; janela.addEventListener('close', () => ok(false), { once: true });
  if (antes) { const voltar = (e) => { e.preventDefault(); e.stopPropagation(); janela.oncancel = null; janela.dataset.jeito = antes.jeito; janela.setAttribute('aria-label', antes.nome); janela.replaceChildren(...antes.nos); janela.scrollTop = antes.y; antes.foco?.focus({ preventScroll: true }); ok(false); }; $('[data-fechar]', janela).onclick = voltar; janela.oncancel = voltar; janela.addEventListener('close', () => { janela.oncancel = null; }, { once: true }); }
}); }
janela.addEventListener('click', (e) => { if (e.target.closest('[data-fechar]')) fechar(); });
// O "voltar" do celular troca de página: a janela da página anterior não pode ficar por cima da nova.
addEventListener('hashchange', fechar);

// ── Horários: dias da semana e de que hora a que hora ──
const DIAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'], NOMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const hm = (m) => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const horarioDito = (hs) => hs.map((h) => `${h.dias.length === 7 ? 'todo dia' : h.dias.map((d) => NOMES[d].slice(0, 3)).join(', ')} ${hm(h.de)} às ${hm(h.ate)}`).join('; ');
/** Monta o editor dentro de `el` e devolve a função que lê o que está nele. */
export function horarios(el, atuais, vazio) {
  let hs = structuredClone(atuais);
  const ler = () => [...el.querySelectorAll('.horario')].map((l) => { const [de, ate] = [...l.querySelectorAll('[type=time]')].map((i) => { if (!i.value) throw new Error('Preencha as horas.'); const [h, m] = i.value.split(':').map(Number); return h * 60 + m; }); return { dias: [...l.querySelectorAll(':checked')].map((x) => Number(x.value)), de, ate: ate || 1440 }; });
  const mostrar = () => pintar(el, html`${hs.length ? '' : html`<p class="nota">${vazio}</p>`}${hs.map((h, i) => html`<div class="horario fila"><span class="dias">${DIAS.map((d, n) => html`<label><input type="checkbox" value="${n}" ${h.dias.includes(n) ? 'checked' : ''} aria-label="${NOMES[n]}"><span aria-hidden="true">${d}</span></label>`)}</span><input type="time" value="${hm(h.de)}" aria-label="Das"> às <input type="time" value="${hm(h.ate)}" aria-label="Até"><button type="button" class="b m" data-tira-h="${i}" aria-label="Tirar horário">×</button></div>`)}<p><button type="button" class="b m" data-mais-h>Mais um horário</button></p>`);
  el.onclick = (e) => { const t = e.target.closest('[data-tira-h]'); if (!t && !e.target.closest('[data-mais-h]')) return; e.stopPropagation(); try { hs = ler(); } catch { /* hora vazia: fica a que estava */ } if (t) hs.splice(Number(t.dataset.tiraH), 1); else hs.push({ dias: [0, 1, 2, 3, 4, 5, 6], de: 480, ate: 1080 }); mostrar(); };
  mostrar(); return ler;
}
