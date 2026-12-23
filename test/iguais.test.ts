// Contas que existem no servidor e no navegador: as duas têm de dar o mesmo.
import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error módulo do navegador, sem tipos
import { emCentavos } from '../publico/comum/util.js';
// @ts-expect-error módulo do navegador, sem tipos
import { dentro as naTela } from '../publico/totem/esperteza.js';
import { lerPreco } from '../src/csv.ts';
import { dentro } from '../src/horario.ts';

test('preço digitado no painel lê como o da planilha', () => {
  for (const t of ['12,90', '12.90', '1.234', '1.234,50', '1,234.50', 'R$ 7', '0', '12,5', '12,900', '12,999', '12.345.678', 'abc', '', '-5', '1,2,3', '9,', '123456789']) {
    let v: number | null; try { v = emCentavos(t); } catch { v = null; } assert.equal(v, lerPreco(t), `“${t}”`);
  }
  assert.equal(emCentavos('1.234'), 123_400); assert.throws(() => emCentavos('12,999'), /12,90/);
});
test('aberto ou fechado: o totem sem internet chega à mesma resposta', () => {
  const js = [[], [{ dias: [1, 2, 3], de: 480, ate: 1080 }], [{ dias: [5, 6], de: 1200, ate: 120 }], [{ dias: [0], de: 0, ate: 1440 }]];
  for (const j of js) for (const fuso of ['America/Sao_Paulo', 'America/Rio_Branco', 'UTC']) for (let h = 0; h < 7 * 24 * 2; h++) { const ms = Date.UTC(2026, 11, 20) + h * 1_800_000; assert.equal(naTela(j, fuso, ms), dentro(j, fuso, ms), `${JSON.stringify(j)} ${fuso} ${new Date(ms).toISOString()}`); }
});
