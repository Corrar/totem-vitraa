// A página de experimentar da vitrine: o mesmo editor do painel, mas guardando no navegador de quem experimenta.
import { identidade } from '/comum/identidade.js';
const { estado, qr } = window.VITRINE, texto = (b) => new Promise((ok, no) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = no; l.readAsDataURL(b); });
const zerar = document.querySelector('#zerar'); zerar.onclick = () => { localStorage.removeItem('vitrine-marca'); location.reload(); };
let guardada = {}; try { guardada = JSON.parse(localStorage.getItem('vitrine-marca')) ?? {}; } catch { /* sem nada guardado */ } zerar.hidden = !Object.keys(guardada).length;
identidade(document.querySelector('#editor'), { loja: estado.loja, previa: { estado, qr }, salvar: async (campos, imagens) => {
  const nova = { ...guardada, ...campos }; for (const [k, b] of Object.entries(imagens)) nova[k] = b ? await texto(b) : null;
  try { localStorage.setItem('vitrine-marca', JSON.stringify(nova)); } catch { throw new Error('Este navegador não tem espaço para guardar essas imagens.'); }
  guardada = nova; zerar.hidden = false; return { ...estado.loja, ...nova };
} });
