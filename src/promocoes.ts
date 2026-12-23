import { randomUUID } from 'node:crypto';
import { type Banco } from './banco.ts';
import type { Produto } from './catalogo.ts';
import { dentro, type Janela, lerJanelas } from './horario.ts';
import { conflito, inteiro, invalido, logico, naoAchei, texto, umDe } from './http.ts';
import { reais } from './tipos.ts';

/** `preco`: baixa o preço dos produtos sozinha, no horário. `cupom`: o cliente digita o código e o desconto sai do total. */
export interface Promocao {
  id: string; tipo: 'preco' | 'cupom'; nome: string; ativo: boolean; percentual: number | null; valor: number | null;
  categorias: string[]; produtos: string[]; horarios: Janela[]; de: string | null; ate: string | null;
  codigo: string | null; minimo: number; limite: number | null; usos: number;
}
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const abrir = (l: Record<string, unknown>): Promocao => ({ ...JSON.parse(l.dados as string), id: l.id, codigo: l.codigo, ativo: !!l.ativo, usos: l.usos } as Promocao);

export const listar = (db: Banco, loja: string): Promocao[] => db.prepare('SELECT * FROM promocoes WHERE loja_id = ? AND apagada = 0 ORDER BY rowid DESC').all(loja).map(abrir);

export function salvar(db: Banco, loja: string, id: string | null, b: Record<string, unknown>): string {
  const atual = id ? listar(db, loja).find((p) => p.id === id) : undefined;
  if (id && !atual) throw naoAchei('Promoção');
  if (atual && Object.keys(b).length === 1 && 'ativo' in b) { db.prepare('UPDATE promocoes SET ativo = ? WHERE id = ?').run(+logico(b.ativo, 'Ativa'), atual.id); return atual.id; }
  const tipo = umDe(b.tipo, 'Tipo', ['preco', 'cupom'] as const);
  const ids = (v: unknown, c: string) => { if (v === undefined || v === null) return []; if (!Array.isArray(v) || v.length > 500 || v.some((x) => typeof x !== 'string')) throw invalido(`${c}: lista inválida.`); return v as string[]; };
  const data = (v: unknown, c: string) => { if (!v) return null; const t = texto(v, c, 10); if (!DIA.test(t)) throw invalido(`${c}: use AAAA-MM-DD.`); return t; };
  const percentual = b.percentual === null || b.percentual === undefined ? null : inteiro(b.percentual, 'Desconto em %', 1, 95);
  const valor = tipo === 'cupom' && b.valor !== null && b.valor !== undefined ? inteiro(b.valor, 'Desconto em reais', 1, 99_999_999) : null;
  if ((percentual === null) === (valor === null)) throw invalido('Desconto: informe a porcentagem ou o valor.');
  const dados = {
    tipo, nome: texto(b.nome, 'Nome', 40), percentual, valor, categorias: tipo === 'preco' ? ids(b.categorias, 'Categorias') : [], produtos: tipo === 'preco' ? ids(b.produtos, 'Produtos') : [],
    horarios: lerJanelas(b.horarios, 'Horário'), de: data(b.de, 'Começa em'), ate: data(b.ate, 'Termina em'), minimo: tipo === 'cupom' && b.minimo ? inteiro(b.minimo, 'Pedido mínimo', 0, 99_999_999) : 0,
    limite: tipo === 'cupom' && b.limite ? inteiro(b.limite, 'Limite de usos', 1, 1_000_000) : null,
  };
  if (dados.de && dados.ate && dados.de > dados.ate) throw invalido('A promoção termina antes de começar.');
  const codigo = tipo === 'cupom' ? texto(b.codigo, 'Código do cupom', 20, 3).toUpperCase() : null;
  if (codigo && !/^[A-Z0-9]+$/.test(codigo)) throw invalido('Código do cupom: só letras sem acento e números.');
  if (codigo && db.prepare('SELECT 1 FROM promocoes WHERE loja_id = ? AND codigo = ? AND apagada = 0 AND id <> ?').get(loja, codigo, id ?? '')) throw conflito('CUPOM_REPETIDO', `Já existe um cupom ${codigo}.`);
  const novo = id ?? randomUUID(); const ativo = b.ativo === undefined ? atual?.ativo ?? true : logico(b.ativo, 'Ativa');
  if (atual) db.prepare('UPDATE promocoes SET dados = ?, codigo = ?, ativo = ? WHERE id = ?').run(JSON.stringify(dados), codigo, +ativo, novo);
  else db.prepare('INSERT INTO promocoes (id, loja_id, dados, codigo, ativo) VALUES (?,?,?,?,?)').run(novo, loja, JSON.stringify(dados), codigo, +ativo);
  return novo;
}
export function apagar(db: Banco, loja: string, id: string) { if (!db.prepare('UPDATE promocoes SET apagada = 1 WHERE loja_id = ? AND id = ? AND apagada = 0').run(loja, id).changes) throw naoAchei('Promoção'); }

const vale = (p: Promocao, fuso: string, ms: number) => {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(ms);
  return p.ativo && (!p.de || hoje >= p.de) && (!p.ate || hoje <= p.ate) && dentro(p.horarios, fuso, ms);
};
/** As promoções de preço que valem naquele instante. */
export const dePreco = (db: Banco, loja: string, fuso: string, ms: number) => listar(db, loja).filter((p) => p.tipo === 'preco' && vale(p, fuso, ms));
/** O maior desconto ganha; eles não se somam. Só mexe no preço do produto, não no dos adicionais. */
export function precoDe(p: Pick<Produto, 'id' | 'preco' | 'categoria_id'>, promos: Promocao[]): { preco: number; promocao: string | null } {
  let preco = p.preco; let promocao: string | null = null;
  for (const x of promos) {
    if ((x.categorias.length || x.produtos.length) && !x.produtos.includes(p.id) && !(p.categoria_id && x.categorias.includes(p.categoria_id))) continue;
    const novo = Math.round((p.preco * (100 - x.percentual!)) / 100);
    if (novo < preco) { preco = novo; promocao = x.nome; }
  }
  return { preco, promocao };
}
export function cupom(db: Banco, loja: string, fuso: string, codigo: string, total: number, ms: number): { id: string; codigo: string; desconto: number } {
  const c = codigo.trim().toUpperCase(); const p = listar(db, loja).find((x) => x.tipo === 'cupom' && x.codigo === c);
  if (!p || !vale(p, fuso, ms)) throw conflito('CUPOM_INVALIDO', 'Este cupom não existe ou não vale agora.');
  if (p.limite !== null && p.usos >= p.limite) throw conflito('CUPOM_INVALIDO', 'Este cupom já foi usado até o limite.');
  if (total < p.minimo) throw conflito('CUPOM_INVALIDO', `Este cupom vale em pedidos a partir de ${reais(p.minimo)}.`);
  return { id: p.id, codigo: c, desconto: Math.min(total, p.valor ?? Math.round((total * p.percentual!) / 100)) };
}
