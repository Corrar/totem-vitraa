import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { after, before, describe, it as test } from 'node:test';
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright-core';
import { readBarcodes } from 'zxing-wasm/reader';
import { type Ambiente, ate, type Cliente, pdv, subir } from './ajuda.ts';

// Navegador: o do CHROMIUM, o do ambiente ou o que o Playwright achar.
const executablePath = process.env.CHROMIUM ?? (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
let nav: Browser; let a: Ambiente;
before(async () => { nav = await chromium.launch({ executablePath }); a = await subir(); });
after(async () => { await nav.close(); await a.fim(); });

type Tela = { ctx: BrowserContext; p: Page; erros: string[] };
async function abrir(opcoes: Parameters<Browser['newContext']>[0] = {}): Promise<Tela> {
  const ctx = await nav.newContext({ viewport: { width: 1080, height: 1920 }, hasTouch: true, ...opcoes }); const p = await ctx.newPage(); p.setDefaultTimeout(8_000);
  const erros: string[] = []; p.on('pageerror', (e) => erros.push(e.message)); p.on('console', (m) => { if (/Content Security Policy|Uncaught/.test(m.text())) erros.push(m.text()); });
  return { ctx, p, erros };
}
async function totem(quem: Cliente, base = a.base, opcoes = {}, imprime = false) {
  const t = await abrir(opcoes); await t.p.addInitScript('window.impressoes = []; window.print = () => window.impressoes.push(document.getElementById("impressao").innerHTML);');
  await t.p.goto(`${base}/totem/`); const codigo = (await t.p.locator('.codigo').textContent())!.replace(/\D/g, '');
  await quem.ok('POST', '/api/painel/aparelhos', { codigo, nome: 'Entrada', imprime }); await t.p.locator('.tocar').waitFor(); return t;
}
const bipar = async (p: Page, codigo: string) => { await p.keyboard.type(codigo, { delay: 2 }); await p.keyboard.press('Enter'); };
const pedidos = async (d: Cliente) => (await d.ok('GET', '/api/painel/pedidos')).pedidos as any[];

const XIS = (categoriaId: string) => ({ nome: 'Xis <b>', preco: 2500, categoriaId, codigo: '7891000100103', adicionais: [{ nome: 'Ponto', min: 1, max: 1, opcoes: [{ nome: 'Mal passado', preco: 0 }, { nome: 'Ao ponto', preco: 0 }] }, { nome: 'Extras', min: 0, max: 1, opcoes: [{ nome: 'Bacon', preco: 400, codigo: 'AB-12' }] }] });
/** Loja própria para cada teste: assim eles rodam ao mesmo tempo sem se atrapalhar. */
async function padaria() {
  const dono = await a.loja('Padaria'); const cat = (await dono.ok('POST', '/api/painel/categorias', { nome: 'Lanches' })).id;
  await dono.ok('POST', '/api/painel/produtos', XIS(cat)); await dono.ok('POST', '/api/painel/produtos', { nome: 'Pão', preco: 150, categoriaId: cat, codigo: '0012345678905' }); return dono;
}
describe('telas', { concurrency: 4 }, () => {
test('comprar tocando: adicional obrigatório, nome, senha, cupom com códigos que um leitor lê', async () => {
  const dono = await padaria();
  const t = await totem(dono, a.base, {}, true); const { p } = t;
  await p.click('.tocar'); await p.click('text=Para levar'); await p.click('.cartao:has-text("Xis")');
  await p.click('[data-acao=colocar]'); assert.ok(await p.locator('#folha').isVisible(), 'sem escolher o ponto não entra');
  await p.click('.opcoes >> text=Ao ponto'); await p.click('.opcoes >> text=Bacon'); await p.click('[data-acao=colocar]'); await p.click('.cartao:has-text("Pão")');
  await p.click('.ver'); await p.click('dialog [data-acao=mais-um] >> nth=1'); assert.match((await p.textContent('dialog .soma'))!, /32/);
  await p.click('dialog [data-acao=fechar-pedido]'); for (const c of 'JOA') await p.click(`.tecla[data-v=${c}]`); await p.click('.tecla[data-v=acento]'); await p.click('.tecla[data-v=acento]'); await p.click('.tecla[data-v=acento]'); await p.click('.tecla[data-v=O]'); assert.equal(await p.textContent('#campo'), 'João');
  await p.click('[data-acao=nome-ok]'); assert.match((await p.locator('.fim .senha').textContent())!, /^A001$/);
  await ate(() => p.evaluate('window.impressoes.length === 1') as Promise<boolean>, 8_000); const ped = (await pedidos(dono))[0]; assert.equal(ped.total, 3200); assert.equal(ped.nome, 'João');
  // O cupom, impresso, é lido por um leitor de verdade.
  const f = await abrir({ viewport: { width: 302, height: 1400 }, deviceScaleFactor: 3 }); await f.p.goto(`${a.base}/totem/`); await f.p.evaluate((h) => { const d = document.createElement('div'); d.id = 'impressao'; d.innerHTML = h; document.body.append(d); }, await p.evaluate('window.impressoes[0]') as string); await f.p.emulateMedia({ media: 'print' });
  const lidos = await readBarcodes(new Uint8Array(await f.p.screenshot({ fullPage: true })), { formats: ['Code128'], maxNumberOfSymbols: 10, tryHarder: true });
  assert.deepEqual(lidos.map((x) => x.text).sort(), ['0012345678905', '7891000100103', 'AB-12']); assert.match(await f.p.locator('.cupom').innerText(), /Xis <b>/); await f.ctx.close();
  await p.click('.fim >> text=Terminar'); await p.locator('.tocar').waitFor(); await p.click('.tocar'); await p.click('text=Para levar'); assert.equal(await p.locator('.ver').count(), 0, 'a sacola do cliente anterior sumiu');
  assert.deepEqual(t.erros, []); await t.ctx.close();
});
test('leitor de código de barras: da tela inicial direto para a sacola', async () => {
  const dono = await padaria(); const t = await totem(dono); const { p } = t; await bipar(p, '0012345678905'); await p.locator('.ver').waitFor(); await bipar(p, '12345678905'); await p.locator('.ver:has-text("2 itens")').waitFor();
  await bipar(p, '999999'); await p.locator('#recado:has-text("999999")').waitFor(); assert.match((await p.textContent('.ver'))!, /2 itens/); await t.ctx.close();
});
test('sem internet: vende, dá senha, abre de novo e manda tudo depois, uma vez só', async () => {
  const dono = await padaria(); const t = await totem(dono); const { p, ctx } = t; await ate(() => p.evaluate('navigator.serviceWorker.controller !== null') as Promise<boolean>, 8_000); await ate(() => p.evaluate(`caches.open('dados').then((c) => c.keys()).then((k) => k.length === 1)`) as Promise<boolean>, 8_000);
  await ctx.setOffline(true); await p.reload(); await p.locator('.tocar').waitFor();
  const comprar = async () => { await p.click('.tocar'); await p.click('[data-v=aqui]'); await p.click('.cartao:has-text("Pão")'); await p.click('.ver'); await p.click('dialog [data-acao=fechar-pedido]'); await p.click('[data-acao=nome-ok]'); const s = await p.locator('.fim .senha').textContent(); await p.click('.fim >> text=Terminar'); await p.locator('.tocar').waitFor(); return s!; };
  const s1 = await comprar(), s2 = await comprar(); assert.notEqual(s1, s2); assert.equal((await pedidos(dono)).filter((x) => x.semInternet).length, 0);
  await ctx.setOffline(false); await ate(async () => (await pedidos(dono)).filter((x) => x.semInternet).length === 2, 12_000); assert.deepEqual((await pedidos(dono)).filter((x) => x.semInternet).map((x) => x.senha).sort(), [s1, s2].sort());
  await ate(() => p.evaluate(`JSON.parse(localStorage.fila).length === 0`) as Promise<boolean>, 8_000); assert.deepEqual(t.erros, []); await ctx.close();
});
test('resposta perdida no meio: o cliente recebe a senha e o pedido é um só', async () => {
  const dono = await padaria(); const t = await totem(dono); const { p } = t; const antes = (await pedidos(dono)).length; let n = 0;
  await t.ctx.route('**/api/totem/pedidos/*', async (r) => { if (r.request().method() === 'PUT' && ++n === 1) { await r.fetch(); await r.abort(); } else await r.continue(); });
  await bipar(p, '0012345678905'); await p.click('.ver'); await p.click('dialog [data-acao=fechar-pedido]'); await p.click('[data-acao=nome-ok]'); const senha = await p.locator('.fim .senha').textContent();
  await ate(() => p.evaluate(`JSON.parse(localStorage.fila || '[]').length === 0`) as Promise<boolean>, 15_000); const ps = await pedidos(dono); assert.equal(ps.length, antes + 1); assert.equal(ps[0].senha, senha); assert.ok(n >= 2); await t.ctx.close();
});
test('tela parada: pergunta, espera e apaga tudo', async () => {
  const dono = await padaria(); const t = await totem(dono); const { p } = t; await dono.ok('PATCH', '/api/painel/loja', { ociosidadeS: 20 }); await p.clock.install(); await p.reload(); await p.locator('.tocar').waitFor();
  await bipar(p, '0012345678905'); await p.locator('.ver').waitFor(); await p.clock.runFor(21_000); await p.locator('#ocioso').waitFor(); await p.click('text=Estou aqui'); assert.ok(await p.locator('.ver').isVisible());
  await p.clock.runFor(21_000); await p.locator('#ocioso').waitFor(); await p.clock.runFor(16_000); await p.locator('.tocar').waitFor(); assert.ok(!(await p.locator('#ocioso').isVisible())); await t.ctx.close();
});
test('Pix: QR, confirmação sozinha, e desistir volta para as formas de pagamento', async () => {
  const cob = new Map<string, any>(); const mp = await pdv(({ metodo, caminho, corpo }) => {
    if (caminho === '/users/me') return { json: { id: 7, nickname: 'LOJA' } };
    if (metodo === 'POST') { const c = { id: cob.size + 1, status: 'pending', transaction_amount: corpo.transaction_amount, external_reference: corpo.external_reference, point_of_interaction: { transaction_data: { qr_code: `000201pix-${corpo.external_reference}` } } }; cob.set(String(c.id), c); return { status: 201, json: c }; }
    const c = cob.get(caminho.split('/').pop()!); if (metodo === 'PUT') c.status = 'cancelled'; return { json: c };
  });
  const b = await subir({ MERCADOPAGO_URL: mp.url });
  try {
    const d = await b.loja('Café'); await d.ok('PUT', '/api/painel/pix', { token: 'APP_USR-1234567890123456' }); await d.ok('PATCH', '/api/painel/loja', { nomeCliente: 'nao', perguntarConsumo: false }); await d.ok('POST', '/api/painel/produtos', { nome: 'Café', preco: 600, codigo: '555' });
    const t = await totem(d, b.base, { viewport: { width: 1280, height: 800 } }); const { p } = t; await bipar(p, '555'); await p.click('.lado [data-acao=fechar-pedido]'); await p.click('[data-acao=pagar][data-v=pix]'); await p.locator('.pix .qr svg').waitFor(); assert.match((await p.locator('#pix-tempo').textContent())!, /^$|Vale por mais [45]:/);
    const qr = await readBarcodes(new Uint8Array(await p.screenshot()), { formats: ['QRCode'] }); assert.match(qr[0].text, /^000201pix-/);
    await p.click('text=Cancelar o Pix'); await p.locator('text=Como você quer pagar?').waitFor(); assert.equal(cob.get('1').status, 'cancelled');
    await p.click('[data-acao=pagar][data-v=pix]'); await p.locator('.pix .qr svg').waitFor(); cob.get('2').status = 'approved'; await p.locator('.fim:has-text("Pago!")').waitFor(); assert.deepEqual((await pedidos(d)).map((x) => x.estado).sort(), ['cancelado', 'confirmado']); assert.deepEqual(t.erros, []); await t.ctx.close();
  } finally { await b.fim(); await mp.fim(); }
});
test('painel: criar loja, produto com adicional, vincular pelo código, receber pedido na hora e concluir', async () => {
  const b = await subir(); const { ctx, p, erros } = await abrir({ viewport: { width: 1280, height: 900 } });
  try {
    await p.goto(`${b.base}/painel/`); await p.fill('[name=codigoInstalacao]', 'instalar'); await p.fill('[name=nome]', 'Nova'); await p.fill('[name=email]', 'a@b.co'); await p.fill('[name=senha]', 'senha-comprida'); await p.click('button:has-text("Criar a loja")'); await p.locator('h1:has-text("Conexão")').waitFor(); await p.click('text=Testar e salvar'); await p.locator('#recado:has-text("Salvo")').waitFor();
    await p.click('.menu >> text=Produtos'); await p.click('text=Novo produto'); await p.fill('dialog [name=nome]', 'Bolo'); await p.fill('dialog [name=preco]', '12,5'); await p.fill('dialog [name=codigo]', '777'); await p.click('text=Colocar adicionais'); await p.fill('dialog [data-n]', 'Cobertura'); await p.fill('dialog [data-on]', 'Calda'); await p.fill('dialog [data-op]', '2,00'); await p.click('dialog >> text=Salvar'); await p.locator('td:has-text("R$ 12,50")').waitFor();
    // Editar e salvar sem mexer em nada não pode apagar a categoria.
    await p.click('.topo >> text=Categorias'); await p.fill('[data-nova] input', 'Doces'); await p.click('[data-nova] button'); await p.locator('dialog input[value=Doces]').waitFor(); await p.click('dialog >> text=Fechar'); await p.click('[data-editar]'); await p.selectOption('dialog [name=categoriaId]', { label: 'Doces' }); await p.click('dialog >> text=Salvar'); await p.locator('td:has-text("Doces")').waitFor(); await p.click('[data-editar]'); await p.click('dialog >> text=Salvar'); await p.locator('#recado:has-text("Salvo")').waitFor(); await p.waitForTimeout(300); assert.equal(await p.locator('td:has-text("Doces")').count(), 1);
    const t = await abrir(); await t.p.goto(`${b.base}/totem/`); const codigo = (await t.p.locator('.codigo').textContent())!.replace(/\D/g, ''); await p.goto(`${b.base}/painel/#/aparelhos?codigo=${codigo}`); await p.locator(`[name=codigo][value="${codigo}"]`).waitFor(); await p.click('button:has-text("Vincular")'); await t.p.locator('.tocar').waitFor();
    await p.click('.menu >> text=Pedidos'); await p.locator('[data-lista]').waitFor(); await bipar(t.p, '777'); await t.p.click('.opcoes >> text=Calda'); await t.p.click('[data-acao=colocar]'); await t.p.click('.ver'); await t.p.click('dialog [data-acao=fechar-pedido]'); await t.p.click('[data-acao=nome-ok]');
    await p.locator('.pedido:has-text("A001")').waitFor(); assert.match(await p.locator('.pedido').innerText(), /R\$\s14,50/); await p.click('text=Códigos na tela'); assert.equal(await p.locator('dialog .barras').count(), 1); await p.click('dialog >> text=Fechar'); await p.click('text=Concluir'); await p.locator('.pedido.feito').waitFor();
    assert.deepEqual(erros, []); assert.deepEqual(t.erros, []); await t.ctx.close();
  } finally { await ctx.close(); await b.fim(); }
});
test('nada fica fora da tela em pé, deitado, celular, letras grandes e modo baixo', async () => {
  const dono = await padaria();
  for (const [w, h] of [[1080, 1920], [768, 1024], [1366, 768], [1920, 1080], [360, 640], [844, 390]]) {
    const t = await totem(dono, a.base, { viewport: { width: w, height: h } }); const { p } = t;
    const conferir = async (onde: string) => { const fora = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>(document.querySelector('dialog[open]') ? 'dialog[open] button' : 'button')].filter((b) => !b.closest('.categorias')).map((b) => ({ r: b.getBoundingClientRect(), t: b.textContent })).filter((x) => x.r.width && (x.r.right > innerWidth + 1 || x.r.left < -1)).map((x) => x.t)); assert.deepEqual(fora, [], `${w}x${h} ${onde}`); };
    await conferir('início'); await p.click('.tocar'); await conferir('consumo'); await p.click('text=Para levar'); await p.click('[data-acao=alcance]'); await p.click('[data-acao=contraste]'); await conferir('cardápio');
    if (h > 500) assert.ok((await p.locator('.cartao').first().boundingBox())!.y > h * .38, 'tudo que se toca fica embaixo');
    await p.click('.cartao:has-text("Xis")'); await conferir('produto'); await p.click('.opcoes >> text=Ao ponto'); await p.click('[data-acao=colocar]'); if (await p.locator('.ver').isVisible()) await p.click('.ver'); await conferir('sacola'); await p.locator('[data-acao=fechar-pedido]:visible').click(); await conferir('nome'); await p.click('[data-acao=nome-ok]'); await p.locator('.fim .senha').waitFor(); assert.deepEqual(t.erros, []); await t.ctx.close();
  }
});
});
