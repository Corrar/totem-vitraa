// O que a tela promete a quem usa: dá para ler, dá para alcançar, nada tapa os botões e sempre se sabe em que passo está.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { after, before, describe, it as test } from 'node:test';
import type { Page } from 'playwright-core';
import { type Cliente, pdv, subir } from './ajuda.ts';
import { a, assentar, desligar, ligar, totem } from './navegador.ts';

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
before(ligar); after(desligar);
/** Uma loja por teste: cada uma tem o seu limite de aparelhos vinculados por hora. */
async function praca(): Promise<Cliente> {
  const dono = await a.loja('Lanchonete da Praça do Mercado');
  const sec = async (nome: string) => (await dono.ok('POST', '/api/painel/categorias', { nome })).id as string; const [lanches, bebidas] = [await sec('Lanches'), await sec('Bebidas')];
  const novo = (nome: string, preco: number, categoriaId: string, resto = {}) => dono.ok('POST', '/api/painel/produtos', { nome, preco, categoriaId, ...resto });
  await novo('Xis especial', 2590, lanches, { destaque: true, descricao: 'Hambúrguer, queijo, bacon e cebola na chapa', adicionais: [{ nome: 'Ponto da carne', min: 1, max: 1, opcoes: [{ nome: 'Ao ponto', preco: 0 }, { nome: 'Bem passado', preco: 0 }] }, { nome: 'Extras', min: 0, max: 2, opcoes: [{ nome: 'Bacon', preco: 450 }, { nome: 'Ovo', preco: 250 }] }] });
  for (let i = 1; i <= 12; i++) await novo(`Misto ${i}`, 900 + i, lanches, { estoque: i === 3 ? 2 : i === 4 ? 0 : null, etiquetas: i === 5 ? ['vegano'] : [] });
  for (const n of ['Suco de laranja', 'Guaraná lata', 'Água com gás']) await novo(n, 700, bebidas, { destaque: true });
  return dono;
}

