import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { lerPlanilha, lerPreco } from '../src/csv.ts';
import { campo, preencher } from '../src/conectores/generico.ts';
import { documentoValido } from '../src/pedidos.ts';
import { enderecoProibido, requisitar } from '../src/saida.ts';
import { Cofre } from '../src/segredos.ts';
import { type Ambiente, subir } from './ajuda.ts';

test('preço de planilha: formatos brasileiros e do sistema', () => {
  for (const [t, c] of [['12,90', 1290], ['R$ 1.234,50', 123450], ['12.9', 1290], ['1.234', 123400], ['7', 700], ['1,234.50', 123450], ['0,05', 5], ['12,900', 1290]] as const) assert.equal(lerPreco(t), c, t);
  for (const t of ['', 'abc', '-3', '1,999', '1.2.3,4,5']) assert.equal(lerPreco(t), null, t);
});
test('planilha: separador, acento do Windows, aspas e linhas com problema', () => {
  const r = lerPlanilha(Buffer.from('Código de barras;Descrição;Preço de venda;Seção\r\n7891000100103;Leite "integral";5,49;Laticínios\r\n;"Pão; francês";0,80;\r\n789;;3,00;\r\n7,89E+12;Café;10,00;\r\n;Queijo;caro;\r\n', 'latin1'));
  assert.deepEqual(r.linhas.map((l) => [l.nome, l.preco, l.codigo, l.categoria]), [['Leite "integral"', 549, '7891000100103', 'Laticínios'], ['Pão; francês', 80, null, null]]);
  assert.deepEqual(r.problemas.map((p) => p.linha), [4, 5, 6]);
  assert.throws(() => lerPlanilha(Buffer.from('a;b\n1;2')), /Nome e Preço/);
  assert.throws(() => lerPlanilha(Buffer.from('PK\x03\x04')), /xlsx/);
});
test('modelo do pedido: tipos preservados, lista e nada de protótipo', () => {
  const d = { pedido: { senha: 'A001', total: 12.5, itens: [{ codigo: '1', quantidade: 2 }, { codigo: null, quantidade: 1 }] } };
  assert.deepEqual(preencher({ ref: 'Totem {{pedido.senha}}', valor: '{{pedido.total}}', produtos: { $cada: 'pedido.itens', $modelo: { ean: '{{item.codigo}}', qtd: '{{item.quantidade}}' } } }, d), { ref: 'Totem A001', valor: 12.5, produtos: [{ ean: '1', qtd: 2 }, { ean: null, qtd: 1 }] });
  assert.equal(campo({}, 'constructor.name'), undefined);
});
test('CPF e CNPJ', () => {
  assert.ok(documentoValido('39053344705')); assert.ok(documentoValido('11222333000181'));
  for (const d of ['39053344704', '11111111111', '11222333000180', '123', '']) assert.ok(!documentoValido(d), d);
});
test('cofre: abre o que selou e recusa adulterado ou outra chave', () => {
  const c = new Cofre(Buffer.alloc(32, 1)); const s = c.selar('segredo');
  assert.equal(c.abrir(s), 'segredo'); assert.throws(() => new Cofre(Buffer.alloc(32, 2)).abrir(s)); assert.throws(() => c.abrir(s.slice(0, -2) + (s.endsWith('AA') ? 'BB' : 'AA')));
});
test('saída: rede interna só com permissão, metadados da nuvem nunca', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.9', '::1', '::ffff:10.0.0.1', 'fd12::1']) { assert.ok(enderecoProibido(ip, false), ip); assert.equal(enderecoProibido(ip, true), null, ip); }
  for (const ip of ['169.254.169.254', '::ffff:169.254.169.254', '0.0.0.0', '::', 'fe80::1', '64:ff9b::a9fe:a9fe']) assert.ok(enderecoProibido(ip, true), ip);
  assert.equal(enderecoProibido('8.8.8.8', false), null);
  await assert.rejects(requisitar('http://localhost:1/x', { metodo: 'GET', permitirLocal: false }), /rede interna/);
  await assert.rejects(requisitar('http://2130706433/', { metodo: 'GET', permitirLocal: false }), /rede interna/);
  await assert.rejects(requisitar('file:///etc/passwd', { metodo: 'GET', permitirLocal: true }), /https/);
});

let a: Ambiente;
before(async () => { a = await subir(); }); after(() => a.fim());
test('conta: código de instalação, login, sessão e troca de senha', async () => {
  const c = a.cliente(); const dados = { codigoInstalacao: 'errado', nome: 'Loja', email: 'Dono@Loja.test', senha: 'senha-bem-longa' };
  assert.equal((await c.chamar('POST', '/api/painel/cadastro', dados)).status, 403);
  await c.ok('POST', '/api/painel/cadastro', { ...dados, codigoInstalacao: 'instalar' });
  assert.equal((await c.ok('GET', '/api/painel/loja')).nome, 'Loja');
  const outro = a.cliente();
  assert.equal((await outro.chamar('GET', '/api/painel/loja')).status, 401);
  assert.equal((await outro.chamar('POST', '/api/painel/entrar', { email: 'dono@loja.test', senha: 'errada' })).status, 401);
  await outro.ok('POST', '/api/painel/entrar', { email: 'dono@loja.test', senha: 'senha-bem-longa' });
  await c.ok('POST', '/api/painel/senha', { atual: 'senha-bem-longa', nova: 'outra-senha-longa' });
  assert.equal((await outro.chamar('GET', '/api/painel/loja')).status, 401, 'trocar a senha derruba as outras sessões');
  assert.equal((await c.chamar('GET', '/api/painel/loja')).status, 200);
});
test('sem o cabeçalho do app, nenhuma escrita passa', async () => {
  const c = await a.loja();
  assert.equal((await c.chamar('PATCH', '/api/painel/loja', { nome: 'X' }, {})).status, 403);
});
test('muitas tentativas de senha são barradas', async () => {
  const c = a.cliente(); let ultimo = 0;
  for (let i = 0; i < 11; i++) ultimo = (await c.chamar('POST', '/api/painel/entrar', { email: 'alvo@loja.test', senha: 'x' })).status;
  assert.equal(ultimo, 429);
});
