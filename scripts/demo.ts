// Loja de demonstração: `node scripts/demo.ts`. Usa a pasta de dados `dados-demo`.
import { criarApp } from '../src/app.ts';
import { lerConfig } from '../src/config.ts';

const cfg = lerConfig({ ...process.env, DADOS: process.env.DADOS ?? 'dados-demo', CODIGO_INSTALACAO: 'demo', PORT: process.env.PORT ?? '3500', PERMITIR_REDE_LOCAL: '1' });
const app = criarApp(cfg);
await new Promise<void>((ok) => app.servidor.listen(cfg.porta, ok));
const base = `http://127.0.0.1:${cfg.porta}`;
const conta = { email: 'demo@totem.test', senha: 'demonstracao' };
let cookie = '';
const chamar = async (metodo: string, caminho: string, corpo?: unknown) => {
  const r = await fetch(base + caminho, { method: metodo, headers: { 'x-totem': '1', cookie }, body: corpo ? JSON.stringify(corpo) : undefined });
  cookie = r.headers.getSetCookie()[0]?.split(';')[0] ?? cookie;
  const j = await r.json() as { id?: string; erro?: { mensagem: string } };
  if (!r.ok) throw new Error(j.erro?.mensagem);
  return j;
};
if (!app.lojas.db.prepare('SELECT 1 FROM lojas LIMIT 1').get()) {
  await chamar('POST', '/api/painel/cadastro', { ...conta, codigoInstalacao: 'demo', nome: 'Lanchonete da Praça' });
  const extras = { nome: 'Extras', min: 0, max: 3, opcoes: [{ nome: 'Bacon', preco: 450 }, { nome: 'Ovo', preco: 250 }, { nome: 'Queijo', preco: 350 }] };
  const ponto = { nome: 'Ponto da carne', min: 1, max: 1, opcoes: [{ nome: 'Mal passado', preco: 0 }, { nome: 'Ao ponto', preco: 0 }, { nome: 'Bem passado', preco: 0 }] };
  const itens: [string, string, string, number, string, unknown[]][] = [
    ['Lanches', 'X-Salada', 'Hambúrguer, queijo, alface, tomate e maionese da casa', 2290, '7890000000017', [ponto, extras]], ['Lanches', 'X-Bacon', 'Hambúrguer, queijo, bacon e cebola na chapa', 2690, '7890000000024', [ponto, extras]],
    ['Lanches', 'X-Tudo', 'Hambúrguer, queijo, bacon, ovo, presunto, milho e batata palha', 3250, '7890000000031', [ponto, extras]], ['Lanches', 'Misto quente', 'Presunto e queijo no pão de forma', 1290, '7890000000048', []],
    ['Porções', 'Batata frita', 'Serve duas pessoas', 2800, '7890000000055', []], ['Porções', 'Mandioca frita', 'Com torresmo', 3100, '7890000000062', []],
    ['Bebidas', 'Suco de laranja', 'Feito na hora, 400 ml', 1100, '7890000000079', []], ['Bebidas', 'Guaraná lata', '350 ml', 650, '7890000000086', []], ['Bebidas', 'Água com gás', '500 ml', 450, '7890000000093', []],
    ['Doces', 'Pudim', 'Fatia', 1190, '7890000000109', []], ['Doces', 'Brigadeiro', '', 400, '7890000000116', []],
  ];
  const cats = new Map<string, string>();
  for (const [c, nome, descricao, preco, codigo, adicionais] of itens) {
    if (!cats.has(c)) cats.set(c, (await chamar('POST', '/api/painel/categorias', { nome: c })).id!);
    await chamar('POST', '/api/painel/produtos', { nome, descricao, preco, codigo, adicionais, categoriaId: cats.get(c) });
  }
}
console.log(`Totem:  ${base}/totem/\nPainel: ${base}/painel/\nEntre com ${conta.email} e a senha ${conta.senha}`);
