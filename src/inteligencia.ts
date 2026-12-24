import type { Banco } from './banco.ts';
import { relogio } from './horario.ts';
import type { ItemPedido } from './tipos.ts';

const DIA_MS = 86_400_000;
const VALIDOS = `estado IN ('confirmado','concluido')`;
interface Venda { itens: ItemPedido[]; quando: number }
export interface Aprendido {
  /** Para cada produto, o que costuma ir junto, do mais forte para o mais fraco. */
  combina: Record<string, { id: string; chance: number }[]>;
  vendas: Venda[];
}

function vendas(db: Banco, loja: string, desde: number): Venda[] {
  return (db.prepare(`SELECT itens, criado_em FROM pedidos WHERE loja_id = ? AND ${VALIDOS} AND criado_em > ? ORDER BY criado_em DESC LIMIT 5000`).all(loja, desde) as { itens: string; criado_em: number }[]).map((x) => ({ itens: JSON.parse(x.itens) as ItemPedido[], quando: x.criado_em }));
}

/** Aprende com as vendas da própria loja. Exige repetição (3 vezes juntos) e que a companhia seja mais comum que o acaso. */
export function aprender(db: Banco, loja: string, agora = Date.now()): Aprendido {
  const vs = vendas(db, loja, agora - 90 * DIA_MS); const n = vs.length;
  const vezes = new Map<string, number>(); const juntos = new Map<string, Map<string, number>>();
  for (const v of vs) {
    const ids = [...new Set(v.itens.map((i) => i.produtoId))];
    for (const x of ids) {
      vezes.set(x, (vezes.get(x) ?? 0) + 1); let m = juntos.get(x); if (!m) juntos.set(x, m = new Map());
      for (const y of ids) if (y !== x) m.set(y, (m.get(y) ?? 0) + 1);
    }
  }
  const combina: Aprendido['combina'] = {};
  for (const [x, m] of juntos) {
    const bons = [...m].map(([id, j]) => ({ id, j, chance: j / vezes.get(x)!, forca: (j * n) / (vezes.get(x)! * vezes.get(id)!) })).filter((c) => c.j >= 3 && c.chance >= 0.1 && c.forca >= 1.1);
    if (bons.length) combina[x] = bons.sort((p, q) => q.chance * Math.min(q.forca, 4) - p.chance * Math.min(p.forca, 4)).slice(0, 5).map(({ id, chance }) => ({ id, chance: Math.round(chance * 100) / 100 }));
  }
  return { combina, vendas: vs };
}

/** Os mais pedidos para ESTA hora: venda recente pesa mais, e a do mesmo período do dia pesa o triplo. */
export function populares(a: Aprendido, fuso: string, agora = Date.now()): string[] {
  if (a.vendas.length < 20) return [];
  const { minuto } = relogio(fuso, agora); const pontos = new Map<string, number>();
  for (const v of a.vendas) {
    const d = Math.abs(relogio(fuso, v.quando).minuto - minuto); const perto = Math.min(d, 1440 - d) <= 120;
    const peso = 0.5 ** ((agora - v.quando) / (14 * DIA_MS)) * (perto ? 3 : 1);
    for (const i of v.itens) pontos.set(i.produtoId, (pontos.get(i.produtoId) ?? 0) + peso * Math.min(i.quantidade, 3));
  }
  return [...pontos].sort((x, y) => y[1] - x[1]).slice(0, 12).map(([id]) => id);
}

/** Quanto está demorando agora, pela mediana dos últimos pedidos que ficaram prontos. Sem amostra, não chuta. */
export function espera(db: Banco, loja: string, agora = Date.now()): number | null {
  const t = (db.prepare(`SELECT pronto_em - coalesce(pago_em, criado_em) d FROM pedidos WHERE loja_id = ? AND pronto_em > ? AND estado <> 'cancelado' ORDER BY pronto_em DESC LIMIT 15`).all(loja, agora - 2 * 3_600_000) as { d: number }[]).map((x) => x.d).filter((d) => d > 0).sort((x, y) => x - y);
  if (t.length < 3) return null;
  return Math.min(120, Math.max(1, Math.ceil(t[Math.floor(t.length / 2)] / 60_000)));
}

