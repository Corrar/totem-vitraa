// Peças que todas as páginas do painel usam.
import { $, html, pintar } from '/comum/util.js';

export const janela = $('#janela'); const recado = $('#recado');
let aoSair = () => undefined; export const quandoSair = (f) => { aoSair = f; };
let tRecado;
export const avisar = (m) => { recado.textContent = m; recado.hidden = false; clearTimeout(tRecado); tRecado = setTimeout(() => { recado.hidden = true; }, 6000); };
export const emReais = (c) => (c / 100).toFixed(2).replace('.', ',');
export const emCentavos = (t) => { const s = String(t).replace(/[R$\s]/g, ''); const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); if (!s || !Number.isFinite(n) || n < 0) throw new Error(`“${t}” não é um preço. Escreva assim: 12,90`); return Math.round(n * 100); };
export const hora = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
export const quando = (ms) => (ms ? new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca');
export const campo = (rotulo, nome, valor = '', x = {}) => html`<label>${rotulo}${x.ajuda ? html`<small>${x.ajuda}</small>` : ''}<input name="${nome}" type="${x.tipo ?? 'text'}" value="${valor ?? ''}" placeholder="${x.dica ?? ''}" autocomplete="${x.auto ?? 'off'}" ${x.obrigatorio ? 'required' : ''} ${x.min ? html`min="${x.min}"` : ''} ${x.max ? html`max="${x.max}"` : ''}></label>`;
export const marca = (rotulo, nome, ligado) => html`<label class="marca"><input type="checkbox" name="${nome}" ${ligado ? 'checked' : ''}>${rotulo}</label>`;
export const lista = (rotulo, nome, valor, opcoes, ajuda) => html`<label>${rotulo}${ajuda ? html`<small>${ajuda}</small>` : ''}<select name="${nome}">${opcoes.map(([v, t]) => html`<option value="${v}" ${String(v) === String(valor ?? '') ? 'selected' : ''}>${t}</option>`)}</select></label>`;

/** Liga um formulário: trava o botão, mostra o erro no próprio formulário. */
export function formulario(f, enviar) {
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const b = e.submitter ?? $('button:not([type=button])', f); f.querySelector('.falha')?.remove(); if (b) b.disabled = true;
    try { await enviar(Object.fromEntries(new FormData(f)), f, b); } catch (erro) { const p = document.createElement('p'); p.className = 'falha'; p.setAttribute('role', 'alert'); p.textContent = erro.message; f.append(p); p.scrollIntoView({ block: 'nearest' }); if (erro.status === 401) aoSair(); } finally { if (b) b.disabled = false; }
  });
}
export function abrir(m) { pintar(janela, m); if (!janela.open) janela.showModal(); return janela; }
export const fechar = () => janela.open && janela.close();
/** Pergunta de confirmação; resolve com true ou false. */
export function confirmar(titulo, texto, acao) { return new Promise((ok) => { abrir(html`<h2>${titulo}</h2><p class="nota">${texto}</p><p class="fila"><button class="b p" data-ok>${acao}</button><button class="b" data-fechar>Voltar</button></p>`); $('[data-ok]', janela).onclick = () => { ok(true); fechar(); }; janela.addEventListener('close', () => ok(false), { once: true }); }); }
janela.addEventListener('click', (e) => { if (e.target.closest('[data-fechar]')) fechar(); });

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
