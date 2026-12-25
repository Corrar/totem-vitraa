import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ate, esquecerConferencia, type Ambiente, type Cliente, pdv, subir, uuid } from './ajuda.ts';

let a: Ambiente; let painel: Cliente; let totem: Cliente; let xis: string; let suco: string; let bacon: string;
before(async () => {
  a = await subir(); painel = await a.loja(); totem = await a.aparelho(painel);
  const cat = (await painel.ok('POST', '/api/painel/categorias', { nome: 'Lanches' })).id;
  xis = (await painel.ok('POST', '/api/painel/produtos', { nome: 'Xis', preco: 2500, categoriaId: cat, codigo: '789', adicionais: [{ nome: 'Extras', min: 0, max: 2, opcoes: [{ nome: 'Bacon', preco: 400 }, { nome: 'Ovo', preco: 200 }] }] })).id;
  suco = (await painel.ok('POST', '/api/painel/produtos', { nome: 'Suco', preco: 900 })).id;
  bacon = (await painel.ok('GET', '/api/painel/catalogo')).produtos[0].adicionais[0].opcoes[0].id;
});
after(() => a.fim());
const corpo = (x: object = {}) => ({ itens: [{ produtoId: xis, quantidade: 2, opcoes: [bacon] }, { produtoId: suco, quantidade: 1 }], pagamento: 'caixa', totalVisto: 6700, consumo: 'levar', nome: 'Ana', ...x });

