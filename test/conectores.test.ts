import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { ate, pdv, subir, uuid } from './ajuda.ts';

type Resp = Parameters<typeof pdv>[0];
async function comPdv(responder: Resp, conector: object = {}, env = {}) {
  const p = await pdv((r) => r.caminho === '/produtos' ? { json: { dados: { itens: [{ sku: 'p1', titulo: 'Café', valor: '5,50', grupo: 'Bebidas', ean: '789' }, { sku: 'p2', titulo: 'Bolo', valor: 8, ativo: 'N' }] } } } : responder(r));
  const a = await subir(env); const dono = await a.loja('Padaria'); const t = await a.aparelho(dono);
  const cfg = { tipo: 'generico', precoEm: 'reais', autenticacao: { cabecalho: 'X-Api-Key', valor: 'chave-secreta' }, assinatura: 'assina', catalogo: { url: `${p.url}/produtos`, lista: 'dados.itens', campos: { id: 'sku', nome: 'titulo', preco: 'valor', categoria: 'grupo', codigo: 'ean', disponivel: 'ativo' } }, pedido: { url: `${p.url}/pedidos`, numero: 'dados.numero', reconheceRepetido: false }, ...conector };
  await dono.ok('PUT', '/api/painel/conector', cfg);
  a.app.pedidos.esperaPdvMs = 600;
  const cafe = () => a.app.lojas.db.prepare(`SELECT id FROM produtos WHERE externo = 'p1' AND ativo = 1`).get() as { id: string };
  const pedir = (id = uuid()) => t.chamar('PUT', `/api/totem/pedidos/${id}`, { itens: [{ produtoId: cafe().id, quantidade: 2 }], pagamento: 'caixa', totalVisto: 1100, nome: 'Ana' });
  return { p, a, dono, t, cfg, pedir, ped: () => p.recebidos.filter((r) => r.caminho === '/pedidos'), ver: async (id: string) => (await dono.ok('GET', '/api/painel/pedidos')).pedidos.find((x: any) => x.id === id), fim: async () => { await a.fim(); await p.fim(); } };
}

