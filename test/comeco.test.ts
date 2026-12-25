import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { type Ambiente, type Cliente, ate, subir } from './ajuda.ts';

let a: Ambiente; before(async () => { a = await subir(); }); after(() => a.fim());
/** Escuta o painel e guarda o nome de cada aviso que chega. */
async function escutar(d: Cliente) {
  const corte = new AbortController(), nomes: string[] = [], r = await fetch(`${a.base}/api/painel/eventos`, { signal: corte.signal, headers: { cookie: [...d.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } });
  void (async () => { const t = new TextDecoder(); for await (const x of r.body!) nomes.push(...[...t.decode(x as Uint8Array).matchAll(/^event: (.+)$/gm)].map((m) => m[1])); })().catch(() => undefined);
  return { nomes, fim: () => corte.abort() };
}

test('começo: conta o que a loja já fez, só o que é dela, e só para quem entrou', async () => {
  const d = await a.loja('Uma'), outra = await a.loja('Outra'), ver = (c: Cliente) => c.ok('GET', '/api/painel/comeco');
  assert.deepEqual(await ver(d), { produtos: 0, aparelhos: 0, pedidos: false, identidade: false });
  assert.equal((await a.cliente().chamar('GET', '/api/painel/comeco')).status, 401);
  const { id } = await d.ok('POST', '/api/painel/produtos', { nome: 'Xis', preco: 1000 }); const t = await a.aparelho(d); assert.equal((await t.chamar('GET', '/api/painel/comeco')).status, 401, 'aparelho não lê o painel');
  await t.ok('PUT', `/api/totem/pedidos/${randomUUID()}`, { itens: [{ produtoId: id, quantidade: 1 }], pagamento: 'caixa', totalVisto: 1000 });
  const x = await ver(d); assert.equal(x.produtos, 1); assert.equal(x.aparelhos, 1); assert.equal(x.pedidos, true); assert.deepEqual(await ver(outra), { produtos: 0, aparelhos: 0, pedidos: false, identidade: false });
});
test('aparelho: o painel é avisado quando ele abre pela primeira vez, uma vez só, e a lista diz se está ligado', async () => {
  const d = await a.loja('Avisos'), t = a.cliente(), { codigo } = await t.ok('POST', '/api/vinculo', {}); await d.ok('POST', '/api/painel/aparelhos', { codigo, nome: 'Entrada' }); await t.ok('GET', '/api/vinculo');
  const lista = async () => (await d.ok('GET', '/api/painel/aparelhos')).aparelhos[0]; const antes = await lista(); assert.equal(antes.vistoEm, null); assert.equal(antes.ligado, false);
  const o = await escutar(d); try {
    await new Promise((ok) => setTimeout(ok, 100)); const n = o.nomes.filter((x) => x === 'loja').length;
    await t.ok('GET', '/api/totem/estado'); await ate(() => o.nomes.filter((x) => x === 'loja').length === n + 1); assert.equal((await lista()).ligado, true);
    await t.ok('GET', '/api/totem/estado'); await new Promise((ok) => setTimeout(ok, 150)); assert.equal(o.nomes.filter((x) => x === 'loja').length, n + 1, 'quem já está ligado não avisa de novo');
  } finally { o.fim(); }
});
