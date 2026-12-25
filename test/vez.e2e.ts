// A troca de produto na tela de início: o indicador e a foto andam no mesmo relógio, e o fundo nunca aparece no meio.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it as test } from 'node:test';
import type { Page } from 'playwright-core';
import { a, desligar, ligar, totem } from './navegador.ts';

before(ligar); after(desligar);
const FOTOS = ['x-bacon', 'limonada', 'brownie'].map((x) => new Uint8Array(readFileSync(new URL(`../scripts/fotos/${x}.webp`, import.meta.url))));
async function loja(comFoto: boolean[], recorte = '') {
  const dono = await a.loja(); const ids: number[] = [];
  for (const [i, sim] of comFoto.entries()) { const { id } = await dono.ok('POST', '/api/painel/produtos', { nome: `Produto ${i + 1}`, preco: 1000 + i }); ids.push(id); if (sim) await dono.ok('PUT', `/api/painel/produtos/${id}/imagem${recorte}`, FOTOS[i % 3]); }
  return { dono, ids };
}
/** Quadro a quadro, até a vez `n` começar e a troca assentar. */
const filmar = (p: Page, n: number) => p.evaluate(`(async () => {
  const q = [], ver = () => { const i = [...document.querySelectorAll('.pontos i')].findIndex((x) => x.classList.contains('este')), b = document.querySelector('.pontos .este b'); return { i, t: performance.now(), cheio: 1 + new DOMMatrix(getComputedStyle(b).transform).e / b.offsetWidth, luz: [...document.querySelectorAll('.disco > img')].map((x) => Number(getComputedStyle(x).opacity)), nome: document.querySelector('.etiqueta em').textContent }; };
  const limite = performance.now() + 20000; let virou = 0;
  while (performance.now() < limite) { const x = ver(); q.push(x); if (x.i === ${n} && !virou) virou = x.t; if (virou && x.t - virou > 1800) break; await new Promise(requestAnimationFrame); }
  return q;
})()`) as Promise<{ i: number; t: number; cheio: number; luz: number[]; nome: string }[]>;