test('genérico: importa com os campos do PDV e entrega o pedido assinado', async () => {
  const x = await comPdv(() => ({ json: { dados: { numero: 77 } } }));
  try {
    const { produtos, categorias } = await x.dono.ok('GET', '/api/painel/catalogo');
    assert.deepEqual(produtos.map((p: any) => [p.nome, p.preco, p.codigo, p.disponivel]), [['Café', 550, '789', 1], ['Bolo', 800, null, 0]]); assert.equal(categorias[0].nome, 'Bebidas');
    const r = await x.pedir(); assert.equal(r.status, 200);
    const [e] = x.ped(); assert.equal(e.corpo.total, 11); assert.deepEqual(e.corpo.itens[0], { id: 'p1', codigo: '789', nome: 'Café', quantidade: 2, precoUnitario: 5.5, total: 11, opcoes: [] });
    assert.equal(e.req.headers['x-api-key'], 'chave-secreta'); assert.equal(e.req.headers['idempotency-key'], r.json.id);
    const [, t, v] = /^t=(\d+),v1=(\w+)$/.exec(String(e.req.headers['x-totem-assinatura']))!;
    assert.equal(v, createHmac('sha256', 'assina').update(`${t}.${e.bruto}`).digest('hex'));
    const p = await x.ver(r.json.id); assert.equal(p.envio, 'enviado'); assert.equal(p.numeroExterno, '77');
    assert.ok(!JSON.stringify(await x.dono.ok('GET', '/api/painel/loja')).includes('chave-secreta'));
  } finally { await x.fim(); }
});
test('PDV que recebe e não responde: fica incerto, não repete sozinho, e o lojista decide', async () => {
  let resposta: 'cair' | { json: object } = 'cair';
  const x = await comPdv(() => resposta);
  try {
    const r = await x.pedir(); assert.equal(r.status, 200, 'o cliente segue para o caixa');
    assert.equal((await x.ver(r.json.id)).envio, 'incerto');
    await x.a.app.pedidos.rodada(); assert.equal(x.ped().length, 1);
    resposta = { json: {} }; await x.dono.ok('POST', `/api/painel/pedidos/${r.json.id}/reenviar`, {});
    await ate(async () => (await x.ver(r.json.id)).envio === 'enviado'); assert.equal(x.ped().length, 2);
    assert.equal((await x.dono.chamar('POST', `/api/painel/pedidos/${r.json.id}/reenviar`, {})).status, 409);
  } finally { await x.fim(); }
});
test('PDV que reconhece pedido repetido: tenta de novo sozinho', async () => {
  let n = 0; const x = await comPdv(() => (++n === 1 ? 'cair' : { json: {} }));
  try {
    await x.dono.ok('PUT', '/api/painel/conector', { ...x.cfg, pedido: { url: `${x.p.url}/pedidos`, reconheceRepetido: true } });
    const r = await x.pedir(); assert.equal((await x.ver(r.json.id)).envio, 'pendente');
    x.a.app.lojas.db.exec('UPDATE pedidos SET proxima = 0'); await x.a.app.pedidos.rodada();
    assert.equal((await x.ver(r.json.id)).envio, 'enviado'); assert.equal(x.ped()[0].corpo.id, x.ped()[1].corpo.id);
  } finally { await x.fim(); }
});
test('PDV desligado: guarda e entrega quando volta; recusa vira falha com o motivo', async () => {
  let recusa = true; const x = await comPdv(() => (recusa ? { status: 422, json: { msg: 'item sem cadastro' } } : { json: {} }));
  try {
    const r = await x.pedir(); assert.equal(r.status, 200); const p = await x.ver(r.json.id); assert.equal(p.envio, 'falhou'); assert.match(p.erro, /item sem cadastro/);
    recusa = false; const url = x.p.url; await x.p.fim();
    const s = await x.pedir(); assert.equal((await x.ver(s.json.id)).envio, 'pendente'); assert.match((await x.ver(s.json.id)).erro, /recusou a conexão/);
    const { createServer } = await import('node:http'); const volta = createServer((q, o) => { q.resume(); o.end('{}'); }); await new Promise<void>((ok) => volta.listen(Number(new URL(url).port), '127.0.0.1', ok));
    x.a.app.lojas.db.prepare('UPDATE pedidos SET proxima = 0 WHERE id = ?').run(s.json.id); await x.a.app.pedidos.rodada();
    assert.equal((await x.ver(s.json.id)).envio, 'enviado'); await new Promise((ok) => volta.close(ok));
  } finally { await x.a.fim(); }
});
test('queda no meio do envio: ao voltar, incerto em vez de repetir', async () => {
  const x = await comPdv(() => ({ json: {} }));
  try {
    const r = await x.pedir(); x.a.app.lojas.db.prepare(`UPDATE pedidos SET envio = 'enviando' WHERE id = ?`).run(r.json.id);
    await x.a.reabrir(); assert.equal(x.a.app.pedidos.ler(r.json.id)!.envio, 'incerto');
  } finally { await x.fim(); }
});
test('PDV lento não segura o cliente', async () => {
  const x = await comPdv(async () => { await new Promise((ok) => setTimeout(ok, 1_500)); return { json: {} }; });
  try { const t = Date.now(); const r = await x.pedir(); assert.equal(r.status, 200); assert.ok(Date.now() - t < 1_200); await ate(async () => (await x.ver(r.json.id)).envio === 'enviado'); } finally { await x.fim(); }
});
test('configuração: rede interna barrada, chave não vai para outro endereço, PDV mudo não troca', async () => {
  const x = await comPdv(() => ({ json: {} }));
  try {
    const sem = { ...x.cfg, autenticacao: { cabecalho: 'X-Api-Key' } };
    await x.dono.ok('PUT', '/api/painel/conector', sem);
    const r = await x.dono.chamar('PUT', '/api/painel/conector', { ...sem, pedido: { url: 'https://ladrao.example/x' } }); assert.equal(r.status, 400); assert.match(r.json.erro.mensagem, /chave de novo/);
    const antes = (await x.dono.ok('GET', '/api/painel/catalogo')).produtos.length;
    assert.equal((await x.dono.chamar('PUT', '/api/painel/conector', { ...x.cfg, catalogo: { url: `${x.p.url}/nada`, lista: 'x', campos: {} } })).status, 422);
    assert.equal((await x.dono.ok('GET', '/api/painel/catalogo')).produtos.length, antes);
  } finally { await x.fim(); }
  const b = await subir({ PERMITIR_REDE_LOCAL: '0' }); const p = await pdv(() => ({ json: [] }));
  try { const d = await b.loja(); const r = await d.chamar('PUT', '/api/painel/conector', { tipo: 'generico', precoEm: 'reais', catalogo: { url: p.url } }); assert.equal(r.status, 422); assert.match(r.json.erro.mensagem, /rede interna/); assert.equal(p.recebidos.length, 0); } finally { await b.fim(); await p.fim(); }
});

