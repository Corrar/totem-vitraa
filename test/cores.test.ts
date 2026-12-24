import assert from 'node:assert/strict';
import test from 'node:test';
// @ts-expect-error módulo do navegador, sem tipos
import { contraste, paleta, realce } from '../publico/comum/util.js';

test('qualquer cor de loja gera textos que dão para ler', () => {
  for (const cor of ['#ff6a00', '#16a34a', '#d7261e', '#ffd400', '#0a0a0a', '#ffffff', '#000000', '#1d4ed8', '#f472b6', '#808080', '#00ffff', '#7c2d12']) {
    const p = paleta(cor);
    for (const c of Object.values(p)) assert.match(c as string, /^#[0-9a-f]{6}$/, `${cor}: ${c}`);
    assert.ok(contraste(p.sobre, p.cor) >= 3, `letra grande sobre a cor ${cor}`);
    assert.ok(contraste(p.cor, '#ffffff') >= 1.3 && contraste(p.noite, '#0a0a0a') >= 3, `botão ${cor} aparece no claro e no escuro`); assert.ok(contraste(p.sobreNoite, p.noite) >= 3);
    assert.ok(contraste(p.texto, '#ffffff') >= 4.5, `texto na cor ${cor} sobre o papel`);
    assert.ok(contraste(p.texto, p.suave) >= 4.5, `texto na cor ${cor} sobre o tom claro`);
    assert.ok(contraste(p.forte, '#ffffff') >= 3, `título na cor ${cor} sobre o papel`);
    assert.ok(contraste(p.brilho, '#0a0a0a') >= 6.8, `brilho de ${cor} no escuro`);
  }
  assert.equal(paleta('#16a34a').sobre, '#ffffff'); assert.equal(paleta('#ff6a00').sobre, '#0a0a0a', 'no laranja, a letra é preta');
});
test('a chamada destaca o fim da frase e continua escapada', () => {
  assert.equal(String(realce('Peça aqui, sem fila')), 'Peça aqui, <em>sem fila</em>');
  assert.equal(String(realce('Como você quer pagar?')), 'Como você quer <em>pagar?</em>');
  assert.equal(String(realce('Oi')), 'Oi'); assert.equal(String(realce('a, <b>')), 'a, <em>&lt;b&gt;</em>');
});
