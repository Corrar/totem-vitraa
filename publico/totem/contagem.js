// Conta o que acontece na tela, sem nada que identifique a pessoa. Fica guardado até a internet voltar.
import { api } from '/comum/util.js';
const ler = () => { try { return JSON.parse(localStorage.getItem('passos')) ?? { passos: {}, buscas: [] }; } catch { return { passos: {}, buscas: [] }; } };
const gravar = (x) => { try { localStorage.setItem('passos', JSON.stringify(x)); } catch { /* sem espaço: a contagem é dispensável */ } };
export function contar(nome) { const x = ler(); x.passos[nome] = Math.min(1000, (x.passos[nome] ?? 0) + 1); gravar(x); }
export function naoAchou(termo) { const x = ler(); if (x.buscas.length < 20) x.buscas.push(termo.trim().slice(0, 30)); gravar(x); }
export async function mandar() {
  const x = ler(); if (!Object.keys(x.passos).length && !x.buscas.length) return;
  localStorage.removeItem('passos');
  try { await api('POST', '/api/totem/passos', x); } catch (e) { if (e.status !== 0 && e.status !== 429) return; const n = ler(); for (const [k, q] of Object.entries(x.passos)) n.passos[k] = Math.min(1000, (n.passos[k] ?? 0) + q); n.buscas = [...x.buscas, ...n.buscas].slice(0, 20); gravar(n); }
}
