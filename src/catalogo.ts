import { randomUUID } from 'node:crypto';
import { type Banco, transacao } from './banco.ts';
import type { LinhaPlanilha } from './csv.ts';
import { conflito, inteiro, invalido, logico, naoAchei, objeto, opcional, texto, umDe } from './http.ts';
import { type Janela, lerJanelas } from './horario.ts';
import type { Grupo } from './tipos.ts';

export interface Produto {
  id: string; categoria_id: string | null; externo: string | null; nome: string; descricao: string; preco: number; imagem: string | null;
  codigo: string | null; adicionais: Grupo[]; posicao: number; disponivel: number; ativo: number;
  foto: string | null; destaque: number; pausado: number; estoque: number | null; etiquetas: string[];
}
const COLUNAS = 'id, categoria_id, externo, nome, descricao, preco, imagem, codigo, adicionais, posicao, disponivel, ativo, foto, destaque, pausado, estoque, etiquetas';
export const ETIQUETAS = ['novo', 'vegetariano', 'vegano', 'sem glúten', 'sem lactose', 'picante'] as const;
/** Dá para vender agora? O PDV diz `disponivel`; a pausa e a contagem são daqui. */
export const aVenda = (p: Produto) => !!p.ativo && !!p.disponivel && !p.pausado && p.estoque !== 0;
export interface CatalogoExterno {
  categorias: { externo: string; nome: string }[];
  produtos: { externo: string; categoria: string | null; nome: string; descricao: string; preco: number; imagem: string | null; codigo: string | null; disponivel: boolean; adicionais: Grupo[] }[];
}
type Cru = Omit<Produto, 'adicionais' | 'etiquetas'> & { adicionais: string; etiquetas: string };
const abrir = (p: Cru): Produto => ({ ...p, adicionais: JSON.parse(p.adicionais) as Grupo[], etiquetas: JSON.parse(p.etiquetas) as string[] });

export function listar(db: Banco, loja: string) {
  return {
    categorias: (db.prepare('SELECT id, nome, posicao, horarios, externo FROM categorias WHERE loja_id = ? AND ativo = 1 ORDER BY posicao, rowid').all(loja) as { id: string; nome: string; posicao: number; horarios: string; externo: string | null }[]).map((c) => ({ ...c, horarios: JSON.parse(c.horarios) as Janela[] })),
    produtos: (db.prepare(`SELECT ${COLUNAS} FROM produtos WHERE loja_id = ? AND ativo = 1 ORDER BY posicao, rowid`).all(loja) as unknown as Cru[]).map(abrir),
  };
}
/** Inclui os apagados: o pedido feito sem internet pode trazer um produto que saiu do cardápio. */
export function produto(db: Banco, loja: string, id: string): Produto | null {
  const p = db.prepare(`SELECT ${COLUNAS} FROM produtos WHERE loja_id = ? AND id = ?`).get(loja, id) as unknown as Cru | undefined;
  return p ? abrir(p) : null;
}

export function lerGrupos(v: unknown): Grupo[] {
  if (!Array.isArray(v) || v.length > 20) throw invalido('Adicionais: use no máximo 20 grupos.');
  return v.map((x) => {
    const g = objeto(x, 'Grupo de adicionais');
    const nome = texto(g.nome, 'Nome do grupo', 60);
    if (!Array.isArray(g.opcoes) || !g.opcoes.length || g.opcoes.length > 50) throw invalido(`${nome}: informe de 1 a 50 opções.`);
    const max = inteiro(g.max, `${nome}, máximo`, 1, g.opcoes.length);
    return {
      id: opcional(g.id, 'Grupo', 80) ?? randomUUID(), nome, min: inteiro(g.min, `${nome}, mínimo`, 0, max), max,
      opcoes: g.opcoes.map((y) => { const o = objeto(y, 'Opção'); return { id: opcional(o.id, 'Opção', 80) ?? randomUUID(), nome: texto(o.nome, 'Nome da opção', 60), preco: inteiro(o.preco, 'Preço da opção', 0, 99_999_999), codigo: opcional(o.codigo, 'Código da opção', 40) }; }),
    };
  });
}

