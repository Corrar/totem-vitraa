import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { dentro } from '../src/horario.ts';
import { type Ambiente, pdv, subir, uuid } from './ajuda.ts';

// Um servidor por punhado de lojas: o limite de cadastros por endereço é real e não deve ser afrouxado para o teste.
let a: Ambiente; let criadas = 0; const todos: Ambiente[] = [];
after(async () => { for (const x of todos) await x.fim(); });
const HOUR = 3_600_000;
async function loja() {
  if (criadas++ % 6 === 0) todos.push(a = await subir());
  const app = a.app, t0 = a;
  const dono = await t0.loja(); const t = await t0.aparelho(dono); const id = (app.lojas.db.prepare('SELECT id FROM lojas ORDER BY rowid DESC LIMIT 1').get() as { id: string }).id;
  const criar = async (nome: string, preco: number, x: object = {}) => (await dono.ok('POST', '/api/painel/produtos', { nome, preco, ...x })).id as string;
  const pedir = (itens: object[], totalVisto: number, x: object = {}) => t.chamar('PUT', `/api/totem/pedidos/${uuid()}`, { itens, pagamento: 'caixa', totalVisto, ...x });
  const prod = async (p: string) => (await dono.ok('GET', '/api/painel/catalogo')).produtos.find((x: any) => x.id === p);
  const vender = (ids: string[], quando = Date.now() - HOUR, x: Record<string, unknown> = {}) => {
    const ap = app.lojas.db.prepare('SELECT id FROM aparelhos WHERE loja_id = ? LIMIT 1').get(id) as { id: string }; const itens = ids.map((p) => ({ produtoId: p, nome: p, quantidade: 1, precoUnitario: 100, total: 100, opcoes: [] }));
    app.lojas.db.prepare(`INSERT INTO pedidos (id, loja_id, aparelho_id, letra, numero, dia, itens, total, pagamento, estado, criado_em, pago_em, pronto_em, envio) VALUES (?,?,?,'Z',1,?,?,?,'pix','concluido',?,?,?,'dispensado')`).run(randomUUID(), id, ap.id, app.pedidos.diaDe(quando), JSON.stringify(itens), 100 * ids.length, quando, quando, (x.pronto as number) ?? null);
  };
  return { dono, t, id, cliente: () => t0.cliente(), criar, pedir, prod, vender, estado: () => t.ok('GET', '/api/totem/estado') };
}

