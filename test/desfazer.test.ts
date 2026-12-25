// Desfazer no painel: volta o último toque, por pouco tempo, só na própria loja, e nunca o que já saiu daqui.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ate, type Ambiente, type Cliente, pdv, subir, uuid } from './ajuda.ts';

let a: Ambiente; let dono: Cliente; let totem: Cliente; let xis: string;
before(async () => { a = await subir(); dono = await a.loja(); totem = await a.aparelho(dono); xis = (await dono.ok('POST', '/api/painel/produtos', { nome: 'Xis', preco: 1000, estoque: 50 })).id; });
after(() => a.fim());
const pedir = async (t = totem, produtoId = xis) => (await t.ok('PUT', `/api/totem/pedidos/${uuid()}`, { itens: [{ produtoId, quantidade: 1 }], pagamento: 'caixa', totalVisto: 1000, nome: 'Ana' })).id as string;
/** O painel diz o que está desfazendo: por padrão, o último passo que este teste deu no pedido. */
const passo = new Map<string, string>();
const agir = (id: string, acao: string, quem = dono, desfaz = passo.get(id) ?? 'receber') => { if (['receber', 'pronto', 'concluir'].includes(acao)) passo.set(id, acao); return quem.chamar('POST', `/api/painel/pedidos/${id}/${acao}`, acao === 'desfazer' ? { acao: desfaz } : {}); };
const ver = async (id: string, quem = dono) => (await quem.ok('GET', '/api/painel/pedidos')).pedidos.find((p: any) => p.id === id);
const passar = (id: string) => { (a.app.pedidos as unknown as { desfaziveis: Map<string, { ate: number }> }).desfaziveis.get(id)!.ate = Date.now() - 1; };

