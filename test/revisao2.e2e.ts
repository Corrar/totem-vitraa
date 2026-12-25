// Segunda revisão: o pedido que podia não chegar ao lojista e a tela que mostrava coisa velha.
import assert from 'node:assert/strict';
import { after, before, describe, it as test } from 'node:test';
import { ate, type Cliente, pdv, subir } from './ajuda.ts';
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
/** Segura o próximo pedido do cardápio até o teste soltar: na volta (padrão) ou ainda na ida. */
async function segurar(p: Awaited<ReturnType<typeof abrir>>['p'], naIda = false) {
  let soltar = () => {}, chegou = () => {}; const espera = new Promise<void>((ok) => { soltar = ok; }), pronta = new Promise<void>((ok) => { chegou = ok; });
  await p.route('**/api/totem/estado', async (r) => { if (naIda) { chegou(); await espera; } const x = await r.fetch(); if (!naIda) { chegou(); await espera; } await r.fulfill({ response: x }); }, { times: 1 }); return { soltar, pronta };
}

describe('segunda revisão', { concurrency: 3 }, () => {
test('recado aparece por cima da sacola aberta, e a lista não volta para o começo', async () => {
  const { d, novo } = await loja(); for (let i = 1; i <= 14; i++) await novo(`Item ${String(i).padStart(2, '0')}`, 500, i === 14 ? { estoque: 2 } : {});
  const t = await totem(d); const { p } = t; await p.click('.tocar'); for (let i = 1; i <= 14; i++) await p.click(`.cartao:has-text("Item ${String(i).padStart(2, '0')}")`); await p.click('.ver');
  // Com a folha ainda subindo, o navegador do teste rola a lista por conta própria para achar o botão.
  await p.locator('#folha').evaluate((e) => Promise.all(e.getAnimations().map((x) => x.finished)).then(() => 0));
  const ul = p.locator('#folha .tira .rola'); const rolagem = () => ul.evaluate((u) => u.scrollTop); await ul.evaluate((u) => { u.scrollTop = u.scrollHeight; }); await p.waitForTimeout(400); await ul.evaluate((u) => { u.scrollTop = u.scrollHeight; }); const y = await rolagem(); assert.ok(y > 0, 'a lista é comprida');
  const mais = p.locator('#folha li:has-text("Item 14") [data-acao="mais-um"]'); await mais.click(); assert.equal(await rolagem(), y); await mais.click(); await p.locator('#recado:has-text("restam 2")').waitFor();
  // O que está fora da folha não recebe toque, então elementFromPoint não serve: olha a cor que aparece na tela.
  await p.locator('#recado').evaluate(async (e) => { e.style.background = 'rgb(255, 0, 255)'; await Promise.all(e.getAnimations().map((x) => x.finished)); }); const q = (await p.locator('#recado').boundingBox())!; const foto = await p.screenshot({ clip: { x: q.x + q.width / 2, y: q.y + 5, width: 4, height: 4 }, animations: 'disabled' });
  assert.deepEqual(await p.evaluate(async (b) => { const i = await createImageBitmap(new Blob([new Uint8Array(b)], { type: 'image/png' })); const x = new OffscreenCanvas(4, 4).getContext('2d')!; x.drawImage(i, 0, 0); return [...x.getImageData(1, 1, 1, 1).data]; }, [...foto]), [255, 0, 255, 255]); await p.locator('#folha [role=status]:has-text("restam 2")').waitFor({ state: 'attached' }); assert.deepEqual(t.erros, []); await t.ctx.close();
});
test('leitor lento, com pausa no meio do código e antes do Enter, coloca o produto na sacola', async () => {
  const { d, novo } = await loja(); await novo('Café', 600, { codigo: '7891000100103' }); const t = await totem(d); const { p } = t;
  await p.keyboard.type('789100', { delay: 60 }); await new Promise((ok) => setTimeout(ok, 150)); await p.keyboard.type('0100103', { delay: 60 }); await new Promise((ok) => setTimeout(ok, 150)); await p.keyboard.press('Enter'); await p.locator('.ver:has-text("1 item")').waitFor(); await t.ctx.close();
});
test('sem o aviso ao vivo, o cardápio e a busca se atualizam sozinhos', async () => {
  const { d, novo } = await loja({ ociosidadeS: 600 }); const id = await novo('Pastel', 900); await novo('Suco', 500);
  const t = await totem(d); const { p } = t; await t.ctx.route('**/api/totem/eventos', (r) => r.abort()); await p.clock.install(); await p.reload(); await p.locator('.tocar').waitFor(); await p.click('.tocar');
  await muda(d, id, { preco: 1100 }); await p.clock.runFor(61_000); await p.locator('.cartao:has-text("Pastel"):has-text("11")').waitFor();
  await p.click('[data-acao=buscar]'); for (const c of 'PAS') await p.click(`.tecla[data-v=${c}]`); await p.locator('#achados .cartao:has-text("Pastel")').waitFor(); await muda(d, id, { disponivel: false }); await p.clock.runFor(61_000); await p.locator('#achados .cartao:has-text("Acabou")').waitFor();
  assert.equal(((await p.locator('#campo').textContent())!).trim().toUpperCase(), 'PAS'); await t.ctx.close();
});
test('mudança que chega no meio de uma busca não se perde', async () => {
  const { d, novo } = await loja(); const id = await novo('Pastel', 900); const t = await totem(d); const { p } = t; await p.click('.tocar'); await p.locator('.cartao').waitFor(); await new Promise((ok) => setTimeout(ok, 300));
  const s = await segurar(p); await muda(d, id, { preco: 1000 }); await s.pronta; await muda(d, id, { preco: 1300 }); await new Promise((ok) => setTimeout(ok, 300)); s.soltar(); await p.locator('.cartao:has-text("13")').waitFor(); await t.ctx.close();
});
test('rolagem feita pelo próprio totem não conta como gente: a tela parada pergunta', async () => {
  const { d, novo } = await loja({ ociosidadeS: 20 }); for (let i = 0; i < 30; i++) await novo(`Item ${i}`, 500);
  const t = await totem(d); const { p } = t; await p.clock.install(); await p.reload(); await p.locator('.tocar').waitFor(); await p.click('.tocar'); await p.locator('.cartao').first().waitFor();
  await p.clock.runFor(12_000); await p.locator('#vitrine').evaluate((v) => new Promise<void>((ok) => { v.addEventListener('scroll', () => ok(), { once: true }); v.scrollTop = 300; })); await p.clock.runFor(9_000); await p.locator('#ocioso').waitFor({ timeout: 3_000 }); await t.ctx.close();
});
test('escolha que virou obrigatória tira o item da sacola com aviso, em vez de o pedido ser recusado no fim', async () => {
  const { d, novo } = await loja(); const g = { nome: 'Ponto', min: 0, max: 1, opcoes: [{ nome: 'Mal passado', preco: 0 }] }; const id = await novo('Xis', 2000, { adicionais: [g] }); await novo('Suco', 500);
  const t = await totem(d); const { p } = t; await p.click('.tocar'); await p.click('.cartao:has-text("Xis")'); await p.click('[data-acao=colocar]'); await p.click('.cartao:has-text("Suco")'); await p.locator('.ver:has-text("2 itens")').waitFor();
  await muda(d, id, { adicionais: [{ ...g, min: 1 }] }); await p.locator('#recado:has-text("acabou ou mudou")').waitFor(); await p.locator('.ver:has-text("1 item")').waitFor(); await t.ctx.close();
});
test('cardápio que muda durante o Pix: nada muda na cobrança, e ao desistir o preço certo aparece', async () => {
  const cob = new Map<string, any>(); const mp = await pdv(({ metodo, caminho, corpo }) => {
    if (caminho === '/users/me') return { json: { id: 7, nickname: 'LOJA' } }; if (metodo === 'POST') { const c = { id: cob.size + 1, status: 'pending', transaction_amount: corpo.transaction_amount, point_of_interaction: { transaction_data: { qr_code: 'pix' } } }; cob.set(String(c.id), c); return { status: 201, json: c }; }
    const c = cob.get(caminho.split('/').pop()!); if (metodo === 'PUT') c.status = 'cancelled'; return { json: c };
  });
  const amb = await subir({ MERCADOPAGO_URL: mp.url }, true);
  try {
    const { d, novo } = await loja({}, amb); await d.ok('PUT', '/api/painel/pix', { token: 'APP_USR-1234567890123456' }); const id = await novo('Pastel', 900); const t = await totem(d, amb.base); const { p } = t; const c = await painel(d, amb.base);
    await p.click('.tocar'); await p.click('.cartao'); await p.click('.ver'); await p.click('dialog [data-acao=fechar-pedido]'); await p.locator('[data-acao=pagar][data-v=pix]').waitFor(); await new Promise((ok) => setTimeout(ok, 300));
    const g = await segurar(p, true); await muda(d, id, { descricao: 'x' }); await g.pronta; await p.click('[data-acao=pagar][data-v=pix]'); await p.locator('.pix .qr svg').waitFor(); await muda(d, id, { preco: 1200 }); g.soltar(); await new Promise((ok) => setTimeout(ok, 500));
    assert.match((await p.locator('.pix .valor').textContent())!, /9/); assert.equal(await p.locator('#recado:has-text("preço")').count(), 0); await c.p.reload(); await c.p.locator('.pedido:has-text("Esperando o Pix")').waitFor(); assert.equal(await c.p.locator('.pedido [data-a=cancelar]').count(), 0, 'com o cliente pagando, o painel não oferece o que o servidor recusa');
    await p.click('[data-acao=desistir]'); await p.locator('h1:has-text("Como você quer pagar?")').waitFor(); await p.locator('.valor:has-text("12")').waitFor(); await p.click('[data-acao=pagar][data-v=caixa]'); await p.locator('.fim .senha').waitFor();
    assert.deepEqual(t.erros, []); await c.ctx.close(); await t.ctx.close();
  } finally { await amb.fim(); await mp.fim(); }
});
test('painel: sessão vencida volta para a tela de entrar, e quem chegou no meio apita depois de entrar', async () => {
  const { d, novo } = await loja(); const id = await novo('Torta', 900); const t = await a.aparelho(d); const c = await painel(d); await pede(t, id, 900); await c.p.locator('.pedido:has-text("A001")').waitFor(); await ate(async () => (await c.p.evaluate('window.impressoes.length')) === 1);
  const email = (await d.ok('GET', '/api/painel/loja')).email; a.app.lojas.db.prepare('DELETE FROM sessoes WHERE loja_id = (SELECT id FROM lojas WHERE email = ?)').run(email); await pede(t, id, 900); await c.p.locator('.entrada').waitFor();
  await c.p.fill('[name=email]', email); await c.p.fill('[name=senha]', 'senha-bem-longa'); await c.p.click('.entrada .b.p'); await c.p.locator('.pedido:has-text("A002")').waitFor(); await ate(async () => (await c.p.evaluate('window.impressoes.length')) === 2);
  assert.match(await c.p.evaluate('window.impressoes[1]') as string, /A002/); await c.ctx.close();
});
test('painel: pedido que chega com a conexão ao vivo caída imprime quando ela volta, uma vez só', async () => {
  const { d, novo } = await loja(); const id = await novo('Torta', 900); const t = await a.aparelho(d); await pede(t, id, 900); let cai = true;
  const c = await painel(d, a.base, (x) => x.ctx.route('**/api/painel/eventos', (r) => (cai ? r.fulfill({ status: 503 }) : r.continue()))); await c.p.locator('.pedido:has-text("A001")').waitFor();
  await pede(t, id, 900); cai = false; await ate(async () => (await c.p.evaluate('window.impressoes.length')) as number > 0, 9_000); await pede(t, id, 900); await c.p.locator('.pedido:has-text("A003")').waitFor(); await ate(async () => (await c.p.evaluate('window.impressoes.length')) === 2);
  const im = await c.p.evaluate('window.impressoes') as string[]; assert.match(im[0], /A002/); assert.match(im[1], /A003/); await c.ctx.close();
});
test('painel: contagem que mudou se corrige ao abrir de novo; foto ruim não salva pela metade', async () => {
  const { d, novo } = await loja(); const id = await novo('Torta', 900, { estoque: 5 }); const c = await painel(d); const { p } = c; const t = await a.aparelho(d); await p.click('.menu >> text=Produtos'); await p.click('[data-editar]');
  await pede(t, id, 900); await p.fill('dialog [name=estoque]', '9'); await p.click('dialog >> text=Salvar'); await p.locator('dialog .falha:has-text("restar 4")').waitFor(); await p.click('dialog [data-fechar]'); await p.locator('.tag:has-text("Restam 4")').waitFor(); await p.click('[data-editar]'); assert.equal(await p.inputValue('dialog [name=estoque]'), '4');
  await p.fill('dialog [name=estoque]', '20'); await p.setInputFiles('dialog [name=foto]', { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('não é foto') }); await p.click('dialog >> text=Salvar'); await p.locator('dialog .falha:has-text("abrir essa foto")').waitFor();
  assert.equal((await d.ok('GET', '/api/painel/catalogo')).produtos[0].estoque, 4); await p.setInputFiles('dialog [name=foto]', []); await p.click('dialog >> text=Salvar'); await p.locator('.tag:has-text("Restam 20")').waitFor(); assert.deepEqual(c.erros, []); await c.ctx.close();
});
test('painel: o logo escolhido não apaga o que foi digitado, só vai para o totem ao salvar, e sai do mesmo jeito; busca e código continuam quando o catálogo muda', async () => {
  const { d, novo } = await loja(); await novo('Torta', 900); const suco = await novo('Suco', 500); const c = await painel(d); const { p } = c;
  await p.click('.menu >> text=Identidade visual'); await p.fill('[name=chamada]', 'Volte sempre'); const png = await p.locator('.menu').screenshot(), ver = async () => (await d.ok('GET', '/api/painel/loja')).config; await p.setInputFiles('[data-imagem=logo] input', { name: 'l.png', mimeType: 'image/png', buffer: png }); await p.locator('[data-imagem=logo] [data-ve] img').waitFor(); assert.equal(await p.inputValue('[name=chamada]'), 'Volte sempre'); assert.equal((await ver()).logo, null);
  await p.click('.id-salva >> text=Salvar'); await p.locator('[data-estado]:has-text("Salvo.")').waitFor(); assert.match((await ver()).logo, /^\/imagens\//); assert.equal((await ver()).chamada, 'Volte sempre'); await p.click('[data-tirar=logo]'); await p.click('.id-salva >> text=Salvar'); await p.locator('[data-estado]:has-text("Salvo.")').waitFor(); assert.equal((await ver()).logo, null); assert.equal((await ver()).chamada, 'Volte sempre');
  await p.click('.menu >> text=Produtos'); await p.fill('[type=search]', 'suc'); await muda(d, suco, { preco: 700 }); await p.locator('tr:has-text("7,00")').waitFor(); assert.equal(await p.inputValue('[type=search]'), 'suc'); assert.equal(await p.locator('tbody tr').count(), 1); assert.ok(await p.locator('[type=search]').evaluate((e) => e === document.activeElement));
  await p.click('.menu >> text=Aparelhos'); await p.fill('[name=codigo]', '12'); await muda(d, suco, { preco: 800 }); await new Promise((ok) => setTimeout(ok, 700)); assert.equal(await p.inputValue('[name=codigo]'), '12'); assert.deepEqual(c.erros, []); await c.ctx.close();
});
});
