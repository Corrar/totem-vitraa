// O movimento é enfeite: a tela nova vale no primeiro instante, o que sai não se toca, e nada fica para trás.
import assert from 'node:assert/strict';
import { after, before, describe, it as test } from 'node:test';
import type { Page } from 'playwright-core';
import { a, bipar, desligar, ligar, totem } from './navegador.ts';

before(ligar); after(desligar);
/** Uma loja só para os testes que não mexem nela: o cadastro tem limite de tentativas. */
let aLoja: ReturnType<typeof novaLoja> | undefined; const loja = () => (aLoja ??= novaLoja());
async function novaLoja() { const dono = await a.loja(); const { id } = await dono.ok('POST', '/api/painel/categorias', { nome: 'Lanches' }); for (const [i, nome] of ['Xis', 'Suco', 'Torta'].entries()) await dono.ok('POST', '/api/painel/produtos', { nome, preco: 1000 + i, categoria: id }); return dono; }
/** Toca pelo código e olha a tela no mesmo instante, com o movimento ainda no começo. */
const tocarEVer = (p: Page, tocar: string, novo: string) => p.evaluate(`(async () => { document.querySelector('${tocar}').click(); await new Promise(requestAnimationFrame); const f = document.querySelector('.fantasma'), b = document.querySelector('#palco ${novo}');
  const r = b?.getBoundingClientRect(); return { novo: !!b, fantasma: !!f, inerte: f?.inert ?? null, calado: f?.getAttribute('aria-hidden') ?? null, acoes: f ? f.querySelectorAll('[data-acao], [id]').length : 0, tapa: r ? !!document.elementFromPoint(Math.min(innerWidth - 2, r.x + r.width / 2), r.y + r.height / 2)?.closest('.fantasma') : null }; })()`) as Promise<Record<string, unknown>>;
const SOBRAS = '.fantasma, .saindo, .voando, .mais-n, .sacola-viva, body.passando';
const limpo = async (p: Page) => { for (let i = 0; i < 60 && await p.locator(SOBRAS).count(); i++) await p.waitForTimeout(50); assert.equal(await p.locator(SOBRAS).count(), 0, 'nada fica para trás'); };

