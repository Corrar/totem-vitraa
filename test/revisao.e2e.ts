// Problemas de tela achados na revisão: cada teste reproduz um deles.
import assert from 'node:assert/strict';
import { after, before, describe, it as test } from 'node:test';
import { ate, type Cliente } from './ajuda.ts';
import { a, abrir, desligar, ligar, totem } from './navegador.ts';

before(ligar); after(desligar);
const pedidos = async (d: Cliente) => (await d.ok('GET', '/api/painel/pedidos')).pedidos as any[];
async function loja(config: object = {}, nome = 'Bar') {
  const d = await a.loja(nome); await d.ok('PATCH', '/api/painel/loja', { nomeCliente: 'nao', perguntarConsumo: false, sugerir: false, observacoes: true, ...config });
  const novo = async (nome: string, preco: number, x: object = {}) => (await d.ok('POST', '/api/painel/produtos', { nome, preco, ...x })).id as string; return { d, novo };
}
const muda = (d: Cliente, id: string, x: object) => d.ok('PATCH', `/api/painel/produtos/${id}`, x);
const entrar = async (d: Cliente) => { const c = await abrir({ viewport: { width: 1280, height: 900 } }); await c.ctx.addCookies([...d.cookies].map(([name, value]) => ({ name, value, url: a.base }))); await c.p.goto(`${a.base}/painel/`); await c.p.locator('.casca').waitFor(); return c; };

