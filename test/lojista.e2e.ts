// O dia a dia do lojista no painel: começar a loja, tirar do totem o que acabou, cadastrar rápido e usar tudo pelo celular.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { type Page } from 'playwright-core';
import { type Cliente } from './ajuda.ts';
import { a, abrir, desligar, ligar } from './navegador.ts';

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
before(ligar); after(desligar);
const CELULAR = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, MESA = { viewport: { width: 1366, height: 768 }, hasTouch: false };
async function painel(d: Cliente, pagina: string, opcoes = {}) { const t = await abrir(opcoes); await t.ctx.addCookies([...d.cookies].map(([name, value]) => ({ name, value, url: a.base }))); await t.p.goto(`${a.base}/painel/#/${pagina}`); await t.p.locator('.conteudo h1').waitFor(); return t; }
const produtosDe = async (d: Cliente) => (await d.ok('GET', '/api/painel/catalogo')).produtos;
const calado = (p: Page) => p.locator('#recado').waitFor({ state: 'hidden' });

test('primeiro acesso: o bloco guia até o primeiro pedido e some sozinho', async () => {
  const d = await a.loja('Começo'), { ctx, p, erros } = await painel(d, 'pedidos', CELULAR);
  await p.locator('.comeco:has-text("0 de 4")').waitFor(); assert.equal(await p.locator('.comeco li').count(), 4); assert.ok(await p.locator('.comeco >> text=Receber por Pix').isVisible());
  await p.click('.comeco >> text=Novo produto'); await p.fill('dialog [name=nome]', 'X-Tudo'); await p.fill('dialog [name=preco]', '20'); await p.click('dialog .rodape >> text="Salvar"'); await p.locator('.p-nome:has-text("X-Tudo")').waitFor();
  await p.click('.baixo >> text=Pedidos'); await p.locator('.comeco li.feito:has-text("Cadastre seus produtos")').waitFor(); await p.click('.comeco li:has-text("Ligue o totem") a');
  const t = a.cliente(), { codigo } = await t.ok('POST', '/api/vinculo', {}); await p.fill('.conteudo [name=codigo]', codigo); await p.click('button:text-is("Vincular")'); await p.locator('.vinculado:has-text("ligando")').waitFor(); await p.locator('.a-situacao:has-text("Ligando…")').waitFor(); assert.equal(await p.locator('text=visto nunca').count(), 0);
  // O totem abriu: a tela muda sem recarregar e sem ninguém tocar nela.
  await t.ok('GET', '/api/vinculo'); await t.ok('GET', '/api/totem/estado'); await p.locator('.vinculado:has-text("Pronto: Entrada está ligado.")').waitFor(); await p.locator('.a-situacao:has-text("Ligado")').waitFor(); assert.match(await p.locator('.vinculado').innerText(), /começam com A/);
  await p.click('text=Fazer um pedido de teste'); await p.locator('dialog:has-text("Esperando o pedido")').waitFor(); const [x] = await produtosDe(d);
  await t.ok('PUT', `/api/totem/pedidos/${randomUUID()}`, { itens: [{ produtoId: x.id, quantidade: 1 }], pagamento: 'caixa', totalVisto: 2000 }); await p.locator('dialog:has-text("Chegou!")').waitFor(); await p.click('dialog [data-fechar]');
  await p.locator('.pedido:has-text("A001")').waitFor(); await p.locator('.comeco').waitFor({ state: 'detached' }); await p.reload(); await p.locator('.pedido:has-text("A001")').waitFor(); assert.equal(await p.locator('.comeco').count(), 0, 'não volta'); assert.deepEqual(erros, []); await ctx.close();
});
test('produtos no celular: a ficha edita, a chave tira do totem, o filtro acha o que acabou e dá para desfazer', async () => {
  const d = await a.loja('Fichas'); for (const nome of ['X-Tudo', 'Suco', 'Torta']) await d.ok('POST', '/api/painel/produtos', { nome, preco: 1500, ...(nome === 'Torta' ? { estoque: 0 } : {}) });
  const { ctx, p, erros } = await painel(d, 'produtos', CELULAR), ficha = (n: string) => p.locator(`tbody tr:has-text("${n}")`), um = async (n: string) => (await produtosDe(d)).find((x: any) => x.nome === n);
  await p.locator('[data-acabou]:has-text("Acabou (1)")').waitFor(); const c = (await ficha('X-Tudo').locator('.chave').boundingBox())!; assert.ok(c.width >= 48 && c.height >= 48);
  await ficha('X-Tudo').locator('[data-disp]').click(); await p.locator('#recado:has-text("X-Tudo saiu do totem.")').waitFor(); assert.equal((await um('X-Tudo')).disponivel, 0); await ficha('X-Tudo').locator('text=Acabou').waitFor(); assert.equal(await p.locator('[data-acabou]').innerText(), 'Acabou (2)');
  await p.click('[data-acabou]'); assert.equal(await p.locator('tbody tr').count(), 2); assert.equal(await p.locator('[data-acabou]').getAttribute('aria-pressed'), 'true');
  await p.click('#recado >> text=Desfazer'); await p.locator('[data-acabou]:has-text("Acabou (1)")').waitFor(); assert.equal((await um('X-Tudo')).disponivel, 1); assert.equal(await p.locator('tbody tr').count(), 1, 'o filtro continua ligado');
  // O que zerou na contagem volta a vender sem contar, e desfazer devolve o zero.
  await ficha('Torta').locator('[data-disp]').click(); await p.locator('#recado:has-text("sem contar")').waitFor(); assert.equal((await um('Torta')).estoque, null); await p.click('#recado >> text=Desfazer'); await p.locator('[data-acabou]:has-text("Acabou (1)")').waitFor(); assert.equal((await um('Torta')).estoque, 0);
  await p.click('[data-acabou]'); const f = (await ficha('Suco').boundingBox())!; await p.touchscreen.tap(f.x + 150, f.y + f.height / 2); await p.locator('dialog h2:has-text("Suco")').waitFor(); assert.deepEqual(erros, []); await ctx.close();
});
test('formulário: adicional novo entra no máximo, escolha obrigatória fica em 1, e categoria nasce ali mesmo', async () => {
  const d = await a.loja('Formulário'), { ctx, p, erros } = await painel(d, 'produtos?novo', MESA); await p.locator('dialog [name=nome]').waitFor();
  await p.fill('[name=nome]', 'X-Bacon'); await p.fill('[name=preco]', '29,90'); await p.selectOption('[name=categoriaId]', { label: '+ Nova categoria' }); await p.fill('[name=categoriaNova]', 'Lanches');
  await p.click('[data-mais-grupo=pagos]'); const g = p.locator('.grupo').first(); await g.locator('[data-n]').fill('Adicionais');
  for (const [i, nome] of ['Bacon', 'Ovo', 'Queijo'].entries()) { if (i) await g.locator('[data-mais]').click(); await g.locator('[data-on]').nth(i).fill(nome); } await g.locator('[data-op]').first().fill('4,50');
  assert.equal(await g.locator('select').evaluate((s: HTMLSelectElement) => s.selectedOptions[0].text), 'quantas quiser'); assert.equal(await g.locator('.cod').first().isVisible(), false, 'código de barras só para quem usa');
  await p.click('[data-mais-grupo=escolha]'); const h = p.locator('.grupo').nth(1); await h.locator('[data-n]').fill('Ponto'); await h.locator('[data-on]').nth(0).fill('Ao ponto'); await h.locator('[data-on]').nth(1).fill('Bem passado');
  await p.click('text=Salvar e cadastrar outro'); await p.locator('#recado:has-text("X-Bacon já está no totem")').waitFor(); assert.equal(await p.inputValue('[name=nome]'), ''); assert.equal(await p.locator('[name=categoriaId]').evaluate((s: HTMLSelectElement) => s.selectedOptions[0].text), 'Lanches', 'a categoria segue para o próximo');
  // Mesmo nome de categoria, escrito de novo, não cria outra.
  await p.fill('[name=nome]', 'X-Ovo'); await p.fill('[name=preco]', '19'); await p.selectOption('[name=categoriaId]', { label: '+ Nova categoria' }); await p.fill('[name=categoriaNova]', 'lanches'); await p.click('dialog .rodape >> text="Salvar"'); await p.locator('tr:has-text("X-Ovo")').waitFor();
  const cat = await d.ok('GET', '/api/painel/catalogo'); assert.equal(cat.categorias.length, 1); assert.ok(cat.produtos.every((x: any) => x.categoria_id === cat.categorias[0].id));
  const [pagos, ponto] = cat.produtos.find((x: any) => x.nome === 'X-Bacon').adicionais; assert.deepEqual([pagos.min, pagos.max, pagos.opcoes.map((o: any) => o.preco)], [0, 3, [450, 0, 0]]); assert.deepEqual([ponto.min, ponto.max], [1, 1]);
  // Editar: a regra lida de volta é a mesma, e tirar opção baixa o máximo.
  await p.locator('tr:has-text("X-Bacon") [data-editar]').click(); await g.locator('summary').click(); await g.locator('[data-max]').fill('2'); await g.locator('[data-max]').blur(); assert.equal(await g.locator('select').evaluate((s: HTMLSelectElement) => s.selectedOptions[0].text), 'até 2'); await g.locator('.opcao [data-tira]').nth(2).click(); await g.locator('.opcao [data-tira]').nth(1).click(); assert.equal(await g.locator('[data-max]').inputValue(), '1');
  await p.click('dialog .rodape >> text="Salvar"'); await p.locator('dialog').waitFor({ state: 'hidden' }); assert.equal((await produtosDe(d)).find((x: any) => x.nome === 'X-Bacon').adicionais[0].max, 1); assert.deepEqual(erros, []); await ctx.close();
});
test('recado: some ao mudar de página, ao enviar formulário, e nunca fica junto de um erro', async () => {
  const d = await a.loja('Recado'); await d.ok('POST', '/api/painel/produtos', { nome: 'Suco', preco: 900 }); const { ctx, p } = await painel(d, 'produtos', MESA), recado = p.locator('#recado'); const pausar = async () => { await p.locator('[data-disp]').click(); await recado.waitFor(); };
  await pausar(); await p.evaluate(() => { location.hash = '#/aparelhos'; }); await p.locator('h1:has-text("Aparelhos")').waitFor(); assert.equal(await recado.isVisible(), false);
  await p.evaluate(() => { location.hash = '#/produtos'; }); await pausar(); await p.evaluate(() => { location.hash = '#/aparelhos'; }); await p.fill('.conteudo [name=codigo]', '000000'); await p.click('button:text-is("Vincular")'); await p.locator('.falha').waitFor(); assert.equal(await recado.isVisible(), false);
  await p.evaluate(() => { location.hash = '#/loja'; }); await p.click('[data-loja] .b.p'); await p.locator('#recado:has-text("Salvo")').waitFor(); await calado(p); await ctx.close();
});
test('barra de baixo: leva às páginas, mostra onde estou e guarda o resto em Mais', async () => {
  const d = await a.loja('Barra'), { ctx, p, erros } = await painel(d, 'pedidos', CELULAR), atual = p.locator('.baixo [aria-current=page]');
  assert.equal(await p.locator('.menu').isVisible(), false); assert.match(await atual.innerText(), /Pedidos/); await p.click('.baixo >> text=Números'); await p.locator('h1:has-text("Números")').waitFor(); assert.match(await atual.innerText(), /Números/);
  await p.click('.baixo button'); await p.locator('.folha-menu').waitFor(); for (const x of ['Aparelhos', 'Identidade visual', 'Pix', 'Conexão com o PDV', 'Promoções', 'Loja e atendimento', 'Sair']) assert.ok((await p.locator(`.folha-menu li > *:has-text("${x}")`).boundingBox())!.height >= 56, x);
  await p.click('.folha-menu >> text=Pix'); await p.locator('h1:has-text("Pix")').waitFor(); assert.equal(await p.locator('dialog').isVisible(), false); assert.match(await atual.innerText(), /Mais/);
  const link = p.locator('.passos a'); assert.equal(await link.getAttribute('target'), '_blank'); assert.match((await link.getAttribute('rel'))!, /noopener/);
  await p.click('.baixo button'); await p.click('.folha-menu >> text=Sair'); await p.locator('.entrada').waitFor(); assert.deepEqual(erros, []); await ctx.close();
});
test('dedo apressado, dois painéis e rede que cai: nada dobra, nada envelhece na tela e nada do que foi digitado se perde', async () => {
  const d = await a.loja('Apressada'); for (let i = 1; i <= 40; i++) await d.ok('POST', '/api/painel/produtos', { nome: `Produto ${String(i).padStart(2, '0')}`, preco: 100 * i });
  const { ctx, p, erros } = await painel(d, 'produtos', CELULAR), ficha = (n: string) => p.locator(`tbody tr:has-text("${n}")`), abrirFicha = (n: string) => ficha(n).locator('[data-editar]').click({ position: { x: 100, y: 40 } }), um = async (n: string) => (await produtosDe(d)).find((x: any) => x.nome === n);
  await p.route('**/api/painel/produtos**', async (r) => { if (r.request().method() !== 'GET') await new Promise((ok) => setTimeout(ok, 200)); await r.continue(); });
  // Toque duplo na chave vale um, e "Desfazer" desfaz mesmo.
  const s = ficha('Produto 03').locator('[data-disp]'); await s.click(); await s.click(); await p.locator('#recado:has-text("Produto 03 saiu do totem.")').waitFor(); await p.waitForTimeout(500); assert.equal((await um('Produto 03')).disponivel, 0); await p.click('#recado >> text=Desfazer'); await ficha('Produto 03').locator('text=À venda').waitFor(); assert.equal((await um('Produto 03')).disponivel, 1);
  // Os dois botões de salvar quase juntos: um produto só.
  await p.click('[data-novo]'); await p.fill('dialog [name=nome]', 'Único'); await p.fill('dialog [name=preco]', '5'); await p.evaluate(() => { for (const b of document.querySelectorAll<HTMLElement>('.rodape button')) b.click(); }); await p.locator('dialog').waitFor({ state: 'hidden' }); await ficha('Único').waitFor(); assert.equal((await produtosDe(d)).filter((x: any) => x.nome === 'Único').length, 1);
  // Salvou o 35: a lista continua onde estava.
  await p.evaluate(() => scrollTo(0, 2500)); await abrirFicha('Produto 35'); await p.fill('dialog [name=preco]', '7'); await p.click('dialog .rodape >> text="Salvar"'); await ficha('Produto 35').locator('text=R$ 7,00').waitFor(); assert.ok(await p.evaluate(() => scrollY) > 2000, 'não volta para o começo da lista');
  // "Apagar" e depois "Voltar", ou Esc: o formulário volta com o que foi escrito.
  await abrirFicha('Produto 35'); await p.fill('dialog [name=descricao]', 'com molho'); await p.click('dialog [data-apagar]'); await p.click('dialog >> text=Voltar'); assert.equal(await p.inputValue('dialog [name=descricao]'), 'com molho'); await p.click('dialog [data-apagar]'); await p.locator('dialog h2:has-text("Apagar")').waitFor(); await p.keyboard.press('Escape'); assert.equal(await p.inputValue('dialog [name=descricao]'), 'com molho');
  // Sem rede, o erro aparece inteiro, em cima dos botões; e o outro painel tirou um produto nesse meio-tempo.
  await d.ok('PATCH', `/api/painel/produtos/${(await um('Produto 34')).id}`, { disponivel: false }); await ctx.setOffline(true); await p.click('dialog .rodape >> text="Salvar"'); const f = p.locator('dialog .falha:has-text("Sem conexão")'); await f.waitFor(); const r = (await f.boundingBox())!; assert.ok(r.y > 0 && r.y + r.height <= (await p.locator('dialog .rodape button').first().boundingBox())!.y, 'não fica atrás do rodapé');
  await ctx.setOffline(false); await p.click('dialog [data-fechar]'); await ficha('Produto 34').locator('text=Acabou').waitFor();
  assert.ok(await p.locator('tbody tr').count() > 40); assert.deepEqual(erros, []); await ctx.close();
});
test('teste perdido e teclado: o pedido que chegou com a conexão caída comemora na volta, e a lista refeita não tira o foco', async () => {
  const d = await a.loja('Queda'), t = await a.aparelho(d), { id } = await d.ok('POST', '/api/painel/produtos', { nome: 'Suco', preco: 900 }); const { ctx, p } = await painel(d, 'aparelhos', MESA);
  await p.locator('[data-nome]').focus(); const u = a.cliente(), { codigo } = await u.ok('POST', '/api/vinculo', {}); await d.ok('POST', '/api/painel/aparelhos', { codigo, nome: 'Balcão' }); await u.ok('GET', '/api/vinculo'); await u.ok('GET', '/api/totem/estado'); await p.locator('.a-nome:has-text("Balcão")').waitFor(); assert.ok(await p.evaluate(() => document.activeElement?.matches('[data-nome]')), 'o foco fica em Renomear');
  // Só o aviso ao vivo é cortado: é o que se perde quando a rede cai por um instante.
  await p.addInitScript(() => { const O = EventSource; (window as any).EventSource = class extends O { constructor(x: string) { super(x); (window as any).fonte = this; } addEventListener(n: string, f: any) { super.addEventListener(n, (e) => { if (n !== 'pedido') f(e); }); } }; }); await p.goto('about:blank'); await p.goto(`${a.base}/painel/#/pedidos?teste`); await p.locator('dialog:has-text("Esperando o pedido")').waitFor();
  await t.ok('PUT', `/api/totem/pedidos/${randomUUID()}`, { itens: [{ produtoId: id, quantidade: 1 }], pagamento: 'caixa', totalVisto: 900 }); await p.evaluate(() => (window as any).fonte.onopen()); await p.locator('dialog:has-text("Chegou!")').waitFor(); await ctx.close();
});
test('as quatro telas: nada vaza para o lado, tudo se toca com o dedo e dá para ler', async () => {
  const d = await a.loja('Quatro telas'); await d.ok('POST', '/api/painel/produtos', { nome: 'X-Tudo da casa com cheddar e cebola', preco: 2990, codigo: '789', adicionais: [{ nome: 'Extra', min: 0, max: 2, opcoes: [{ nome: 'Bacon', preco: 400, codigo: '1' }, { nome: 'Ovo', preco: 200 }] }] }); await d.ok('POST', '/api/painel/produtos', { nome: 'Suco', preco: 900, disponivel: false }); await a.aparelho(d);
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 768], [1920, 1080]]) {
    const toque = width < 800, { ctx, p } = await painel(d, 'pedidos', { viewport: { width, height }, hasTouch: toque, isMobile: toque, reducedMotion: 'reduce' });
    const conferir = async (onde: string) => {
      await p.waitForTimeout(150); const x = await p.evaluate((toque) => { const j = document.querySelector('dialog[open]') ?? document.querySelector('.casca')!; return { larga: document.documentElement.scrollWidth - innerWidth, miudos: toque ? [...j.querySelectorAll<HTMLElement>('button, .b, .chave, .baixo a, label.marca')].map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ e, r }) => r.width && (r.height < 47.5 || r.width < 47.5) && !e.closest('.identidade, .pedidos')).map(({ e, r }) => `${e.outerHTML.slice(0, 80)} ${Math.round(r.width)}x${Math.round(r.height)}`) : [] }; }, toque);
      assert.ok(x.larga <= 0, `${onde} em ${width}: vaza ${x.larga}px`); assert.deepEqual(x.miudos, [], `${onde} em ${width}`);
      await p.evaluate(AXE); assert.deepEqual(await p.evaluate(`axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'], rules: { 'meta-viewport': { enabled: false } }, iframes: false }).then((r) => r.violations.flatMap((v) => v.nodes.map((n) => v.id + ' ' + n.target.join() + ' ' + (n.any[0]?.message ?? ''))))`), [], `${onde} em ${width}`);
    };
    for (const pagina of ['pedidos', 'produtos', 'aparelhos', 'pix', 'conexao', 'promocoes', 'loja']) { await p.goto(`${a.base}/painel/#/${pagina}`); await p.locator('.conteudo .bloco, .conteudo form').first().waitFor(); await conferir(pagina); }
    await p.goto(`${a.base}/painel/#/produtos`); await p.locator('tr:has-text("X-Tudo") [data-editar]').click(); await p.locator('dialog .grupo').waitFor(); await conferir('formulário'); const r = (await p.locator('dialog .rodape').boundingBox())!; assert.ok(r.y + r.height <= height + 1, 'o Salvar está sempre à vista'); await ctx.close();
  }
});
