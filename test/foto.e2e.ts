// A foto do produto no painel: em fundo liso, a comida sai recortada, e é isso que dá a cara de cartaz do totem.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import type { Cliente } from './ajuda.ts';
import { a, abrir as janela, desligar, ligar, totem } from './navegador.ts';

before(ligar); after(desligar);
const painel = async (d: Cliente) => { const c = await janela({ viewport: { width: 1360, height: 900 }, hasTouch: false }); await c.ctx.addCookies([...d.cookies].map(([name, value]) => ({ name, value, url: a.base }))); await c.p.goto(`${a.base}/painel/#/produtos`); return c; };
/** Um PNG de verdade, desenhado na hora. */
const desenho = async (p: Page, js: string) => Buffer.from((await p.evaluate(`(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d'); ${js}; return c.toDataURL('image/png').split(',')[1]; })()`)) as string, 'base64');
test('painel: foto de fundo liso é recortada sozinha e sai solta no totem; dá para deixar como veio; foto de mesa entra inteira', async () => {
  const d = await a.loja('Cantina'); await d.ok('POST', '/api/painel/produtos', { nome: 'Xis', preco: 2000 }); const t = await totem(d), c = await painel(d), { p } = c, produto = async () => (await d.ok('GET', '/api/painel/catalogo')).produtos.find((x: any) => x.nome === 'Xis').imagem as string;
  const LISA = "x.fillStyle = '#f4f4f4'; x.fillRect(0, 0, 400, 300); x.fillStyle = '#a34a12'; x.fillRect(120, 80, 160, 140)", MESA = "for (let i = 0; i < 40; i++) for (let j = 0; j < 30; j++) { x.fillStyle = `hsl(${(i * 47 + j * 83) % 360} 70% 50%)`; x.fillRect(i * 10, j * 10, 10, 10); }";
  const abrir = async () => { await p.locator('tr:has-text("Xis") [data-editar]').first().click(); await p.locator('.foto-nova input[type=file]').waitFor(); };
  const por = async (x: string) => p.setInputFiles('.foto-nova input[type=file]', { name: 'f.png', mimeType: 'image/png', buffer: await desenho(p, x) }), salvar = async () => { const antes = await produto(); await p.locator('dialog[open] [type=submit], dialog[open] button:has-text("Salvar")').first().click(); for (let i = 0; i < 80 && (await produto()) === antes; i++) await p.waitForTimeout(50); return produto(); };
  await abrir(); await por(LISA); await p.locator('[data-foto][data-solta=true]').waitFor(); assert.match(await salvar(), /-r\.(webp|png)$/); await t.p.locator('.disco.com-recorte > img.solta').first().waitFor();
  await abrir(); await por(LISA); await p.locator('[data-foto][data-solta=true]').waitFor(); await p.locator('.foto-nova [name=recortar]').uncheck(); await p.locator('[data-foto]:not([data-solta=true])').waitFor(); assert.doesNotMatch(await salvar(), /-r\./);
  await abrir(); await por(LISA); await p.locator('[data-foto][data-solta=true]').waitFor(); await p.locator('.foto-nova [name=recortar]').uncheck(); await p.locator('[data-foto]:not([data-solta=true])').waitFor(); assert.match((await p.locator('[data-foto-diz]').textContent())!, /vai inteira, com o fundo/);
  await por(LISA); await p.locator('[data-foto][data-solta=true]').waitFor(); assert.ok(await p.locator('.foto-nova [name=recortar]').isChecked(), 'foto nova tenta de novo'); await por(MESA); await p.locator('.foto-ve img').waitFor(); await p.locator('[data-foto]:not([data-solta=true])').waitFor(); await p.waitForTimeout(300); assert.equal(await p.locator('[data-foto][data-solta=true]').count(), 0); assert.doesNotMatch(await salvar(), /-r\./);
  // Rosquinha: o fundo que aparece no furo só sai quando a loja pede. Foto fina demais não quebra a janela.
  await abrir(); await por("x.fillStyle = '#fff'; x.fillRect(0, 0, 400, 300); x.strokeStyle = '#8a4a1a'; x.lineWidth = 50; x.beginPath(); x.arc(200, 150, 70, 0, 7); x.stroke()"); await p.locator('[data-foto][data-solta=true]').waitFor(); assert.ok(await p.locator('[data-foto-furos]').isVisible()); const meio = async () => p.evaluate(async () => { const i = new Image(); i.src = document.querySelector<HTMLImageElement>('.foto-ve img')!.src; await i.decode(); const k = document.createElement('canvas'); k.width = i.width; k.height = i.height; const x = k.getContext('2d')!; x.drawImage(i, 0, 0); return x.getImageData(i.width >> 1, i.height >> 1, 1, 1).data[3]; });
  assert.equal(await meio(), 255); await p.locator('.foto-nova [name=furos]').check(); for (let i = 0; i < 40 && (await meio()); i++) await p.waitForTimeout(50); assert.equal(await meio(), 0); await por("c.width = 1800; c.height = 1; x.fillStyle = '#a00'; x.fillRect(0, 0, 1800, 1)"); await p.locator('[data-foto]:not([data-solta=true])').waitFor(); assert.equal(await p.locator('[data-foto-furos]').isVisible(), false); assert.deepEqual([...c.erros, ...t.erros], []); await c.ctx.close(); await t.ctx.close();
});