export const PASSOS = ['comecou', 'colocou', 'foi_pagar', 'terminou', 'largou', 'sugestao_vista', 'sugestao_aceita', 'ajuda_usada'] as const;
export function contar(db: Banco, loja: string, dia: string, passos: Record<string, number>, buscas: string[]) {
  const p = db.prepare('INSERT INTO passos (loja_id, dia, nome, n) VALUES (?,?,?,?) ON CONFLICT (loja_id, dia, nome) DO UPDATE SET n = n + excluded.n');
  for (const [nome, n] of Object.entries(passos)) p.run(loja, dia, nome, n);
  const b = db.prepare('INSERT INTO buscas (loja_id, dia, termo, n) VALUES (?,?,?,1) ON CONFLICT (loja_id, dia, termo) DO UPDATE SET n = n + 1');
  for (const t of buscas) b.run(loja, dia, t);
}

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export function relatorio(db: Banco, loja: string, fuso: string, dias: number, agora = Date.now()) {
  const dia = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(ms);
  const desde = dia(agora - (dias - 1) * DIA_MS), antes = dia(agora - (2 * dias - 1) * DIA_MS);
  const ps = db.prepare(`SELECT itens, total, desconto, pagamento, dia, criado_em, pronto_em, pago_em FROM pedidos WHERE loja_id = ? AND ${VALIDOS} AND dia >= ? ORDER BY criado_em`).all(loja, desde) as { itens: string; total: number; desconto: number; pagamento: string; dia: string; criado_em: number; pronto_em: number | null; pago_em: number | null }[];
  const anterior = db.prepare(`SELECT count(*) n, coalesce(sum(total),0) total FROM pedidos WHERE loja_id = ? AND ${VALIDOS} AND dia >= ? AND dia < ?`).get(loja, antes, desde) as { n: number; total: number };
  const porHora = Array.from({ length: 24 }, () => 0), porDiaHora = new Map<string, number>(), porDia = new Map<string, { n: number; total: number }>(); const produtos = new Map<string, { nome: string; n: number; total: number }>();
  let total = 0, pix = 0, desconto = 0;
  for (const p of ps) {
    total += p.total; desconto += p.desconto; if (p.pagamento === 'pix') pix++;
    const r = relogio(fuso, p.criado_em), h = Math.floor(r.minuto / 60); porHora[h]++; porDiaHora.set(`${r.dia} ${h}`, (porDiaHora.get(`${r.dia} ${h}`) ?? 0) + 1);
    const d = porDia.get(p.dia) ?? { n: 0, total: 0 }; d.n++; d.total += p.total; porDia.set(p.dia, d);
    for (const i of JSON.parse(p.itens) as ItemPedido[]) { const x = produtos.get(i.produtoId) ?? { nome: i.nome, n: 0, total: 0 }; x.n += i.quantidade; x.total += i.total; produtos.set(i.produtoId, x); }
  }
  const serie = Array.from({ length: dias }, (_, i) => { const d = dia(agora - (dias - 1 - i) * DIA_MS); return { dia: d, ...(porDia.get(d) ?? { n: 0, total: 0 }) }; });
  const passos = Object.fromEntries((db.prepare('SELECT nome, sum(n) n FROM passos WHERE loja_id = ? AND dia >= ? GROUP BY nome').all(loja, desde) as { nome: string; n: number }[]).map((x) => [x.nome, x.n]));
  const buscas = db.prepare('SELECT termo, sum(n) n FROM buscas WHERE loja_id = ? AND dia >= ? GROUP BY termo ORDER BY n DESC LIMIT 10').all(loja, desde) as { termo: string; n: number }[];
  const top = [...produtos].map(([id, x]) => ({ id, ...x })).sort((x, y) => y.total - x.total);

  // Dicas: só o que os números sustentam, com o que fazer a respeito.
  const dicas: string[] = [];
  const pico = [...porDiaHora].sort((x, y) => y[1] - x[1])[0];
  if (ps.length >= 30 && pico[1] >= 5) { const [d, h] = pico[0].split(' ').map(Number); dicas.push(`O pico é ${DIAS[d]}, das ${h}h às ${h + 1}h (${pico[1]} pedidos no período). Deixe gente e insumo prontos antes disso.`); }
  const a = aprender(db, loja, agora); const ativos = new Map((db.prepare('SELECT id, nome FROM produtos WHERE loja_id = ? AND ativo = 1').all(loja) as { id: string; nome: string }[]).map((x) => [x.id, x.nome]));
  const par = Object.entries(a.combina).flatMap(([x, ys]) => ys.map((y) => ({ x, ...y }))).filter((c) => ativos.has(c.x) && ativos.has(c.id)).sort((p, q) => q.chance - p.chance)[0];
  if (par && par.chance >= 0.25) dicas.push(`Quem pede ${ativos.get(par.x)} leva ${ativos.get(par.id)} em ${Math.round(par.chance * 100)}% das vezes. Um combo dos dois tem boa chance de vender.`);
  if (buscas[0]?.n >= 3) dicas.push(`Procuraram “${buscas[0].termo}” ${buscas[0].n} vezes e não acharam. Se você vende, confira o nome; se não vende, pode ser hora de vender.`);
  if ((passos.foi_pagar ?? 0) >= 20 && (passos.terminou ?? 0) / passos.foi_pagar < 0.7) dicas.push(`${Math.round((1 - (passos.terminou ?? 0) / passos.foi_pagar) * 100)}% desistem na hora de pagar. ${pix ? 'Veja se o preço final assusta ou se o caixa está cheio.' : 'Ligar o Pix no totem costuma resolver.'}`);
  const parados = [...ativos].filter(([id]) => !produtos.has(id)); if (ps.length >= 50 && parados.length && dias >= 30) dicas.push(`${parados.length === 1 ? `${parados[0][1]} não vendeu` : `${parados.length} produtos não venderam`} nada em ${dias} dias${parados.length > 1 ? ` (${parados.slice(0, 3).map((x) => x[1]).join(', ')}${parados.length > 3 ? '…' : ''})` : ''}. Dê destaque, faça promoção ou tire do cardápio.`);
  if ((passos.sugestao_vista ?? 0) >= 20) dicas.push(`As sugestões foram aceitas em ${Math.round(((passos.sugestao_aceita ?? 0) / passos.sugestao_vista) * 100)}% das vezes.`);
  return {
    dias, pedidos: ps.length, total, ticket: ps.length ? Math.round(total / ps.length) : 0, pix, caixa: ps.length - pix, desconto, anterior, porHora, serie, produtos: top.slice(0, 20), passos, buscas, dicas, espera: espera(db, loja, agora),

  };
}