test('horário: dentro, fora, dia errado e o que atravessa a meia-noite', () => {
  const z = 'America/Sao_Paulo'; const ms = (s: string) => Date.parse(`${s}-03:00`); // 2026-12-25 é sexta
  const cafe = [{ dias: [1, 2, 3, 4, 5], de: 420, ate: 660 }], noite = [{ dias: [5], de: 1080, ate: 120 }];
  assert.ok(dentro(cafe, z, ms('2026-12-25T07:00:00'))); assert.ok(!dentro(cafe, z, ms('2026-12-25T11:00:00'))); assert.ok(!dentro(cafe, z, ms('2026-12-26T08:00:00')));
  assert.ok(dentro(noite, z, ms('2026-12-25T23:30:00'))); assert.ok(dentro(noite, z, ms('2026-12-26T01:59:00'))); assert.ok(!dentro(noite, z, ms('2026-12-26T02:00:00'))); assert.ok(!dentro(noite, z, ms('2026-12-25T01:00:00'))); assert.ok(dentro([], z, 0));
});
const nunca = () => { const d = new Date(Date.now() - 3 * HOUR).getUTCDay(); return [{ dias: [(d + 3) % 7], de: 0, ate: 1440 }]; };
test('cardápio por horário: some da tela e o pedido é recusado', async () => {
  const x = await loja(); const cat = (await x.dono.ok('POST', '/api/painel/categorias', { nome: 'Café da manhã' })).id; const pao = await x.criar('Pão', 500, { categoriaId: cat });
  assert.equal((await x.estado()).produtos.length, 1); await x.dono.ok('PATCH', `/api/painel/categorias/${cat}`, { horarios: nunca() });
  const e = await x.estado(); assert.equal(e.produtos.length, 0); assert.equal(e.categorias.length, 0); assert.equal((await x.pedir([{ produtoId: pao, quantidade: 1 }], 500)).json.erro.codigo, 'CATALOGO_MUDOU');
});
test('loja fora do horário não vende pela internet, mas o pedido feito sem ela entra', async () => {
  const x = await loja(); const p = await x.criar('Pão', 500); await x.dono.ok('PATCH', '/api/painel/loja', { horarios: nunca() });
  assert.equal((await x.estado()).loja.aberto, false); assert.equal((await x.pedir([{ produtoId: p, quantidade: 1 }], 500)).json.erro.codigo, 'LOJA_FECHADA'); assert.equal((await x.pedir([{ produtoId: p, quantidade: 1 }], 500, { semInternet: true })).status, 200);
});
test('promoção baixa o preço sozinha, o maior desconto ganha e o servidor cobra o mesmo', async () => {
  const x = await loja(); const xis = await x.criar('Xis', 2550), suco = await x.criar('Suco', 900);
  await x.dono.ok('POST', '/api/painel/promocoes', { tipo: 'preco', nome: 'Tudo 10', percentual: 10 }); const { id } = await x.dono.ok('POST', '/api/painel/promocoes', { tipo: 'preco', nome: 'Xis 30', percentual: 30, produtos: [xis] });
  const e = await x.estado(); const ex = e.produtos.find((p: any) => p.id === xis); assert.deepEqual([ex.preco, ex.precoCheio, ex.promocao], [1785, 2550, 'Xis 30']); assert.equal(e.produtos.find((p: any) => p.id === suco).preco, 810);
  assert.equal((await x.pedir([{ produtoId: xis, quantidade: 2 }], 5100)).json.erro.codigo, 'PRECO_MUDOU'); const r = await x.pedir([{ produtoId: xis, quantidade: 2 }], 3570); assert.equal(r.json.total, 3570); assert.equal(r.json.itens[0].economia, 1530);
  await x.dono.ok('PATCH', `/api/painel/promocoes/${id}`, { ativo: false }); assert.equal((await x.estado()).produtos.find((p: any) => p.id === xis).preco, 2295);
  for (const ruim of [{ percentual: 0 }, { percentual: 100 }, {}, { percentual: 10, de: '2026-02-01', ate: '2026-01-01' }]) assert.equal((await x.dono.chamar('POST', '/api/painel/promocoes', { tipo: 'preco', nome: 'R', ...ruim })).status, 400);
});
test('cupom: mínimo, limite disputado por dois pedidos, e o cancelado devolve o uso', async () => {
  const x = await loja(); const p = await x.criar('Pão', 1000); await x.dono.ok('POST', '/api/painel/promocoes', { tipo: 'cupom', nome: 'Volta', codigo: 'volta5', valor: 500, minimo: 2000, limite: 1 }); const it = [{ produtoId: p, quantidade: 2 }];
  assert.match((await x.t.chamar('POST', '/api/totem/cupom', { codigo: 'VOLTA5', total: 1000 })).json.erro.mensagem, /a partir de R\$\s20,00/); assert.deepEqual(await x.t.ok('POST', '/api/totem/cupom', { codigo: ' volta5 ', total: 2000 }), { codigo: 'VOLTA5', desconto: 500 });
  const rs = await Promise.all([x.pedir(it, 1500, { cupom: 'VOLTA5' }), x.pedir(it, 1500, { cupom: 'VOLTA5' })]); assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
  const ok = rs.find((r) => r.status === 200)!.json; assert.equal(ok.desconto, 500); assert.equal(ok.total, 1500); assert.equal((await x.pedir(it, 1500, { cupom: 'VOLTA5' })).json.erro.codigo, 'CUPOM_INVALIDO');
  await x.dono.ok('POST', `/api/painel/pedidos/${ok.id}/cancelar`, {}); assert.equal((await x.pedir(it, 1500, { cupom: 'VOLTA5' })).status, 200);
  const y = await loja(); const q = await y.criar('Pão', 2000); assert.equal((await y.pedir([{ produtoId: q, quantidade: 1 }], 1500, { cupom: 'VOLTA5' })).json.erro.codigo, 'CUPOM_INVALIDO', 'cupom de outra loja não vale');
});
test('estoque: a última unidade é de um só, esgota sozinho e volta no cancelamento', async () => {
  const x = await loja(); const p = await x.criar('Torta', 1000, { estoque: 3 }); assert.match((await x.pedir([{ produtoId: p, quantidade: 2 }, { produtoId: p, quantidade: 2 }], 4000)).json.erro.mensagem, /só restam 3/);
  assert.equal((await x.pedir([{ produtoId: p, quantidade: 2 }], 2000)).status, 200); const rs = await Promise.all([x.pedir([{ produtoId: p, quantidade: 1 }], 1000), x.pedir([{ produtoId: p, quantidade: 1 }], 1000)]); assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await x.prod(p)).estoque, 0); assert.equal((await x.estado()).produtos[0].disponivel, false); assert.match(JSON.stringify(await x.dono.ok('GET', '/api/painel/alertas')), /Torta acabou/);
  await x.dono.ok('POST', `/api/painel/pedidos/${rs.find((r) => r.status === 200)!.json.id}/cancelar`, {}); assert.equal((await x.prod(p)).estoque, 1);
  const off = await x.pedir([{ produtoId: p, quantidade: 4 }], 4000, { semInternet: true }); assert.equal(off.status, 200); assert.equal((await x.prod(p)).estoque, 0); assert.match(JSON.stringify((await x.dono.ok('GET', '/api/painel/pedidos')).pedidos[0].avisos), /pediram 4 e restavam 1/);
});
test('aprende o que combina, e não confunde campeão de venda com combinação', async () => {
  const x = await loja(); const [xis, bat, agua, bolo] = await Promise.all([x.criar('Xis', 100), x.criar('Batata', 100), x.criar('Água', 100), x.criar('Bolo', 100)]);
  for (let i = 0; i < 10; i++) x.vender([xis, bat, agua]); for (let i = 0; i < 10; i++) x.vender([bolo, agua]); for (let i = 0; i < 2; i++) x.vender([bolo, xis]);
  const e = await x.estado(); assert.equal(e.combina[xis][0], bat); assert.ok(!(e.combina[bolo] ?? []).includes(xis), 'duas vezes não é hábito'); assert.ok(!(e.combina[bolo] ?? []).includes(bat)); assert.equal(e.populares[0], agua);
  await x.dono.ok('DELETE', `/api/painel/produtos/${bat}`); assert.ok(!JSON.stringify((await x.estado()).combina).includes(bat));
  const novo = await loja(); await novo.criar('Só', 100); assert.deepEqual((await novo.estado()).populares, []);
});
test('tempo de espera: mediana do que ficou pronto há pouco, e silêncio sem amostra', async () => {
  const x = await loja(); const p = await x.criar('Xis', 100); const pronto = (min: number) => { const t = Date.now() - 60_000; x.vender([p], t - min * 60_000, { pronto: t }); };
  pronto(8); pronto(10); assert.equal((await x.estado()).loja.espera, null); pronto(90); assert.equal((await x.estado()).loja.espera, 10); await x.dono.ok('PATCH', '/api/painel/loja', { mostrarEspera: false }); assert.equal((await x.estado()).loja.espera, null);
});
test('TV de senhas: vincula à parte, vê só senha e primeiro nome, e não acessa o totem', async () => {
  const x = await loja(); const p = await x.criar('Xis', 100); const tv = x.cliente(); const { codigo } = await tv.ok('POST', '/api/vinculo', { tipo: 'senhas' }); assert.deepEqual((await x.dono.ok('POST', '/api/painel/aparelhos', { codigo, nome: 'TV' })).tipo, 'senhas'); await tv.ok('GET', '/api/vinculo');
  assert.equal((await tv.chamar('GET', '/api/totem/estado')).status, 401); assert.equal((await x.t.chamar('GET', '/api/senhas/estado')).status, 401);
  const r = (await x.pedir([{ produtoId: p, quantidade: 1 }], 100, { nome: 'Ana Souza' })).json; assert.deepEqual((await tv.ok('GET', '/api/senhas/estado')).preparando, [], 'quem não pagou não entra');
  await x.dono.ok('POST', `/api/painel/pedidos/${r.id}/receber`, {}); assert.deepEqual((await tv.ok('GET', '/api/senhas/estado')).preparando, [{ senha: 'A001', nome: 'Ana', chamado: null }]);
  assert.equal((await x.dono.chamar('POST', `/api/painel/pedidos/${r.id}/receber`, {})).status, 409); await x.dono.ok('POST', `/api/painel/pedidos/${r.id}/pronto`, {}); const e = await tv.ok('GET', '/api/senhas/estado'); assert.equal(e.preparando.length, 0); assert.equal(e.prontos[0].senha, 'A001'); assert.ok(!JSON.stringify(e).includes('Souza'));
  await x.dono.ok('POST', `/api/painel/pedidos/${r.id}/concluir`, {}); assert.deepEqual((await tv.ok('GET', '/api/senhas/estado')).prontos, []);
});
test('relatório soma certo, dá dica com base em número e não vê outra loja', async () => {
  const x = await loja(); const [xis, bat] = [await x.criar('Xis', 100), await x.criar('Batata', 100)]; for (let i = 0; i < 12; i++) x.vender([xis, bat]); for (let i = 0; i < 20; i++) x.vender([bat]); for (let i = 0; i < 20; i++) x.vender([await Promise.resolve('outro')]);
  await x.t.ok('POST', '/api/totem/passos', { lote: 'um', passos: { foi_pagar: 40, terminou: 10 }, buscas: ['açaí', 'Açaí', 'açaí'] });
  await x.t.ok('POST', '/api/totem/passos', { lote: 'um', passos: { foi_pagar: 40, terminou: 40 } }); // a resposta se perdeu e o totem mandou de novo: não conta duas vezes
  assert.equal((await x.t.chamar('POST', '/api/totem/passos', { passos: { hackear: 1 } })).status, 400);
  const r = await x.dono.ok('GET', '/api/painel/relatorio?dias=7'); assert.equal(r.pedidos, 52); assert.equal(r.total, 6400); assert.equal(r.serie.length, 7); assert.equal(r.serie.reduce((s: number, d: any) => s + d.total, 0), 6400); assert.equal(r.porHora.reduce((s: number, n: number) => s + n, 0), 52);
  const d = r.dicas.join('\n'); assert.match(d, /Quem pede Xis leva Batata em 100%/); assert.match(d, /“açaí” 3 vezes/); assert.match(d, /75% desistem/);
  const y = await loja(); const vazio = await y.dono.ok('GET', '/api/painel/relatorio?dias=30'); assert.equal(vazio.total, 0); assert.deepEqual(vazio.dicas, []); assert.equal((await y.dono.chamar('GET', '/api/painel/relatorio?dias=5')).status, 400);
});
test('produto que vem do PDV: o preço é de lá, mas pausa, quantidade, destaque e foto são daqui e sobrevivem à sincronia', async (tc) => {
  const p = await pdv(() => ({ json: [{ id: 'p1', nome: 'Café', preco: 5 }] })); const x = await loja(); tc.after(() => p.fim()); await x.dono.ok('PUT', '/api/painel/conector', { tipo: 'generico', precoEm: 'reais', catalogo: { url: `${p.url}/x`, lista: '', campos: {} } }); const id = (await x.estado()).produtos[0].id;
  assert.equal((await x.dono.chamar('PATCH', `/api/painel/produtos/${id}`, { preco: 1 })).status, 409); await x.dono.ok('PATCH', `/api/painel/produtos/${id}`, { pausado: true, destaque: true, estoque: 9, etiquetas: ['vegano'] }); await x.dono.ok('PUT', `/api/painel/produtos/${id}/imagem`, new Uint8Array(Buffer.from('\x89PNG\r\n\x1a\n0000', 'latin1')));
  await x.dono.ok('POST', '/api/painel/conector/sincronizar', {}); const e = (await x.estado()).produtos[0]; assert.equal(e.disponivel, false); assert.equal(e.destaque, true); assert.equal(e.estoque, 9); assert.deepEqual(e.etiquetas, ['vegano']); assert.match(e.imagem, /^\/imagens\//);
});
test('observação chega ao painel, e só se a loja aceita', async () => {
  const x = await loja(); const p = await x.criar('Xis', 100); const r = await x.pedir([{ produtoId: p, quantidade: 1, obs: 'sem cebola' }], 100); assert.equal(r.json.itens[0].obs, 'sem cebola'); await x.dono.ok('PATCH', '/api/painel/loja', { observacoes: false }); assert.equal((await x.pedir([{ produtoId: p, quantidade: 1, obs: 'sem cebola' }], 100)).json.itens[0].obs, undefined);
});
