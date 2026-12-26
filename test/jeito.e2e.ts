// O jeito de usar: o que se vê primeiro, trocar sem recomeçar, e as ajudas que não atrapalham.
import assert from 'node:assert/strict';
import { after, before, describe, it as test } from 'node:test';
import { a, assentar, bipar, desligar, ligar, totem } from './navegador.ts';
import type { Page } from 'playwright-core';

before(ligar); after(desligar);
async function lanchonete() {
  const dono = await a.loja('Lanchonete'); await dono.ok('PATCH', '/api/painel/loja', { nomeCliente: 'nao', perguntarConsumo: false, ociosidadeS: 20 });
  const cat = async (nome: string) => (await dono.ok('POST', '/api/painel/categorias', { nome })).id; const [lanches, bebidas, doces] = [await cat('Lanches'), await cat('Bebidas'), await cat('Doces')];
  const ponto = { nome: 'Ponto', min: 1, max: 1, opcoes: [{ nome: 'Mal passado', preco: 0 }, { nome: 'Ao ponto', preco: 0 }] }, extras = { nome: 'Extras', min: 0, max: 2, opcoes: [{ nome: 'Bacon', preco: 400 }, { nome: 'Ovo', preco: 200 }] };
  for (const [nome, preco, categoriaId, codigo, adicionais] of [['Xis', 2500, lanches, '1001', [ponto, extras]], ['Pastel', 900, lanches, '1002', []], ['Coxinha', 700, lanches, '1003', []], ['Kibe', 750, lanches, '1004', []], ['Suco', 800, bebidas, '2001', []], ['Água', 400, bebidas, '2002', []], ['Pudim', 600, doces, '3001', []], ['Brigadeiro', 300, doces, '3002', []]] as const)
    await dono.ok('POST', '/api/painel/produtos', { nome, preco, categoriaId, codigo, adicionais, destaque: ['Suco', 'Pudim', 'Kibe', 'Xis'].includes(nome) });
  return dono;
}
const linhas = (p: Page) => p.locator('#folha .itens > li').evaluateAll((es) => es.map((e) => [e.querySelector('.linha-nome b')!.textContent!.trim(), e.querySelector('.n')!.textContent!.trim(), e.querySelector('.linha-extras')?.textContent!.replace(/\s+/g, ' ').trim() ?? ''].join('|')));
const precosAVista = (p: Page) => p.evaluate(() => { const v = document.querySelector('#vitrine')!.getBoundingClientRect(), d = document.querySelector<HTMLElement>('.descer:not([hidden])')?.getBoundingClientRect().top ?? innerHeight; return [...document.querySelectorAll('#vitrine .cartao .preco')].map((e) => e.getBoundingClientRect()).filter((r) => r.height && r.top >= v.top && r.bottom <= Math.min(v.bottom, d) + 1).length; });

