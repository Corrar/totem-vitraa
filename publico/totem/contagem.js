// Conta o que acontece na tela, sem nada que identifique a pessoa. Fica guardado até a internet voltar.
import { api } from '/comum/util.js';
const ler = () => { try { return JSON.parse(localStorage.getItem('passos')) ?? { passos: {}, buscas: [] }; } catch { return { passos: {}, buscas: [] }; } };
const gravar = (x) => { try { localStorage.setItem('passos', JSON.stringify(x)); } catch { /* sem espaço: a contagem é dispensável */ } };
export function contar(nome) { const x = ler(); x.passos[nome] = Math.min(1000, (x.passos[nome] ?? 0) + 1); gravar(x); }
export function naoAchou(termo) { const x = ler(); if (x.buscas.length < 20) x.buscas.push(termo.trim().slice(0, 30)); gravar(x); }
/** O lote que sai leva um número e fica guardado até o servidor responder. Se a resposta se perde, o mesmo lote vai de novo, e o servidor não conta duas vezes. */
export async function mandar() {
  let lote; try { lote = JSON.parse(localStorage.getItem('passos-lote')); } catch { /* estragado: começa outro */ }
  if (!lote) {
    const x = ler(); if (!Object.keys(x.passos).length && !x.buscas.length) return;
    lote = { ...x, lote: Date.now().toString(36) + Math.random().toString(36).slice(2, 12) };
    try { localStorage.setItem('passos-lote', JSON.stringify(lote)); } catch { return; }
    localStorage.removeItem('passos');
  }
  try { await api('POST', '/api/totem/passos', lote); } catch (e) { if (e.status === 0 || e.status === 429) return; }
  localStorage.removeItem('passos-lote');
}
