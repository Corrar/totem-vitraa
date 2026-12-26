// A tela de Pedidos e a TV de senhas, com a loja cheia: por etapa, do mais antigo para o mais novo, e nada some sem aviso.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, describe, it as test } from 'node:test';
import { ate, type Cliente, uuid } from './ajuda.ts';
import { a, abrir, desligar, ligar, type Tela } from './navegador.ts';

before(ligar); after(desligar);
const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js'), MIN = 60_000, NOMES = ['Ana', 'João', 'Maximiliano', 'Zé', 'Beatriz'];
async function loja(config: object = {}) {
  const d = await a.loja('Lanchonete'); await d.ok('PATCH', '/api/painel/loja', config); const t = await a.aparelho(d);
  const id = (await d.ok('POST', '/api/painel/produtos', { nome: 'X-Tudo', preco: 2000, codigo: '789', adicionais: [{ nome: 'Extras', min: 0, max: 1, opcoes: [{ nome: 'Bacon', preco: 400 }] }] })).id, bacon = (await d.ok('GET', '/api/painel/catalogo')).produtos[0].adicionais[0].opcoes[0].id; let n = 0;
  /** `ha`: há quantos minutos foi feito. `pago`, `pronto`: há quantos minutos, ou nada. */
  const pedir = async (ha = 0, x: { pago?: number; pronto?: number } = {}) => { const pid = uuid(); const r = await t.ok('PUT', `/api/totem/pedidos/${pid}`, { itens: [{ produtoId: id, quantidade: 1, opcoes: [bacon] }], pagamento: 'caixa', totalVisto: 2400, consumo: 'levar', nome: NOMES[n++ % 5] }); const h = (m?: number) => (m === undefined ? null : Date.now() - m * MIN - 1000); a.app.lojas.db.prepare('UPDATE pedidos SET criado_em = ?, pago_em = ?, pronto_em = ?, chamado_em = ? WHERE id = ?').run(ha ? h(ha)! : Date.now(), h(x.pago), h(x.pronto), h(x.pronto), pid); return { id: pid, senha: r.senha as string }; };
  return { d, pedir };
}
async function painel(d: Cliente, width = 1366, height = 768) { const c = await abrir({ viewport: { width, height }, hasTouch: width < 1000 }); await c.ctx.addCookies([...d.cookies].map(([name, value]) => ({ name, value, url: a.base }))); await c.p.goto(`${a.base}/painel/`); await c.p.locator('.tela-pedidos').waitFor(); return c; }
async function tv(d: Cliente, width = 1920, height = 1080) { const c = await abrir({ viewport: { width, height }, hasTouch: false }); await c.p.goto(`${a.base}/senhas/`); await d.ok('POST', '/api/painel/aparelhos', { codigo: (await c.p.textContent('.codigo'))!.replace(/\D/g, ''), nome: 'TV' }); await c.p.locator('.prontos').waitFor(); return c; }
const naColuna = (c: Tela, k: string) => c.p.locator(`[data-etapa=${k}] .pedido .senha`).allTextContents();
const fim = async (...cs: Tela[]) => { for (const c of cs) { assert.deepEqual(c.erros, []); await c.ctx.close(); } };