describe('jeito de usar', { concurrency: 3 }, () => {
test('a entrada mostra produtos com preço, e as ajudas de tela também', async () => {
  const dono = await lanchonete();
  for (const [w, h, ajudas, minimo] of [[1080, 1920, [], 4], [1366, 768, [], 3], [390, 844, [], 2], [1080, 1920, ['alcance'], 3], [1080, 1920, ['letra'], 3], [1080, 1920, ['alcance', 'letra'], 2]] as [number, number, string[], number][]) {
    const t = await totem(dono, a.base, { viewport: { width: w, height: h } }); const { p } = t; if (ajudas.length) { await p.click('[data-acao=acesso]'); for (const x of ajudas) { await p.click(`dialog [data-acao=${x}]`); await p.waitForTimeout(650); } await p.click('dialog [data-acao=fechar-folha]'); }
    await p.click('.tocar'); await p.locator('.cartao').first().waitFor(); await assentar(p); const n = await precosAVista(p); assert.ok(n >= minimo, `${w}x${h} ${ajudas}: ${n} preços à vista, e o mínimo é ${minimo}`);
    assert.equal(await p.locator('#rodape button').count() + await p.locator('#fecho button:visible').count() <= 1, true, 'um caminho só para seguir'); assert.deepEqual(t.erros, []); await t.ctx.close();
  }
});
test('mudar um item de dois iguais separa a linha; mudar todos não', async () => {
  const dono = await lanchonete(), t = await totem(dono, a.base, { viewport: { width: 1080, height: 1920 } }); const { p } = t; await p.click('.tocar'); await p.click('.secao:has-text("Lanches")'); await p.click('.cartao:has-text("Xis")'); await p.click('.opcoes >> text=Ao ponto'); await p.click('[data-acao=qtd][data-v="1"]'); await p.click('[data-acao=colocar]'); await p.click('.ver');
  assert.deepEqual(await linhas(p), ['Xis|2|Ao ponto']); await p.click('dialog [data-acao=trocar]'); assert.equal(await p.locator('.quais [aria-pressed=true]').textContent(), 'Só em 1'); await p.click('.etapas button >> nth=1'); await p.waitForTimeout(650); await p.click('.opcoes >> text=Bacon'); await p.click('[data-acao=colocar]');
  assert.deepEqual(await linhas(p), ['Xis|1|Ao ponto', 'Xis|1|Ao ponto, Bacon']); assert.match((await p.textContent('dialog .soma'))!, /54/);
  // Desfazer a diferença junta as duas de novo: nunca sobra linha repetida.
  await p.click('dialog [data-acao=trocar] >> nth=1'); await p.click('.etapas button >> nth=1'); await p.waitForTimeout(650); await p.click('.opcoes >> text=Bacon'); await p.click('[data-acao=colocar]'); assert.deepEqual(await linhas(p), ['Xis|2|Ao ponto']);
  await p.click('dialog [data-acao=trocar]'); await p.click('[data-acao=quais][data-v=todos]'); await p.click('.opcoes >> text=Mal passado'); assert.equal(await p.locator('.pergunta').evaluate((e) => e.firstChild!.textContent!.trim()), 'Ponto', 'mudando, não passa de etapa sozinha'); await p.click('[data-acao=colocar]'); assert.deepEqual(await linhas(p), ['Xis|2|Mal passado']);
  assert.deepEqual(t.erros, []); await t.ctx.close();
});
test('trocar um item por outro: entra na mesma linha, com a mesma quantidade, e dá para desistir', async () => {
  const dono = await lanchonete(), t = await totem(dono, a.base, { viewport: { width: 1080, height: 1920 } }); const { p } = t; await bipar(p, '2001'); await bipar(p, '2001'); await bipar(p, '1002'); await p.click('.ver'); assert.deepEqual(await linhas(p), ['Suco|2|', 'Pastel|1|']);
  await p.click('dialog [data-acao=trocar-por]'); await p.locator('.trocando:has-text("Suco")').waitFor(); assert.equal((await p.locator('.vitrine h1').textContent())!.trim(), 'Bebidas'); await p.waitForTimeout(650); await p.click('[data-acao=nao-trocar]'); await p.waitForTimeout(650); assert.deepEqual(await linhas(p), ['Suco|2|', 'Pastel|1|']);
  await p.click('dialog [data-acao=trocar-por]'); await p.waitForTimeout(650); await p.click('.cartao:has-text("Água")'); await p.locator('dialog[data-tipo=sacola]').waitFor(); assert.deepEqual(await linhas(p), ['Água|2|', 'Pastel|1|']); await p.waitForTimeout(650);
  await p.click('dialog [data-acao=trocar-por] >> nth=1'); await p.waitForTimeout(650); await p.click('.cartao:has-text("Xis")'); await p.click('.opcoes >> text=Ao ponto'); await p.click('[data-acao=colocar]'); assert.deepEqual(await linhas(p), ['Água|2|', 'Xis|1|Ao ponto']); assert.equal(await p.locator('.trocando').count(), 0); assert.deepEqual(t.erros, []); await t.ctx.close();
});
test('toque fora e ajuda no meio da escolha não jogam fora o que já foi marcado', async () => {
  const dono = await lanchonete(), t = await totem(dono, a.base, { viewport: { width: 1080, height: 1920 } }); const { p } = t; await p.click('.tocar'); await p.click('.secao:has-text("Lanches")'); await p.click('.cartao:has-text("Xis")'); await p.waitForTimeout(700); await p.mouse.click(400, 30); await p.locator('dialog[data-tipo=produto]').waitFor({ state: 'hidden' });
  await p.waitForTimeout(700); await p.click('.cartao:has-text("Xis")'); await p.click('.opcoes >> text=Ao ponto'); await p.click('.opcoes >> text=Ovo'); await p.waitForTimeout(500); await p.mouse.click(400, 30); await p.waitForTimeout(500); assert.ok(await p.locator('dialog[data-tipo=produto]').isVisible(), 'com escolha feita, fica');
  const b = (await p.locator('#topo .acesso').boundingBox())!; await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.locator('dialog[data-tipo=acesso]').waitFor(); await p.waitForTimeout(650); await p.click('dialog [data-acao=letra]'); await p.waitForTimeout(650); await p.click('dialog [data-acao=fechar-folha]');
  assert.equal(await p.locator('dialog[data-tipo=produto] .opcoes [aria-pressed=true]').textContent().then((x) => /Ovo/.test(x!)), true); assert.match((await p.locator('[data-acao=colocar]').textContent())!, /27/); assert.deepEqual(t.erros, []); await t.ctx.close();
});
test('voltar da observação guarda o que foi digitado', async () => {
  const dono = await lanchonete(), t = await totem(dono); const { p } = t; await bipar(p, '1002'); await p.click('.ver'); await p.click('dialog [data-acao=obs]'); for (const c of 'OI') await p.click(`.tecla[data-v=${c}]`); await p.waitForTimeout(650); await p.click('[data-acao=obs-volta]'); await p.locator('dialog .obs').waitFor(); assert.match((await p.textContent('dialog .obs'))!, /oi/i); await t.ctx.close();
});
test('as chaves de ajuda não saem do lugar quando uma liga', async () => {
  const dono = await lanchonete(), t = await totem(dono, a.base, { viewport: { width: 1080, height: 1920 } }); const { p } = t; await p.click('[data-acao=acesso]'); await assentar(p); const lugares = () => p.locator('.chave').evaluateAll((es) => es.map((e) => { const r = e.getBoundingClientRect(); return [r.top, r.bottom]; }));
  const antes = await lugares(); await p.click('dialog [data-acao=letra]'); await p.waitForTimeout(500); const depois = await lugares(); antes.forEach((x, i) => assert.ok(Math.abs(x[0] - depois[i][0]) <= 4 && Math.abs(x[1] - depois[i][1]) <= 4, `chave ${i}: ${x} → ${depois[i]}`)); assert.equal(await p.locator('.atalho[data-acao=letra]').getAttribute('aria-pressed'), 'true'); await t.ctx.close();
});
test('com uma ajuda ligada há o dobro do tempo, e o aviso se responde com um toque em qualquer lugar', async () => {
  const dono = await lanchonete(), t = await totem(dono); const { p } = t; await p.clock.install(); await p.reload(); await p.locator('.tocar').waitFor(); await p.click('.atalho[data-acao=letra]'); await bipar(p, '1002'); await p.locator('.ver').waitFor();
  await p.clock.runFor(30_000); assert.equal(await p.locator('#ocioso').isVisible(), false); await p.clock.runFor(12_000); await p.locator('#ocioso').waitFor(); await p.clock.runFor(30_000); assert.ok(await p.locator('#ocioso').isVisible()); await p.click('#ocioso h2'); await p.clock.runFor(1000); await p.locator('#ocioso').waitFor({ state: 'hidden' }); assert.ok(await p.locator('.ver').isVisible()); await t.ctx.close();
});
});
