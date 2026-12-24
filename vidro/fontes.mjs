// A impressão digital das fontes: o teste usa para saber se alguém mudou uma peça e esqueceu de rodar o montar.mjs.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
export function marcaDasFontes() {
  const h = createHash('sha256'), aqui = import.meta.dirname;
  const ver = (sub) => { for (const e of readdirSync(`${aqui}/${sub}`, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const c = sub ? `${sub}/${e.name}` : e.name; if (e.name === 'node_modules') continue; if (e.isDirectory()) ver(c); else if (/\.(tsx?|css|json|mjs)$/.test(e.name)) h.update(c).update(readFileSync(`${aqui}/${c}`)); } };
  ver(''); return h.digest('hex').slice(0, 16);
}