test('recorte com fotos de verdade: em fundo branco sai inteiro; em creme ou com grão, sai inteiro ou não sai', async () => {
  const c = await janela({}); await c.p.goto(`${a.base}/painel/`); const perdas: Record<string, number> = {};
  for (const [n, fundo, grao] of [['limonada', '#fdfdfd', 0], ['sorvete', '#fdfdfd', 0], ['milk-shake', '#fdfdfd', 0], ['agua', '#fdfdfd', 0], ['x-bacon', '#fdfdfd', 0], ['limonada', '#f3e8d4', 2], ['milk-shake', '#d8d8d8', 14], ['sorvete', '#f3e8d4', 8], ['agua', '#d8d8d8', 2]] as const) perdas[`${n} ${fundo}`] = (await c.p.evaluate(`(async () => {
    const { tirarFundo } = await import('/comum/util.js'), i = new Image(); i.src = 'data:image/webp;base64,${readFileSync(new URL(`../scripts/fotos/${n}.webp`, import.meta.url)).toString('base64')}'; await i.decode();
    const L = 480, k = 360 / Math.max(i.width, i.height), pinta = (fundo) => { const t = document.createElement('canvas'); t.width = t.height = L; const x = t.getContext('2d'); if (fundo) { x.fillStyle = fundo; x.fillRect(0, 0, L, L); } x.drawImage(i, (L - i.width * k) / 2, (L - i.height * k) / 2, i.width * k, i.height * k); return x.getImageData(0, 0, L, L); };
    const certa = pinta(), feita = pinta('${fundo}'); let s = 7; for (let n = 0; n < feita.data.length; n += 4) { s = (s * 16807) % 2147483647; const g = (s / 2147483647 - .5) * ${grao}; for (let k = 0; k < 3; k++) feita.data[n + k] += g; }
    // Em fundo difícil vale desistir; estragar, não.
    if (!tirarFundo(feita)) return ${grao} ? 0 : 100; let tem = 0, foi = 0; for (let n = 3; n < certa.data.length; n += 4) if (certa.data[n] > 220) { tem++; if (feita.data[n] < 128) foi++; } return 100 * foi / tem;
  })()`)) as number;
  assert.deepEqual(Object.entries(perdas).filter(([, x]) => x > 2), [], 'quanto da comida sumiu, em %'); await c.ctx.close();
});

test('cartaz: preço alto, nome comprido e tela baixa cabem; foto que não abre some da cena', async () => {
  const d = await a.loja('Praça'), ids: number[] = []; for (const [n, f, preco] of [['Hambúrguer artesanal da casa', 'x-bacon', 15_990], ['Combo família super', 'x-tudo', 129_990]] as const) { const categoriaId = (await d.ok('POST', '/api/painel/categorias', { nome: f })).id, { id } = await d.ok('POST', '/api/painel/produtos', { nome: n, preco, categoriaId, destaque: true }); ids.push(id); await d.ok('PUT', `/api/painel/produtos/${id}/imagem?recorte=1`, new Uint8Array(readFileSync(new URL(`../scripts/fotos/${f}.webp`, import.meta.url)))); }
  await d.ok('POST', '/api/painel/promocoes', { tipo: 'preco', nome: 'Dia', percentual: 20, produtos: ids });
  // Um totem só, em vários tamanhos: a etiqueta inteira dentro da tela, e nada dela para fora do papel.
  const t = await totem(d), { p } = t; await p.locator('.etiqueta.cartaz.larga').waitFor();
  for (const [width, height] of [[1080, 1920], [768, 1024], [1366, 768], [390, 844], [844, 390]] as const) for (const jeito of ['', 'letrona']) {
    await p.setViewportSize({ width, height }); await p.evaluate((j) => { document.body.classList.toggle('letrona', j === 'letrona'); }, jeito); await p.waitForTimeout(250);
    const r = await p.evaluate(() => { const e = document.querySelector<HTMLElement>('.etiqueta.cartaz.larga')!, c = e.getBoundingClientRect(); return { some: !c.width, dentro: c.left >= -1 && c.right <= innerWidth + 1 && c.top >= -1 && c.bottom <= innerHeight + 1, vaza: e.scrollWidth > e.clientWidth + 2 }; });
    if (!r.some) assert.deepEqual([r.dentro, r.vaza], [true, false], `${width}x${height} ${jeito}`);
  }
  // Tela baixa: os dois cartazes lado a lado, com os nomes à vista.
  await p.setViewportSize({ width: 1080, height: 1920 }); await p.evaluate(() => { document.body.classList.remove('letrona'); document.body.classList.add('alcance'); }); await p.click('.tocar'); await p.locator('[data-v=levar]').waitFor(); await p.evaluate(() => document.body.classList.add('alcance')); await p.waitForTimeout(700);
  const g = await p.evaluate(() => [...document.querySelectorAll('.grande.com-cena')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), r.bottom <= innerHeight, r.left >= 0 && r.right <= innerWidth] as const; }));
  assert.equal(g.length, 2); assert.equal(g[0]![0], g[1]![0], 'lado a lado'); assert.ok(g.every((x) => x[1] && x[2]), JSON.stringify(g));
  assert.equal(await p.evaluate(() => { const i = document.querySelector<HTMLElement>('.cena img')!; i.dispatchEvent(new Event('error')); return getComputedStyle(i).visibility; }), 'hidden'); assert.deepEqual(t.erros, []); await t.ctx.close();
});
