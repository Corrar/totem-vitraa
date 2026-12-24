import assert from 'node:assert/strict';
import { after, before, describe, it as test } from 'node:test';
import type { Page } from 'playwright-core';
import { ate } from './ajuda.ts';
import { a, abrir, desligar, ligar, totem } from './navegador.ts';

before(ligar); after(desligar);
const escrever = async (p: Page, s: string) => { for (const c of s) await p.click(`.tecla[data-v="${c}"]`); };
/** Voz de mentira: guarda o que seria dito. */
const VOZ = `window.dito = []; Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [{ lang: 'pt-BR' }, { lang: 'en-US' }], cancel() {}, addEventListener() {}, speak(u) { window.dito.push(u.lang + ' ' + u.text); setTimeout(() => u.onend?.(), 50); } } }); window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };`;
async function lanchonete() {
  const dono = await a.loja('Lanchonete'); const cat = async (nome: string) => (await dono.ok('POST', '/api/painel/categorias', { nome })).id; const [l, b, d] = [await cat('Lanches'), await cat('Bebidas'), await cat('Doces')];
  const cria = async (nome: string, preco: number, categoriaId: string, x = {}) => (await dono.ok('POST', '/api/painel/produtos', { nome, preco, categoriaId, ...x })).id as string;
  const ids = { cheese: await cria('Cheeseburger', 2000, l), guarana: await cria('Guaraná', 700, b, { destaque: true }), torta: await cria('Torta', 1000, d, { estoque: 2 }) }; return { dono, ids };
}
describe('totem esperto', { concurrency: 3 }, () => {
test('em inglês: oferta riscada, busca com erro, resta pouco, sugestão, observação, cupom e o total certo no servidor', async () => {
  const { dono, ids } = await lanchonete(); await dono.ok('POST', '/api/painel/promocoes', { tipo: 'preco', nome: 'Dia do lanche', percentual: 25, produtos: [ids.cheese] }); await dono.ok('POST', '/api/painel/promocoes', { tipo: 'cupom', nome: 'Bem-vindo', codigo: 'OI10', percentual: 10 });
  const t = await totem(dono); const { p } = t; await p.click('[data-acao=idioma][data-v=en]'); await p.locator('text=Touch to start').waitFor(); await p.click('.tocar'); await p.click('[data-v=aqui]');
  assert.equal(await p.locator('.cartao:has-text("Cheeseburger") .de-por').getAttribute('aria-label'), 'Was R$ 20,00, now R$ 15,00'.replaceAll('R$ ', 'R$\u00a0'));
  await p.click('[data-acao=buscar]'); await escrever(p, 'XISB'); assert.equal(await p.locator('#achados .cartao').count(), 0); for (let i = 0; i < 4; i++) await p.click('.tecla[data-v=apagar]'); await escrever(p, 'CHESEBURGUER'); await p.click('#achados .cartao'); await p.click('text=Back to the menu');
  await p.click('[data-acao=categoria]:has-text("Doces")'); await p.locator('.restam:has-text("2 left")').waitFor(); for (let i = 0; i < 3; i++) await p.click('.cartao:has-text("Torta")'); await p.locator('#recado:has-text("Only 2 of Torta left")').waitFor(); assert.match((await p.textContent('.ver'))!, /3 items/);
  await p.click('.ver'); await p.click('dialog [data-acao=obs] >> nth=0'); await escrever(p, 'SEM'); await p.click('.tecla.espaco'); await escrever(p, 'PICLES'); await p.click('[data-acao=obs-ok]');
  await p.click('.ver'); await p.locator('dialog .obs:has-text("Sem picles")').waitFor(); await p.click('dialog [data-acao=fechar-pedido]'); await p.locator('h1:has-text("How about adding these?")').waitFor(); await p.click('.sugestoes .cartao:has-text("Guaraná")'); await p.click('[data-acao=sugestoes-ok]'); await p.click('text=Skip');
  await p.click('text=I have a coupon'); await escrever(p, 'NADA'); await p.click('[data-acao=cupom-ok]'); await p.locator('#recado:has-text("not valid")').waitFor(); for (let i = 0; i < 4; i++) await p.click('.tecla[data-v=apagar]'); await escrever(p, 'OI10'); await p.click('[data-acao=cupom-ok]');
  await p.locator('text=Coupon OI10').waitFor(); assert.equal(await p.locator('.valor .preco').getAttribute('aria-label'), 'R$\u00a037,80'); await p.click('text=At the counter'); await p.locator('.fim .senha').waitFor(); assert.match((await p.textContent('.fim h1'))!, /pay at the counter/);
  const ped = (await dono.ok('GET', '/api/painel/pedidos')).pedidos[0]; assert.equal(ped.total, 3780); assert.equal(ped.desconto, 420); assert.equal(ped.itens[0].obs, 'Sem picles'); assert.equal((await dono.ok('GET', '/api/painel/catalogo')).produtos.find((x: any) => x.id === ids.torta).estoque, 0);
  await p.click('.fim >> text=Finish'); await p.locator('text=Toque para começar').waitFor(); assert.equal(await p.getAttribute('html', 'lang'), 'pt-BR', 'o próximo cliente começa em português');
  // A contagem pode chegar em duas partes; o que vale é chegar inteira, uma vez só.
  const passos = async () => { const q = (await dono.ok('GET', '/api/painel/relatorio?dias=1')).passos; return [q.comecou, q.sugestao_aceita, q.foi_pagar, q.terminou, q.largou].join(); };
  await p.reload(); await ate(async () => (await passos()) === '1,1,1,1,', 8_000).catch(async () => assert.equal(await passos(), '1,1,1,1,')); await p.waitForTimeout(500); assert.equal(await passos(), '1,1,1,1,');
  assert.deepEqual(t.erros, []); await t.ctx.close();
});
test('ouvir: lê a tela, o botão tocado e a senha letra por letra; o próximo cliente começa em silêncio', async () => {
  const { dono } = await lanchonete(); const t = await abrir(); const { p } = t; await p.addInitScript(VOZ); await p.addInitScript('window.print = () => {}'); await p.goto(`${a.base}/totem/`); await dono.ok('POST', '/api/painel/aparelhos', { codigo: (await p.textContent('.codigo'))!.replace(/\D/g, ''), nome: 'E' });
  const dito = () => p.evaluate('window.dito.splice(0).join("\\n")') as Promise<string>; await p.click('.inicio [data-acao=acesso]'); await p.click('dialog [data-acao=ouvir]'); await p.click('dialog [data-acao=fechar-folha]'); await dito(); await p.click('.tocar'); assert.match(await dito(), /É para comer aqui ou levar\?.*Comer aqui.*Para levar/s); await p.click('[data-v=levar]'); await p.click('.cartao:has-text("Cheeseburger")'); assert.match(await dito(), /Cheeseburger/);
  await p.click('.ver'); await p.click('dialog [data-acao=fechar-pedido]'); await p.click('[data-acao=sugestoes-ok]'); await p.click('[data-acao=nome-ok]'); await p.locator('.fim .senha').waitFor(); assert.match(await dito(), /A, 0, 0, 1/); await p.click('.fim >> text=Terminar'); await p.locator('.tocar').waitFor(); await dito(); await p.click('.tocar'); assert.equal(await dito(), ''); assert.deepEqual(t.erros, []); await t.ctx.close();
});
test('TV de senhas: o painel chama e a TV mostra e fala; quem já foi chamado não repete ao recarregar', async () => {
  const { dono } = await lanchonete(); const k = await totem(dono); const tv = await abrir({ viewport: { width: 1280, height: 720 } }); await tv.p.addInitScript(VOZ); await tv.p.goto(`${a.base}/senhas/`); await dono.ok('POST', '/api/painel/aparelhos', { codigo: (await tv.p.textContent('.codigo'))!.replace(/\D/g, ''), nome: 'TV' }); await tv.p.locator('text=Pode retirar').waitFor();
  await k.p.click('.tocar'); await k.p.click('[data-v=levar]'); await k.p.click('.cartao >> nth=0'); await k.p.click('.ver'); await k.p.click('dialog [data-acao=fechar-pedido]'); await k.p.click('[data-acao=sugestoes-ok]'); await escrever(k.p, 'ANA'); await k.p.click('[data-acao=nome-ok]'); await k.p.locator('.fim').waitFor();
  const c = await abrir({ viewport: { width: 1280, height: 800 } }); await c.ctx.addCookies([{ name: 'sessao', value: dono.cookies.get('sessao')!, url: a.base }]); await c.p.goto(`${a.base}/painel/`); await c.p.click('text=Recebi no caixa'); await tv.p.locator('.fazendo >> text=A001').waitFor(); await c.p.click('text=Pronto: chamar');
  await tv.p.locator('.chamada >> text=A001').waitFor(); await ate(async () => /Senha A, 0, 0, 1\. Ana, seu pedido está pronto/.test(await tv.p.evaluate('window.dito.join()') as string), 5_000); await tv.p.locator('.prontos >> text=A001').waitFor({ timeout: 12_000 });
  await tv.p.reload(); await tv.p.locator('.prontos >> text=A001').waitFor(); await tv.p.waitForTimeout(1500); assert.equal(await tv.p.evaluate('window.dito.length'), 0); await c.p.click('text=Chamar de novo'); await tv.p.locator('.chamada >> text=A001').waitFor();
  for (const x of [k, tv, c]) { assert.deepEqual(x.erros, []); await x.ctx.close(); }
});
test('painel: promoção com horário, horário da categoria, quantidade, alertas e números', async () => {
  const { dono, ids } = await lanchonete(); const { p, ctx, erros } = await abrir({ viewport: { width: 1280, height: 800 } }); await ctx.addCookies([{ name: 'sessao', value: dono.cookies.get('sessao')!, url: a.base }]);
  await p.goto(`${a.base}/painel/#/promocoes`); await p.click('text=Baixar preços'); await p.fill('[name=nome]', 'Tarde'); await p.fill('[name=percentual]', '20'); await p.click('dialog label:has-text("Bebidas")'); await p.click('text=Mais um horário'); await p.fill('.horario [type=time] >> nth=0', '14:00'); await p.fill('.horario [type=time] >> nth=1', '00:00'); await p.click('.horario input[value="0"]', { force: true }); await p.click('dialog .b.p'); await p.locator('.linhas >> text=/Bebidas · seg, ter, qua, qui, sex, sáb 14:00 às 00:00/').waitFor();
  const pr = (await dono.ok('GET', '/api/painel/promocoes')).promocoes[0]; assert.deepEqual(pr.horarios, [{ dias: [1, 2, 3, 4, 5, 6], de: 840, ate: 1440 }]); await p.click('[data-liga]'); await ate(async () => !(await dono.ok('GET', '/api/painel/promocoes')).promocoes[0].ativo, 4_000);
  await p.click('.menu >> text=Produtos'); await p.click('tr:has-text("Torta") [data-editar]'); assert.equal(await p.inputValue('[name=estoque]'), '2'); await p.fill('[name=estoque]', '0'); await p.click('dialog .b.p'); await p.locator('tr.fora:has-text("Torta") >> text=Acabou').waitFor(); assert.equal((await dono.ok('GET', '/api/painel/catalogo')).produtos.find((x: any) => x.id === ids.torta).categoria_id !== null, true);
  await p.click('text=Categorias >> nth=0'); await p.click('dialog li:nth-child(1) [data-hora]'); await p.click('text=Mais um horário'); await p.click('dialog .b.p'); await p.locator('dialog >> text=todo dia 08:00 às 18:00').waitFor(); await p.click('dialog [data-fechar]');
  await p.click('.menu >> text=Pedidos'); await p.locator('.alertas >> text=Torta acabou').waitFor(); await p.click('.menu >> text=Números'); await p.locator('text=Nenhuma venda pelo totem').waitFor();
  const t = await a.aparelho(dono); await t.ok('PUT', `/api/totem/pedidos/${crypto.randomUUID()}`, { itens: [{ produtoId: ids.guarana, quantidade: 2 }], pagamento: 'caixa', totalVisto: 1400 }); await p.click('text=30 dias'); await p.locator('.fichas >> text=R$ 14,00 >> nth=0').waitFor(); await p.hover('[data-dia] .alvo >> nth=29'); await p.locator('[data-dia] .dica:has-text("1 pedido")').waitFor(); assert.deepEqual(erros, []); await ctx.close();
});
});
