// Terceira revisão, em arquivo próprio: cada arquivo sobe o seu servidor, que aceita dez cadastros por hora.
import assert from 'node:assert/strict';
import { after, before, describe, it as test } from 'node:test';
import type { Cliente } from './ajuda.ts';
import { a, abrir, desligar, ligar, totem } from './navegador.ts';

before(ligar); after(desligar);
async function loja(config: object = {}, amb = a) {
  const d = await amb.loja('Bar'); await d.ok('PATCH', '/api/painel/loja', { nomeCliente: 'nao', perguntarConsumo: false, sugerir: false, ...config });
  const novo = async (nome: string, preco: number, x: object = {}) => (await d.ok('POST', '/api/painel/produtos', { nome, preco, ...x })).id as string; return { d, novo };
}
const muda = (d: Cliente, id: string, x: object) => d.ok('PATCH', `/api/painel/produtos/${id}`, x);
const pede = (t: Cliente, id: string, total: number, x: object = {}) => t.ok('PUT', `/api/totem/pedidos/${crypto.randomUUID()}`, { itens: [{ produtoId: id, quantidade: 1 }], pagamento: 'caixa', totalVisto: total, ...x });
async function painel(d: Cliente, base = a.base, antes?: (c: Awaited<ReturnType<typeof abrir>>) => Promise<unknown>) {
  const c = await abrir({ viewport: { width: 1280, height: 900 } }); await c.ctx.addCookies([...d.cookies].map(([name, value]) => ({ name, value, url: base })));
  await c.p.addInitScript('localStorage.setItem("imprimir", "1"); window.impressoes = []; window.print = () => window.impressoes.push(document.getElementById("impressao").textContent);');
  await antes?.(c); await c.p.goto(`${base}/painel/`); await c.p.locator('.casca h1').waitFor(); return c;
}

describe('terceira revisão', { concurrency: 3 }, () => {
test('palavra digitada num teclado de verdade, na busca, não vira código de barras', async () => {
  const { d, novo } = await loja(); await novo('Coca', 600); const t = await totem(d); const { p } = t; await p.click('.tocar'); await p.click('[data-acao="buscar"]');
  await p.keyboard.type('coca', { delay: 120 }); await p.keyboard.press('Enter'); await new Promise((ok) => setTimeout(ok, 200)); assert.match((await p.locator('#campo').textContent())!, /coca/i); await p.locator('#achados :has-text("Coca")').first().waitFor(); await t.ctx.close();
});
test('preço que muda com a sacola aberta é dito também dentro dela, para quem usa leitor de tela', async () => {
  const { d, novo } = await loja(); const id = await novo('Bolo', 900); const t = await totem(d); const { p } = t; await p.click('.tocar'); await p.click('.cartao:has-text("Bolo")'); await p.click('.ver');
  await muda(d, id, { preco: 950 }); await p.locator('#folha [data-dito]:has-text("preço mudou")').waitFor({ state: 'attached' }); await t.ctx.close();
});
test('painel: aparelho vinculado em outro lugar aparece sozinho, e o que está sendo digitado fica', async () => {
  const { d, novo } = await loja(); const id = await novo('Pão', 100); const c = await painel(d); const { p } = c; await p.goto(`${a.base}/painel/#/aparelhos`); await p.locator('[name=codigo]').waitFor();
  await a.aparelho(d, 'Balcão novo'); await muda(d, id, { preco: 110 }); await p.locator('.conteudo :text("Balcão novo")').first().waitFor();
  await p.fill('[name=nome]', 'Varanda'); await muda(d, id, { preco: 120 }); await new Promise((ok) => setTimeout(ok, 500)); assert.equal(await p.inputValue('[name=nome]'), 'Varanda'); await c.ctx.close();
});
test('painel: pedido guardado no totem desde ontem apita, imprime e aparece quando chega', async () => {
  const { d, novo } = await loja(); const id = await novo('Pão', 100); const t = await a.aparelho(d); const c = await painel(d);
  await pede(t, id, 100, { semInternet: true, numero: 1, criadoEm: Date.now() - 26 * 3_600_000 }); await c.p.waitForFunction(() => (window as any).impressoes.length === 1); await c.p.locator('[data-lista] :text("001")').first().waitFor(); await c.ctx.close();
});
});
