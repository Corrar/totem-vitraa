// Problemas achados na revisão: cada teste reproduz um deles.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conferirModelo, generico, preencher } from '../src/conectores/generico.ts';
import { origem } from '../src/http.ts';
import { Cofre } from '../src/segredos.ts';
import { ate, esquecerConferencia, pdv, subir, uuid } from './ajuda.ts';

async function comMp() {
  const e = { status: 0, conta: 7, recusaToken: '' }; const cob = new Map<string, any>();
  const mp = await pdv(({ metodo, caminho, corpo, req }) => {
    if (e.recusaToken && req.headers.authorization?.endsWith(e.recusaToken)) return { status: 401, json: {} };
    if (caminho === '/users/me') return { json: { id: e.conta, nickname: `LOJA${e.conta}` } };
    if (metodo === 'POST') { if (e.status) return { status: e.status, json: { message: 'não' } }; const c = { id: cob.size + 1, status: 'pending', ref: corpo.external_reference, point_of_interaction: { transaction_data: { qr_code: 'pix' } } }; cob.set(String(c.id), c); return { status: 201, json: c }; }
    if (caminho.includes('/search')) return e.status ? { status: e.status } : { json: { results: [...cob.values()].filter((c) => caminho.endsWith(c.ref)) } };
    const c = cob.get(caminho.split('/').pop()!); if (metodo === 'PUT' && c.status === 'pending') c.status = 'cancelled'; return { json: c };
  });
  const a = await subir({ MERCADOPAGO_URL: mp.url }); const dono = await a.loja(); const t = await a.aparelho(dono);
  const token = (n: string) => `APP_USR-123456789012345${n}`; await dono.ok('PUT', '/api/painel/pix', { token: token('a') });
  const prod = (await dono.ok('POST', '/api/painel/produtos', { nome: 'Torta', preco: 1000, estoque: 3 })).id; const estoque = async () => (await dono.ok('GET', '/api/painel/catalogo')).produtos[0].estoque;
  const pedir = (x: object = {}, id = uuid()) => t.chamar('PUT', `/api/totem/pedidos/${id}`, { itens: [{ produtoId: prod, quantidade: 2 }], pagamento: 'pix', totalVisto: 2000, ...x });
  return { e, cob, a, dono, t, token, prod, estoque, pedir, fim: async () => { await a.fim(); await mp.fim(); } };
}