test('receber, chamar e entregar voltam um passo por vez, e a TV acompanha', async () => {
  const tv = a.cliente(); const { codigo } = await tv.ok('POST', '/api/vinculo', { tipo: 'senhas' }); await dono.ok('POST', '/api/painel/aparelhos', { codigo, nome: 'TV' }); await tv.ok('GET', '/api/vinculo');
  const naTv = async () => { const e = await tv.ok('GET', '/api/senhas/estado'); return [e.preparando.length, e.prontos.length].join(); };
  const id = await pedir(); const r = await agir(id, 'receber'); assert.ok(r.json.desfazMs >= 8_000); assert.equal(await naTv(), '1,0'); assert.equal(typeof (await ver(id)).pagoEm, 'number');
  assert.equal((await agir(id, 'desfazer')).status, 200); assert.equal((await ver(id)).pago, false); assert.equal(await naTv(), '0,0');
  await agir(id, 'receber'); const pagoEm = (await ver(id)).pagoEm; assert.ok((await agir(id, 'pronto')).json.desfazMs > 0); assert.equal(await naTv(), '0,1'); await agir(id, 'desfazer'); assert.equal(await naTv(), '1,0'); const p = await ver(id); assert.equal(p.prontoEm, null); assert.equal(p.pagoEm, pagoEm, 'o recebido continua recebido, na mesma hora');
  await agir(id, 'pronto'); const { chamado } = (await tv.ok('GET', '/api/senhas/estado')).prontos[0]; await agir(id, 'concluir'); assert.equal(await naTv(), '0,0'); await agir(id, 'desfazer'); assert.equal((await ver(id)).estado, 'confirmado');
  assert.equal((await tv.ok('GET', '/api/senhas/estado')).prontos[0].chamado, chamado, 'mesma chamada de antes: a TV não chama outra vez');
});
test('desfaz uma vez só, dentro do prazo, e só o último toque', async () => {
  const id = await pedir(); assert.equal((await agir(id, 'desfazer')).status, 409, 'nada foi feito ainda');
  await agir(id, 'receber'); await agir(id, 'desfazer'); assert.equal((await agir(id, 'desfazer')).status, 409);
  await agir(id, 'receber'); passar(id); const r = await agir(id, 'desfazer'); assert.equal(r.status, 409); assert.match(r.json.erro.mensagem, /Já não dá/); assert.equal((await ver(id)).pago, true);
  await agir(id, 'pronto'); await agir(id, 'concluir'); await agir(id, 'desfazer'); assert.equal((await agir(id, 'desfazer')).status, 409, 'não vai voltando até o começo'); assert.ok((await ver(id)).prontoEm);
});
test('dois painéis: o Desfazer de um não volta o passo que o outro deu depois', async () => {
  const id = await pedir(); await agir(id, 'receber'); await agir(id, 'pronto'); const r = await agir(id, 'desfazer', dono, 'receber'); assert.equal(r.status, 409); assert.match(r.json.erro.mensagem, /já mudou de novo/);
  const p = await ver(id); assert.ok(p.prontoEm); assert.equal(p.pago, true); assert.equal((await agir(id, 'desfazer', dono, 'cancelar')).status, 400); assert.equal((await dono.chamar('POST', `/api/painel/pedidos/${id}/desfazer`, {})).status, 400);
  assert.equal((await agir(id, 'desfazer', dono, 'pronto')).status, 200, 'quem chamou ainda pode voltar atrás'); assert.equal((await ver(id)).prontoEm, null);
});
test('outra loja, o totem e quem não entrou não desfazem', async () => {
  const id = await pedir(); await agir(id, 'receber'); const outra = await a.loja('Outra');
  assert.equal((await agir(id, 'desfazer', outra)).status, 404); assert.equal((await agir(id, 'desfazer', a.cliente())).status, 401); assert.equal((await agir(id, 'desfazer', totem)).status, 401); assert.equal((await ver(id)).pago, true); assert.equal((await agir(id, 'desfazer')).status, 200);
});
test('cancelar não se desfaz: o estoque já voltou; e chamar de novo não apaga a primeira chamada', async () => {
  const estoque = async () => (await dono.ok('GET', '/api/painel/catalogo')).produtos[0].estoque; const antes = await estoque();
  const id = await pedir(); assert.equal(await estoque(), antes - 1); await agir(id, 'receber'); const r = await agir(id, 'cancelar'); assert.equal(r.json.desfazMs, 0); assert.equal((await agir(id, 'desfazer')).status, 409); assert.equal((await ver(id)).estado, 'cancelado'); assert.equal(await estoque(), antes);
  const x = await pedir(); await agir(x, 'receber'); await agir(x, 'pronto'); await new Promise((ok) => setTimeout(ok, 5)); assert.equal((await agir(x, 'pronto')).json.desfazMs, 0); assert.equal((await agir(x, 'desfazer')).status, 409); assert.ok((await ver(x)).prontoEm);
  const y = await pedir(); await agir(y, 'concluir'); assert.equal(await estoque(), antes - 2); await agir(y, 'desfazer'); assert.equal(await estoque(), antes - 2, 'concluir e desfazer não mexem no estoque');
});
test('com PDV: o "pago" que foi, ou está indo, para lá não se desfaz; o que só vale aqui, sim', async (tc) => {
  let resposta: { status?: number; json?: unknown } = { status: 503 }; const srv = await pdv(() => resposta); tc.after(() => srv.fim());
  const d = await a.loja('Com PDV'); const t = await a.aparelho(d); const id = (await d.ok('POST', '/api/painel/produtos', { nome: 'Xis', preco: 1000 })).id; await d.ok('PUT', '/api/painel/conector', { tipo: 'generico', precoEm: 'reais', pedido: { url: `${srv.url}/p`, numero: '' } });
  const p = await pedir(t, id); assert.equal((await ver(p, d)).envio, 'pendente'); assert.equal((await agir(p, 'receber', d)).json.desfazMs, 0, 'na fila: vai com o pago'); assert.equal((await agir(p, 'desfazer', d)).status, 409); assert.equal((await ver(p, d)).pago, true);
  resposta = { status: 422 }; const q = await pedir(t, id); assert.equal((await ver(q, d)).envio, 'falhou'); assert.ok((await agir(q, 'receber', d)).json.desfazMs > 0); resposta = { json: {} }; await agir(q, 'reenviar', d); await ate(async () => (await ver(q, d)).envio === 'enviado'); assert.equal(srv.recebidos.at(-1)!.corpo.pagamento.pago, true); assert.equal((await agir(q, 'desfazer', d)).status, 409, 'o PDV já soube que foi pago'); assert.equal((await ver(q, d)).pago, true);
  const r = await pedir(t, id); assert.equal((await ver(r, d)).envio, 'enviado'); await agir(r, 'receber', d); await agir(r, 'pronto', d); const foram = srv.recebidos.length; assert.equal((await agir(r, 'desfazer', d)).status, 200); await agir(r, 'concluir', d); assert.equal((await agir(r, 'desfazer', d)).status, 200); const f = await ver(r, d); assert.equal(f.envio, 'enviado'); assert.equal(f.estado, 'confirmado'); assert.equal(srv.recebidos.length, foram, 'nada disso vai para o PDV');
});
test('a TV conta se está com som, e o painel fica sabendo', async () => {
  const d = await a.loja('Com TV'); const tv = a.cliente(); const { codigo } = await tv.ok('POST', '/api/vinculo', { tipo: 'senhas' }); await d.ok('POST', '/api/painel/aparelhos', { codigo, nome: 'TV' }); await tv.ok('GET', '/api/vinculo');
  const muda = async () => [(await d.ok('GET', '/api/painel/pedidos')).tvMuda, (await d.ok('GET', '/api/painel/aparelhos')).aparelhos[0].som].join();
  await tv.ok('GET', '/api/senhas/estado'); assert.equal(await muda(), 'false,'); await tv.ok('GET', '/api/senhas/estado?som=0'); assert.equal(await muda(), 'true,false'); assert.equal((await dono.ok('GET', '/api/painel/pedidos')).tvMuda, false, 'a TV dos outros não conta');
  await tv.ok('GET', '/api/senhas/estado?som=1'); assert.equal(await muda(), 'false,true'); await tv.ok('GET', '/api/senhas/estado?som=0'); a.app.lojas.db.prepare('UPDATE aparelhos SET visto_em = ? WHERE nome = ?').run(Date.now() - 200_000, 'TV'); assert.equal(await muda(), 'false,', 'TV desligada não é TV muda');
});
