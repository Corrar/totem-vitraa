// O que o aparelho lembra: o cardápio, a fila de pedidos feitos sem internet e a contagem das senhas.
const DADOS = '/totem/estado-guardado';
const lerJson = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k)) ?? padrao; } catch { return padrao; } };
const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export const temGuarda = 'caches' in globalThis;
export async function guardarEstado(e) { if (temGuarda) await (await caches.open('dados')).put(DADOS, new Response(JSON.stringify(e))).catch(() => undefined); }
export async function estadoGuardado() { if (!temGuarda) return null; const r = await (await caches.open('dados')).match(DADOS); return r ? r.json() : null; }
export async function esquecer() { localStorage.removeItem('numeros'); if (temGuarda) await caches.delete('dados'); }

export const diaEm = (fuso, ms = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(ms);
/** Próxima senha deste aparelho. Conta aqui também, para valer sem internet. */
export function proximoNumero(estado) {
  const dia = diaEm(estado.fuso); const n = lerJson('numeros', {});
  return Math.max(n.dia === dia ? n.ultimo : 0, estado.dia === dia ? estado.ultimoNumero : 0) + 1;
}
export function usarNumero(estado, numero) { const dia = diaEm(estado.fuso); const n = lerJson('numeros', {}); gravar('numeros', { dia, ultimo: Math.max(numero, n.dia === dia ? n.ultimo : 0) }); }

export const fila = () => lerJson('fila', []);
export const porNaFila = (p) => gravar('fila', [...fila().filter((x) => x.id !== p.id), p]);
export const tirarDaFila = (id) => gravar('fila', fila().filter((x) => x.id !== id));

export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  return [...b].map((x, i) => (i === 4 || i === 6 || i === 8 || i === 10 ? '-' : '') + x.toString(16).padStart(2, '0')).join('');
}