test('Pix que não abriu devolve o estoque na hora, uma vez só', async () => {
  const x = await comMp();
  try {
    x.e.status = 503; const id = uuid(); assert.equal((await x.pedir({}, id)).status, 502); assert.equal(await x.estoque(), 3, 'sem esperar a conferência');
    assert.equal((await x.dono.chamar('DELETE', '/api/painel/pix')).status, 200, 'QR que ninguém viu não prende a conta'); 
    await x.dono.ok('PUT', '/api/painel/pix', { token: x.token('a') }); x.e.status = 0; await ate(async () => { esquecerConferencia(x.a.app); await x.a.app.pedidos.rodada(); return x.a.app.pedidos.ler(id)!.estado === 'cancelado'; }); assert.equal(await x.estoque(), 3);
    x.e.status = 400; const r = uuid(); assert.equal((await x.pedir({}, r)).status, 502); assert.equal(x.a.app.pedidos.ler(r)!.estado, 'cancelado', 'recusa definitiva não fica para conferir'); assert.equal(await x.estoque(), 3);
  } finally { await x.fim(); }
});
test('trocar ou desligar o Pix espera quem está pagando, a não ser que a conta já não responda', async () => {
  const x = await comMp();
  try {
    const p = await x.pedir(); assert.equal(p.status, 200);
    assert.equal((await x.dono.chamar('DELETE', '/api/painel/pix')).json.erro.codigo, 'PIX_EM_ANDAMENTO'); assert.equal((await x.dono.chamar('PUT', '/api/painel/pix', { token: x.token('b') })).status, 200, 'token novo da mesma conta');
    x.e.conta = 8; assert.equal((await x.dono.chamar('PUT', '/api/painel/pix', { token: x.token('c') })).json.erro.codigo, 'PIX_EM_ANDAMENTO');
    x.e.recusaToken = x.token('b'); assert.equal((await x.dono.chamar('PUT', '/api/painel/pix', { token: x.token('c') })).status, 200);
    await ate(async () => { esquecerConferencia(x.a.app); await x.a.app.pedidos.rodada(); return x.a.app.pedidos.ler(p.json.id)!.estado === 'cancelado'; });
    const v = (await x.dono.ok('GET', '/api/painel/pedidos')).pedidos.find((y: any) => y.id === p.json.id); assert.match(v.avisos.join(), /extrato da conta antiga/);
  } finally { await x.fim(); }
});
test('cancelar devolve só o que saiu: contagem ligada depois da venda não ganha unidade', async () => {
  const x = await comMp();
  try {
    await x.dono.ok('PATCH', `/api/painel/produtos/${x.prod}`, { estoque: null }); const p = await x.pedir({ pagamento: 'caixa' });
    await x.dono.ok('PATCH', `/api/painel/produtos/${x.prod}`, { estoque: 5, estoqueVisto: null }); await x.dono.ok('POST', `/api/painel/pedidos/${p.json.id}/cancelar`, {}); assert.equal(await x.estoque(), 5);
    await x.dono.ok('PATCH', `/api/painel/produtos/${x.prod}`, { estoque: 1 }); const q = await x.pedir({ pagamento: 'caixa', semInternet: true }); assert.equal(await x.estoque(), 0); await x.dono.ok('POST', `/api/painel/pedidos/${q.json.id}/cancelar`, {}); assert.equal(await x.estoque(), 1);
  } finally { await x.fim(); }
});
test('a tela de edição aberta não desfaz a baixa da venda', async () => {
  const x = await comMp();
  try {
    await x.pedir({ pagamento: 'caixa' }); const r = await x.dono.chamar('PATCH', `/api/painel/produtos/${x.prod}`, { estoque: 3, estoqueVisto: 3 });
    assert.equal(r.json.erro.codigo, 'ESTOQUE_MUDOU'); assert.match(r.json.erro.mensagem, /restar 1/); assert.equal(await x.estoque(), 1);
  } finally { await x.fim(); }
});
test('cupom que cobre tudo: conclui sem pagar, mesmo com o caixa desligado', async () => {
  const x = await comMp();
  try {
    await x.dono.ok('PATCH', '/api/painel/loja', { caixa: false }); await x.dono.ok('POST', '/api/painel/promocoes', { tipo: 'cupom', nome: 'Tudo', codigo: 'TUDO', percentual: 100 }).catch(() => x.dono.ok('POST', '/api/painel/promocoes', { tipo: 'cupom', nome: 'Tudo', codigo: 'TUDO', valor: 5000 }));
    const p = await x.pedir({ pagamento: 'caixa', cupom: 'TUDO', totalVisto: 0 }); assert.equal(p.status, 200, JSON.stringify(p.json)); assert.equal(p.json.total, 0); assert.equal(p.json.pago, true);
    assert.equal((await x.pedir({ pagamento: 'caixa' })).status, 409, 'com valor a pagar, o caixa continua desligado');
  } finally { await x.fim(); }
});