describe('movimento', { concurrency: 3 }, () => {
test('a tela nova já vale no primeiro quadro, e a que sai não se toca nem se lê', async () => {
  const { p, ctx, erros } = await totem(await loja()); const certo = { novo: true, fantasma: true, inerte: true, calado: 'true', acoes: 0, tapa: false };
  assert.deepEqual(await tocarEVer(p, '.tocar', '[data-v=levar]'), certo); await limpo(p); assert.deepEqual(await tocarEVer(p, '[data-v=levar]', '.cartao'), certo); await limpo(p);
  // Quem toca depressa: várias trocas por cima umas das outras.
  await p.evaluate(`(async () => { for (let i = 0; i < 6; i++) { document.querySelector('#palco [data-acao=buscar]').click(); await new Promise((ok) => setTimeout(ok, 60)); document.querySelector('#palco [data-acao=cardapio]').click(); await new Promise((ok) => setTimeout(ok, 60)); } })()`);
  assert.ok(await p.locator('body > .fantasma').count() <= 1); await limpo(p); assert.equal(await p.locator('#palco > section').count(), 1); assert.equal(await p.locator('#palco > section').evaluate((e) => getComputedStyle(e).transform), 'none'); assert.deepEqual(erros, []); await ctx.close();
});
test('a folha fechada solta a tela na hora, e reabrir no meio funciona', async () => {
  const { p, ctx, erros } = await totem(await loja(), a.base, { viewport: { width: 540, height: 960 } }); await p.click('.tocar'); await p.click('[data-v=levar]'); await p.click('.cartao:has-text("Xis")'); await p.click('.ver'); await p.waitForTimeout(700);
  const r = await p.evaluate(`(async () => { const f = document.querySelector('#folha'); document.querySelector('#folha [data-acao=fechar-folha]').click(); const aberta = f.open; await new Promise((ok) => setTimeout(ok, 90)); const b = document.querySelector('.ver').getBoundingClientRect(); return { aberta, aindaSai: getComputedStyle(f).display !== 'none', embaixo: !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2).closest('.ver') }; })()`);
  assert.deepEqual(r, { aberta: false, aindaSai: true, embaixo: true }); await p.evaluate(`document.querySelector('.ver').click()`); await p.waitForTimeout(800); const f = p.locator('#folha'); assert.equal(await f.evaluate((e) => (e as HTMLDialogElement).open && getComputedStyle(e).transform), 'none');
  await p.keyboard.press('Escape'); await f.waitFor({ state: 'hidden' }); assert.deepEqual(erros, []); await ctx.close();
});
test('tirar um item apaga a linha dele, e a de baixo desliza até o lugar', async () => {
  const { p, ctx, erros } = await totem(await loja(), a.base, { viewport: { width: 1366, height: 768 } }); await p.click('.tocar'); await p.click('[data-v=levar]'); await p.click('.cartao:has-text("Xis")'); await p.click('.cartao:has-text("Suco")'); await p.waitForTimeout(700);
  const r = await p.evaluate(`(() => { const y = document.querySelectorAll('.lado li')[1].getBoundingClientRect().y; document.querySelector('.lado [data-acao=menos]').click(); const li = [...document.querySelectorAll('.lado li:not(.saindo)')]; return { linhas: li.length, saindo: document.querySelectorAll('.lado .saindo').length, pulo: Math.abs(li[0].getBoundingClientRect().y - y) }; })()`) as { linhas: number; saindo: number; pulo: number };
  assert.equal(r.linhas, 1); assert.equal(r.saindo, 1); assert.ok(r.pulo < 3, `começa de onde estava: ${r.pulo}`); await limpo(p); assert.equal(await p.locator('.lado li').count(), 1); assert.deepEqual(erros, []); await ctx.close();
});
test('com “menos movimento”, tudo troca na hora', async () => {
  const { p, ctx } = await totem(await loja(), a.base, { reducedMotion: 'reduce', viewport: { width: 540, height: 960 } }); assert.equal((await tocarEVer(p, '.tocar', '[data-v=levar]')).fantasma, false); await p.click('[data-v=levar]'); await p.click('.cartao:has-text("Xis")'); assert.equal(await p.locator('.voando, .mais-n').count(), 0); await p.click('.ver');
  assert.equal(await p.evaluate(`(async () => { document.querySelector('#folha [data-acao=fechar-folha]').click(); await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); return getComputedStyle(document.querySelector('#folha')).display; })()`), 'none'); await ctx.close();
});
test('toque duplo no cartão abre a folha e ela fica; fechada no meio da subida, ela volta dali', async () => {
  const dono = await loja(); await dono.ok('POST', '/api/painel/produtos', { nome: 'Combo', preco: 3000, adicionais: [1, 2, 3].map((n) => ({ nome: `Grupo ${n}`, min: 0, max: 1, opcoes: ['A', 'B', 'C'].map((nome) => ({ nome: nome + n, preco: 100 })) })) });
  const { p, ctx, erros } = await totem(dono, a.base, { viewport: { width: 1080, height: 1920 } }); await p.click('.tocar'); await p.click('[data-v=levar]'); await p.waitForTimeout(700);
  await p.evaluate(`(async () => { document.querySelector('.cartao:is([data-v])') && [...document.querySelectorAll('.cartao')].find((x) => x.textContent.includes('Combo')).click(); await new Promise((ok) => setTimeout(ok, 90)); document.querySelector('#folha').click(); })()`);
  await p.waitForTimeout(700); assert.ok(await p.locator('#folha').isVisible(), 'o segundo toque não fecha'); await p.click('#folha [data-acao=fechar-folha]'); await p.locator('#folha').waitFor({ state: 'hidden' });
  const topos = await p.evaluate(`(async () => { const f = document.querySelector('#folha'), y = []; [...document.querySelectorAll('.cartao')].find((x) => x.textContent.includes('Combo')).click(); await new Promise((ok) => setTimeout(ok, 120)); y.push(f.getBoundingClientRect().y); f.querySelector('[data-acao=fechar-folha]').click(); for (const t = performance.now(); performance.now() - t < 1500 && getComputedStyle(f).display !== 'none';) { y.push(f.getBoundingClientRect().y); await new Promise(requestAnimationFrame); } return y.filter((v) => v); })()`) as number[];
  assert.ok(topos.length > 2 && topos.every((y, i) => !i || y >= topos[i - 1] - 2), `só desce: ${topos.map(Math.round)}`); assert.equal(await p.locator('#folha').isVisible(), false); assert.deepEqual(erros, []); await ctx.close();
});
test('tirar pelo teclado não perde o foco, e a linha que sai não volta com outro toque', async () => {
  const { p, ctx, erros } = await totem(await loja(), a.base, { viewport: { width: 1366, height: 768 } }); await p.click('.tocar'); await p.click('[data-v=levar]'); for (const x of ['Xis', 'Suco', 'Torta']) await p.click(`.cartao:has-text("${x}")`); await p.waitForTimeout(700);
  await p.locator('.lado [data-acao=menos]').first().focus(); await p.keyboard.press('Enter'); assert.notEqual(await p.evaluate(() => document.activeElement?.tagName), 'BODY'); await limpo(p);
  assert.equal(await p.evaluate(`(() => { document.querySelector('.lado [data-acao=menos]').click(); document.querySelector('.lado [data-acao=mais-um]').click(); return document.querySelectorAll('.lado .saindo').length; })()`), 0); await limpo(p); assert.equal(await p.locator('.lado li').count(), 1); assert.deepEqual(erros, []); await ctx.close();
});
test('voltar ao início mostra a entrada inteira, sem redesenhar no meio', async () => {
  const { p, ctx, erros } = await totem(await loja()); await p.click('.tocar'); await p.click('[data-v=levar]'); await p.waitForTimeout(700);
  const vezes = await p.evaluate(`(async () => { let n = 0; const o = new MutationObserver((m) => { for (const x of m) for (const y of x.addedNodes) if (y.matches?.('.inicio')) n++; }); o.observe(document.querySelector('#palco'), { childList: true }); document.querySelector('[data-acao=cancelar]').click(); await new Promise((ok) => setTimeout(ok, 1200)); return n; })()`);
  assert.equal(vezes, 1); assert.deepEqual(erros, []); await ctx.close();
});
test('aparelho que engasga duas vezes passa para o movimento leve, sem a cópia da tela antiga', async () => {
  const { p, ctx, erros } = await totem(await loja()); await p.evaluate(`window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 90)`);
  await p.click('.tocar'); await p.waitForTimeout(900); await p.click('[data-v=levar]'); await p.waitForTimeout(900); const r = await tocarEVer(p, '#palco [data-acao=buscar]', '.digita'); assert.equal(r.fantasma, false); assert.equal(r.novo, true); await limpo(p); await p.click('#palco [data-acao=cardapio]'); await p.locator('.cartao').first().waitFor(); assert.deepEqual(erros, []); await ctx.close();
});
test('a foto voa até a sacola, sem atrasar nem tapar o toque; e some se a tela muda', async () => {
  const { p, ctx, erros } = await totem(await loja(), a.base, { viewport: { width: 540, height: 960 } }); await p.click('.tocar'); await p.click('[data-v=levar]'); await p.waitForTimeout(700);
  const r = await p.evaluate(`(async () => { const c = [...document.querySelectorAll('.cartao')].find((x) => x.textContent.includes('Xis')); c.click(); await new Promise(requestAnimationFrame); const f = document.querySelector('.voando'), b = f?.getBoundingClientRect(); return { conta: document.querySelector('.ver .quantos .so-leitor').textContent.trim(), voa: !!f, inerte: f?.inert, calado: f?.getAttribute('aria-hidden'), acoes: f?.querySelectorAll('[data-acao], [id]').length, tapa: !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('.voando') }; })()`);
  assert.deepEqual(r, { conta: '1 item', voa: true, inerte: true, calado: 'true', acoes: 0, tapa: false }); await p.locator('.mais-n:has-text("+1")').waitFor(); await limpo(p);
  // Dedo nervoso: tudo entra na conta, e o ar não enche.
  const n = await p.evaluate(`(async () => { let m = 0; for (let i = 0; i < 9; i++) { [...document.querySelectorAll('.cartao')].find((x) => x.textContent.includes('Suco')).click(); m = Math.max(m, document.querySelectorAll('.voando').length); await new Promise((ok) => setTimeout(ok, 40)); } return m; })()`) as number;
  assert.ok(n > 1 && n <= 5, `voando juntas: ${n}`); assert.match((await p.locator('.ver .quantos').textContent())!, /10 itens/); await limpo(p);
  assert.equal(await p.evaluate(`(() => { document.querySelector('.cartao').click(); document.querySelector('.ver').click(); return document.querySelectorAll('.voando, .mais-n').length; })()`), 0, 'abrir a sacola tira do ar'); await limpo(p); assert.deepEqual(erros, []); await ctx.close();
});
test('o leitor de código não fecha a folha de quem está conferindo, e o +1 aparece em cima da sacola', async () => {
  const dono = await a.loja(); const { id } = await dono.ok('POST', '/api/painel/categorias', { nome: 'Lanches' }); for (const [i, nome] of ['Xis', 'Suco'].entries()) await dono.ok('POST', '/api/painel/produtos', { nome, preco: 1000 + i, categoria: id, codigo: `789000${i}` });
  const { p, ctx, erros } = await totem(dono, a.base, { viewport: { width: 540, height: 960 } }); await p.click('.tocar'); await p.click('[data-v=levar]'); await p.click('.cartao:has-text("Xis")'); await p.click('.ver'); await p.waitForTimeout(600); await bipar(p, '7890001');
  await p.locator('#folha li:has-text("Suco")').waitFor(); assert.equal(await p.locator('#folha').evaluate((e) => (e as HTMLDialogElement).open), true); assert.equal(await p.locator('.voando, .mais-n').count(), 0); await p.click('#folha [data-acao=fechar-folha]'); await p.waitForTimeout(500);
  await p.locator('#palco [data-acao=buscar]:visible').first().click(); await p.waitForTimeout(700); await bipar(p, '7890000'); const m = p.locator('.mais-n'); await m.waitFor(); const x = await m.evaluate((e) => parseFloat((e as HTMLElement).style.left)); await p.waitForTimeout(700); const s = (await p.locator('#rodape .quantos .icone').boundingBox())!; assert.ok(Math.abs(x - s.x - s.width) < 3, `+1 em ${x}, sacola em ${s.x}`);
  await limpo(p); assert.deepEqual(erros, []); await ctx.close();
});
test('foto meio escondida pela rolagem se solta só com a parte que se vê: o topo da tela não é coberto', async () => {
  const dono = await loja(); const { p, ctx, erros } = await totem(dono, a.base, { viewport: { width: 540, height: 960 } }); await p.click('.tocar'); await p.click('[data-v=levar]'); await p.waitForTimeout(700); await p.locator('.categorias .secao').last().click(); await p.locator('.vitrine > h1').waitFor(); await p.waitForTimeout(700);
  for (const parte of [.3, .8]) {
    const r = await p.evaluate(`(async () => { const v = document.querySelector('#vitrine'), c = v.querySelector('.cartao:not(:disabled)'), f = c.querySelector('.cartao-foto > *'), h = v.querySelector('h1'); v.style.paddingBottom = '1200px'; v.scrollTop += f.getBoundingClientRect().top + f.getBoundingClientRect().height * ${parte} - h.getBoundingClientRect().bottom; await new Promise(requestAnimationFrame); const fim = h.getBoundingClientRect().bottom; c.click(); const x = document.querySelector('.voando'), s = x.firstElementChild.firstElementChild, corte = parseFloat(getComputedStyle(s).clipPath.slice(6)) || 0; return { topo: x.getBoundingClientRect().y + corte, fim }; })()`) as { topo: number; fim: number };
    assert.ok(r.topo >= r.fim - 2, `${parte}: começa em ${r.topo}, a tarja acaba em ${r.fim}`); await limpo(p);
  }
  assert.deepEqual(erros, []); await ctx.close();
});
test('com a sacola do lado, a foto cai na linha do item, mesmo com a lista comprida; na busca, uma sacola aparece para receber', async () => {
  const dono = await loja(); for (let i = 0; i < 14; i++) await dono.ok('POST', '/api/painel/produtos', { nome: `Bolo ${i}`, preco: 500 });
  const { p, ctx, erros } = await totem(dono, a.base, { viewport: { width: 1920, height: 1080 } }); await p.click('.tocar'); await p.click('[data-v=levar]'); await p.waitForTimeout(500); if (await p.locator('.categorias button:has-text("Outros")').count()) await p.click('.categorias button:has-text("Outros")');
  for (let i = 0; i < 14; i++) await p.evaluate(`[...document.querySelectorAll('.cartao')].find((x) => x.textContent.includes('Bolo ${i}')).click()`);
  await limpo(p); const v = await p.evaluate(`(() => { const u = document.querySelector('.lado ul').getBoundingClientRect(), l = [...document.querySelectorAll('.lado li')].pop(), r = l.getBoundingClientRect(); return { n: document.querySelectorAll('.lado li').length, dentro: r.top >= u.top - 1 && r.top < u.bottom - 20, foto: getComputedStyle(l.querySelector('.linha-foto > *')).opacity }; })()`);
  assert.deepEqual(v, { n: 14, dentro: true, foto: '1' });
  await p.locator('[data-acao=buscar]:visible').first().click(); await p.waitForTimeout(600); for (const x of 'XIS') await p.click(`.teclado button:text-is("${x}")`); await p.click('.achados .cartao'); await p.locator('.sacola-viva').waitFor();
  assert.deepEqual(await p.evaluate(`(() => { const s = document.querySelector('.sacola-viva').getBoundingClientRect(); return [...document.querySelectorAll('.teclado button')].filter((b) => { const r = b.getBoundingClientRect(); return r.top < s.bottom && r.bottom > s.top && r.left < s.right && r.right > s.left; }).map((b) => b.textContent); })()`), [], 'não cobre o teclado'); assert.ok(await p.evaluate(`(() => { const s = document.querySelector('.sacola-viva'); return s.offsetTop + s.offsetHeight <= document.querySelector('.barra').getBoundingClientRect().bottom + 1; })()`), 'não cobre produto'); await limpo(p); assert.deepEqual(erros, []); await ctx.close();
});
});
