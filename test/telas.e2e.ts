import assert from 'node:assert/strict';
import { after, before, describe, it as test } from 'node:test';
import { readBarcodes } from 'zxing-wasm/reader';
import { ate, type Cliente, pdv, subir } from './ajuda.ts';
import { a, assentar, abrir, bipar, desligar, ligar, nav, totem } from './navegador.ts';

before(ligar); after(desligar);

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
  await p.click('[data-acao=proximo]'); assert.ok(await p.locator('.pergunta:has-text("Ponto")').isVisible(), 'sem escolher o ponto não anda'); assert.equal(await p.locator('[data-acao=colocar]').count(), 0);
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
  await p.clock.runFor(21_000); await p.locator('#ocioso').waitFor(); await p.clock.runFor(21_000); await p.locator('.tocar').waitFor(); await p.locator('#ocioso').waitFor({ state: 'hidden' }); await t.ctx.close();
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
    const t = await totem(d, b.base, { viewport: { width: 1280, height: 800 } }); const { p } = t; await bipar(p, '555'); await p.click('#fecho [data-acao=fechar-pedido]'); await p.click('[data-acao=pagar][data-v=pix]'); await p.locator('.pix .qr svg').waitFor(); assert.match((await p.locator('#pix-tempo').textContent())!, /^$|Vale por mais [45]:/);
    await assentar(p); const qr = await readBarcodes(new Uint8Array(await p.screenshot()), { formats: ['QRCode'] }); assert.match(qr[0].text, /^000201pix-/);
    await p.click('text=Cancelar o Pix'); await p.locator('text=Como você quer pagar?').waitFor(); assert.equal(cob.get('1').status, 'cancelled');
    await p.click('[data-acao=pagar][data-v=pix]'); await p.locator('.pix .qr svg').waitFor(); cob.get('2').status = 'approved'; await p.locator('.fim:has-text("Pago!")').waitFor(); assert.deepEqual((await pedidos(d)).map((x) => x.estado).sort(), ['cancelado', 'confirmado']); assert.deepEqual(t.erros, []); await t.ctx.close();
  } finally { await b.fim(); await mp.fim(); }
});
test('painel: criar loja, produto com adicional, vincular pelo código, receber pedido na hora e concluir', async () => {
  const b = await subir(); const { ctx, p, erros } = await abrir({ viewport: { width: 1280, height: 900 } });
  try {
    await p.goto(`${b.base}/painel/`); await p.fill('[name=codigoInstalacao]', 'instalar'); await p.fill('[name=nome]', 'Nova'); await p.fill('[name=email]', 'a@b.co'); await p.fill('[name=senha]', 'senha-comprida'); await p.click('button:has-text("Criar a loja")'); await p.locator('h1:has-text("Pedidos")').waitFor(); await p.locator('.comeco li.vez:has-text("Cadastre seus produtos")').waitFor(); await p.click('.menu >> text=Conexão com o PDV'); await p.click('[data-salva]:text-is("Salvar")'); await p.locator('#recado:has-text("Salvo")').waitFor();
    await p.click('.menu >> text=Produtos'); await p.click('text=Novo produto'); await p.fill('dialog [name=nome]', 'Bolo'); await p.fill('dialog [name=preco]', '12,5'); await p.click('dialog >> text=Mais opções'); await p.fill('dialog [name=codigo]', '777'); await p.click('dialog >> text=Adicionais pagos'); await p.fill('dialog [data-n]', 'Cobertura'); await p.fill('dialog [data-on]', 'Calda'); await p.fill('dialog [data-op]', '2,00'); await p.click('dialog >> text=Salvar'); await p.locator('td:has-text("R$ 12,50")').waitFor();
    // Editar e salvar sem mexer em nada não pode apagar a categoria.
    await p.click('.topo >> text=Categorias'); await p.fill('[data-nova] input', 'Doces'); await p.click('[data-nova] button'); await p.locator('dialog input[value=Doces]').waitFor(); await p.click('dialog >> text=Fechar'); await p.click('[data-editar]'); await p.selectOption('dialog [name=categoriaId]', { label: 'Doces' }); await p.click('dialog >> text=Salvar'); await p.locator('td:has-text("Doces")').waitFor(); await p.click('[data-editar]'); await p.click('dialog >> text=Salvar'); await p.locator('#recado:has-text("Salvo")').waitFor(); await p.waitForTimeout(300); assert.equal(await p.locator('td:has-text("Doces")').count(), 1);
    const t = await abrir(); await t.p.goto(`${b.base}/totem/`); const codigo = (await t.p.locator('.codigo').textContent())!.replace(/\D/g, ''); await p.goto(`${b.base}/painel/#/aparelhos?codigo=${codigo}`); await p.locator(`[name=codigo][value="${codigo}"]`).waitFor(); await p.click('button:has-text("Vincular")'); await t.p.locator('.tocar').waitFor();
    await p.click('.menu >> text=Pedidos'); await p.locator('[data-lista]').waitFor(); await bipar(t.p, '777'); await t.p.click('.opcoes >> text=Calda'); await t.p.click('[data-acao=colocar]'); await t.p.click('.ver'); await t.p.click('dialog [data-acao=fechar-pedido]'); await t.p.click('[data-acao=nome-ok]');
    await p.locator('.pedido:has-text("A001")').waitFor(); assert.match(await p.locator('.pedido').innerText(), /R\$\s14,50/); await p.click('.pedido [data-mais]'); await p.click('text=Códigos na tela'); assert.equal(await p.locator('dialog .barras').count(), 1); await p.click('dialog >> text=Fechar'); await p.click('[data-a=concluir]'); await p.locator('dialog:has-text("não foi pago")').waitFor(); await p.waitForTimeout(450); /* ritmo de gente: antes disso, seria o segundo toque de um toque duplo */ await p.click('dialog [data-ok]'); await p.locator('.encerrados summary:has-text("1")').click(); await p.locator('.pedido.feito:has-text("A001")').waitFor();
    assert.deepEqual(erros, []); assert.deepEqual(t.erros, []); await t.ctx.close();
  } finally { await ctx.close(); await b.fim(); }
});
test('toque duplo não pula etapa, não fecha o produto e não manda o pedido sem conferir', async () => {
  const dono = await a.loja('Dupla'); await dono.ok('PATCH', '/api/painel/loja', { nomeCliente: 'nao', perguntarConsumo: false }); const gr = (nome: string, min: number) => ({ nome, min, max: 1, opcoes: [1, 2].map((n) => ({ nome: `${nome} ${n}`, preco: 100 })) });
  await dono.ok('POST', '/api/painel/produtos', { nome: 'Xis', preco: 2000, adicionais: [gr('Ponto', 1), gr('Molho', 0), gr('Extra', 0)] });
  for (const viewport of [{ width: 1080, height: 1920 }, { width: 390, height: 844 }]) {
    const t = await totem(dono, a.base, { viewport }); const { p } = t; const etapa = () => p.locator('.pergunta').evaluate((e) => e.firstChild!.textContent!.trim());
    const duplo = async (q: string) => { await p.waitForTimeout(700); const b = (await p.locator(q).last().boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2; await p.mouse.click(x, y); await p.waitForTimeout(280); await p.mouse.click(x, y); await p.waitForTimeout(400); };
    await p.click('.tocar'); await p.click('.cartao:has-text("Xis")'); await p.click('[data-acao=proximo]'); await p.locator('#recado:has-text("Escolha: Ponto")').waitFor(); await p.waitForTimeout(700); /* toque duplo na escolha que passa sozinha: anda uma etapa só, e não marca nada na outra */ await duplo('.opcoes button:has-text("Ponto 1")'); await p.locator('#recado').waitFor({ state: 'hidden', timeout: 1500 }); /* o aviso já resolvido sai */
    await p.waitForTimeout(300); assert.equal(await etapa(), 'Molho'); assert.equal(await p.locator('.opcoes [aria-pressed=true]').count(), 0); await duplo('[data-acao=proximo]'); assert.equal(await etapa(), 'Extra'); assert.ok(await p.locator('#folha').isVisible());
    await duplo('[data-acao=etapa-antes]'); assert.equal(await etapa(), 'Molho'); await duplo('[data-acao=etapa-antes]'); assert.equal(await etapa(), 'Ponto'); assert.equal(await p.locator('.opcoes [aria-pressed=true]').count(), 1);
    await p.waitForTimeout(700); await p.click('[data-acao=proximo]'); await p.waitForTimeout(700); await p.click('[data-acao=proximo]'); await p.waitForTimeout(700); await p.click('[data-acao=colocar]'); await p.locator('.ver').waitFor(); const antes = (await pedidos(dono)).length;
    await duplo('.ver'); assert.equal(await p.locator('dialog[data-tipo=sacola]').isVisible(), true, 'para na conferência'); assert.equal((await pedidos(dono)).length, antes); assert.deepEqual(t.erros, []); await t.ctx.close();
  }
});
test('nada fica fora da tela em pé, deitado, celular, letras grandes e modo baixo', async () => {
  const dono = await padaria();
  for (const [w, h] of [[1080, 1920], [768, 1024], [1366, 768], [1920, 1080], [360, 640], [844, 390]]) {
    const t = await totem(dono, a.base, { viewport: { width: w, height: h } }); const { p } = t;
    const conferir = async (onde: string) => { await assentar(p); const fora = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>(document.querySelector('dialog[open]') ? 'dialog[open] button' : 'button')].filter((b) => !b.closest('.categorias, [inert]')).map((b) => ({ r: b.getBoundingClientRect(), t: b.textContent })).filter((x) => x.r.width && (x.r.right > innerWidth + 1 || x.r.left < -1)).map((x) => x.t)); assert.deepEqual(fora, [], `${w}x${h} ${onde}`); };
    await conferir('início'); await p.click('.tocar'); await conferir('consumo'); await p.click('text=Para levar'); await p.click('[data-acao=acesso]'); for (const x of ['alcance', 'contraste', 'letra']) { const b = p.locator(`dialog [data-acao=${x}]`); if (await b.isVisible()) await b.click(); else assert.equal(x, 'alcance', 'só a tela baixa some, e só onde tudo já está ao alcance'); } await conferir('acessibilidade'); await p.click('dialog [data-acao=fechar-folha]'); await conferir('cardápio');
    if (h > 950 && h > w) assert.ok((await p.locator('.cartao').first().boundingBox())!.y > h * (h >= 1200 ? .38 : .28), 'tudo que se toca fica embaixo');
    await p.click('.cartao:has-text("Xis")'); await conferir('produto'); await p.click('.opcoes >> text=Ao ponto'); await p.locator('.pergunta:not(:has-text("Ponto"))').waitFor(); await conferir('segunda etapa'); await p.click('[data-acao=colocar]'); if (await p.locator('.ver').isVisible()) await p.click('.ver'); await conferir('sacola'); await p.locator('[data-acao=fechar-pedido]:visible').last().click(); await conferir('nome'); await p.waitForTimeout(650); await p.click('[data-acao=nome-ok]'); await p.locator('.fim .senha').waitFor(); assert.deepEqual(t.erros, []); await t.ctx.close();
  }
});
});