test('PDV por API: redirecionamento e 408 não repetem sozinhos; cancelar depois de entregue avisa', async () => {
  let status = 302; const p = await pdv(({ caminho }) => (caminho === '/produtos' ? { json: [{ id: 'a', nome: 'Café', preco: '12.500', codigo: '789' }, { id: 'b', nome: 'Chá', preco: '4,50' }] } : { status, json: {} })); const a = await subir();
  try {
    const dono = await a.loja(); const t = await a.aparelho(dono); const mao = (await dono.ok('POST', '/api/painel/produtos', { nome: 'Café da casa', preco: 700, codigo: '789' })).id;
    await dono.ok('PUT', '/api/painel/conector', { tipo: 'generico', precoEm: 'reais', catalogo: { url: `${p.url}/produtos` }, pedido: { url: `${p.url}/pedidos` } }); const cat = async () => (await dono.ok('GET', '/api/painel/catalogo')).produtos;
    const [cafe] = await cat(); assert.equal(cafe.preco, 1250, 'ponto em API é decimal'); assert.equal(cafe.codigo, '789', 'o código fica com o do PDV'); assert.ok(!(await cat()).some((x: any) => x.id === mao));
    const pedir = async () => { const id = uuid(); await t.ok('PUT', `/api/totem/pedidos/${id}`, { itens: [{ produtoId: cafe.id, quantidade: 1 }], pagamento: 'caixa', totalVisto: 1250 }); await ate(() => !['pendente', 'enviando'].includes(a.app.pedidos.ler(id)!.envio)); return id; };
    for (status of [302, 408]) assert.equal(a.app.pedidos.ler(await pedir())!.envio, 'incerto', String(status));
    status = 200; const ok = await pedir(); assert.equal(a.app.pedidos.ler(ok)!.envio, 'enviado'); await dono.ok('POST', `/api/painel/pedidos/${ok}/cancelar`, {});
    assert.match((await dono.ok('GET', '/api/painel/pedidos')).pedidos.find((x: any) => x.id === ok).avisos.join(), /cancele lá também/);
    const plan = Buffer.from('Nome;Preço;Código\nCafé importado;9,00;789\nPão;1,00;55\n'); const r = await dono.ok('POST', '/api/painel/planilha?aplicar=1', new Uint8Array(plan)); assert.deepEqual([r.novos, r.quantosProblemas], [1, 1]);
    await dono.ok('PUT', '/api/painel/conector', { tipo: 'cupom' }); assert.ok((await cat()).some((x: any) => x.id === mao && x.preco === 700), 'desligou o PDV: o da casa volta');
  } finally { await a.fim(); await p.fim(); }
});
test('modelo do pedido: teto de tamanho e erro ao salvar, não na venda', async () => {
  const itens = Array.from({ length: 60 }, (_, i) => ({ id: i })); let m: unknown = '{{a.id}}'; for (let i = 0; i < 4; i++) m = { $cada: 'pedido.itens', $como: 'a', $modelo: m };
  assert.throws(() => preencher(m, { pedido: { itens } }), /grande demais/); assert.throws(() => preencher({ $cada: 'pedido.itens', $modelo: '{{pedido}}' }, { pedido: { itens: Array.from({ length: 5000 }, () => ({ x: 'y'.repeat(90) })) } }), /grande demais/);
  assert.throws(() => conferirModelo({ cliente: '{{pedido.nome}}' }), /pedido\.nome/); assert.throws(() => conferirModelo({ $cada: 'pedido.produtos', $modelo: 1 }), /pedido\.produtos/); conferirModelo({ c: '{{pedido.cliente.nome}}', i: { $cada: 'pedido.itens', $modelo: { c: '{{item.codigo}}', o: '{{item.observacao}}', a: { $cada: 'item.opcoes', $como: 'o', $modelo: '{{o.nome}}' } } } });
  const a = await subir(); try { const d = await a.loja(); const r = await d.chamar('PUT', '/api/painel/conector', { tipo: 'generico', precoEm: 'reais', pedido: { url: 'https://pdv.test/x', modelo: { c: '{{pedido.nome}}' } } }); assert.equal(r.status, 400); assert.match(r.json.erro.mensagem, /pedido\.nome/); } finally { await a.fim(); }
  assert.ok(generico);
});
test('limite por endereço: o IPv6 conta pela casa inteira', () => {
  assert.equal(origem('2001:db8:1:2:aaaa::1'), origem('2001:db8:1:2:bbbb:1:2:3')); assert.notEqual(origem('2001:db8:1:2::1'), origem('2001:db8:1:3::1')); assert.equal(origem('::ffff:10.0.0.1'), '10.0.0.1'); assert.equal(origem('10.0.0.1'), '10.0.0.1'); assert.equal(origem('::1'), '0:0:0:0::/64');
});
test('planilha: a linha com problema não tira o produto do totem, e o aviso diz quem sai', async () => {
  const a = await subir();
  try {
    const d = await a.loja(); for (const [nome, codigo] of [['Arroz', '1'], ['Feijão', '2'], ['Milho', '3']]) await d.ok('POST', '/api/painel/produtos', { nome, preco: 500, codigo });
    const arq = new Uint8Array(Buffer.from('Nome;Preço;Código\nArroz;abc;1\nFeijão;9.999.999,00;\nMilho verde;6,00;3\nMilho;7,00;\n')); const v = await d.ok('POST', '/api/painel/planilha', arq);
    assert.equal(v.quantosProblemas, 2); assert.match(v.problemas[1].motivo, /alto demais/); assert.deepEqual(v.sairiam, { quantos: 0, nomes: [] }); assert.deepEqual([v.novos, v.alterados], [1, 1]);
    const so = new Uint8Array(Buffer.from('Nome;Preço;Código\nMilho;6,00;3\n')); assert.deepEqual((await d.ok('POST', '/api/painel/planilha', so)).sairiam, { quantos: 2, nomes: ['Arroz', 'Feijão'] });
    const muitos = new Uint8Array(Buffer.from('Nome;Preço;Código\n' + Array.from({ length: 20_000 }, (_, i) => `P${i};1,00;9${i}`).join('\n'))); const t0 = performance.now(); assert.equal((await d.ok('POST', '/api/painel/planilha?aplicar=1', muitos)).novos, 20_000); const ms = performance.now() - t0; assert.ok(ms < 5_000, `20 mil produtos em ${Math.round(ms)} ms`);
  } finally { await a.fim(); }
});
test('virou o dia: o pedido que está na cozinha continua na lista de hoje', async () => {
  const x = await comMp();
  try {
    const p = await x.pedir({ pagamento: 'caixa' }); x.a.app.lojas.db.prepare(`UPDATE pedidos SET dia = '2020-01-01' WHERE id = ?`).run(p.json.id); const ids = async () => (await x.dono.ok('GET', '/api/painel/pedidos')).pedidos.map((y: any) => y.id);
    assert.deepEqual(await ids(), [p.json.id]); await x.dono.ok('POST', `/api/painel/pedidos/${p.json.id}/receber`, {}); await x.dono.ok('POST', `/api/painel/pedidos/${p.json.id}/concluir`, {}); assert.deepEqual(await ids(), []);
  } finally { await x.fim(); }
});
test('o service worker pode buscar a foto que está no endereço do PDV', async () => {
  const a = await subir(); try { assert.match((await fetch(`${a.base}/totem/sw.js`)).headers.get('content-security-policy')!, /connect-src 'self' https: http:/); assert.doesNotMatch((await fetch(`${a.base}/totem/`)).headers.get('content-security-policy')!, /connect-src/); } finally { await a.fim(); }
});
test('servidor desligado o fim de semana: o Pix pago aparece; o que não responde é que se desiste', async () => {
  const x = await comMp(); const passam = (id: string, h: number) => x.a.app.lojas.db.prepare('UPDATE pedidos SET criado_em = criado_em - ?, pix_expira = pix_expira - ?, dia = ? WHERE id = ?').run(h * 3_600_000, h * 3_600_000, '2020-01-03', id);
  const rodar = (id: string) => ate(async () => { esquecerConferencia(x.a.app); await x.a.app.pedidos.rodada(); return ['confirmado', 'cancelado'].includes(x.a.app.pedidos.ler(id)!.estado); });
  try {
    const p = (await x.pedir({ itens: [{ produtoId: x.prod, quantidade: 1 }], totalVisto: 1000 })).json.id; const q = (await x.pedir({ itens: [{ produtoId: x.prod, quantidade: 1 }], totalVisto: 1000 })).json.id; passam(p, 60); passam(q, 60); Object.assign(x.cob.get('1'), { status: 'approved', transaction_amount: 10 });
    await rodar(p); await rodar(q); assert.equal(x.a.app.pedidos.ler(p)!.estado, 'confirmado'); assert.ok(x.a.app.pedidos.ler(p)!.pago_em); assert.equal(x.a.app.pedidos.ler(q)!.estado, 'cancelado');
    assert.ok((await x.dono.ok('GET', '/api/painel/pedidos')).pedidos.some((y: any) => y.id === p), 'pago agora: aparece na lista de hoje, e não só na da sexta');
    const r = (await x.pedir({ itens: [{ produtoId: x.prod, quantidade: 1 }], totalVisto: 1000 })).json.id; passam(r, 60); x.e.recusaToken = x.token('a'); await rodar(r); assert.equal(x.a.app.pedidos.ler(r)!.estado, 'cancelado'); assert.match(x.a.app.pedidos.ler(r)!.avisos.join(), /Veja no extrato/);
  } finally { await x.fim(); }
});
test('a chave dos segredos mudou: painel e totem abrem, e dá para digitar o token de novo', async () => {
  const x = await comMp();
  try {
    (x.a.app.lojas as unknown as { cofre: Cofre }).cofre = new Cofre(Buffer.alloc(32, 7));
    assert.equal((await x.dono.chamar('GET', '/api/painel/loja')).status, 200); assert.equal((await x.t.chamar('GET', '/api/totem/estado')).status, 200);
    assert.equal((await x.pedir()).status, 502, 'o Pix falha com aviso'); assert.equal((await x.pedir({ pagamento: 'caixa' })).status, 200);
    await x.dono.ok('PUT', '/api/painel/pix', { token: x.token('a') }); assert.equal((await x.pedir({ itens: [{ produtoId: x.prod, quantidade: 1 }], totalVisto: 1000 })).status, 200);
  } finally { await x.fim(); }
});
test('Pix antigo com a internet ainda fora ao ligar: insiste, e o pago aparece quando ela volta', async () => {
  const x = await comMp(); const { pedidos, lojas } = x.a.app;
  try {
    const p = (await x.pedir({ itens: [{ produtoId: x.prod, quantidade: 1 }], totalVisto: 1000 })).json.id; lojas.db.prepare('UPDATE pedidos SET criado_em = criado_em - ?, pix_expira = pix_expira - ? WHERE id = ?').run(72 * 3_600_000, 72 * 3_600_000, p);
    Object.assign(x.cob.get('1'), { status: 'approved', transaction_amount: 10 }); const rodar = async () => { esquecerConferencia(x.a.app); await pedidos.rodada(); return pedidos.ler(p)!.estado; };
    const url = lojas.cfg.mercadoPagoUrl; const rede = (u: string) => { (lojas.cfg as { mercadoPagoUrl: string }).mercadoPagoUrl = u; };
    rede('http://127.0.0.1:9'); assert.equal(await rodar(), 'cancelando'); assert.equal(await rodar(), 'cancelando'); rede(url); assert.equal(await rodar(), 'confirmado');
    // Não insiste para sempre.
    const q = (await x.pedir({ itens: [{ produtoId: x.prod, quantidade: 1 }], totalVisto: 1000 })).json.id; lojas.db.prepare('UPDATE pedidos SET criado_em = criado_em - ? WHERE id = ?').run(72 * 3_600_000, q);
    pedidos.insistePixMs = 0; rede('http://127.0.0.1:9'); esquecerConferencia(x.a.app); await pedidos.rodada(); assert.equal(pedidos.ler(q)!.estado, 'cancelado'); assert.match(pedidos.ler(q)!.avisos.join(), /Veja no extrato/); rede(url);
  } finally { await x.fim(); }
});
test('pedido que ficou dias guardado no totem sem internet aparece na lista de hoje ao chegar', async () => {
  const a = await subir(); const d = await a.loja(); const t = await a.aparelho(d);
  try {
    const prod = (await d.ok('POST', '/api/painel/produtos', { nome: 'Café', preco: 500 })).id;
    const r = await t.ok('PUT', `/api/totem/pedidos/${uuid()}`, { itens: [{ produtoId: prod, quantidade: 1 }], pagamento: 'caixa', totalVisto: 500, semInternet: true, numero: 1, criadoEm: Date.now() - 26 * 3_600_000 });
    assert.ok((await d.ok('GET', '/api/painel/pedidos')).pedidos.some((p: any) => p.id === r.id));
  } finally { await a.fim(); }
});
test('planilha: nome repetido numa categoria nova é produto novo, e não troca um dos que existem', async () => {
  const a = await subir(); const d = await a.loja();
  try {
    const manda = (t: string) => d.ok('POST', '/api/painel/planilha?aplicar=1', new Uint8Array(Buffer.from(t))); const ver = async () => { const c = await d.ok('GET', '/api/painel/catalogo'); return c.produtos.map((p: any) => `${p.nome} ${p.preco} ${c.categorias.find((x: any) => x.id === p.categoria_id)?.nome}`).sort(); };
    await manda('Nome;Preço;Categoria\nPequeno;5,00;Suco\nPequeno;9,00;Açaí\nÁgua;3,00;Suco\n');
    const r = await manda('Nome;Preço;Categoria\nPequeno;8,00;Vitamina\nÁgua;4,00;Bebidas\n'); assert.deepEqual([r.novos, r.alterados], [1, 1]);
    assert.deepEqual(await ver(), ['Pequeno 500 Suco', 'Pequeno 800 Vitamina', 'Pequeno 900 Açaí', 'Água 400 Bebidas'].sort());
  } finally { await a.fim(); }
});
test('planilha sem código com nomes repetidos: importar de novo atualiza, não duplica nem troca um pelo outro', async () => {
  const a = await subir(); const d = await a.loja();
  try {
    const manda = (t: string) => d.ok('POST', '/api/painel/planilha?aplicar=1&desativarFora=1', new Uint8Array(Buffer.from(t))); const ver = async () => { const c = await d.ok('GET', '/api/painel/catalogo'); return c.produtos.map((p: any) => [p.id, p.preco, c.categorias.find((x: any) => x.id === p.categoria_id)?.nome]).sort(); };
    await manda('Nome;Preço;Categoria\nPequeno;5,00;Suco\nPequeno;9,00;Açaí\n'); const antes = await ver(); assert.equal(antes.length, 2);
    const r = await manda('Nome;Preço;Categoria\nPequeno;9,00;Açaí\nPequeno;5,00;Suco\n'); assert.deepEqual([r.novos, r.alterados, r.desativados], [0, 2, 0]); assert.deepEqual(await ver(), antes);
  } finally { await a.fim(); }
});
