// As peças de vidro são enfeite: por baixo tem de continuar um formulário comum, que se usa pelo teclado.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { after, before, describe, it as test } from 'node:test';
import type { Page } from 'playwright-core';
import { a, abrir, desligar, ligar, totem } from './navegador.ts';

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
before(ligar); after(desligar);
/** Uma página com a CSP e as folhas de estilo do painel, e só o formulário do teste. */
async function pagina(p: Page) {
  await p.goto(`${a.base}/painel/`); await p.locator('.entrada form').waitFor(); await p.evaluate(`import('/comum/vidro.js').then(({ vestirListas }) => { document.body.innerHTML = '<main><h1>Teste</h1><form><label>Cidade<select name="cidade"><option value="">Escolha</option><optgroup label="Brasil"><option value="sp">São Paulo</option><option value="rj">Rio</option><option value="bsb" disabled>Brasília</option></optgroup><optgroup label="Japão"><option value="tq">Tóquio</option><option value="qt">Quioto</option></optgroup></select></label><label>Tipo<select name="tipo" data-busca><option value="a">Comida</option><option value="b">Varejo</option></select></label><button>Enviar</button></form></main>'; window.mudou = []; document.querySelector('form').addEventListener('change', (e) => window.mudou.push(e.target.name + '=' + e.target.value)); })`);
  await p.locator('.vl-botao').nth(1).waitFor();
}
const valor = (p: Page) => p.evaluate(`Object.fromEntries(new FormData(document.querySelector('form')))`) as Promise<Record<string, string>>;
const parada = (p: Page) => p.evaluate(`Promise.allSettled(document.getAnimations().filter((x) => x.effect.getTiming().iterations !== Infinity).map((x) => x.finished))`);

describe('peças de vidro', { concurrency: 2 }, () => {
test('a lista se usa pelo teclado, pula o que não pode e grava no formulário', async () => {
  const { p, ctx, erros } = await abrir(); await pagina(p); const b = p.getByRole('combobox', { name: 'Cidade' });
  await b.focus(); await p.keyboard.press('Enter'); await p.getByRole('listbox').waitFor(); assert.equal(await b.getAttribute('aria-expanded'), 'true'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
  assert.equal(await p.evaluate(`document.getElementById(document.activeElement.getAttribute('aria-activedescendant')).textContent`), 'Tóquio', 'Brasília está desligada'); await p.keyboard.press('Enter'); await p.locator('.vl-camada').first().waitFor({ state: 'detached' });
  assert.equal((await valor(p)).cidade, 'tq'); assert.deepEqual(await p.evaluate('window.mudou'), ['cidade=tq']); assert.equal(await b.textContent(), 'Tóquio'); assert.equal(await p.evaluate('document.activeElement.className'), 'vl-botao');
  await p.keyboard.type('ri'); assert.equal((await valor(p)).cidade, 'rj', 'digitar com ela fechada escolhe'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('Escape'); await p.locator('.vl-camada').waitFor({ state: 'detached' }); assert.equal((await valor(p)).cidade, 'rj', 'Esc não muda nada'); assert.deepEqual(erros, []); await ctx.close();
});
test('a busca acha sem acento e pelo grupo; tocar fora fecha; reabrir no meio do caminho funciona', async () => {
  const { p, ctx, erros } = await abrir(); await pagina(p); await p.evaluate(`document.querySelector('[name=cidade]').dataset.busca = ''`);
  await p.click('.vl-botao >> nth=0'); await p.locator('.vl-busca').fill('japao'); assert.deepEqual(await p.locator('[role=option]').allTextContents(), ['Tóquio', 'Quioto']); await p.locator('.vl-busca').fill('toq'); assert.equal(await p.locator('mark').textContent(), 'Tóq'); await p.locator('.vl-busca').fill('zzz'); await p.locator('text=Nada encontrado').waitFor();
  await p.mouse.click(5, 1100); await p.locator('.vl-camada').waitFor({ state: 'detached' });
  const b = p.locator('.vl-botao').nth(0); await b.click(); await p.waitForTimeout(150); await b.click(); await p.waitForTimeout(80); await b.click(); await parada(p); await p.waitForTimeout(100); assert.equal(await p.locator('.vl-camada').count(), 1); assert.equal(await b.getAttribute('aria-expanded'), 'true'); await p.click('[role=option]:has-text("São Paulo")'); assert.equal((await valor(p)).cidade, 'sp'); assert.deepEqual(erros, []); await ctx.close();
});
test('a lista cabe na tela, abre para cima no fim da página e passa nas regras do axe', async () => {
  const { p, ctx } = await abrir({ viewport: { width: 390, height: 640 } }); await pagina(p); await p.addStyleTag({ content: '' }).catch(() => undefined); await p.evaluate(`document.querySelector('form').style.paddingTop = '430px'`);
  for (const i of [0, 1]) { await p.locator('.vl-botao').nth(i).click(); await parada(p); const l = (await p.locator('.vl-lista').boundingBox())!; assert.ok(l.y >= 0 && l.y + l.height <= 640 && l.x >= 0 && l.x + l.width <= 390, JSON.stringify(l));
    await p.evaluate(AXE); assert.deepEqual(await p.evaluate(`axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'], rules: { 'meta-viewport': { enabled: false } } }).then((r) => r.violations.map((v) => v.id + ': ' + v.nodes.map((n) => n.target.join(' ')).join(' | ')))`), []); await p.keyboard.press('Escape'); await p.locator('.vl-camada').waitFor({ state: 'detached' }); }
  await ctx.close();
});
test('com menos movimento, nada se mexe', async () => {
  const { p, ctx } = await abrir({ reducedMotion: 'reduce' }); await pagina(p); await p.click('.vl-botao >> nth=0'); assert.equal(await p.locator('.vl-lista').evaluate((e) => getComputedStyle(e).opacity), '1'); assert.equal(await p.evaluate(`document.querySelector('.vl-camada').getAnimations({ subtree: true }).length`), 0); await p.click('[role=option]:has-text("Rio")'); assert.equal(await p.locator('.vl-camada').count(), 0); await ctx.close();
});
test('no totem, a marca escorrega e some; a chave e a folha terminam no lugar', async () => {
  const d = await a.loja('Praça'); await d.ok('POST', '/api/painel/produtos', { nome: 'Café', preco: 900 }); const t = await totem(d); const { p } = t;
  await p.click('.extras [data-v=en]'); await p.locator('.toque:has-text("Touch to start")').waitFor(); await parada(p); await p.locator('.vidro-bolha').waitFor({ state: 'detached' }); assert.equal(await p.locator('.vidro-abas').count(), 0);
  await p.click('[data-acao=acesso]'); await parada(p); const r = (await p.locator('#folha').boundingBox())!; assert.ok(Math.abs(r.y + r.height - 1180) < 2 && Math.abs(r.width - 820) < 2, JSON.stringify(r)); await p.click('dialog [data-acao=contraste]'); await p.locator('body.contraste').waitFor(); await parada(p); assert.deepEqual(t.erros, []); await t.ctx.close();
});
});
