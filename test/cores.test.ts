import assert from 'node:assert/strict';
import test from 'node:test';
// @ts-expect-error módulo do navegador, sem tipos
import { contraste, coresDoLogo, lerLogo, paleta, realce } from '../publico/comum/util.js';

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
test('em qualquer fundo que a loja escolha, topo, botões e destaques continuam legíveis', () => {
  for (const cor of ['#ff6a00', '#16a34a', '#d7261e', '#ffd400', '#0a0a0a', '#ffffff', '#000000', '#1d4ed8', '#f472b6', '#808080', '#767676', '#00ffff', '#7c2d12', '#0b2a5b', '#8a9a00']) for (const fundo of ['escuro', 'cor', 'claro']) {
    const p = paleta(cor, fundo), onde = `${cor} no fundo ${fundo}`; for (const c of Object.values(p)) assert.match(c as string, /^#[0-9a-f]{6}$/, onde);
    assert.ok(contraste(p.sobreTopo, p.topo) >= 4.5, `texto do topo: ${onde}`); assert.ok(contraste(p.fraco, p.topo) >= 4.5, `texto apagado do topo: ${onde}`); assert.ok(contraste(p.brilho, p.topo) >= 4.5, `destaque miúdo: ${onde}`);
    assert.ok(contraste(p.destaque, p.topo) >= 3, `destaque da frase: ${onde}`); assert.ok(contraste(p.sobreNoite, p.noite) >= 3, `letra do botão: ${onde}`); assert.ok(fundo === 'claro' || contraste(p.noite, p.topo) >= 3, `botão no fundo: ${onde}`);
    assert.ok(contraste(p.sobreBloco, p.bloco) >= 3, `bloco: ${onde}`); assert.ok(contraste(p.contorno, '#ffffff') >= 3, `contorno no papel: ${onde}`); assert.ok(Math.min(contraste(p.miudo, p.bloco), contraste(p.miudo, p.cor)) >= 4.5, `letra miúda na cor: ${onde}`);
  }
});
/** Um logo de 40x40: `pinta(x, y)` diz a cor de cada ponto, ou null onde é transparente. */
const logo = (pinta: (x: number, y: number) => string | null) => { const data = new Uint8ClampedArray(40 * 40 * 4); for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) { const c = pinta(x, y); if (c) data.set([1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)).concat(255), (y * 40 + x) * 4); } return { data, width: 40, height: 40 }; };
const dentro = (x: number, y: number) => x > 4 && x < 35 && y > 4 && y < 35;
test('logo: ganha placa só quando some no fundo, mesmo que suma só uma parte', () => {
  const branco = logo((x, y) => (dentro(x, y) ? '#ffffff' : null)), preto = logo((x, y) => (dentro(x, y) ? '#101010' : null)), misto = logo((x, y) => (!dentro(x, y) ? null : y < 24 ? '#ff6a00' : '#103c20')), jpg = logo((x, y) => (dentro(x, y) ? '#c00000' : '#fff8e7'));
  assert.equal(lerLogo(branco, '#0a0a0a'), null); assert.ok(contraste(lerLogo(branco, '#ffffff'), '#ffffff') > 4.5, 'logo branco no fundo branco'); assert.equal(lerLogo(preto, '#ffffff'), null); assert.ok(contraste(lerLogo(preto, '#0a0a0a'), '#101010') > 4.5, 'logo preto no fundo preto');
  assert.ok(contraste(lerLogo(misto, '#0a0a0a'), '#103c20') > 4.5, 'o nome escuro embaixo do desenho'); assert.equal(lerLogo(jpg, '#0a0a0a'), '#fff8e7', 'o fundo do próprio logo vira a placa'); assert.equal(lerLogo(logo(() => null), '#0a0a0a'), null);
});
test('logo: letra branca dentro de um selo colorido não pede placa', () => {
  const selo = logo((x, y) => (!dentro(x, y) ? null : x > 12 && x < 28 && y > 12 && y < 28 ? '#ffffff' : '#1257c9')); assert.equal(lerLogo(selo, '#ffffff'), null); assert.equal(lerLogo(selo, '#0a0a0a'), null);
});
test('cores do logo: as que mais aparecem, exatas, sem o branco, o preto e o cinza', () => {
  assert.deepEqual(coresDoLogo(logo((x, y) => (!dentro(x, y) ? null : y < 22 ? '#0b2a5b' : y < 30 ? '#ff6a00' : '#ffffff'))), ['#0b2a5b', '#ff6a00']); assert.deepEqual(coresDoLogo(logo((x, y) => (dentro(x, y) ? '#101010' : '#ffffff'))), []);
});