/** O que precisa de alguém AGORA. */
export function alertas(db: Banco, loja: string, x: { aberto: boolean; erroPdv: string | null; soCaixa?: boolean }, agora = Date.now()) {
  const r: { nivel: 'grave' | 'atencao'; texto: string; onde: string }[] = [];
  const parados = (db.prepare(`SELECT count(*) n FROM pedidos WHERE loja_id = ? AND envio IN ('falhou','incerto') AND estado <> 'cancelado'`).get(loja) as { n: number }).n;
  if (parados) r.push({ nivel: 'grave', texto: `${parados} ${parados === 1 ? 'pedido não chegou' : 'pedidos não chegaram'} ao PDV.`, onde: 'pedidos' });
  const fila = db.prepare(`SELECT count(*) n FROM pedidos WHERE loja_id = ? AND envio = 'pendente' AND tentativas >= 2`).get(loja) as { n: number };
  if (fila.n) r.push({ nivel: 'atencao', texto: `O PDV não está respondendo: ${fila.n} na fila. Tento de novo sozinho.`, onde: 'pedidos' });
  if (x.soCaixa) r.push({ nivel: 'atencao', texto: 'O Pix não está disponível: por enquanto o totem manda pagar no caixa.', onde: 'pix' });
  if (x.erroPdv) r.push({ nivel: 'atencao', texto: `Os produtos do PDV não atualizam: ${x.erroPdv}`, onde: 'produtos' });
  if (x.aberto) for (const a of db.prepare('SELECT nome, visto_em FROM aparelhos WHERE loja_id = ? AND revogado_em IS NULL AND visto_em IS NOT NULL AND visto_em < ? AND visto_em > ?').all(loja, agora - 5 * 60_000, agora - 2 * DIA_MS) as { nome: string; visto_em: number }[]) r.push({ nivel: 'atencao', texto: `${a.nome} está sem conexão há ${Math.round((agora - a.visto_em) / 60_000) < 120 ? `${Math.round((agora - a.visto_em) / 60_000)} minutos` : `${Math.round((agora - a.visto_em) / 3_600_000)} horas`}.`, onde: 'aparelhos' });
  const zerados = db.prepare('SELECT nome, estoque FROM produtos WHERE loja_id = ? AND ativo = 1 AND pausado = 0 AND estoque IS NOT NULL AND estoque <= 5 ORDER BY estoque LIMIT 6').all(loja) as { nome: string; estoque: number }[];
  for (const p of zerados) r.push({ nivel: 'atencao', texto: p.estoque ? `Só ${p.estoque === 1 ? 'resta 1' : `restam ${p.estoque}`} de ${p.nome}.` : `${p.nome} acabou e saiu da venda.`, onde: 'produtos' });
  return r;
}
