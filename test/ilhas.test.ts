import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ESTILOS_DO_VIDRO } from '../src/vidro.ts';

const ler = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
test('o vidro que vai para a loja é o que está em vidro/, e a vitrine usa a mesma política', async () => {
  const fontes = '../vidro/fontes.mjs'; const { marcaDasFontes } = await import(fontes) as { marcaDasFontes: () => string };
  assert.equal(/fontes ([0-9a-f]{16})/.exec(ler('publico/vidro/ilhas.js').slice(0, 1000))?.[1], marcaDasFontes(), 'mudou vidro/? Rode: cd vidro && npm install && npm run montar');
  for (const e of ESTILOS_DO_VIDRO) assert.ok(ler('vercel.json').includes(e)); assert.match(ler('publico/vidro/LICENCAS.txt'), /Bilal[\s\S]*Meta Platforms[\s\S]*Apache License/);
});