/** O que o lojista muda no totem mesmo quando o produto vem do PDV. */
const DAQUI = ['destaque', 'pausado', 'estoque', 'etiquetas'];
export function salvarProduto(db: Banco, loja: string, id: string | null, b: Record<string, unknown>): string {
  const atual = id ? produto(db, loja, id) : null;
  if (id && !atual?.ativo) throw naoAchei('Produto');
  if (atual?.externo && Object.keys(b).some((k) => !DAQUI.includes(k))) throw conflito('VEM_DO_PDV', 'Este produto vem do PDV. Mude lá e sincronize.');
  const daqui = {
    destaque: 'destaque' in b ? logico(b.destaque, 'Destaque') : !!atual?.destaque, pausado: 'pausado' in b ? logico(b.pausado, 'Pausado') : !!atual?.pausado,
    estoque: 'estoque' in b ? (b.estoque === null ? null : inteiro(b.estoque, 'Quantidade que resta', 0, 1_000_000)) : atual?.estoque ?? null,
    etiquetas: 'etiquetas' in b ? (() => { if (!Array.isArray(b.etiquetas)) throw invalido('Etiquetas: mande uma lista.'); return [...new Set(b.etiquetas.map((e) => umDe(e, 'Etiqueta', ETIQUETAS)))]; })() : atual?.etiquetas ?? [],
  };
  const guardarDaqui = (pid: string) => db.prepare('UPDATE produtos SET destaque=?, pausado=?, estoque=?, etiquetas=? WHERE loja_id=? AND id=?').run(+daqui.destaque, +daqui.pausado, daqui.estoque, JSON.stringify(daqui.etiquetas), loja, pid);
  if (atual?.externo) { guardarDaqui(atual.id); return atual.id; }
  const tem = (k: string) => k in b || !atual;
  const v = {
    nome: tem('nome') ? texto(b.nome, 'Nome', 120) : atual!.nome,
    descricao: 'descricao' in b ? opcional(b.descricao, 'Descrição', 300) ?? '' : atual?.descricao ?? '',
    preco: tem('preco') ? inteiro(b.preco, 'Preço (em centavos)', 0, 99_999_999) : atual!.preco,
    codigo: 'codigo' in b ? opcional(b.codigo, 'Código de barras', 40) : atual?.codigo ?? null,
    categoria: 'categoriaId' in b ? opcional(b.categoriaId, 'Categoria', 80) : atual?.categoria_id ?? null,
    disponivel: 'disponivel' in b ? logico(b.disponivel, 'Disponível') : atual ? !!atual.disponivel : true,
    adicionais: 'adicionais' in b ? lerGrupos(b.adicionais) : atual?.adicionais ?? [],
  };
  if (v.categoria && !db.prepare('SELECT 1 FROM categorias WHERE loja_id = ? AND id = ? AND ativo = 1').get(loja, v.categoria)) throw invalido('Categoria: escolha uma da lista.');
  if (v.codigo) {
    const dono = db.prepare('SELECT id, nome FROM produtos WHERE loja_id = ? AND codigo = ? AND ativo = 1').get(loja, v.codigo) as { id: string; nome: string } | undefined;
    if (dono && dono.id !== id) throw conflito('CODIGO_REPETIDO', `O código ${v.codigo} já é de “${dono.nome}”.`);
  }
  const novo = id ?? randomUUID();
  if (atual) db.prepare('UPDATE produtos SET nome=?, descricao=?, preco=?, codigo=?, categoria_id=?, disponivel=?, adicionais=? WHERE loja_id=? AND id=?').run(v.nome, v.descricao, v.preco, v.codigo, v.categoria, +v.disponivel, JSON.stringify(v.adicionais), loja, novo);
  else db.prepare('INSERT INTO produtos (id, loja_id, nome, descricao, preco, codigo, categoria_id, disponivel, adicionais, posicao) VALUES (?,?,?,?,?,?,?,?,?, (SELECT coalesce(max(posicao),0)+1 FROM produtos WHERE loja_id = ?))').run(novo, loja, v.nome, v.descricao, v.preco, v.codigo, v.categoria, +v.disponivel, JSON.stringify(v.adicionais), loja);
  guardarDaqui(novo);
  return novo;
}