describe('a vez de cada produto', { concurrency: 3 }, () => {
test('a cápsula enche, a foto troca na hora certa e nunca some no meio', async () => {
  const { dono } = await loja([true, true, true]); const { p, ctx, erros } = await totem(dono, a.base); await p.locator('.disco > img').waitFor();
  assert.equal(await p.locator('.pontos i').count(), 3); await filmar(p, 1); const q = await filmar(p, 2), k = q.findIndex((x) => x.i === 2); assert.ok(k > 0, 'trocou');
  assert.ok(q[k - 1].cheio > .97, `só troca com a cápsula cheia: ${q[k - 1].cheio}`); assert.ok(q[k].cheio < .1, 'e a próxima começa vazia');
  // Quanto a pilha de fotos cobre o fundo: 1 é tudo.
  const cobre = q.map((x) => 1 - x.luz.reduce((s, o) => s * (1 - o), 1)); assert.ok(Math.min(...cobre) > .98, `o fundo apareceu: ${Math.min(...cobre)}`);
  assert.ok(q.some((x) => x.luz.length === 2), 'uma entra por cima da outra'); assert.equal(q.at(-1)!.luz.length, 1, 'a antiga sai da página'); assert.equal(q[k - 1].nome, 'Produto 2'); assert.equal(q.at(-1)!.nome, 'Produto 3'); assert.deepEqual(erros, []); await ctx.close();
});
test('comida recortada: a nova entra enquanto a antiga sai, sem ficar uma em cima da outra, e o preço acompanha', async () => {
  const { dono } = await loja([true, true, true], '?recorte=1'); const { p, ctx, erros } = await totem(dono, a.base); await p.locator('.disco.com-recorte > img.solta').waitFor();
  const q = await filmar(p, 1); assert.ok(q.every((x) => x.luz.length >= 1), 'nunca fica sem comida'); assert.ok(q.some((x) => x.luz.length === 2)); assert.equal(q.at(-1)!.luz.length, 1, 'a antiga sai da página'); assert.equal(q.at(-1)!.luz[0], 1); assert.equal(q.at(-1)!.nome, 'Produto 2');
  const [img, botao] = await Promise.all(['.disco > img', '.toque'].map((s) => p.locator(s).boundingBox())); assert.ok(img!.y + img!.height <= botao!.y + 1 || img!.x >= botao!.x + botao!.width, 'a comida não cobre o botão'); assert.deepEqual(erros, []); await ctx.close();
});
test('redesenhar no meio não recomeça a contagem', async () => {
  const { dono, ids } = await loja([true, true, true]); const { p, ctx, erros } = await totem(dono, a.base); await p.locator('.disco > img').waitFor(); await p.waitForTimeout(3000);
  await p.evaluate(`window.antigo = document.querySelector('#heroi')`); await dono.ok('PATCH', `/api/painel/produtos/${ids[2]}`, { preco: 7777 }); for (let i = 0; i < 100 && await p.evaluate(`window.antigo.isConnected`); i++) await p.waitForTimeout(50);
  assert.equal(await p.evaluate(`window.antigo.isConnected`), false, 'o preço novo redesenha'); const x = (await p.evaluate(`document.querySelector('.pontos .este b').getAnimations()[0].currentTime`)) as number; assert.ok(x > 2500, `seguiu de onde estava: ${x}`); assert.deepEqual(erros, []); await ctx.close();
});
test('produto sem foto e foto que não abre viram desenho, e a vez segue', async () => {
  const { dono, ids } = await loja([true, false, true]); await dono.ok('PUT', `/api/painel/produtos/${ids[2]}/imagem`, new Uint8Array(Buffer.from('\x89PNG\r\n\x1a\n0000', 'latin1')));
  const { p, ctx, erros } = await totem(dono, a.base); await p.locator('.disco > img').waitFor(); const vistos: string[] = [];
  for (const n of [1, 2, 0]) { await filmar(p, n); vistos.push(await p.evaluate(`[document.querySelector('.etiqueta em').textContent, document.querySelector('.disco').className.includes('com-foto'), [...document.querySelectorAll('.disco > *')].map((x) => x.tagName.toLowerCase()).join('+')].join(' ')`) as string); }
  assert.deepEqual(vistos.map((x) => x.split(' ').slice(0, 3).join(' ')), ['Produto 2 false', 'Produto 3 false', 'Produto 1 true']); assert.ok(vistos[2].endsWith(' img')); assert.deepEqual(erros, []); await ctx.close();
});
test('foto que fica carregando para sempre não para a vitrine', async () => {
  const { dono } = await loja([true, true, true]); const { p, ctx } = await totem(dono, a.base, { serviceWorkers: 'block' }); await p.locator('.disco > img').waitFor(); const primeira = await p.getAttribute('.disco > img', 'src');
  await ctx.route('**/imagens/**', (r) => (r.request().url().endsWith(primeira!) ? r.continue() : undefined)); await p.reload(); await p.locator('.disco > img').waitFor(); await filmar(p, 1);
  assert.equal(await p.textContent('.etiqueta em'), 'Produto 2'); assert.equal(await p.locator('.disco > img').count(), 0, 'vai o desenho no lugar'); await ctx.close();
});
test('com “menos movimento” ela fica parada, com a cápsula cheia', async () => {
  const { dono } = await loja([true, true]); const { p, ctx } = await totem(dono, a.base, { reducedMotion: 'reduce' }); await p.locator('.disco > img').waitFor(); await p.waitForTimeout(7500);
  assert.equal(await p.textContent('.etiqueta em'), 'Produto 1'); assert.equal(await p.evaluate(`getComputedStyle(document.querySelector('.pontos .este b')).transform`), 'none'); await ctx.close();
});
});
