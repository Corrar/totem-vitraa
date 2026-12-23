import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error módulo do navegador, sem tipos
import { barras, linhasDeCodigo, simbolos } from '../publico/comum/cupom.js';
// @ts-expect-error módulo do navegador, sem tipos
import { html } from '../publico/comum/util.js';

test('Code 128: dígito verificador da norma, pares no conjunto C e recusa do que não cabe', () => {
  assert.deepEqual(simbolos('PJJ123C'), [104, 48, 42, 42, 17, 18, 19, 35, 55, 106]);
  assert.deepEqual(simbolos('123456').slice(0, -2), [105, 12, 34, 56]);
  assert.deepEqual(simbolos('7891000100103').slice(0, -2), [105, 78, 91, 0, 1, 0, 10, 100, 19]);
  assert.deepEqual(simbolos('AB1234').slice(0, -2), [104, 33, 34, 99, 12, 34]);
  assert.equal(simbolos('açaí'), null); assert.equal(simbolos(''), null); assert.equal(barras('açaí'), null);
});
test('cupom leva o código do adicional e avisa o que não tem', () => {
  assert.deepEqual(linhasDeCodigo({ itens: [{ nome: 'Xis', codigo: '1', quantidade: 2, opcoes: [{ nome: 'Bacon', preco: 400, codigo: '9' }, { nome: 'Ao ponto', preco: 0, codigo: null }] }] }).map((l: any) => [l.nome, l.codigo, l.quantidade]), [['Xis', '1', 2], ['+ Bacon', '9', 2]]);
});
test('html escapa tudo que não é marcação nossa', () => assert.equal(String(html`<b title="${'"><script>'}">${['<i>', html`<u>${'&'}</u>`]}</b>`), '<b title="&quot;&gt;&lt;script&gt;">&lt;i&gt;<u>&amp;</u></b>'));