test('o servidor calcula o total, dá a senha e o painel vê', async () => {
  const p = await totem.ok('PUT', `/api/totem/pedidos/${uuid()}`, corpo());
  assert.equal(p.total, 6700); assert.equal(p.senha, 'A001'); assert.equal(p.estado, 'confirmado');
  const { pedidos } = await painel.ok('GET', '/api/painel/pedidos');
  assert.equal(pedidos[0].id, p.id); assert.equal(pedidos[0].envio, 'dispensado'); assert.equal(pedidos[0].nome, 'Ana');
});
test('o mesmo pedido mandado várias vezes ao mesmo tempo é um só', async () => {
  const id = uuid(); const r = await Promise.all(Array.from({ length: 6 }, () => totem.ok('PUT', `/api/totem/pedidos/${id}`, corpo())));
  assert.equal(new Set(r.map((x) => x.senha)).size, 1);
  assert.equal((await painel.ok('GET', '/api/painel/pedidos')).pedidos.filter((x: any) => x.id === id).length, 1);
});
test('preço diferente do que o cliente viu: avisa em vez de cobrar', async () => {
  const r = await totem.chamar('PUT', `/api/totem/pedidos/${uuid()}`, corpo({ totalVisto: 6600 }));
  assert.equal(r.status, 409); assert.equal(r.json.erro.codigo, 'PRECO_MUDOU');
});
test('pedido torto é recusado com motivo', async () => {
  for (const [x, status] of [[{ itens: [] }, 400], [{ itens: [{ produtoId: xis, quantidade: 1.5 }] }, 400], [{ itens: [{ produtoId: xis, quantidade: -1 }] }, 400], [{ itens: [{ produtoId: 'nada', quantidade: 1 }] }, 404], [{ itens: [{ produtoId: xis, quantidade: 1, opcoes: ['nada'] }] }, 409], [{ documento: '11111111111' }, 400], [{ pagamento: 'cartao' }, 400], [{ pagamento: 'pix' }, 409]] as const)
    assert.equal((await totem.chamar('PUT', `/api/totem/pedidos/${uuid()}`, corpo(x))).status, status, JSON.stringify(x));
});
test('sem internet: a senha do cliente vale, e o que mudou vira aviso', async () => {
  const novo = (await painel.ok('POST', '/api/painel/produtos', { nome: 'Torta', preco: 1000 })).id;
  const base = { itens: [{ produtoId: novo, quantidade: 1, visto: '1x Torta' }], pagamento: 'caixa', totalVisto: 1000, semInternet: true };
  await painel.ok('PATCH', `/api/painel/produtos/${novo}`, { preco: 1200 }); await painel.ok('DELETE', `/api/painel/produtos/${novo}`);
  const p = await totem.ok('PUT', `/api/totem/pedidos/${uuid()}`, { ...base, numero: 40, criadoEm: Date.now() - 60_000 });
  assert.equal(p.senha, 'A040');
  const v = (await painel.ok('GET', '/api/painel/pedidos')).pedidos.find((x: any) => x.id === p.id);
  assert.equal(v.semInternet, true); assert.equal(v.avisos.length, 2); assert.match(v.avisos.join(), /R\$\s10,00.*R\$\s12,00/);
  assert.equal((await totem.ok('PUT', `/api/totem/pedidos/${uuid()}`, corpo())).senha, 'A041', 'o próximo segue dali');
  const rep = await totem.ok('PUT', `/api/totem/pedidos/${uuid()}`, { ...base, numero: 40 });
  assert.equal(rep.senha, 'A040');
  assert.match((await painel.ok('GET', '/api/painel/pedidos')).pedidos.find((x: any) => x.id === rep.id).avisos.join(), /dois pedidos/);
});
test('uma loja não vê nem mexe no que é da outra', async () => {
  const b = await a.loja('B'); const tb = await a.aparelho(b);
  const p = await totem.ok('PUT', `/api/totem/pedidos/${uuid()}`, corpo()); const ap = (await painel.ok('GET', '/api/painel/aparelhos')).aparelhos[0].id;
  const cat = (await painel.ok('GET', '/api/painel/catalogo')).categorias[0].id;
  for (const [c, m, u, x] of [[tb, 'GET', `/api/totem/pedidos/${p.id}`], [tb, 'PUT', `/api/totem/pedidos/${p.id}`, corpo()], [tb, 'PUT', `/api/totem/pedidos/${uuid()}`, corpo()], [b, 'POST', `/api/painel/pedidos/${p.id}/cancelar`], [b, 'PATCH', `/api/painel/produtos/${xis}`, { preco: 1 }], [b, 'DELETE', `/api/painel/produtos/${xis}`], [b, 'DELETE', `/api/painel/aparelhos/${ap}`], [b, 'DELETE', `/api/painel/categorias/${cat}`]] as [Cliente, string, string, object?][])
    assert.equal((await c.chamar(m, u, x)).status, 404, `${m} ${u}`);
  assert.equal((await b.chamar('POST', '/api/painel/produtos', { nome: 'X', preco: 1, categoriaId: cat })).status, 400);
  assert.equal((await b.ok('GET', '/api/painel/pedidos')).pedidos.length, 0);
});
test('aparelho desvinculado para na hora; o código serve uma vez só', async () => {
  const t = a.cliente(); const { codigo } = await t.ok('POST', '/api/vinculo', {});
  assert.equal((await t.ok('GET', '/api/vinculo')).situacao, 'esperando');
  const { id, letra } = await painel.ok('POST', '/api/painel/aparelhos', { codigo, nome: 'Fundo' });
  assert.equal(letra, 'B');
  assert.equal((await painel.chamar('POST', '/api/painel/aparelhos', { codigo, nome: 'De novo' })).status, 404);
  await t.ok('GET', '/api/vinculo'); await t.ok('GET', '/api/totem/estado');
  await painel.ok('DELETE', `/api/painel/aparelhos/${id}`);
  assert.equal((await t.chamar('GET', '/api/totem/estado')).status, 401);
});
test('planilha: confere antes, atualiza pelo código, cria o que falta', async () => {
  const arq = Buffer.from('Nome;Preço;Categoria;Código\nXis novo;26,00;Lanches;789\nÁgua;4,50;Bebidas;111\n');
  const antes = await painel.ok('POST', '/api/painel/planilha', new Uint8Array(arq));
  assert.equal(antes.total, 2); assert.equal((await painel.ok('GET', '/api/painel/catalogo')).produtos.find((p: any) => p.id === xis).preco, 2500);
  assert.deepEqual(await painel.ok('POST', '/api/painel/planilha?aplicar=1', new Uint8Array(arq)), { novos: 1, alterados: 1, desativados: 0, quantosProblemas: 0 });
  const { produtos } = await painel.ok('GET', '/api/painel/catalogo'); const x = produtos.find((p: any) => p.id === xis);
  assert.equal(x.nome, 'Xis novo'); assert.equal(x.preco, 2600); assert.equal(x.adicionais.length, 1, 'os adicionais ficam');
  await painel.ok('PATCH', `/api/painel/produtos/${xis}`, { nome: 'Xis', preco: 2500 });
});
test('imagem: só foto de verdade', async () => {
  assert.equal((await painel.chamar('PUT', `/api/painel/produtos/${suco}/imagem`, new Uint8Array(Buffer.from('<svg onload=alert(1)>')))).status, 400);
  const { imagem } = await painel.ok('PUT', `/api/painel/produtos/${suco}/imagem`, new Uint8Array(Buffer.from('\x89PNG\r\n\x1a\n0000', 'latin1')));
  assert.equal((await fetch(a.base + imagem)).headers.get('content-type'), 'image/png');
});