describe('acessível e guiado', { concurrency: 2 }, () => {
/** Contraste, nomes, papéis e estrutura: as regras WCAG 2.1 A e AA. */
async function axe(p: Page, onde: string, falhas: string[]) {
  await p.waitForTimeout(700); await assentar(p); await p.evaluate(AXE);
  const r = await p.evaluate(`axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'], rules: { 'meta-viewport': { enabled: false } } }).then((r) => r.violations.map((v) => v.id + ': ' + v.nodes.map((n) => n.target.join(' ') + ' — ' + (n.any[0]?.message ?? n.all[0]?.message ?? n.none[0]?.message ?? '')).join(' | ')))`) as string[];
  falhas.push(...r.map((x) => `${onde}: ${x}`));
}
/** Tudo o que se toca, fora do que rola, está inteiro na tela, com pelo menos 44 px e sem nada na frente. */
async function alcancavel(p: Page, onde: string, falhas: string[]) {
  // Com a máquina carregada, a folha ainda pode estar abrindo depois do tempo: mede só quando ela assentar.
  // E no ritmo de gente: antes de 600 ms, tocar no mesmo lugar conta como toque duplo, e o totem segura.
  await p.waitForTimeout(650); await assentar(p);
  const ruins = await p.evaluate(() => { const raiz = document.querySelector('dialog[open]') ?? document; const ruins: string[] = [];
    for (const b of raiz.querySelectorAll<HTMLElement>('button')) {
      if (b.closest('[inert]')) continue; // é o que está saindo de cena
      const r = b.getBoundingClientRect(); if (!r.width) continue; const nome = (b.getAttribute('aria-label') ?? b.textContent ?? '').trim().slice(0, 40);
      if (!b.matches('.tecla') && (r.width < 44 || r.height < 43.5)) ruins.push(`${nome}: ${Math.round(r.width)}x${Math.round(r.height)}`);
      let rola = false; for (let x = b.parentElement; x && x !== document.body; x = x.parentElement) if (/(auto|scroll)/.test(getComputedStyle(x).overflowY) && x.scrollHeight > x.clientHeight + 1) rola = true; else if (x.closest('.combina') && x.scrollWidth > x.clientWidth + 1) rola = true; /* no celular, as sugestões correm de lado */
      if ((rola && !b.matches('.acoes .principal, .ver')) || b.closest('.categorias')) continue;
      if (r.top < -1 || r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) { ruins.push(`${nome}: fora da tela`); continue; }
      const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (e && !b.contains(e) && !e.closest('#recado')) ruins.push(`${nome}: tapado por ${e.className || e.tagName}`);
    } return ruins; });
  falhas.push(...ruins.map((x) => `${onde}: ${x}`));
}
const letra = (p: Page, sel: string) => p.locator(sel).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
async function comJeito(p: Page, jeitos: string[]) { await p.click('[data-acao=acesso]'); for (const j of jeitos) await p.click(`dialog [data-acao=${j}]`); }

const caminho = async (p: Page, olhar: (onde: string) => Promise<void>) => {
  await olhar('início'); await p.click('.tocar'); await olhar('consumo'); await p.click('[data-v=levar]'); await olhar('cardápio vazio'); await p.click('.cartao:has-text("Xis")'); await olhar('produto');
  await p.click('[data-acao=proximo]'); await p.click('.opcoes >> text=Ao ponto'); /* só cabe um: passa sozinho */ await p.locator('.pergunta:not(:has-text("Ponto"))').waitFor(); await olhar('segunda etapa'); await p.click('.opcoes >> text=Bacon'); await p.click('[data-acao=colocar]'); await p.locator('#recado:not([hidden])').waitFor(); await olhar('cardápio com sacola');
  await p.click('[data-acao=cancelar]'); await olhar('cancelar'); await p.click('dialog [data-acao=fechar-folha]'); await p.click('[data-acao=buscar]'); for (const c of 'MI') await p.click(`.tecla[data-v=${c}]`); await olhar('busca'); await p.click('.digita >> [data-acao=cardapio]');
  const naFolha = await p.locator('.ver').isVisible(); /* com a folha, as sugestões vão dentro dela; com a sacola ao lado, são uma tela */ if (naFolha) { await p.click('.ver'); await olhar('sacola'); } await p.locator('[data-acao=fechar-pedido]:visible').last().click(); if (!naFolha) { await p.locator('.sugestoes').waitFor(); await olhar('sugestões'); await p.click('[data-acao=sugestoes-ok]'); } await p.click('.tecla[data-v=A]'); await olhar('nome'); await p.click('[data-acao=nome-ok]'); await p.locator('.fim .senha').waitFor(); await olhar('fim');
};
test('as telas passam nas regras WCAG AA: normal, contraste e letra maior', async () => {
  const dono = await praca(), falhas: string[] = []; await Promise.all([[], ['contraste'], ['letra']].map(async (jeitos) => { const t = await totem(dono); const { p } = t; if (jeitos.length) { await comJeito(p, jeitos); await axe(p, `${jeitos} painel`, falhas); await p.click('dialog [data-acao=fechar-folha]'); } await caminho(p, (onde) => axe(p, `${jeitos} ${onde}`, falhas)); assert.deepEqual(t.erros, []); await t.ctx.close(); })); assert.deepEqual(falhas, []);
});
test('em todo aparelho e em todo jeito de usar, os botões estão inteiros, grandes e livres', async () => {
  const dono = await praca(), falhas: string[] = []; const casos: [number, number, string[]][] = [[1080, 1920, []], [1080, 1920, ['letra', 'alcance']], [768, 1024, ['letra']], [1366, 768, []], [1366, 768, ['letra']], [1920, 1080, ['letra']], [390, 844, []], [360, 640, ['letra']], [844, 390, []]];
  for (let i = 0; i < casos.length; i += 3) await Promise.all(casos.slice(i, i + 3).map(async ([width, height, jeitos]) => { const t = await totem(dono, a.base, { viewport: { width, height } }); const { p } = t; if (jeitos.length) { await comJeito(p, jeitos); await alcancavel(p, `${width}x${height} ${jeitos} painel`, falhas); await p.click('dialog [data-acao=fechar-folha]'); } await caminho(p, (onde) => alcancavel(p, `${width}x${height} ${jeitos} ${onde}`, falhas)); await t.ctx.close(); })); assert.deepEqual(falhas, []);
});
test('o recado nunca tapa um botão, nem com a sacola aberta', async () => {
  const dono = await praca(); for (const viewport of [{ width: 1080, height: 1920 }, { width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const t = await totem(dono, a.base, { viewport }); const { p } = t; await p.click('.tocar'); await p.click('[data-v=aqui]');
    const livre = async () => { const r = (await p.locator('#recado').boundingBox())!; const tapa = await p.evaluate((r) => [...(document.querySelector('dialog[open]') ?? document).querySelectorAll<HTMLElement>('button')].filter((b) => { const q = b.getBoundingClientRect(); return q.width && !b.closest('.vitrine') && q.left < r.x + r.width && q.right > r.x && q.top + q.height * .4 < r.y + r.height && q.bottom - q.height * .4 > r.y; }).map((b) => b.textContent), r); assert.deepEqual(tapa, [], `${viewport.width}`); };
    await p.click('.cartao:has-text("Suco")'); await p.locator('#recado:has-text("Suco")').waitFor(); await livre(); await p.click('[data-acao=categoria]:has-text("Lanches")'); await p.click('.cartao:has-text("Misto 3")'); if (await p.locator('.ver').isVisible()) await p.click('.ver');
    const mais = p.locator('li:has(b:has-text("Misto 3")) [data-acao=mais-um]:visible'); await mais.click(); await mais.click(); await p.locator('#recado:has-text("restam 2")').waitFor(); await livre(); await t.ctx.close();
  }
});
test('o guia mostra o passo certo, e cada tela diz o que fazer', async () => {
  const dono = await praca(), t = await totem(dono); const { p } = t; const passo = (n: number) => p.locator(`#topo .passos[aria-label^="Passo ${n} de 4"]`).waitFor();
  await p.click('.tocar'); await passo(1); await p.locator('.guia:has-text("Toque em uma das opções")').waitFor(); await p.click('[data-v=aqui]'); await passo(1); await p.locator('.dica').waitFor(); await p.click('.cartao:has-text("Suco")'); await p.click('.ver'); await p.locator('#folha .passos[aria-label^="Passo 2 de 4"]').waitFor();
  await p.click('dialog [data-acao=fechar-pedido]'); await passo(2); if (await p.locator('.sugestoes').isVisible()) await p.click('[data-acao=sugestoes-ok]'); await p.click('[data-acao=nome-ok]'); await p.locator('.fim').waitFor(); await passo(3); await p.locator('.como li:has-text("Vá até o caixa")').waitFor(); await t.ctx.close();
});
test('cancelar com itens na sacola pergunta antes; sem itens, volta direto', async () => {
  const dono = await praca(), t = await totem(dono); const { p } = t; await p.click('.tocar'); await p.click('[data-v=aqui]'); await p.click('.cartao:has-text("Suco")'); await p.click('[data-acao=cancelar]'); await p.click('dialog >> text=Continuar pedindo'); await p.locator('.ver:has-text("1 item")').waitFor();
  await p.click('[data-acao=cancelar]'); await p.click('dialog >> text=Sim, cancelar'); await p.locator('.tocar').waitFor(); await p.click('.tocar'); await p.click('[data-v=aqui]'); await p.locator('.dica').waitFor(); await p.click('[data-acao=cancelar]'); await p.locator('.tocar').waitFor(); await t.ctx.close();
});
test('letra maior aumenta, o painel continua aberto e a próxima pessoa encontra o totem normal', async () => {
  const dono = await praca(), t = await totem(dono); const { p } = t; const antes = await letra(p, 'body'); await p.click('[data-acao=acesso]'); await p.click('dialog [data-acao=letra]'); await p.locator('dialog [data-acao=letra][aria-pressed=true]').waitFor(); assert.ok(await letra(p, 'body') >= antes * 1.2); assert.equal(await p.evaluate(() => document.activeElement?.getAttribute('data-acao')), 'letra');
  await p.click('dialog [data-acao=idioma][data-v=es]'); await p.locator('dialog:has-text("Letra más grande")').waitFor(); await p.click('dialog [data-acao=fechar-folha]'); await p.click('.tocar'); await p.click('[data-acao=cancelar]'); await p.locator('.tocar:has-text("Toque para começar")').waitFor(); assert.equal(await letra(p, 'body'), antes); await t.ctx.close();
});
test('“Ver mais” leva até o fim, lá vira “Voltar ao topo”, e some onde tudo já cabe', async () => {
  const dono = await praca(), t = await totem(dono, a.base, { viewport: { width: 1366, height: 768 } }); const { p } = t; await p.click('.tocar'); await p.click('[data-v=aqui]'); await p.click('[data-acao=categoria]:has-text("Lanches")'); await p.locator('.descer').waitFor();
  for (let i = 0; i < 8 && !(await p.locator('.descer[data-fim]').count()); i++) { await p.click('.descer'); await p.waitForTimeout(600); } await p.locator('.descer[data-fim]:has-text("Voltar ao topo")').waitFor(); assert.ok(await p.locator('.cartao:has-text("Misto 12")').evaluate((e) => e.getBoundingClientRect().bottom <= document.querySelector('.descer')!.getBoundingClientRect().top + 1), 'o último produto não fica atrás da faixa'); await p.click('.descer'); await p.waitForFunction(() => document.querySelector('#vitrine')!.scrollTop === 0); await p.click('[data-acao=categoria]:has-text("Bebidas")'); await p.waitForTimeout(200); assert.equal(await p.locator('.descer').isVisible(), false); await t.ctx.close();
});

// ── O que se usa cabe inteiro, sem precisar descobrir que rola ──
const TAMANHOS: [number, number, string[]][] = [[1080, 1920, []], [1080, 1920, ['alcance']], [1080, 1920, ['letra', 'alcance']], [768, 1024, []], [768, 1024, ['alcance']], [1366, 768, []], [1366, 768, ['letra']], [390, 844, []]];
/** Quanto de cada peça aparece de verdade, descontado o que a área que rola esconde. */
const cortados = (p: Page, sel: string) => p.evaluate((sel) => [...document.querySelectorAll<HTMLElement>(sel)].map((e) => { const r = e.getBoundingClientRect(); let y0 = Math.max(0, r.top), y1 = Math.min(innerHeight, r.bottom); for (let x = e.parentElement; x; x = x.parentElement) if (getComputedStyle(x).overflowY !== 'visible' && getComputedStyle(x).display !== 'contents') { const q = x.getBoundingClientRect(); y0 = Math.max(y0, q.top); y1 = Math.min(y1, q.bottom); } return { nome: (e.textContent || sel).trim().slice(0, 24), parte: (y1 - y0) / r.height }; }).filter((x) => x.parte < .985).map((x) => `${x.nome}: ${Math.round(x.parte * 100)}%`), sel);
async function emTodos(dono: Cliente, base: string, falhas: string[], fazer: (p: Page, onde: string) => Promise<void>) {
  for (let i = 0; i < TAMANHOS.length; i += 4) await Promise.all(TAMANHOS.slice(i, i + 4).map(async ([width, height, jeitos]) => { const t = await totem(dono, base, { viewport: { width, height } }); const { p } = t; const onde = `${width}x${height} ${jeitos}`;
    if (jeitos.length) { await comJeito(p, jeitos); await p.click('dialog [data-acao=fechar-folha]'); } try { await fazer(p, onde); } catch (e) { falhas.push(`${onde}: ${(e as Error).message.slice(0, 300)}`); } await t.ctx.close(); }));
}
test('as formas de pagar, o QR do Pix e os passos aparecem inteiros', async () => {
  const cob = new Map<string, any>(); const mp = await pdv(({ metodo, caminho, corpo }: any) => { if (caminho === '/users/me') return { json: { id: 7, nickname: 'LOJA' } };
    if (metodo === 'POST') { const c = { id: cob.size + 1, status: 'pending', transaction_amount: corpo.transaction_amount, external_reference: corpo.external_reference, point_of_interaction: { transaction_data: { qr_code: `00020126580014br.gov.bcb.pix0136${corpo.external_reference}5204000053039865802BR5909LANCHONETE6009SAO PAULO6304ABCD` } } }; cob.set(String(c.id), c); return { status: 201, json: c }; }
    const c = cob.get(caminho.split('/').pop()!); if (metodo === 'PUT') c.status = 'cancelled'; return { json: c }; });
  const b = await subir({ MERCADOPAGO_URL: mp.url }); const falhas: string[] = [];
  try {
    const d = await b.loja('Lanchonete da Praça do Mercado'); await d.ok('PUT', '/api/painel/pix', { token: 'APP_USR-1234567890123456' }); await d.ok('PATCH', '/api/painel/loja', { nomeCliente: 'nao', perguntarConsumo: false }); await d.ok('POST', '/api/painel/produtos', { nome: 'Café', preco: 129990 });
    await emTodos(d, b.base, falhas, async (p, onde) => {
      await p.click('.tocar'); await p.click('.cartao'); if (await p.locator('.ver').isVisible()) await p.click('.ver'); await p.locator('[data-acao=fechar-pedido]:visible').last().click(); await p.locator('.pagamento').waitFor(); await p.waitForTimeout(500); falhas.push(...(await cortados(p, '.grande b, .conta')).map((x) => `${onde} pagar ${x}`));
      await p.click('[data-acao=pagar][data-v=pix]'); await p.locator('.pix .qr svg').waitFor(); await p.waitForTimeout(500); falhas.push(...(await cortados(p, '.qr svg, .pix .valor, .pix .como li')).map((x) => `${onde} pix ${x}`));
    }); assert.deepEqual(falhas, []);
  } finally { await b.fim(); await mp.fim(); }
});
test('na busca, o que foi achado aparece junto com o teclado; e a frase comprida da loja não empurra o botão de começar', async () => {
  const dono = await praca(), falhas: string[] = []; await dono.ok('PATCH', '/api/painel/loja', { chamada: 'Faça seu pedido no autoatendimento e retire aqui no balcão', perguntarConsumo: false });
  await emTodos(dono, a.base, falhas, async (p, onde) => {
    await p.waitForTimeout(900); falhas.push(...(await cortados(p, '.toque, .chamada')).map((x) => `${onde} início ${x}`));
    const [f, b] = [await p.locator('.chamada').boundingBox(), await p.locator('.toque').boundingBox()]; if (f!.y + f!.height > b!.y + 2) falhas.push(`${onde}: a frase entra no botão`);
    await p.click('.tocar'); await p.click('[data-acao=buscar]'); for (const c of 'SUCO') await p.click(`.tecla[data-v=${c}]`); await p.locator('#achados .cartao').waitFor(); await p.waitForTimeout(300);
    falhas.push(...(await cortados(p, '#achados .cartao .cartao-nome, .campo')).map((x) => `${onde} busca ${x}`)); await p.click('#achados .cartao'); await p.locator('#recado:has-text("Suco")').waitFor();
  }); assert.deepEqual(falhas, []);
});
test('no totem grande, as categorias ficam na coluna, a faixa em cima e, embaixo, uma barra só para seguir', async () => {
  const dono = await praca(), t = await totem(dono, a.base, { viewport: { width: 1080, height: 1920 } }); const { p } = t; await p.click('.tocar'); await p.click('[data-v=levar]'); await p.locator('h1:has-text("O que você vai querer?")').waitFor(); await p.waitForTimeout(700);
  assert.deepEqual((await p.locator('.categorias .secao').allTextContents()).map((x) => x.trim()).slice(-2), ['Lanches', 'Bebidas']); assert.equal(await p.locator('#fecho button').count(), 0); assert.equal(await p.locator('.ver').count(), 0); await p.locator('#topo [data-acao=cancelar]').waitFor();
  const cx = async (q: string) => (await p.locator(q).first().boundingBox())!; const [cat, vit] = [await cx('.categorias'), await cx('.vitrine')]; assert.ok(cat.x === 0 && cat.x + cat.width <= vit.x + 1, 'as categorias ficam ao lado dos produtos');
  await p.click('.secao:has-text("Bebidas")'); await p.locator('.vitrine h1:has-text("Bebidas")').waitFor(); assert.equal((await p.locator('.categorias [aria-current=true]').textContent())!.trim(), 'Bebidas');
  await p.click('.cartao:has-text("Suco")'); await p.locator('.ver:has-text("Conferir pedido"):has(.preco)').waitFor(); const [ver, rod] = [await cx('.ver'), await cx('#rodape')]; assert.ok(Math.abs(rod.y + rod.height - 1920) < 2 && ver.width > 900 && ver.height >= 100, 'uma barra só, larga, no pé da tela');
  await p.click('.ver'); await p.locator('dialog[data-tipo=sacola]').waitFor(); await p.click('dialog [data-acao=mais-um]'); await p.locator('dialog .n:text-is("2")').waitFor(); await p.click('dialog [data-acao=fechar-pedido]'); await p.locator('.sugestoes, .digita').waitFor(); assert.deepEqual(t.erros, []); await t.ctx.close();
});
test('teclado e leitor de tela: o foco não se perde, a sacola tem nome e o que não está ligado diz que não está', async () => {
  const dono = await praca(), t = await totem(dono); const { p } = t; const foco = () => p.evaluate(() => { const e = document.activeElement as HTMLElement; return e.dataset.acao ?? e.tagName; });
  await p.click('.tocar'); await p.click('[data-v=levar]'); await p.locator('.cartao:has-text("Suco")').first().focus(); await p.keyboard.press('Enter'); await p.locator('.ver').waitFor(); assert.equal(await foco(), 'produto');
  await p.locator('.ver').focus(); await p.keyboard.press('Enter'); await p.locator('dialog[open]').waitFor(); assert.equal(await foco(), 'H2'); assert.equal(await p.locator('#folha').evaluate((e) => document.getElementById(e.getAttribute('aria-labelledby')!)?.textContent), 'Seu pedido 1 item');
  await p.locator('dialog [data-acao=mais-um]').focus(); await p.keyboard.press('Enter'); await p.locator('dialog .n:text-is("2")').waitFor(); assert.equal(await foco(), 'mais-um'); await p.keyboard.press('Escape'); await p.locator('dialog[open]').waitFor({ state: 'detached' }); await p.waitForFunction(() => (document.activeElement as HTMLElement).dataset.acao === 'ver-sacola');
  await p.click('.barra [data-acao=acesso]'); assert.equal(await p.getAttribute('dialog [data-acao=contraste]', 'aria-pressed'), 'false'); await p.click('dialog [data-acao=contraste]'); assert.equal(await p.getAttribute('dialog [data-acao=contraste]', 'aria-pressed'), 'true'); await t.ctx.close();
});
});