export function apagarProduto(db: Banco, loja: string, id: string) {
  const p = produto(db, loja, id);
  if (!p?.ativo) throw naoAchei('Produto');
  if (p.externo) throw conflito('VEM_DO_PDV', 'Este produto vem do PDV. Tire de lá e sincronize.');
  db.prepare('UPDATE produtos SET ativo = 0 WHERE loja_id = ? AND id = ?').run(loja, id);
}

export function salvarCategoria(db: Banco, loja: string, id: string | null, b: Record<string, unknown>): string {
  if (id && 'horarios' in b) {
    const h = lerJanelas(b.horarios, 'Horário da categoria');
    if (!db.prepare('UPDATE categorias SET horarios = ? WHERE loja_id = ? AND id = ? AND ativo = 1').run(JSON.stringify(h), loja, id).changes) throw naoAchei('Categoria');
    if (!('nome' in b)) return id;
  }
  const nome = texto(b.nome, 'Nome da categoria', 60);
  if (id) {
    if (!db.prepare('UPDATE categorias SET nome = ? WHERE loja_id = ? AND id = ? AND ativo = 1 AND externo IS NULL').run(nome, loja, id).changes) throw naoAchei('Categoria');
    return id;
  }
  const novo = randomUUID();
  db.prepare('INSERT INTO categorias (id, loja_id, nome, posicao) VALUES (?,?,?,(SELECT coalesce(max(posicao),0)+1 FROM categorias WHERE loja_id = ?))').run(novo, loja, nome, loja);
  return novo;
}
/** Grava a ordem em que as categorias aparecem no totem. */
export function ordenarCategorias(db: Banco, loja: string, ids: unknown) {
  if (!Array.isArray(ids) || ids.length > 500 || ids.some((x) => typeof x !== 'string')) throw invalido('Ordem: mande a lista de categorias.');
  transacao(db, () => ids.forEach((id: string, i) => { if (!db.prepare('UPDATE categorias SET posicao = ? WHERE loja_id = ? AND id = ? AND ativo = 1 AND externo IS NULL').run(i, loja, id).changes) throw naoAchei('Categoria'); }));
}
export function apagarCategoria(db: Banco, loja: string, id: string) {
  transacao(db, () => {
    if (!db.prepare('UPDATE categorias SET ativo = 0 WHERE loja_id = ? AND id = ? AND ativo = 1 AND externo IS NULL').run(loja, id).changes) throw naoAchei('Categoria');
    db.prepare('UPDATE produtos SET categoria_id = NULL WHERE loja_id = ? AND categoria_id = ?').run(loja, id);
  });
}

/** Planilha: acha o produto pelo código de barras e, sem ele, pelo nome. Não toca no que não está nela. */
export function importarPlanilha(db: Banco, loja: string, linhas: LinhaPlanilha[], desativarFora: boolean) {
  return transacao(db, () => {
    const cats = new Map(listar(db, loja).categorias.map((c) => [c.nome.toLowerCase(), c.id]));
    const atuais = listar(db, loja).produtos.filter((p) => !p.externo);
    const porCodigo = new Map(atuais.filter((p) => p.codigo).map((p) => [p.codigo!, p])), porNome = new Map(atuais.map((p) => [p.nome.toLowerCase(), p]));
    const vistos = new Set<string>(); let novos = 0, alterados = 0;
    for (const l of linhas) {
      const mesmoNome = porNome.get(l.nome.toLowerCase());
      // Mesmo nome com outro código é outro produto (tamanhos diferentes, por exemplo).
      const p = (l.codigo ? porCodigo.get(l.codigo) : undefined) ?? (mesmoNome && !vistos.has(mesmoNome.id) && (!l.codigo || !mesmoNome.codigo) ? mesmoNome : undefined);
      let categoriaId = p?.categoria_id ?? null;
      if (l.categoria) { categoriaId = cats.get(l.categoria.toLowerCase()) ?? salvarCategoria(db, loja, null, { nome: l.categoria }); cats.set(l.categoria.toLowerCase(), categoriaId); }
      vistos.add(salvarProduto(db, loja, p?.id ?? null, { nome: l.nome, preco: l.preco, categoriaId, ...(l.codigo ? { codigo: l.codigo } : {}), ...(l.descricao ? { descricao: l.descricao } : {}) }));
      if (p) alterados++; else novos++;
    }
    let desativados = 0;
    if (desativarFora) for (const p of atuais) if (!vistos.has(p.id)) { db.prepare('UPDATE produtos SET ativo = 0 WHERE loja_id = ? AND id = ?').run(loja, p.id); desativados++; }
    return { novos, alterados, desativados };
  });
}