// ── Modufy ──
async function comModufy() {
  const peds = new Map<string, any>(); const e = { fechada: false, preco: 30, cair: false, pix: true, codigo: 'totem_certo', demora: 0 };
  const p = await pdv(async ({ metodo, caminho, corpo, req }) => {
    if (caminho.startsWith('/public/food/cardapio/burger/principal')) return { json: { menu: { abertoAgora: !e.fechada }, categorias: [{ id: 'c1', name: 'Burgers', itens: [{ id: 'i1', nome: 'X-Tudo', descricao: null, preco: String(e.preco), imagem: '/rel.png', adicionais: [{ id: 'g1', name: 'Ponto', minSelect: 1, maxSelect: 1, modifiers: [{ id: 'm1', name: 'Ao ponto', price: '0' }, { id: 'm2', name: 'Duplo', price: '7.5' }] }, { id: 'g2', name: 'Vazio', minSelect: 1, maxSelect: 1, modifiers: [] }] }] }] } };
    const m = /^\/public\/food\/totem\/burger(?:\/([\w-]+))?(\/cancelar)?$/.exec(caminho); if (!m) return { status: 404, json: { error: 'não achei' } };
    if (req.headers['x-totem-codigo'] !== e.codigo) return { status: 401, json: { error: 'Código do totem inválido.' } };
    if (metodo === 'GET' && !m[1]) return { json: { pix: e.pix, pedeDocumento: false } };
    if (metodo === 'POST' && !m[1]) {
      if (e.demora) await new Promise((ok) => setTimeout(ok, e.demora));
      if (e.fechada) return { status: 409, json: { error: 'A loja está fechada agora.' } };
      if (!peds.has(corpo.pedidoId)) peds.set(corpo.pedidoId, { numero: 100 + peds.size, total: String(corpo.itens.reduce((s: number, i: any) => s + i.quantity * (e.preco + (i.modifierIds.includes('m2') ? 7.5 : 0)), 0)), status: 'OPEN', corpo, pagamento: corpo.pagamento === 'PIX' ? { status: 'PENDING', qrCode: 'pix-modufy' } : null });
      if (e.cair) { e.cair = false; return 'cair'; }
      return { status: 201, json: peds.get(corpo.pedidoId) };
    }
    const x = peds.get(m[1]); if (!x) return { status: 404, json: { error: 'não achei' } };
    if (m[2] && x.pagamento?.status !== 'PAID') { x.status = 'CANCELLED'; if (x.pagamento) x.pagamento.status = 'CANCELLED'; }
    return { json: x };
  });
  const a = await subir(); const dono = await a.loja('Burger'); const t = await a.aparelho(dono);
  await dono.ok('PUT', '/api/painel/conector', { tipo: 'modufy', api: p.url, loja: 'burger', cardapio: 'principal', codigo: e.codigo });
  const est = await t.ok('GET', '/api/totem/estado'); const prod = est.produtos[0];
  const pedir = (x: object = {}, id = uuid()) => t.chamar('PUT', `/api/totem/pedidos/${id}`, { itens: [{ produtoId: prod.id, quantidade: 1, opcoes: ['m2'] }], pagamento: 'caixa', consumo: 'aqui', totalVisto: 3750, ...x });
  return { p, a, dono, t, est, prod, peds, e, pedir, fim: async () => { await a.fim(); await p.fim(); } };
}
test('Modufy: cardápio com adicionais, pedido no caixa e Pix de lá', async () => {
  const x = await comModufy();
  try {
    assert.equal(x.est.loja.pix, true); assert.equal(x.prod.preco, 3000); assert.equal(x.prod.imagem, null); assert.deepEqual(x.prod.adicionais.map((g: any) => [g.nome, g.opcoes[1].preco]), [['Ponto', 750]]);
    const r = await x.pedir(); assert.equal(r.status, 200); const la = x.peds.get(r.json.id); assert.deepEqual(la.corpo.itens, [{ menuItemId: 'i1', quantity: 1, modifierIds: ['m2'] }]); assert.equal(la.corpo.senha, 'A001'); assert.equal(la.corpo.consumo, 'aqui');
    const q = await x.pedir({ pagamento: 'pix' }); assert.equal(q.json.pix.copiaECola, 'pix-modufy'); x.peds.get(q.json.id).pagamento.status = 'PAID';
    const f = await x.t.ok('GET', `/api/totem/pedidos/${q.json.id}`); assert.equal(f.estado, 'confirmado');
    const v = (await x.dono.ok('GET', '/api/painel/pedidos')).pedidos.find((y: any) => y.id === q.json.id); assert.equal(v.envio, 'enviado'); assert.equal(v.numeroExterno, '101');
    const d = await x.pedir({ pagamento: 'pix' }); await x.t.ok('POST', `/api/totem/pedidos/${d.json.id}/desistir`, {}); assert.equal(x.peds.get(d.json.id).status, 'CANCELLED');
  } finally { await x.fim(); }
});
test('Modufy: loja fechada avisa o cliente; preço que mudou lá não é cobrado; queda não duplica', async () => {
  const x = await comModufy();
  try {
    x.e.fechada = true; const r = await x.pedir(); assert.equal(r.status, 409); assert.match(r.json.erro.mensagem, /fechada/); x.e.fechada = false;
    x.e.cair = true; const c = await x.pedir(); assert.equal(c.status, 200); x.a.app.lojas.db.exec('UPDATE pedidos SET proxima = 0'); await x.a.app.pedidos.rodada();
    assert.equal(x.a.app.pedidos.ler(c.json.id)!.envio, 'enviado'); assert.equal(x.peds.size, 1);
    x.e.preco = 31; const id = uuid(); const p = await x.pedir({ pagamento: 'pix' }, id); assert.equal(p.status, 409); assert.equal(p.json.erro.codigo, 'PRECO_MUDOU');
    await x.a.app.pedidos.rodada(); assert.equal(x.peds.get(id).status, 'CANCELLED'); await ate(async () => (await x.t.ok('GET', '/api/totem/estado')).produtos[0].preco === 3100);
  } finally { await x.fim(); }
});
test('Modufy: trocar de PDV tira o cardápio dele', async () => {
  const x = await comModufy();
  try { await x.dono.ok('PUT', '/api/painel/conector', { tipo: 'cupom' }); assert.equal((await x.dono.ok('GET', '/api/painel/catalogo')).produtos.length, 0); assert.equal((await x.t.ok('GET', '/api/totem/estado')).loja.pix, false); } finally { await x.fim(); }
});
test('Modufy: sem o código não liga; ele fica guardado, não volta ao painel e não vai para outro endereço', async () => {
  const x = await comModufy(); const con = (y: object) => x.dono.chamar('PUT', '/api/painel/conector', { tipo: 'modufy', api: x.p.url, loja: 'burger', cardapio: 'principal', ...y });
  try {
    const errado = await con({ codigo: 'totem_errado' }); assert.equal(errado.status, 422); assert.match(errado.json.erro.mensagem, /código do totem/);
    assert.equal((await con({})).status, 200, 'em branco mantém o guardado'); const v = await x.dono.ok('GET', '/api/painel/loja'); assert.equal(v.conector.codigo, true); assert.ok(!JSON.stringify(v).includes('totem_certo'));
    assert.ok(!String((x.a.app.lojas.db.prepare('SELECT conector FROM lojas').get() as any).conector).includes('totem_certo'), 'no banco ele está cifrado');
    const outro = await con({ api: 'http://127.0.0.1:9' }); assert.equal(outro.status, 400); assert.match(outro.json.erro.mensagem, /informe o código de novo/);
    await x.dono.ok('PUT', '/api/painel/conector', { tipo: 'cupom' }); assert.equal((await con({})).status, 400);
  } finally { await x.fim(); }
});
test('o Pix do PDV sai do ar com o caixa desligado: o totem recebe no caixa e o painel avisa', async () => {
  const x = await comModufy();
  try {
    await x.dono.ok('PATCH', '/api/painel/loja', { caixa: false }); assert.equal((await x.pedir()).json.erro.codigo, 'SEM_CAIXA');
    x.e.pix = false; await x.dono.ok('POST', '/api/painel/conector/sincronizar', {}); const l = (await x.t.ok('GET', '/api/totem/estado')).loja; assert.deepEqual([l.pix, l.caixa], [false, true]);
    assert.equal((await x.pedir()).status, 200); assert.match(JSON.stringify(await x.dono.ok('GET', '/api/painel/alertas')), /Pix não está disponível/);
    x.e.pix = true; await x.dono.ok('POST', '/api/painel/conector/sincronizar', {}); assert.equal((await x.t.ok('GET', '/api/totem/estado')).loja.caixa, false, 'a escolha do lojista volta com o Pix');
  } finally { await x.fim(); }
});
test('PDV recusou e a resposta se perdeu: o mesmo pedido, mandado pela fila, entra e fica à vista', async () => {
  const x = await comModufy();
  try {
    x.e.fechada = true; const id = uuid(); assert.equal((await x.pedir({}, id)).status, 409);
    // O totem não viu o 409: deu a senha A001 e guardou o pedido.
    const r = await x.pedir({ semInternet: true, numero: 1, criadoEm: Date.now() }, id); assert.equal(r.status, 200); assert.equal(r.json.estado, 'confirmado'); assert.equal(r.json.senha, 'A001');
    await x.a.app.pedidos.enviar(id); const v = await x.dono.ok('GET', '/api/painel/pedidos'); assert.deepEqual(v.problemas.map((y: any) => y.senha), ['A001']); assert.deepEqual(v.problemas[0].avisos, [], 'a senha recusada nunca chegou a ninguém');
  } finally { await x.fim(); }
});
test('a fila reenvia enquanto o PDV ainda decide: se ele recusar, o pedido fica com a loja, e não some', async () => {
  const x = await comModufy();
  try {
    x.e.fechada = true; x.e.demora = 600; const id = uuid(); const primeiro = x.pedir({}, id); await ate(() => Boolean(x.a.app.pedidos.ler(id)));
    const r = await x.pedir({ semInternet: true, numero: 1, criadoEm: Date.now() }, id); assert.deepEqual([r.status, r.json.senha], [200, 'A001']); await primeiro;
    const v = await x.dono.ok('GET', '/api/painel/pedidos'); assert.deepEqual(v.problemas.map((y: any) => [y.senha, y.estado]), [['A001', 'confirmado']]);
  } finally { await x.fim(); }
});
test('PDV com API: outro endereço é outro PDV, e o id 1 de lá não herda foto, estoque nem etiqueta', async () => {
  const lista = (nome: string) => pdv(() => ({ json: [{ id: 1, nome, preco: 5 }] })); const [um, dois] = [await lista('Coca'), await lista('X-Burger')]; const a = await subir(); const d = await a.loja('Troca');
  const liga = (url: string) => d.ok('PUT', '/api/painel/conector', { tipo: 'generico', precoEm: 'reais', catalogo: { url, campos: { id: 'id', nome: 'nome', preco: 'preco' } } }); const ver = async () => (await d.ok('GET', '/api/painel/catalogo')).produtos;
  try {
    await liga(`${um.url}/p?chave=1`); const [coca] = await ver(); await d.ok('PATCH', `/api/painel/produtos/${coca.id}`, { estoque: 0, etiquetas: ['vegano'] });
    await liga(`${um.url}/p?chave=2`); assert.deepEqual((await ver()).map((p: any) => [p.id, p.estoque]), [[coca.id, 0]], 'trocar só a chave não é trocar de PDV');
    await liga(`${um.url}/v2/p/`); assert.deepEqual((await ver()).map((p: any) => [p.id, p.estoque, p.etiquetas]), [[coca.id, 0, ['vegano']]], 'mesmo catálogo em outro endereço é o mesmo PDV');
    await liga(`${dois.url}/p`); assert.deepEqual((await ver()).map((p: any) => [p.nome, p.estoque, p.etiquetas]), [['X-Burger', null, []]]);
  } finally { await a.fim(); await um.fim(); await dois.fim(); }
});
test('produto da loja numa categoria do PDV que saiu continua à venda, sem categoria', async () => {
  let cats = true; const p = await pdv(() => ({ json: [{ id: 1, nome: 'Café', preco: 5, cat: cats ? 'Bebidas' : 'Quentes' }] })); const a = await subir(); const d = await a.loja('Cat'); const t = await a.aparelho(d);
  try {
    await d.ok('PUT', '/api/painel/conector', { tipo: 'generico', precoEm: 'reais', catalogo: { url: p.url, campos: { id: 'id', nome: 'nome', preco: 'preco', categoria: 'cat' } } });
    const c = (await d.ok('GET', '/api/painel/catalogo')).categorias.find((x: any) => x.nome === 'Bebidas'); await d.ok('POST', '/api/painel/produtos', { nome: 'Água da casa', preco: 300, categoriaId: c.id });
    const nomes = async () => (await t.ok('GET', '/api/totem/estado')).produtos.map((x: any) => x.nome).sort(); assert.deepEqual(await nomes(), ['Café', 'Água da casa'].sort());
    cats = false; await d.ok('POST', '/api/painel/conector/sincronizar', {}); assert.deepEqual(await nomes(), ['Café', 'Água da casa'].sort());
    // A categoria que sumiu não impede de tirar de venda, que é o que a caixa da lista manda.
    const agua = (await d.ok('GET', '/api/painel/catalogo')).produtos.find((x: any) => x.nome === 'Água da casa'); const venda = async (disponivel: boolean) => { await d.ok('PATCH', `/api/painel/produtos/${agua.id}`, { disponivel, pausado: false }); return (await t.ok('GET', '/api/totem/estado')).produtos.find((x: any) => x.nome === 'Água da casa')?.disponivel ?? false; };
    assert.equal(await venda(false), false); assert.equal(await venda(true), true);
    await d.ok('PUT', '/api/painel/conector', { tipo: 'cupom' }); assert.deepEqual(await nomes(), ['Água da casa']);
  } finally { await a.fim(); await p.fim(); }
});