describe('revisão', { concurrency: 4 }, () => {
test('cupom que cobre tudo: conclui sem escolher pagamento, com o caixa desligado', async () => {
  const { d, novo } = await loja({}, 'Só Pix'); await novo('Pastel', 900); a.app.lojas.db.exec(`UPDATE lojas SET config = json_set(config, '$.caixa', json('false')) WHERE nome = 'Só Pix'`); await d.ok('POST', '/api/painel/promocoes', { tipo: 'cupom', nome: 'Brinde', codigo: 'BRINDE', valor: 5000 });
  const t = await totem(d); const { p } = t; await p.click('.tocar'); await p.click('.cartao:has-text("Pastel")'); await p.click('.ver'); await p.click('dialog [data-acao=fechar-pedido]'); await p.click('[data-acao=cupom]');
  for (const c of 'BRINDE') await p.click(`.tecla[data-v=${c}]`); await p.click('[data-acao=cupom-ok]'); await p.locator('text=Você não paga nada').waitFor(); await p.click('text=Concluir pedido'); await p.locator('.fim:has-text("Pronto!")').waitFor();
  const [x] = await pedidos(d); assert.equal(x.total, 0); assert.equal(x.pago, true); assert.deepEqual(t.erros, []); await t.ctx.close();
});
test('preço muda com a sacola aberta: o cliente vê o novo antes de fechar', async () => {
  const { d, novo } = await loja(); const id = await novo('Pastel', 900); await novo('Suco', 500);
  const t = await totem(d); const { p } = t; await p.click('.tocar'); await p.click('.cartao:has-text("Pastel")'); await p.click('.ver'); await muda(d, id, { preco: 1100 }); await p.locator('#recado:has-text("preço mudou")').waitFor(); await p.locator('dialog .soma:has-text("11")').waitFor();
  await p.click('dialog [data-acao=fechar-pedido]'); await p.locator('h1:has-text("Como você quer pagar?")').waitFor(); assert.equal((await pedidos(d)).length, 0, 'não vai direto para o caixa'); await p.click('[data-acao=pagar]'); await p.locator('.fim .senha').waitFor(); assert.equal((await pedidos(d))[0].total, 1100); await t.ctx.close();
});
test('produto aberto na tela: mudança em outro não fecha; mudança nele avisa', async () => {
  const { d, novo } = await loja(); const g = [{ nome: 'Extras', min: 0, max: 1, opcoes: [{ nome: 'Queijo', preco: 200 }] }]; const id = await novo('Xis', 2000, { adicionais: g }); const outro = await novo('Suco', 500);
  const t = await totem(d); const { p } = t; await p.click('.tocar'); await p.click('.cartao:has-text("Xis")'); await p.click('.opcoes >> text=Queijo'); await muda(d, outro, { preco: 600 }); await p.locator('.cartao:has-text("Suco"):has-text("6")').waitFor({ state: 'attached' });
  assert.equal(await p.locator('dialog [aria-pressed=true]').count(), 1, 'a escolha continua'); await muda(d, id, { preco: 2100 }); await p.locator('#recado:has-text("Escolha de novo")').waitFor(); await p.locator('#folha').waitFor({ state: 'hidden' }); await t.ctx.close();
});
test('observação vai para o item certo mesmo se outro sai da sacola no meio', async () => {
  const { d, novo } = await loja(); const um = await novo('Pastel', 900); await novo('Coxinha', 700);
  const t = await totem(d); const { p } = t; await p.click('.tocar'); await p.click('.cartao:has-text("Pastel")'); await p.click('.cartao:has-text("Coxinha")'); await p.click('.ver'); await p.click('dialog [data-acao=obs] >> nth=1'); await muda(d, um, { disponivel: false }); await p.locator('#recado:has-text("acabou")').waitFor();
  for (const c of 'SAL') await p.click(`.tecla[data-v=${c}]`); await p.click('[data-acao=obs-ok]'); await p.click('.ver'); await p.click('dialog [data-acao=fechar-pedido]'); await p.locator('.fim .senha, h1:has-text("pagar")').first().waitFor(); if (await p.locator('[data-acao=pagar]').isVisible()) await p.click('[data-acao=pagar]'); await p.locator('.fim .senha').waitFor();
  const [x] = await pedidos(d); assert.deepEqual(x.itens.map((i: any) => [i.nome, i.obs]), [['Coxinha', 'Sal']]); await t.ctx.close();
});
test('contraste ligado na tela inicial e ninguém mexeu: volta ao normal', async () => {
  const { d, novo } = await loja(); await novo('Pastel', 900); const t = await totem(d); const { p } = t; await p.clock.install(); await p.reload(); await p.locator('.tocar').waitFor(); await p.click('[data-acao=acesso]'); await p.click('dialog [data-acao=contraste]'); await p.click('dialog [data-acao=idioma][data-v=en]'); assert.match(await p.evaluate('document.body.className') as string, /contraste/);
  await p.clock.runFor(31_000); await p.locator('body:not(.contraste) .tocar:has-text("Toque")').waitFor(); await t.ctx.close();
});
test('sem internet, o totem fecha na hora de fechar', async () => {
  const { d, novo } = await loja({ horarios: [{ dias: [0, 1, 2, 3, 4, 5, 6], de: 480, ate: 1200 }] }); await novo('Pastel', 900);
  const t = await totem(d); const { p, ctx } = t; await ate(() => p.evaluate('navigator.serviceWorker.controller !== null') as Promise<boolean>, 8_000); await ate(() => p.evaluate(`caches.open('dados').then((c) => c.keys()).then((k) => k.length === 1)`) as Promise<boolean>, 8_000);
  await p.clock.install({ time: new Date('2026-12-22T22:50:00Z') }); await ctx.setOffline(true); await p.reload(); await p.locator('.toque:has-text("Toque para começar")').waitFor(); await p.clock.runFor(15 * 60_000); await p.locator('.toque:has-text("Fechado agora")').waitFor(); await ctx.close();
});
test('painel: salvar o produto sem mexer na contagem não desfaz a venda; mexer pede para conferir', async () => {
  const { d, novo } = await loja(); const id = await novo('Torta', 900, { estoque: 5 }); const c = await entrar(d); const { p } = c; const t = await a.aparelho(d); await p.click('.menu >> text=Produtos'); await p.click('[data-editar]');
  await t.ok('PUT', `/api/totem/pedidos/${crypto.randomUUID()}`, { itens: [{ produtoId: id, quantidade: 2 }], pagamento: 'caixa', totalVisto: 1800 });
  await p.fill('dialog [name=estoque]', '9'); await p.click('dialog >> text=Salvar'); await p.locator('dialog .falha:has-text("restar 3")').waitFor(); await p.fill('dialog [name=estoque]', '5'); await p.fill('dialog [name=preco]', '1.234'); await p.click('dialog >> text=Salvar'); await p.locator('td:has-text("R$ 1.234,00")').waitFor();
  assert.equal((await d.ok('GET', '/api/painel/catalogo')).produtos[0].estoque, 3); assert.deepEqual(c.erros, []); await c.ctx.close();
});
test('painel: promoção de um produto que saiu não vira promoção da loja toda', async () => {
  const { d, novo } = await loja(); const id = await novo('Torta', 900); await novo('Suco', 500); await d.ok('POST', '/api/painel/promocoes', { tipo: 'preco', nome: 'Dia da torta', percentual: 50, produtos: [id], categorias: [] }); await d.ok('DELETE', `/api/painel/produtos/${id}`);
  const c = await entrar(d); const { p } = c; await p.click('.menu >> text=Promoções'); await p.locator('text=saiu do totem').waitFor(); await p.click('[data-edita]'); await p.fill('dialog [name=nome]', 'Dia da torta 2'); await p.click('dialog >> text=Salvar'); await p.locator('.linhas:has-text("Dia da torta 2")').waitFor(); assert.deepEqual((await d.ok('GET', '/api/painel/promocoes')).promocoes[0].produtos, [id]);
  await p.click('[data-novo=preco]'); await p.fill('dialog [name=nome]', 'X'); await p.fill('dialog [name=percentual]', '10'); await p.click('dialog >> text=Salvar'); await p.locator('dialog .falha:has-text("onde vale")').waitFor(); await p.check('dialog [name=tudo]'); await p.click('dialog >> text=Salvar'); await p.locator('.linhas:has-text("a loja toda")').waitFor(); await c.ctx.close();
});
test('painel: o servidor recusou a conexão ao vivo uma vez, e o pedido novo aparece mesmo assim', async () => {
  const { d, novo } = await loja(); const id = await novo('Torta', 900); const t = await a.aparelho(d); const c = await abrir({ viewport: { width: 1280, height: 900 } }); await c.ctx.addCookies([...d.cookies].map(([name, value]) => ({ name, value, url: a.base }))); let n = 0;
  await c.ctx.route('**/api/painel/eventos', (r) => (++n === 1 ? r.fulfill({ status: 503, body: '' }) : r.continue())); await c.p.goto(`${a.base}/painel/`); await c.p.locator('[data-lista]').waitFor(); await ate(() => n >= 2, 8_000);
  await t.ok('PUT', `/api/totem/pedidos/${crypto.randomUUID()}`, { itens: [{ produtoId: id, quantidade: 1 }], pagamento: 'caixa', totalVisto: 900 }); await c.p.locator('.pedido:has-text("A001")').waitFor(); await c.ctx.close();
});
test('TV ligada antes do servidor: entra sozinha', async () => {
  const c = await abrir(); let fora = true; await c.ctx.route('**/api/senhas/estado', (r) => (fora ? r.abort() : r.continue())); await c.p.goto(`${a.base}/senhas/`); await c.p.locator('text=Sem conexão com o servidor').waitFor(); fora = false; await c.p.locator('.codigo').waitFor(); await c.ctx.close();
});
});