/** O PDV manda no catálogo dele: o que sumiu de lá sai do totem; o cadastrado à mão fica. */
export function aplicarExterno(db: Banco, loja: string, c: CatalogoExterno): { produtos: number; mudou: boolean } {
  return transacao(db, () => {
    const antes = JSON.stringify(listar(db, loja));
    const cats = new Map((db.prepare('SELECT id, externo FROM categorias WHERE loja_id = ? AND externo IS NOT NULL').all(loja) as { id: string; externo: string }[]).map((x) => [x.externo, x.id]));
    db.prepare('UPDATE categorias SET ativo = 0 WHERE loja_id = ? AND externo IS NOT NULL').run(loja);
    c.categorias.forEach((x, i) => {
      const id = cats.get(x.externo);
      if (id) db.prepare('UPDATE categorias SET nome=?, posicao=?, ativo=1 WHERE id=?').run(x.nome, i, id);
      else { const n = randomUUID(); cats.set(x.externo, n); db.prepare('INSERT INTO categorias (id, loja_id, externo, nome, posicao) VALUES (?,?,?,?,?)').run(n, loja, x.externo, x.nome, i); }
    });
    const prods = new Map((db.prepare('SELECT id, externo FROM produtos WHERE loja_id = ? AND externo IS NOT NULL').all(loja) as { id: string; externo: string }[]).map((x) => [x.externo, x.id]));
    db.prepare('UPDATE produtos SET ativo = 0 WHERE loja_id = ? AND externo IS NOT NULL').run(loja);
    const usados = new Set((db.prepare('SELECT codigo FROM produtos WHERE loja_id = ? AND ativo = 1 AND codigo IS NOT NULL').all(loja) as { codigo: string }[]).map((x) => x.codigo));
    c.produtos.forEach((p, i) => {
      const codigo = p.codigo && !usados.has(p.codigo) ? p.codigo : null;
      if (codigo) usados.add(codigo);
      const cat = p.categoria === null ? null : cats.get(p.categoria) ?? null;
      const id = prods.get(p.externo);
      if (id) db.prepare('UPDATE produtos SET categoria_id=?, nome=?, descricao=?, preco=?, imagem=?, codigo=?, adicionais=?, posicao=?, disponivel=?, ativo=1 WHERE id=?').run(cat, p.nome, p.descricao, p.preco, p.imagem, codigo, JSON.stringify(p.adicionais), i, +p.disponivel, id);
      else db.prepare('INSERT INTO produtos (id, loja_id, externo, categoria_id, nome, descricao, preco, imagem, codigo, adicionais, posicao, disponivel) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(randomUUID(), loja, p.externo, cat, p.nome, p.descricao, p.preco, p.imagem, codigo, JSON.stringify(p.adicionais), i, +p.disponivel);
    });
    return { produtos: c.produtos.length, mudou: JSON.stringify(listar(db, loja)) !== antes };
  });
}
/** Trocar de PDV: o catálogo que veio do anterior sai. */
export function esquecerExterno(db: Banco, loja: string) {
  transacao(db, () => { db.prepare('UPDATE produtos SET ativo = 0 WHERE loja_id = ? AND externo IS NOT NULL').run(loja); db.prepare('UPDATE categorias SET ativo = 0 WHERE loja_id = ? AND externo IS NOT NULL').run(loja); });
}
