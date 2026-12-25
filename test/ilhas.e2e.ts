// O vidro líquido ligado à força, numa placa de vídeo simulada: bem mais lento que um aparelho de verdade.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { after, before, describe, it as test } from 'node:test';
import { type Browser, chromium } from 'playwright-core';
import { type Ambiente, subir } from './ajuda.ts';

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
let nav: Browser, a: Ambiente;
before(async () => { nav = await chromium.launch({ executablePath: process.env.CHROMIUM ?? (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); a = await subir(); });
after(async () => { await nav.close(); await a.fim(); });
async function totem(vidro: string, opcoes = {}) {
  const dono = await a.loja(); await dono.ok('POST', '/api/painel/produtos', { nome: 'Suco', preco: 850 });
  const ctx = await nav.newContext({ viewport: { width: 540, height: 960 }, hasTouch: true, ...opcoes }), p = await ctx.newPage(); p.setDefaultTimeout(60_000);
  const erros: string[] = []; p.on('pageerror', (e) => erros.push(e.message)); p.on('console', (m) => { if (/Content Security|Uncaught|Sem vidro/.test(m.text())) erros.push(m.text()); });
  await p.goto(`${a.base}/totem/${vidro}`); const codigo = (await p.locator('.codigo').textContent())!.replace(/\D/g, ''); await dono.ok('POST', '/api/painel/aparelhos', { codigo, nome: 'Entrada' }); await p.locator('.tocar').waitFor();
  return { ctx, p, erros, dono };
}
describe('vidro líquido', { concurrency: 1 }, () => {
test('do idioma à senha: as peças acendem, o pedido chega certo e nada fura a política de segurança', async () => {
  const { ctx, p, erros, dono } = await totem('?vidro=1'); await p.locator('html.com-vidro').waitFor(); await p.locator('.etiqueta.acesa').waitFor();
  await p.getByRole('radio', { name: 'English' }).click(); await p.locator('text=Touch to start').waitFor(); assert.equal(await p.getByRole('radio', { name: 'English' }).getAttribute('aria-checked'), 'true');
  await p.getByRole('radio', { name: 'English' }).focus(); await p.keyboard.press('ArrowRight'); await p.locator('text=Toca para empezar').or(p.getByRole('radio', { name: 'Español', checked: true })).first().waitFor(); assert.equal(await p.evaluate('document.activeElement.textContent'), 'Español', 'o foco do teclado continua no idioma'); await p.getByRole('radio', { name: 'Português' }).click();
  await p.click('.extras .acesso'); const letra = p.locator('#folha [data-acao=letra]'); await letra.locator('i.acesa canvas').first().waitFor(); await letra.click(); assert.equal(await letra.getAttribute('aria-pressed'), 'true');
  await p.evaluate(AXE); const v = await p.evaluate(`axe.run('#folha', { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }).then((r) => r.violations.map((x) => x.id + ' ' + x.nodes.map((n) => n.target).join()))`); assert.deepEqual(v, []);
  await p.click('[data-acao=contraste]'); assert.equal(await p.locator('.ilha').count(), 0, 'Contraste apaga o vidro'); await p.locator('#folha .linguas [data-acao=idioma]').first().waitFor(); await p.click('[data-acao=contraste]'); await p.locator('#folha .linguas.acesa').waitFor(); await letra.click(); await p.click('[data-acao=fechar-folha]');
  await p.click('.tocar'); await p.locator('[data-v=levar]').click(); const suco = p.locator('.cartao:has-text("Suco")').first(); await suco.click(); await p.locator('.ver .vivo.acesa').waitFor(); await suco.click();
  await p.locator('.ver .preco[aria-label="R$\u00a017,00"]').waitFor(); await p.click('.ver'); await p.locator('#folha .vivo.acesa').waitFor(); await p.click('#folha [data-acao=fechar-pedido]');
  await p.locator('[data-acao=nome-ok]').waitFor(); await p.waitForTimeout(700); /* ritmo de gente: o botão novo nasce no lugar do que foi tocado, e antes disso conta como toque duplo */
  await p.click('text=Pular'); // só há o caixa: vai direto
  await p.locator('.fim .senha').waitFor(); const ps = (await dono.ok('GET', '/api/painel/pedidos')).pedidos; assert.equal(ps.length, 1); assert.equal(ps[0].total, 1700); assert.deepEqual(erros, []); await ctx.close();
});
test('sozinho, o totem não acende numa placa simulada nem para quem pede menos movimento', async () => {
  for (const [vidro, opcoes] of [['', {}], ['?vidro=1', { reducedMotion: 'reduce' }], ['?vidro=0', {}]] as const) { const { ctx, p, erros } = await totem(vidro, opcoes); await p.waitForTimeout(1500); assert.equal(await p.locator('.ilha').count(), 0); await p.locator('.linguas [data-acao=idioma]').first().waitFor(); assert.deepEqual(erros, []); await ctx.close(); }
});
test('aparelho que diz ter placa boa mas trava ao acender: desiste sozinho e não tenta de novo na próxima vez', async () => {
  const { ctx, p } = await totem('?vidro=0'); await p.addInitScript(`{ const g = WebGL2RenderingContext.prototype.getParameter; WebGL2RenderingContext.prototype.getParameter = function (x) { return x === 37446 ? 'Placa boa' : g.call(this, x); }; Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 }); Object.defineProperty(navigator, 'deviceMemory', { value: 8 }); }`);
  await p.goto(`${a.base}/totem/?vidro=auto`); for (let i = 0; i < 240 && !(await p.evaluate(`Number(localStorage.getItem('vidro-descansa')) > Date.now()`)); i++) await p.waitForTimeout(250); assert.ok(await p.evaluate(`Number(localStorage.getItem('vidro-descansa')) > Date.now()`)); assert.equal(await p.locator('.ilha').count(), 0); await p.locator('.linguas [data-acao=idioma]').first().waitFor();
  await p.goto(`${a.base}/totem/`); await p.locator('.tocar').waitFor(); await p.waitForTimeout(3000); assert.equal(await p.locator('html.com-vidro').count(), 0); await ctx.close();
});
test('dois produtos seguidos com o mesmo nome e preço: a placa não fica vazia', async () => {
  const { ctx, p, dono } = await totem('?vidro=1'); await dono.ok('POST', '/api/painel/produtos', { nome: 'Suco', preco: 850 }); await p.locator('.pontos i').nth(1).waitFor(); await p.locator('.etiqueta.acesa').waitFor();
  const vez = () => p.evaluate(`[...document.querySelectorAll('.pontos i')].findIndex((x) => x.classList.contains('este'))`); const antes = await vez(); for (let i = 0; i < 120 && await vez() === antes; i++) await p.waitForTimeout(250); assert.notEqual(await vez(), antes); await p.waitForTimeout(2500);
  assert.equal(await p.locator('.etiqueta.acesa .dizeres').evaluate((e) => getComputedStyle(e).opacity), '1'); await ctx.close();
});
test('se uma peça falha no meio, voltam os botões comuns e o pedido segue', async () => {
  const { ctx, p } = await totem('?vidro=1'); await p.locator('.linguas.acesa').waitFor(); await p.evaluate(`Intl.NumberFormat = function () { throw new Error('quebrou'); }`);
  await p.click('.tocar'); await p.locator('[data-v=levar]').click(); await p.locator('.cartao:has-text("Suco")').first().click(); await p.locator('.ver .preco b').waitFor(); assert.equal(await p.locator('.ilha').count(), 0); assert.match((await p.textContent('.ver'))!, /8,50/); await ctx.close();
});
});