// ── Pix pelo Mercado Pago ──
async function comPix() {
  const cob = new Map<string, any>(); let corrida = false; let fora = false;
  const mp = await pdv(({ metodo, caminho, corpo: b }) => {
    if (fora) return { status: 503 };
    if (caminho === '/users/me') return { json: { id: 7, nickname: 'LOJA' } };
    if (metodo === 'POST') { const c = { id: cob.size + 1, status: 'pending', transaction_amount: b.transaction_amount, ref: b.external_reference, point_of_interaction: { transaction_data: { qr_code: `pix-${b.external_reference}` } } }; cob.set(String(c.id), c); return { status: 201, json: c }; }
    if (caminho.includes('/search')) return { json: { results: [...cob.values()].filter((c) => caminho.endsWith(c.ref)) } };
    const c = cob.get(caminho.split('/').pop()!);
    if (metodo === 'PUT') { if (corrida) c.status = 'approved'; if (c.status !== 'pending') return { status: 400, json: {} }; c.status = 'cancelled'; }
    return { json: c };
  });
  const amb = await subir({ MERCADOPAGO_URL: mp.url }); const dono = await amb.loja(); const t = await amb.aparelho(dono);
  await dono.ok('PUT', '/api/painel/pix', { token: 'APP_USR-1234567890123456' });
  const prod = (await dono.ok('POST', '/api/painel/produtos', { nome: 'Pão', preco: 150 })).id;
  const pedir = (id = uuid()) => t.ok('PUT', `/api/totem/pedidos/${id}`, { itens: [{ produtoId: prod, quantidade: 1 }], pagamento: 'pix', totalVisto: 150 });
  return { cob, mp, amb, dono, t, pedir, corrida: () => { corrida = true; }, fora: (v: boolean) => { fora = v; }, doPainel: async (id: string) => (await dono.ok('GET', '/api/painel/pedidos')).pedidos.find((p: any) => p.id === id), fim: async () => { await amb.fim(); await mp.fim(); } };
}
test('Pix: QR na tela, confirma quando paga, token nunca volta', async () => {
  const x = await comPix();
  try {
    const p = await x.pedir(); assert.equal(p.estado, 'aguardando_pagamento'); assert.match(p.pix.qr, /<svg/); assert.equal(x.cob.get('1').transaction_amount, 1.5);
    assert.equal((await x.t.ok('GET', `/api/totem/pedidos/${p.id}`)).estado, 'aguardando_pagamento');
    x.cob.get('1').status = 'approved'; await new Promise((ok) => setTimeout(ok, 2_050));
    const f = await x.t.ok('GET', `/api/totem/pedidos/${p.id}`); assert.equal(f.estado, 'confirmado'); assert.equal(f.pago, true); assert.equal(f.pix, null);
    assert.ok(!JSON.stringify(await x.dono.ok('GET', '/api/painel/loja')).includes('APP_USR'));
    assert.equal(x.mp.recebidos.find((r) => r.metodo === 'POST')!.req.headers['x-idempotency-key'], p.id);
  } finally { await x.fim(); }
});
test('Pix: desistir cancela a cobrança; pago no mesmo instante, o pedido vale', async () => {
  const x = await comPix();
  try {
    const p = await x.pedir(); assert.equal((await x.t.ok('POST', `/api/totem/pedidos/${p.id}/desistir`, {})).estado, 'cancelado'); assert.equal(x.cob.get('1').status, 'cancelled');
    const q = await x.pedir(); x.corrida();
    assert.equal((await x.t.ok('POST', `/api/totem/pedidos/${q.id}/desistir`, {})).estado, 'confirmado');
    const v = await x.doPainel(q.id); assert.equal(v.pago, true); assert.match(v.avisos[0], /depois que o cliente saiu/);
  } finally { await x.fim(); }
});
test('Pix: provedor fora do ar não prende o cliente, e a cobrança é conferida depois', async () => {
  const x = await comPix();
  try {
    x.fora(true); const id = uuid();
    const r = await x.t.chamar('PUT', `/api/totem/pedidos/${id}`, { itens: [{ produtoId: (await x.dono.ok('GET', '/api/painel/catalogo')).produtos[0].id, quantidade: 1 }], pagamento: 'pix', totalVisto: 150 });
    assert.equal(r.status, 502); assert.equal((await x.doPainel(id)).estado, 'cancelando');
    x.fora(false); await ate(async () => { esquecerConferencia(x.amb.app); await x.amb.app.pedidos.rodada(); return (await x.doPainel(id)).estado === 'cancelado'; });
  } finally { await x.fim(); }
});
test('Pix: prazo vencido cancela sozinho, mesmo com o totem desligado', async () => {
  const x = await comPix();
  try {
    const p = await x.pedir(); x.amb.app.lojas.db.prepare('UPDATE pedidos SET pix_expira = 1 WHERE id = ?').run(p.id);
    await x.amb.reabrir(); await x.amb.app.pedidos.rodada();
    assert.equal(x.amb.app.pedidos.ler(p.id)!.estado, 'cancelado'); assert.equal(x.cob.get('1').status, 'cancelled');
  } finally { await x.fim(); }
});
test('identidade da loja: vale o que o editor manda, chega ao totem, à TV e à prévia, e o que não serve é recusado', async () => {
  const dono = await a.loja('Restaurante e Pizzaria Bella Napoli'), t = await a.aparelho(dono), loja = async () => (await t.ok('GET', '/api/totem/estado')).loja, PNG = new Uint8Array(Buffer.from('\x89PNG\r\n\x1a\n0000', 'latin1'));
  const nova = await loja(); assert.deepEqual([nova.fundo, nova.letra, nova.cantos, nova.capa, nova.nomeCurto], ['cor', 'cheia', 'suaves', null, '']);
  // Loja de antes desta versão não tem o fundo gravado: continua preta, e não amanhece de outra cor.
  const { db } = a.app.lojas, { id, config } = db.prepare('SELECT id, config FROM lojas ORDER BY rowid DESC LIMIT 1').get() as { id: string; config: string }, { fundo: _, ...antiga } = JSON.parse(config); db.prepare('UPDATE lojas SET config = ? WHERE id = ?').run(JSON.stringify(antiga), id); assert.equal((await loja()).fundo, 'escuro'); db.prepare('UPDATE lojas SET config = ? WHERE id = ?').run(config, id);
  await dono.ok('PATCH', '/api/painel/loja', { fundo: 'escuro', letra: 'moderna', cantos: 'redondos', nomeCurto: 'Bella', cor: '#AA1122' }); const capa = (await dono.ok('POST', '/api/painel/imagens', PNG)).imagem; assert.equal((await loja()).capa, null, 'guardar a imagem ainda não muda a loja'); await dono.ok('PATCH', '/api/painel/loja', { capa });
  const x = await loja(); assert.deepEqual([x.fundo, x.letra, x.cantos, x.nomeCurto, x.cor], ['escuro', 'moderna', 'redondos', 'Bella', '#aa1122']); assert.match(x.capa, /^\/imagens\//); assert.equal(x.capa, capa);
  const previa = await dono.ok('GET', '/api/painel/previa'); assert.equal(previa.estado.loja.fundo, 'escuro'); assert.equal(previa.estado.loja.capa, capa); assert.match(previa.qr, /^<svg/);
  for (const ruim of [{ fundo: 'roxo' }, { letra: 'comic' }, { cantos: 'tortos' }, { nomeCurto: 'x'.repeat(23) }, { cor: 'red' }, { cor: '#fff' }, { logo: 'https://outro.site/x.png' }, { logo: '/imagens/../x.png' }, { capa: 'data:image/png;base64,AAAA' }, { capa: 5 }, { logo: null, capa: null, chamada: '  ' }]) assert.equal((await dono.chamar('PATCH', '/api/painel/loja', ruim)).status, 400, JSON.stringify(ruim)); assert.equal((await loja()).fundo, 'escuro');
  assert.ok((await dono.chamar('POST', '/api/painel/imagens', new Uint8Array(Buffer.from('<svg onload=alert(1)>')))).status >= 400); assert.equal((await loja()).capa, capa); await dono.ok('PATCH', '/api/painel/loja', { capa: null }); assert.equal((await loja()).capa, null);
  assert.equal((await a.cliente().chamar('GET', '/api/painel/previa')).status, 401); assert.equal((await t.chamar('GET', '/api/painel/previa')).status, 401, 'o totem não lê o painel');
});
test('foto recortada: o endereço diz que não tem fundo, e a imagem abre', async () => {
  const dono = await a.loja('Recorte'), png = new Uint8Array(Buffer.from('\x89PNG\r\n\x1a\n0000', 'latin1')), jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
  const solta = (await dono.ok('POST', '/api/painel/imagens?recorte=1', png)).imagem; assert.match(solta, /^\/imagens\/[0-9a-f]{32}-r\.png$/);
  assert.match((await dono.ok('POST', '/api/painel/imagens', png)).imagem, /^\/imagens\/[0-9a-f]{32}\.png$/); assert.match((await dono.ok('POST', '/api/painel/imagens?recorte=1', jpg)).imagem, /[0-9a-f]{32}\.jpg$/, 'JPG não tem transparência');
  const r = await fetch(a.base + solta); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/png'); await r.arrayBuffer();
  await dono.ok('PATCH', '/api/painel/loja', { capa: solta }); assert.equal((await dono.ok('GET', '/api/painel/previa')).estado.loja.capa, solta);
});
