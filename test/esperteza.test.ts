import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
// @ts-expect-error: arquivo do navegador, sem tipos
import { procurar, sugerir, tiraveis } from '../publico/totem/esperteza.js';
// @ts-expect-error: arquivo do navegador, sem tipos
import { FRASES } from '../publico/totem/idiomas.js';

const cats = [{ id: 'l', nome: 'Lanches' }, { id: 'b', nome: 'Bebidas' }, { id: 'd', nome: 'Doces' }];
const p = (id: string, nome: string, categoria: string, x: object = {}) => ({ id, nome, descricao: '', categoria, preco: 1000, disponivel: true, ...x });
const ps = [p('1', 'X-Salada', 'l', { descricao: 'Hambúrguer, queijo e alface' }), p('2', 'Misto quente', 'l'), p('3', 'Suco de laranja', 'b'), p('4', 'Guaraná lata', 'b'), p('5', 'Açaí 500 ml', 'd'), p('6', 'Brigadeiro', 'd'), p('7', 'Cheesecake', 'd'), p('8', 'Água com gás', 'b'), p('9', 'Pão de queijo', 'l'), p('10', 'Coxinha', 'l')];
const acha = (q: string) => procurar(ps, cats, q).map((x: { nome: string }) => x.nome);

test('busca entende acento, erro de digitação, letra trocada e som', () => {
  for (const [q, certo] of [['acai', 'Açaí 500 ml'], ['assai', 'Açaí 500 ml'], ['guarana', 'Guaraná lata'], ['gurana', 'Guaraná lata'], ['brigadero', 'Brigadeiro'], ['birgadeiro', 'Brigadeiro'], ['coxina', 'Coxinha'], ['cochinha', 'Coxinha'], ['larnja', 'Suco de laranja'], ['suco laranja', 'Suco de laranja'], ['keijo', 'Pão de queijo'], ['chesecake', 'Cheesecake'], ['quemte', 'Misto quente']]) assert.equal(acha(q)[0], certo, q);
});
test('busca pela seção e pela descrição, com o nome na frente', () => { assert.deepEqual(acha('bebidas').sort(), ['Guaraná lata', 'Suco de laranja', 'Água com gás'].sort()); assert.deepEqual(acha('queijo'), ['Pão de queijo', 'X-Salada']); });
test('busca não inventa: palavra sem parecido e termo curto não trazem nada', () => { for (const q of ['pizza', 'sushi', 'a', '  ', 'lasanha']) assert.deepEqual(acha(q), [], q); assert.deepEqual(acha('misto'), ['Misto quente'], 'certo não arrasta parecido'); });

test('sugestão: o que combina primeiro, nunca o que já está na sacola, acabou ou some do cardápio', () => {
  const est = { produtos: [...ps, p('11', 'Fora', 'd', { disponivel: false }), p('12', 'Caro', 'd', { preco: 99_000, destaque: true })], combina: { 1: ['11', '4', '99', '6'], 2: ['4'] }, populares: ['3', '2'] };
  assert.deepEqual(sugerir(est, [{ produtoId: '1' }, { produtoId: '2' }], 2000), ['4', '6', '3']); assert.deepEqual(sugerir(est, [{ produtoId: '1' }, { produtoId: '4' }], 2000), ['6']);
  assert.deepEqual(sugerir({ produtos: ps }, [{ produtoId: '1' }], 1000), [], 'sem o que sugerir, não atrapalha');
});
test('toda frase da tela tem inglês e espanhol, com os mesmos campos', () => {
  const app = readFileSync(new URL('../publico/totem/app.js', import.meta.url), 'utf8'); const usadas = [...app.matchAll(/\bt\('((?:[^'\\]|\\.)+)'/g)].map((m) => m[1]); assert.ok(usadas.length > 60);
  for (const f of usadas) assert.equal(FRASES[f]?.length, 2, `sem tradução: ${f}`);
  const campos = (s: string) => [...s.matchAll(/\{\w+\}/g)].map(String).sort().join(); for (const [f, ts] of Object.entries(FRASES as Record<string, string[]>)) for (const x of ts) assert.equal(campos(x), campos(f), f);
});
test('“sem”: tira só ingrediente que dá para tirar, e só de descrição que é lista', () => {
  assert.deepEqual(tiraveis('Hambúrguer, queijo, alface, tomate e maionese da casa'), ['queijo', 'alface', 'tomate', 'maionese']);
  for (const d of ['', null, 'Serve duas pessoas', 'Feito na hora, 400 ml', 'Chocolate e biscoito, 500 ml']) assert.deepEqual(tiraveis(d).filter((x: string) => /\d|serve|feito/.test(x)), [], String(d));
});
test('em lanchonete, sugere uma coisa de cada seção que falta, e nunca o que a pessoa acabou de tirar', () => {
  const p = (id: string, categoria: string, preco: number, mais = {}) => ({ id, nome: id, categoria, preco, disponivel: true, imagem: 'x', ...mais }); const produtos = [p('xis', 'L', 2000), p('smash', 'L', 2500, { destaque: true }), p('suco', 'B', 900, { destaque: true }), p('coca', 'B', 700, { destaque: true }), p('batata', 'P', 1200), p('pudim', 'D', 800), p('bolo', 'D', 600), p('balde', 'P', 9000)];
  const est = { loja: { modo: 'comida' }, produtos, populares: ['batata'], combina: {} }; assert.deepEqual(sugerir(est, [{ produtoId: 'xis' }], 2000), ['suco', 'batata', 'bolo']);
  assert.deepEqual(sugerir(est, [{ produtoId: 'xis' }, { produtoId: 'coca' }], 2700), ['batata', 'bolo'], 'quem tem bebida não precisa de outra'); assert.deepEqual(sugerir(est, [{ produtoId: 'xis' }], 2000, 3, new Set(['suco'])), ['coca', 'batata', 'bolo']);
  assert.deepEqual(sugerir({ ...est, produtos: produtos.filter((x) => 'LB'.includes(x.categoria)) }, [{ produtoId: 'xis' }], 2000), ['suco', 'coca'], 'com poucas seções, completa com a mesma');
});
