// Loja de demonstração: `node scripts/demo.ts`. Usa a pasta de dados `dados-demo`.
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { criarApp } from '../src/app.ts';
import { transacao } from '../src/banco.ts';
import { lerConfig } from '../src/config.ts';
import { contar } from '../src/inteligencia.ts';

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
    ['Lanches', 'X-Tudo', 'Hambúrguer, queijo, bacon, ovo, presunto, milho e batata palha', 3250, '7890000000031', [ponto, extras]], ['Lanches', 'Smash duplo', 'Dois hambúrgueres prensados, queijo, picles e molho da casa', 2490, '7890000000048', [extras]],
    ['Porções', 'Batata frita', 'Serve duas pessoas', 2800, '7890000000055', []], ['Porções', 'Cebola empanada', 'Com molho da casa', 3100, '7890000000062', []], ['Porções', 'Frango crocante', 'Porção com molho da casa', 3400, '7890000000123', []],
    ['Bebidas', 'Suco de laranja', 'Feito na hora, 400 ml', 1100, '7890000000079', []], ['Bebidas', 'Limonada', 'Com hortelã, 400 ml', 950, '7890000000086', []], ['Bebidas', 'Água', 'Mineral, 500 ml', 450, '7890000000093', []],
    ['Doces', 'Milk-shake', 'Chocolate e biscoito, 500 ml', 1990, '7890000000109', []], ['Doces', 'Brownie', 'Três camadas de chocolate', 1290, '7890000000116', []],
    ['Doces', 'Sorvete', 'Duas bolas com confeito', 1490, '7890000000130', []], ['Doces', 'Rosquinha', 'Chocolate e confeito', 990, '7890000000147', []],
  ];
  const cats = new Map<string, string>(); const ids = new Map<string, { id: string; preco: number }>();
  for (const [c, nome, descricao, preco, codigo, adicionais] of itens) {
    if (!cats.has(c)) cats.set(c, (await chamar('POST', '/api/painel/categorias', { nome: c })).id!);
    ids.set(nome, { id: (await chamar('POST', '/api/painel/produtos', { nome, descricao, preco, codigo, adicionais, categoriaId: cats.get(c), destaque: nome === 'X-Tudo', estoque: nome === 'Brownie' ? 4 : null, etiquetas: nome === 'Cebola empanada' ? ['novo'] : nome === 'Suco de laranja' ? ['vegano'] : [] })).id!, preco });
  }
  // Fotos do Unsplash, de uso livre: veja scripts/fotos/LEIA-ME.md. Sem foto, o totem desenha o produto.
  for (const [nome, { id }] of ids) { const f = new URL(`fotos/${nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]+/g, '-').replace(/-+$/, '')}.webp`, import.meta.url); if (existsSync(f)) await fetch(`${base}/api/painel/produtos/${id}/imagem?recorte=1`, { method: 'PUT', headers: { 'x-totem': '1', cookie, 'content-type': 'image/webp' }, body: readFileSync(f) }).then((r) => { if (!r.ok) throw new Error(`Foto de ${nome}: ${r.status}`); }); }
  await chamar('POST', '/api/painel/promocoes', { tipo: 'preco', nome: 'Semana do X-Bacon', percentual: 20, produtos: [ids.get('X-Bacon')!.id] });
  await chamar('POST', '/api/painel/promocoes', { tipo: 'cupom', nome: 'Boas-vindas', codigo: 'PRACA10', percentual: 10 });
  historico();
}
/** Vendas inventadas dos últimos 30 dias, para os números e as sugestões da demonstração terem o que mostrar. */
function historico() {
  const db = app.lojas.db; const loja = (db.prepare('SELECT id FROM lojas').get() as { id: string }).id; const ap = 'demo-aparelho'; const agora = Date.now();
  db.prepare('INSERT INTO aparelhos (id, loja_id, nome, letra, token, criado_em, revogado_em) VALUES (?,?,?,?,?,?,?)').run(ap, loja, 'Histórico', 'Z', randomUUID(), agora, agora);
  const ps = db.prepare('SELECT id, nome, preco FROM produtos').all() as { id: string; nome: string; preco: number }[]; const de = (n: string) => ps.find((p) => p.nome === n)!;
  let semente = 7; const sorte = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
  const lanches = ['X-Salada', 'X-Bacon', 'X-Tudo', 'Smash duplo'], bebidas = ['Limonada', 'Suco de laranja', 'Água'];
  transacao(db, () => {
    for (let d = 59; d >= 0; d--) for (let n = Math.round(6 + sorte() * 8 + (d % 7 < 2 ? 7 : 0) + (60 - d) / 10); n > 0; n--) {
      const h = sorte() < 0.55 ? 11.5 + sorte() * 2.5 : 18 + sorte() * 3.5; const meia = new Date(agora - d * 86_400_000); meia.setUTCHours(3, 0, 0, 0); const quando = Math.trunc(meia.getTime() + h * 3_600_000); if (quando > agora) continue;
      const l = lanches[Math.floor(sorte() * lanches.length)]; const nomes = [l, ...(sorte() < 0.75 ? [bebidas[Math.floor(sorte() ** 1.6 * 3)]] : []), ...(sorte() < (l === 'X-Bacon' ? 0.6 : 0.2) ? ['Batata frita'] : []), ...(sorte() < 0.18 ? ['Brownie'] : [])];
      const itens = nomes.map(de).map((p) => ({ produtoId: p.id, nome: p.nome, quantidade: 1, precoUnitario: p.preco, total: p.preco, opcoes: [] }));
      db.prepare(`INSERT INTO pedidos (id, loja_id, aparelho_id, letra, numero, dia, itens, total, pagamento, estado, criado_em, pago_em, pronto_em, envio) VALUES (?,?,?,'Z',?,?,?,?,?,'concluido',?,?,?,'dispensado')`).run(randomUUID(), loja, ap, n, app.pedidos.diaDe(quando), JSON.stringify(itens), itens.reduce((s, i) => s + i.total, 0), sorte() < 0.6 ? 'pix' : 'caixa', quando, quando, quando + 600_000 + Math.trunc(sorte() * 300_000));
      contar(db, loja, app.pedidos.diaDe(quando), { comecou: 1, colocou: 1, foi_pagar: 1, terminou: 1, ...(sorte() < 0.3 ? { sugestao_vista: 1, sugestao_aceita: 1 } : { sugestao_vista: 1 }) }, sorte() < 0.05 ? ['pizza'] : []);
      if (sorte() < 0.25) contar(db, loja, app.pedidos.diaDe(quando), { comecou: 1 }, []);
    }
  });
}
console.log(`Totem:  ${base}/totem/\nPainel: ${base}/painel/\nEntre com ${conta.email} e a senha ${conta.senha}`);