describe('pedidos', { concurrency: 2 }, () => {
test('três colunas, o mais antigo primeiro; pedido novo entra no fim e não tira nada do lugar', async () => {
  const { d, pedir } = await loja(); const ps = []; for (const [ha, x] of [[30, { pago: 29 }], [16, { pago: 15 }], [5, { pago: 4 }], [12, {}], [8, {}], [25, { pago: 24, pronto: 6 }]] as const) ps.push((await pedir(ha, x)).senha);
  const c = await painel(d), { p } = c; await p.locator('[data-etapa=preparar] .pedido').nth(2).waitFor();
  assert.deepEqual([await naColuna(c, 'receber'), await naColuna(c, 'preparar'), await naColuna(c, 'chamados')], [[ps[3], ps[4]], [ps[0], ps[1], ps[2]], [ps[5]]]); assert.deepEqual(await p.locator('.etapa h2 b').allTextContents(), ['2', '3', '1']);
  // A demora aparece escrita, e não só na cor.
  assert.deepEqual((await p.locator('.tempo').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()), ['há 12 min', 'há 8 min', 'há 29 min atrasado', 'há 15 min demorando', 'há 4 min', 'há 6 min chamado']);
  const b = p.locator('[data-etapa=receber] [data-a=receber]').first(), antes = await b.boundingBox(); await p.evaluate('window.cartao = document.querySelector("[data-etapa=receber] .pedido")'); const novo = await pedir(); await p.locator(`.pedido:has-text("${novo.senha}")`).waitFor();
  assert.deepEqual(await b.boundingBox(), antes); assert.equal(await p.evaluate('window.cartao.isConnected && window.cartao === document.querySelector("[data-etapa=receber] .pedido")'), true, 'o cartão é o mesmo, não foi redesenhado'); assert.deepEqual(await naColuna(c, 'receber'), [ps[3], ps[4], novo.senha]);
  // Cada coluna rola sozinha: a página inteira cabe na tela.
  assert.equal(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight), true); await fim(c);
});
test('um botão por etapa; receber, chamar e entregar oferecem Desfazer, e a TV volta junto', async () => {
  const { d, pedir } = await loja(); const { senha } = await pedir(3); const t = await tv(d, 1366, 768), c = await painel(d), { p } = c; const desfazer = p.locator('.desfazer button');
  await p.click('text=Recebi R$ 24,00'); await p.locator('.desfazer:has-text("recebido")').waitFor(); await t.p.locator(`.fazendo >> text=${senha}`).waitFor(); await desfazer.click(); await p.locator('[data-etapa=receber] .pedido').waitFor(); await t.p.locator(`.fazendo >> text=${senha}`).waitFor({ state: 'detached' });
  await p.waitForTimeout(450); await p.click('[data-a=receber]'); await p.locator('[data-etapa=preparar] .pedido').waitFor(); await p.waitForTimeout(450); await p.click('text=Pronto: chamar'); await t.p.locator(`.chamada >> text=${senha}`).waitFor();
  // Desfez no meio da chamada: a TV cala e devolve a senha para o preparo.
  await p.click('.desfazer:has-text("chamado") button'); await t.p.locator(`.fazendo >> text=${senha}`).waitFor({ timeout: 3_000 }); assert.equal(await t.p.locator('.chamada').count(), 0);
  await p.waitForTimeout(450); await p.click('[data-a=pronto]'); await t.p.locator(`.chamada >> text=${senha}`).waitFor(); await p.locator('[data-etapa=chamados] .pedido').waitFor(); await p.waitForTimeout(450); await p.click('text=Entregue'); await p.locator('.encerrados summary:has-text("1")').waitFor(); assert.equal(await p.locator('.etapa .pedido').count(), 0);
  await p.click('.desfazer:has-text("concluído") button'); await p.locator('[data-etapa=chamados] .pedido').waitFor(); await t.p.locator(`.prontos >> text=${senha}`).waitFor(); assert.equal(await p.locator('.desfazer').count(), 0); await fim(t, c);
});
test('não pago só conclui pelo Mais e com confirmação; o recado de desfazer sai sozinho', async () => {
  const { d, pedir } = await loja(); const { senha } = await pedir(2); const c = await painel(d), { p } = c; await p.locator('.pedido').waitFor();
  assert.deepEqual((await p.locator('.pedido button').allTextContents()), ['Recebi R$ 24,00'.replace(' 2', '\u00a02'), 'Mais']); await p.click('[data-mais]'); await p.click('text=Concluir sem receber'); await p.locator('dialog:has-text("Este pedido não foi pago. Concluir mesmo assim?")').waitFor(); await p.click('dialog >> text=Voltar'); assert.equal((await d.ok('GET', '/api/painel/pedidos')).pedidos[0].estado, 'confirmado');
  await p.waitForTimeout(450); await p.click('text=Concluir sem receber'); await p.waitForTimeout(450); await p.click('dialog [data-ok]'); await p.locator(`.desfazer:has-text("${senha} concluído")`).waitFor(); await p.locator('.desfazer').waitFor({ state: 'detached', timeout: 10_000 }); await p.click('.encerrados summary'); await p.locator('.feito:has-text("Não foi pago")').waitFor(); await fim(c);
});
test('celular: abre em Preparar, abas de 48px presas no topo, e o toque duplo não pega o pedido seguinte', async () => {
  const { d, pedir } = await loja(); for (let i = 9; i > 0; i--) await pedir(i, i % 3 ? { pago: i } : {}); const c = await painel(d, 390, 844), { p } = c; await p.locator('[data-etapa=preparar] .pedido').first().waitFor();
  assert.equal(await p.locator('.abas [aria-pressed=true]').innerText(), 'Preparar 6'); assert.equal(await p.locator('.pedido:visible').count(), 6); await p.mouse.wheel(0, 900); await ate(async () => (await p.locator('.abas').boundingBox())!.y === 0);
  await p.locator('[data-etapa=preparar] [data-mais]').first().click(); const pequenos = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.tela-pedidos button, .tela-pedidos summary')].map((b) => ({ t: b.textContent, r: b.getBoundingClientRect() })).filter((x) => x.r.width && (x.r.height < 47.9 || x.r.width < 48 || x.r.right > innerWidth)).map((x) => x.t)); assert.deepEqual(pequenos, []); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
  const [cod, can] = [(await p.locator('[data-a=codigos]:visible').boundingBox())!, (await p.locator('[data-a=cancelar]:visible').boundingBox())!]; assert.ok(can.y - cod.y - cod.height >= 16, 'Cancelar longe dos outros'); await p.locator('[data-mais]:visible').first().click();
  await p.click('.abas >> text=A receber'); assert.equal(await p.locator('.pedido:visible').count(), 3); const b = p.locator('[data-a=receber]:visible').first(); await b.scrollIntoViewIfNeeded(); const q = (await b.boundingBox())!; await p.mouse.click(q.x + 40, q.y + 20); await p.waitForTimeout(250); await p.mouse.click(q.x + 40, q.y + 20); await p.waitForTimeout(500);
  assert.equal((await d.ok('GET', '/api/painel/pedidos')).pedidos.filter((x: any) => !x.pago).length, 2); await fim(c);
});
test('varejo: sem etapa de preparo, só A receber e Entregar; dia passado mostra os encerrados', async () => {
  const { d, pedir } = await loja({ modo: 'varejo' }); const x = await pedir(4), y = await pedir(3, { pago: 2 }); const c = await painel(d), { p } = c; await p.locator('.pedido').nth(1).waitFor(); assert.deepEqual([await naColuna(c, 'receber'), await naColuna(c, 'entregar'), await p.locator('.etapa').count()], [[x.senha], [y.senha], 2]); assert.equal(await p.locator('text=/chamar/i').count(), 0);
  await p.click('[data-a=receber]'); await p.locator('[data-etapa=entregar] .pedido').nth(1).waitFor(); await p.waitForTimeout(450); await p.click('text=Entregue'); await p.locator('.desfazer:has-text("concluído")').waitFor(); await p.locator('.encerrados summary').waitFor();
  a.app.lojas.db.prepare(`UPDATE pedidos SET dia = '2026-01-02', estado = 'concluido' WHERE id IN (?, ?)`).run(x.id, y.id); await p.fill('[type=date]', '2026-01-02'); await p.locator('.encerrados summary:has-text("02/01")').waitFor(); await p.locator('.feito').nth(1).waitFor(); await p.locator('text=não ficou nenhum pedido aberto').waitFor(); await fim(c);
});
test('pedido que o PDV recusou fica acima de tudo, com o motivo e os botões; contraste e nomes conferidos', async () => {
  const { d, pedir } = await loja(); await pedir(30, { pago: 25 }); await pedir(14, { pago: 13 }); const x = await pedir(6, { pago: 5 }); await pedir(9, { pago: 8, pronto: 2 }); a.app.lojas.db.prepare(`UPDATE pedidos SET envio = 'falhou', erro = 'Produto <b> sem preço' WHERE id = ?`).run(x.id);
  for (const [w, h] of [[1366, 768], [390, 844], [768, 1024], [1920, 1080]]) {
    const c = await painel(d, w, h), { p } = c; await p.locator(`.parado:has-text("${x.senha}"):has-text("Produto <b> sem preço")`).waitFor(); assert.ok((await p.locator('.parado').boundingBox())!.y < (await p.locator('.quadro').boundingBox())!.y); await p.waitForTimeout(300);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.pedido')].filter((e) => e.scrollWidth > e.clientWidth + 1).length), 0); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.evaluate(await (await import('node:fs/promises')).readFile(AXE, 'utf8')); const v = await p.evaluate(`axe.run('.tela-pedidos', { runOnly: ['wcag2a', 'wcag2aa'] }).then((r) => r.violations.flatMap((v) => v.nodes.map((n) => v.id + ' ' + n.target)))`); assert.deepEqual(v, [], `${w}x${h}`);
    if (w === 390) { await p.click('.parado [data-a=ja-esta-no-pdv]'); await p.locator('.parado').waitFor({ state: 'detached' }); a.app.lojas.db.prepare(`UPDATE pedidos SET envio = 'falhou', erro = 'Produto <b> sem preço' WHERE id = ?`).run(x.id); } await fim(c);
  }
});
test('TV cheia: oito prontas com nome cabem inteiras; mais que isso vira "e mais", sem cortar ninguém', async () => {
  const { d, pedir } = await loja(); for (let i = 0; i < 8; i++) await pedir(20, { pago: 18, pronto: i + 1 }); for (let i = 0; i < 12; i++) await pedir(10, { pago: 9 });
  const cortadas = (c: Tela) => c.p.evaluate(() => [...document.querySelectorAll('section li')].filter((l) => { const s = l.closest('section')!.getBoundingClientRect(), r = l.getBoundingClientRect(); return r.bottom > s.bottom || r.right > s.right || [...l.children].some((e) => e.classList.contains('senha') && e.scrollWidth > l.clientWidth + 1); }).map((l) => l.textContent));
  const cs = []; for (const [w, h] of [[1920, 1080], [1366, 768]]) { const c = await tv(d, w, h); cs.push(c); await c.p.waitForTimeout(400); assert.equal(await c.p.locator('.prontos li:not(.mais)').count(), 8, `${w}x${h}`); assert.equal(await c.p.locator('li.mais').count(), 0); assert.deepEqual(await cortadas(c), []); }
  for (const [w, h] of [[768, 1024], [390, 844]]) { const c = await tv(d, w, h); cs.push(c); await c.p.waitForTimeout(400); assert.deepEqual(await cortadas(c), [], `${w}x${h}`); }
  for (let i = 0; i < 4; i++) await pedir(20, { pago: 18, pronto: 12 + i }); for (let i = 0; i < 20; i++) await pedir(8, { pago: 7 });
  for (const c of cs) { await c.p.reload(); await c.p.locator('.prontos li.mais').waitFor(); await c.p.waitForTimeout(400); await c.p.evaluate(() => document.fonts.ready.then(() => 1)); await c.p.waitForTimeout(150); const conta = async (s: string, total: number) => assert.equal(await c.p.evaluate((x) => document.querySelectorAll(`${x} li:not(.mais)`).length + Number(/\d+/.exec(document.querySelector(`${x} li.mais b`)!.textContent!)![0]), s), total, s); await conta('.prontos', 12); await conta('.fazendo', 32); await c.p.locator('text=confira no balcão').waitFor(); assert.deepEqual(await cortadas(c), []); }
  // A faixa do som aparece depois da lista e toma o lugar da última fileira: a conta do que cabe é refeita na hora, sem esperar a rede.
  const lenta = cs[3]!; await lenta.p.route(/estado\?som=0/, async (r) => { await new Promise((ok) => setTimeout(ok, 3_000)); await r.continue().catch(() => undefined); }); await lenta.p.reload(); await lenta.p.locator('#som').waitFor(); await lenta.p.waitForTimeout(300); assert.deepEqual(await cortadas(lenta), [], 'a faixa do som chegou');
  await fim(...cs);
});
test('TV: o som liga pelo OK do controle, a faixa não cobre senha, e o painel mostra a TV muda', async () => {
  const { d, pedir } = await loja(); await pedir(9, { pago: 8 }); const c = await painel(d), t = await tv(d); const som = t.p.locator('#som'); await som.waitFor(); assert.match(await som.innerText(), /OK no controle/);
  assert.ok((await som.boundingBox())!.y >= (await t.p.locator('.fazendo').boundingBox())!.y + (await t.p.locator('.fazendo').boundingBox())!.height - 1, 'fora da coluna'); await ate(() => t.p.evaluate(() => document.activeElement?.id === 'som')); await c.p.locator('.etapa .tag:has-text("TV sem som")').waitFor();
  await t.p.keyboard.press('Enter'); await som.waitFor({ state: 'hidden' }); await c.p.locator('.etapa .tag:has-text("TV sem som")').waitFor({ state: 'detached' }); await fim(c, t);
});
test('dois painéis, rede lenta e rede caída: o toque nunca pega o pedido que subiu, e a tela não mente', async () => {
  const { d, pedir } = await loja(); const ps = []; for (let i = 8; i > 0; i--) ps.push(await pedir(i, { pago: i })); const um = await painel(d), outro = await painel(d, 390, 844), { p } = um; const pronto = (c: Tela) => c.p.locator('[data-etapa=preparar] [data-a=pronto]').first();
  const faltam = async () => (await d.ok('GET', '/api/painel/pedidos')).pedidos.filter((x: any) => !x.prontoEm && x.estado === 'confirmado').length; await pronto(um).waitFor(); await pronto(outro).waitFor();
  // O outro painel chamou o primeiro pedido, e o seguinte subiu para debaixo do dedo daqui.
  const q = (await pronto(um).boundingBox())!;
  /** Dentro da página, para não depender da pressa do robô: assim que o primeiro cartão sair, toca `ms` depois no mesmo lugar. */
  const tocarQuandoSubir = (ms: number) => p.evaluate(([x, y, ms]) => { const w = window as any; w.pegou = null; const col = document.querySelector('[data-etapa=preparar] .pedidos')!, saiu = col.firstElementChild!; new MutationObserver((_m, o) => { if (saiu.isConnected) return; o.disconnect(); setTimeout(() => { const b = document.elementFromPoint(x!, y!) as HTMLElement; w.pegou = b.dataset.a; b.click(); }, ms); }).observe(col, { childList: true }); }, [q.x + 40, q.y + 20, ms]), pegou = () => ate(() => p.evaluate(() => (window as any).pegou === 'pronto'));
  await tocarQuandoSubir(0);
  await pronto(outro).click(); await p.locator('[data-etapa=chamados] .pedido').waitFor(); await pegou(); await p.waitForTimeout(500); assert.equal(await faltam(), 7);
  // Rede lenta: o segundo toque vem bem depois do primeiro, mas logo que a lista andou.
  await p.route('**/pronto', async (r) => { await new Promise((ok) => setTimeout(ok, 800)); await r.continue(); }); await tocarQuandoSubir(250); await p.mouse.click(q.x + 40, q.y + 20); await p.locator('[data-etapa=chamados] .pedido').nth(1).waitFor(); await pegou(); await p.waitForTimeout(1_100); assert.equal(await faltam(), 6); await p.unroute('**/pronto');
  await p.mouse.click(q.x + 40, q.y + 20); await p.locator('[data-etapa=chamados] .pedido').nth(2).waitFor(); assert.equal(await faltam(), 5, 'passado o susto, o toque vale');
  // Ctrl+Z faz o mesmo que o botão do recado.
  await p.locator('.desfazer').waitFor(); await p.keyboard.press('Control+z'); await p.locator('.desfazer').waitFor({ state: 'detached' }); await ate(async () => (await faltam()) === 6); await ate(async () => (await naColuna(um, 'chamados')).length === 2);
  // Uma resposta antiga que chega atrasada não devolve o pedido para a coluna de antes.
  let segura = true; await p.route('**/api/painel/pedidos', async (r) => { if (!segura) return r.continue(); segura = false; const velha = await r.fetch(); await new Promise((ok) => setTimeout(ok, 1_500)); await r.fulfill({ response: velha }); }); await pedir(0, { pago: 0 }); await ate(() => !segura);
  await p.waitForTimeout(300); await pronto(um).click(); await p.locator('[data-etapa=chamados] .pedido').nth(2).waitFor(); await p.waitForTimeout(1_700); assert.equal((await naColuna(um, 'chamados')).length, 3); await p.unroute('**/api/painel/pedidos');
  // Sem rede, a tela diz; voltou, o aviso sai.
  await um.ctx.setOffline(true); await pronto(um).click(); await p.locator('[data-rede]:visible').waitFor(); await p.locator('#recado:has-text("Sem conexão")').waitFor(); assert.equal(await pronto(um).isEnabled(), true); await um.ctx.setOffline(false); await p.locator('[data-rede]').waitFor({ state: 'hidden', timeout: 15_000 }); assert.equal(await faltam(), 6);
  // Toque duplo em Cancelar: a pergunta abre por cima, e o segundo toque não responde por ninguém.
  const m = outro.p; await m.waitForTimeout(500); await m.click('[data-etapa=preparar] [data-mais] >> nth=0'); const can = m.locator('[data-a=cancelar]:visible'); await can.click(); const alvo = (await m.locator('dialog [data-ok]').boundingBox())!; await m.waitForTimeout(450); await m.click('dialog >> text=Voltar');
  await can.evaluate((e, y) => { /* folga para o botão poder parar embaixo da pergunta */ document.body.style.paddingBlock = '100vh'; const r = e.getBoundingClientRect(); scrollBy(0, r.top + r.height / 2 - y); }, alvo.y + 22); const c = (await can.boundingBox())!, [cx, cy] = [alvo.x + 60, c.y + 24]; await m.mouse.click(cx, cy); await m.locator('dialog [data-ok]').waitFor(); assert.equal(await m.evaluate(([x, y]) => Boolean((document.elementFromPoint(x!, y!) as HTMLElement).closest('[data-ok]')), [cx, cy]), true, 'o botão da pergunta caiu no mesmo lugar'); await m.mouse.click(cx, cy); await m.waitForTimeout(500); assert.equal(await m.locator('dialog[open]').count(), 1); assert.equal((await d.ok('GET', '/api/painel/pedidos')).pedidos.filter((x: any) => x.estado === 'cancelado').length, 0);
  await m.mouse.click(cx, cy); await m.locator('dialog[open]').waitFor({ state: 'detached' }); await ate(async () => (await d.ok('GET', '/api/painel/pedidos')).pedidos.some((x: any) => x.estado === 'cancelado')); await fim(um, outro);
});
test('nada sai do cartão nem da TV: nome, preço e espera compridos, e poucas senhas prontas na tela pequena', async () => {
  const { d, pedir } = await loja({ nome: 'Lanchonete e Hamburgueria do Seu Antônio Carlos' }); const x = await pedir(150, { pago: 135 }), y = await pedir(40, { pago: 39, pronto: 3 }), z = await pedir(30, { pago: 29, pronto: 9 }), w = await pedir(1600);
  a.app.lojas.db.prepare('UPDATE pedidos SET nome = ?, total = 90009441, itens = json_set(itens, ?, ?) WHERE id IN (?, ?)').run('Wolfeschlegelsteinhausenbergerdorff', '$[0].nome', 'Hambúrguer com Supercalifragilisticoespialidosíssimo molho da casa', x.id, w.id);
  for (const [L, A] of [[390, 844], [768, 1024], [1100, 700], [1366, 768], [1920, 1080]]) {
    const c = await painel(d, L, A); await c.p.locator('.pedido:visible').first().waitFor(); await c.p.waitForTimeout(200); await c.p.locator('[data-mais]:visible').first().click();
    assert.deepEqual(await c.p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.quadro .pedido *')].filter((e) => { const r = e.getBoundingClientRect(), k = e.closest('.pedido')!, q = k.getBoundingClientRect(), s = getComputedStyle(k); return r.width && (r.right > q.right - parseFloat(s.paddingRight) + .5 || r.left < q.left + parseFloat(s.paddingLeft) - .5); }).map((e) => e.className || e.tagName)), [], `${L}x${A}`); assert.equal(await c.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await fim(c);
  }
  const t = await tv(d, 390, 844); await t.p.waitForTimeout(400); assert.deepEqual(await t.p.locator('.prontos .senha').allTextContents(), [y.senha, z.senha], 'as duas cabem: ninguém vira "e mais 1"'); assert.equal(await t.p.locator('li.mais').count(), 0);
  const [lg, al] = await t.p.evaluate(() => { const s = getComputedStyle(document.querySelector('header strong')!, '::before'); return [parseFloat(s.width), parseFloat(s.height)]; }); assert.ok(Math.abs(lg! - al!) < 1, `a letra da loja fica quadrada: ${lg}x${al}`); await fim(t);
});
});
