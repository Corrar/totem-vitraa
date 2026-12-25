import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
// @ts-expect-error módulo do navegador, sem tipos
import { contraste, coresDoLogo, lerLogo, paleta, realce, recortada, tirarFundo } from '../publico/comum/util.js';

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
test('a frase grande do início se lê em qualquer cor e em qualquer fundo', () => {
  for (const cor of ['#ff6a00', '#ffcc00', '#b6e000', '#5b2a86', '#0a0a0a', '#ffffff', '#d62300', '#00a3e0']) for (const fundo of ['cor', 'escuro', 'claro'] as const) { const p = paleta(cor, fundo); assert.ok(contraste(p.grito, p.topo) >= 3, `${cor} ${fundo} ${p.grito} em ${p.topo}`); assert.ok(contraste(p.destaque, p.topo) >= 3, `${cor} ${fundo} destaque`); }
});
const foto = (L: number, A: number, de: (x: number, y: number) => number[]) => { const data = new Uint8ClampedArray(L * A * 4); for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) data.set([...de(x, y), 255].slice(0, 4), (y * L + x) * 4); return { data, width: L, height: A }; };
const alfa = (f: { data: Uint8ClampedArray; width: number }, x: number, y: number) => f.data[(y * f.width + x) * 4 + 3];
test('tirar o fundo: some o liso, até com sombra suave, e fica o produto, com o claro de dentro dele', () => {
  const f = foto(80, 60, (x, y) => (x >= 20 && x < 60 && y >= 15 && y < 45 ? (x > 35 && x < 45 && y > 25 && y < 35 ? [250, 250, 250] : [150, 70, 20]) : [250 - Math.round(y / 3), 250 - Math.round(y / 3), 248 - Math.round(y / 3)]));
  const { caixa } = tirarFundo(f)!; assert.ok(Math.abs(caixa[0]! - 20) <= 1 && Math.abs(caixa[1]! - 15) <= 1 && Math.abs(caixa[2]! - 40) <= 2 && Math.abs(caixa[3]! - 30) <= 2, String(caixa));
  assert.equal(alfa(f, 2, 2), 0); assert.equal(alfa(f, 78, 58), 0); assert.equal(alfa(f, 25, 30), 255); assert.equal(alfa(f, 40, 30), 255, 'o branco cercado pelo produto fica');
});
test('tirar o fundo: sem certeza, a foto fica como veio', () => {
  for (const [nome, f] of Object.entries({ mesa: foto(60, 60, (x, y) => [(x * 37 + y * 91) % 255, (x * 53) % 255, (y * 29) % 255]), vazia: foto(60, 60, () => [255, 255, 255]), 'produto da cor do fundo': foto(60, 60, (x, y) => (x > 28 && x < 32 && y > 28 && y < 32 ? [90, 40, 10] : [250, 250, 250])) })) { const antes = f.data.slice(); assert.equal(tirarFundo(f), null, nome); assert.deepEqual(f.data, antes, nome); }
});
test('fundo na cor da loja é a cor da loja, mesmo muito clara; e o botão da oferta aparece até em loja preta', () => {
  for (const cor of ['#ffeb3b', '#ffff00', '#ffffff', '#fdf6e3', '#ffc400', '#0b2a5b']) { const p = paleta(cor, 'cor'); assert.equal(p.topo, cor); assert.ok(contraste(p.sobreTopo, p.topo) >= 4.5); }
  for (const cor of ['#000000', '#111111', '#0b2545', '#2b1a10', '#ff6a00', '#ffd400', '#ffffff', '#c8102e']) for (const fundo of ['cor', 'escuro', 'claro'] as const) { const p = paleta(cor, fundo); assert.ok(contraste(p.faixa, p.bloco) >= 2.2, `${cor}: botão na faixa`); assert.ok(contraste(p.sobreFaixa, p.faixa) >= 4.5); assert.ok(contraste('#0a0a0a', p.figura) >= 1.7, `${cor}: desenho não vira mancha`); }
});
test('tirar o fundo: a sombra debaixo sai, o buraco da rosquinha sai, e o creme quase branco fica', () => {
  const dist = (x: number, y: number) => Math.hypot(x - 150, y - 130), f = foto(300, 300, (x, y) => { const d = dist(x, y); if (d < 90 && d > 28) return x < 150 ? [180, 110, 50] : [238, 232, 214]; const s = Math.max(0, 1 - Math.hypot((x - 165) / 125, (y - 215) / 60)), t = 250 * (1 - .35 * s * s * (3 - 2 * s)); return [t, t, t]; });
  const copia = { ...f, data: f.data.slice() }; assert.equal(tirarFundo(copia)!.ilhas, 1); assert.equal(alfa(copia, 150, 130), 255, 'o branco cercado só sai quando pedem: pode ser um rótulo');
  assert.ok(tirarFundo(f, { furos: true })); assert.equal(alfa(f, 150, 130), 0, 'furo'); assert.equal(alfa(f, 170, 246), 0, 'sombra'); assert.equal(alfa(f, 90, 130), 255); assert.equal(alfa(f, 210, 130), 255, 'creme'); assert.equal(alfa(f, 10, 290), 0);
});
test('tirar o fundo: rótulo branco fica; prato branco, na dúvida, deixa a foto como veio; quem já vem sem fundo não ganha um', () => {
  const lata = foto(200, 260, (x, y) => (x > 60 && x < 140 && y > 30 && y < 230 ? (Math.hypot(x - 100, y - 130) < 26 ? [252, 252, 252] : [190, 20, 25]) : [252, 252, 252])), r = tirarFundo(lata)!; assert.equal(r.ilhas, 1); assert.equal(alfa(lata, 100, 130), 255, 'rótulo'); assert.equal(alfa(lata, 10, 10), 0);
  // A aba do prato passa pelo tom exato do fundo: não há contorno em que confiar.
  const prato = foto(300, 300, (x, y) => { const d = Math.hypot(x - 150, y - 150); const t = d < 45 ? 0 : d < 88 ? 222 : d < 92 ? 200 : d < 135 ? 215 + Math.round((30 * (d - 92)) / 43) : 240; return t ? [t, t, t] : [150, 70, 20]; }), antes = prato.data.slice(); assert.equal(tirarFundo(prato), null); assert.deepEqual(prato.data, antes);
  // Aparado rente (só os cantos vazios) e pequeno numa folha larga: os dois já estão recortados.
  const rente = foto(60, 90, (x, y) => ((x < 6 || x > 53) && (y < 6 || y > 83) ? [0, 0, 0, 0] : [200, 30, 30])); for (let n = 0; n < 60 * 90; n++) { const x = n % 60, y = (n - x) / 60; if ((x < 6 || x > 53) && (y < 6 || y > 83)) rente.data[n * 4 + 3] = 0; } assert.deepEqual(tirarFundo(rente)!.caixa, [0, 0, 60, 90]);
  const solto = foto(300, 160, () => [90, 40, 10]); for (let n = 0; n < 300 * 160; n++) { const x = n % 300, y = (n - x) / 300; if (x < 140 || x >= 160 || y < 60 || y >= 100) solto.data[n * 4 + 3] = 0; } assert.deepEqual(tirarFundo(solto)!.caixa, [140, 60, 20, 40]);
});
test('só o endereço que o servidor marcou conta como foto recortada', () => {
  const h = 'a'.repeat(32); assert.ok(recortada(`/imagens/${h}-r.png`)); assert.ok(recortada(`/imagens/${h}-r.webp`)); for (const x of [`/imagens/${h}.png`, `/imagens/${h}-r.jpg`, 'https://outro.site/x-r.png', null, undefined, '']) assert.ok(!recortada(x), String(x));
});
test('na TV de senhas e no topo do totem, a letra é da cor feita para aquele fundo', () => {
  // `.chamada` é a frase da tela inicial no totem (um span) e a senha chamada na TV (um bloco com cor própria): uma regra não pode pegar as duas.
  const base = readFileSync(new URL('../publico/comum/base.css', import.meta.url), 'utf8'); assert.doesNotMatch(base, /(?<!span)\.chamada\)? \{ color: var\(--grito\)/); assert.match(base, /span\.chamada\) \{ color: var\(--grito\)/);
});
