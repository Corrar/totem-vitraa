import { randomUUID } from 'node:crypto';
import { type Banco, transacao } from './banco.ts';
import type { LinhaPlanilha, ProblemaPlanilha } from './csv.ts';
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
  const categorias = (db.prepare('SELECT id, nome, posicao, horarios, externo FROM categorias WHERE loja_id = ? AND ativo = 1 ORDER BY posicao, rowid').all(loja) as { id: string; nome: string; posicao: number; horarios: string; externo: string | null }[]).map((c) => ({ ...c, horarios: JSON.parse(c.horarios) as Janela[] }));
  const vivas = new Set(categorias.map((c) => c.id));
  // A categoria do PDV saiu, mas o produto cadastrado aqui continua: fica sem categoria, e não invisível.
  const produtos = (db.prepare(`SELECT ${COLUNAS} FROM produtos WHERE loja_id = ? AND ativo = 1 ORDER BY posicao, rowid`).all(loja) as unknown as Cru[]).map(abrir).map((p) => (p.categoria_id && !vivas.has(p.categoria_id) ? { ...p, categoria_id: null } : p));
  return { categorias, produtos };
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
const DAQUI = ['destaque', 'pausado', 'estoque', 'estoqueVisto', 'etiquetas'];
export function salvarProduto(db: Banco, loja: string, id: string | null, b: Record<string, unknown>): string {
  const atual = id ? produto(db, loja, id) : null;
  if (id && !atual?.ativo) throw naoAchei('Produto');
  if (atual?.externo && Object.keys(b).some((k) => !DAQUI.includes(k))) throw conflito('VEM_DO_PDV', 'Este produto vem do PDV. Mude lá e sincronize.');
  // O totem vendeu enquanto a tela de edição estava aberta: gravar o número velho desfaria a baixa.
  if ('estoque' in b && 'estoqueVisto' in b && atual && b.estoqueVisto !== atual.estoque) throw conflito('ESTOQUE_MUDOU', atual.estoque === null ? 'A contagem deste produto foi desligada enquanto você editava. Abra de novo.' : `Enquanto você editava, passou a restar ${atual.estoque}. Abra de novo e confira.`);
  const daqui = {
    destaque: 'destaque' in b ? logico(b.destaque, 'Destaque') : !!atual?.destaque, pausado: 'pausado' in b ? logico(b.pausado, 'Pausado') : !!atual?.pausado,
    estoque: 'estoque' in b ? (b.estoque === null ? null : inteiro(b.estoque, 'Quantidade que resta', 0, 1_000_000)) : atual?.estoque ?? null,
    etiquetas: 'etiquetas' in b ? (() => { if (!Array.isArray(b.etiquetas)) throw invalido('Etiquetas: mande uma lista.'); return [...new Set(b.etiquetas.map((e) => umDe(e, 'Etiqueta', ETIQUETAS)))]; })() : atual?.etiquetas ?? [],
  };
  const guardarDaqui = (pid: string) => db.prepare('UPDATE produtos SET destaque=?, pausado=?, estoque=?, etiquetas=? WHERE loja_id=? AND id=?').run(+daqui.destaque, +daqui.pausado, daqui.estoque, JSON.stringify(daqui.etiquetas), loja, pid);
  if (atual?.externo) { guardarDaqui(atual.id); return atual.id; }
  const tem = (k: string) => k in b || !atual;
  // A categoria do PDV pode ter sumido depois: isso não pode impedir de tirar o produto de venda.
  const existe = (c: string) => Boolean(db.prepare('SELECT 1 FROM categorias WHERE loja_id = ? AND id = ? AND ativo = 1').get(loja, c));
  const v = {
    nome: tem('nome') ? texto(b.nome, 'Nome', 120) : atual!.nome,
    descricao: 'descricao' in b ? opcional(b.descricao, 'Descrição', 300) ?? '' : atual?.descricao ?? '',
    preco: tem('preco') ? inteiro(b.preco, 'Preço (em centavos)', 0, 99_999_999) : atual!.preco,
    codigo: 'codigo' in b ? opcional(b.codigo, 'Código de barras', 40) : atual?.codigo ?? null,
    categoria: 'categoriaId' in b ? opcional(b.categoriaId, 'Categoria', 80) : atual?.categoria_id && existe(atual.categoria_id) ? atual.categoria_id : null,
    disponivel: 'disponivel' in b ? logico(b.disponivel, 'Disponível') : atual ? !!atual.disponivel : true,
    adicionais: 'adicionais' in b ? lerGrupos(b.adicionais) : atual?.adicionais ?? [],
  };
  if (v.categoria && !existe(v.categoria)) throw invalido('Categoria: escolha uma da lista.');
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

/** O que a planilha vai fazer, sem fazer: acha o produto pelo código de barras e, sem ele, pelo nome. */
export function planejar(db: Banco, loja: string, linhas: LinhaPlanilha[], problemas: ProblemaPlanilha[]) {
  const { produtos: todos, categorias } = listar(db, loja), atuais = todos.filter((p) => !p.externo);
  const doPdv = new Set(todos.filter((p) => p.externo && p.codigo).map((p) => p.codigo!));
  const porCodigo = new Map(atuais.filter((p) => p.codigo).map((p) => [p.codigo!, p]));
  const nomeCat = new Map(categorias.map((c) => [c.id, c.nome.toLowerCase()])); const porNome = new Map<string, Produto[]>(); for (const p of atuais) porNome.set(p.nome.toLowerCase(), [...porNome.get(p.nome.toLowerCase()) ?? [], p]);
  const ruins = [...problemas]; const vistos = new Set<string>(); const porAchar: LinhaPlanilha[] = []; const destino = new Map<LinhaPlanilha, Produto | null>();
  // O código primeiro, em todas as linhas: um nome igual não pode tomar o produto que outra linha acha pelo código.
  for (const l of linhas) { const p = l.codigo ? porCodigo.get(l.codigo) : undefined; if (p) { destino.set(l, p); vistos.add(p.id); } }
  for (const l of linhas) {
    if (destino.has(l)) continue;
    if (l.codigo && doPdv.has(l.codigo)) { ruins.push({ linha: l.linha, motivo: `o código ${l.codigo} já vem do PDV`, nome: l.nome, codigo: l.codigo }); continue; }
    porAchar.push(l);
  }
  // Mesmo nome com outro código é outro produto (tamanhos diferentes, por exemplo). Nome repetido se resolve pela
  // categoria e, no que sobrar, pela ordem: "Pequeno" de suco e "Pequeno" de açaí não trocam de lugar.
  // Linha com uma categoria que nenhum dos repetidos tem é produto novo; nome único só mudou de categoria.
  const livre = (l: LinhaPlanilha, serve: (p: Produto) => boolean) => porNome.get(l.nome.toLowerCase())?.find((p) => !vistos.has(p.id) && (!l.codigo || !p.codigo) && serve(p));
  for (const serve of [(l: LinhaPlanilha) => (p: Produto) => (nomeCat.get(p.categoria_id ?? '') ?? '') === (l.categoria ?? '').toLowerCase(), (l: LinhaPlanilha) => () => !l.categoria || porNome.get(l.nome.toLowerCase())!.length === 1]) {
    for (const l of porAchar) { if (destino.has(l)) continue; const p = livre(l, serve(l)); if (p) { destino.set(l, p); vistos.add(p.id); } }
  }
  for (const l of porAchar) if (!destino.has(l)) destino.set(l, null);
  // Linha com problema está na planilha: o produto dela não pode sair como se tivesse sido tirado.
  const citados = new Set(ruins.flatMap((x) => [x.codigo && `c${x.codigo}`, x.nome && `n${x.nome.toLowerCase()}`]));
  const saem = atuais.filter((p) => !vistos.has(p.id) && !(p.codigo && citados.has(`c${p.codigo}`)) && !citados.has(`n${p.nome.toLowerCase()}`));
  return { destino, saem, problemas: ruins.sort((a, b) => a.linha - b.linha), novos: [...destino.values()].filter((p) => !p).length, alterados: [...destino.values()].filter(Boolean).length };
}
/** Não toca no que não está na planilha, a não ser que o lojista peça. */
export function importarPlanilha(db: Banco, loja: string, linhas: LinhaPlanilha[], problemas: ProblemaPlanilha[], desativarFora: boolean) {
  return transacao(db, () => {
    const plano = planejar(db, loja, linhas, problemas);
    const cats = new Map(listar(db, loja).categorias.map((c) => [c.nome.toLowerCase(), c.id]));
    let posicao = (db.prepare('SELECT coalesce(max(posicao),0) AS n FROM produtos WHERE loja_id = ?').get(loja) as { n: number }).n;
    const muda = db.prepare('UPDATE produtos SET nome=?, preco=?, categoria_id=?, codigo=?, descricao=? WHERE loja_id=? AND id=?');
    const cria = db.prepare('INSERT INTO produtos (id, loja_id, nome, preco, categoria_id, codigo, descricao, adicionais, disponivel, posicao) VALUES (?,?,?,?,?,?,?,?,1,?)');
    const tira = db.prepare('UPDATE produtos SET ativo = 0 WHERE loja_id = ? AND id = ?');
    for (const [l, p] of plano.destino) {
      let cat = p?.categoria_id ?? null;
      if (l.categoria) { cat = cats.get(l.categoria.toLowerCase()) ?? salvarCategoria(db, loja, null, { nome: l.categoria }); cats.set(l.categoria.toLowerCase(), cat); }
      if (p) muda.run(l.nome, l.preco, cat, l.codigo ?? p.codigo, l.descricao || p.descricao, loja, p.id);
      else cria.run(randomUUID(), loja, l.nome, l.preco, cat, l.codigo, l.descricao, '[]', ++posicao);
    }
    if (desativarFora) for (const p of plano.saem) tira.run(loja, p.id);
    return { novos: plano.novos, alterados: plano.alterados, desativados: desativarFora ? plano.saem.length : 0, quantosProblemas: plano.problemas.length };
  });
}

/** Os cadastrados à mão que deram lugar aos do PDV voltam, menos os que perderam o código para outro. */
const trazerGuardados = (db: Banco, loja: string) => {
  db.prepare('UPDATE produtos SET ativo = 1, guardado = 0 WHERE loja_id = ? AND guardado = 1 AND (codigo IS NULL OR codigo NOT IN (SELECT codigo FROM produtos WHERE loja_id = ? AND ativo = 1 AND codigo IS NOT NULL))').run(loja, loja);
};
/** O PDV manda no catálogo dele: o que sumiu de lá sai do totem. O cadastrado à mão fica, a não ser que tenha o mesmo
 *  código de um do PDV ou que o PDV só aceite os próprios produtos (`soDele`): aí fica guardado até desligar o PDV. */
export function aplicarExterno(db: Banco, loja: string, c: CatalogoExterno, soDele = false): { produtos: number; mudou: boolean } {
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
    trazerGuardados(db, loja);
    const guarda = db.prepare('UPDATE produtos SET ativo = 0, guardado = 1 WHERE loja_id = ? AND ativo = 1 AND externo IS NULL AND (? OR codigo = ?)');
    if (soDele) guarda.run(loja, 1, null); else for (const p of c.produtos) if (p.codigo) guarda.run(loja, 0, p.codigo);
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
/** O endereço mudou, mas o catálogo é o mesmo (IP novo, /v2, uma barra a mais)? A maioria dos ids que os dois têm traz o mesmo nome. */
export function mesmoCatalogo(db: Banco, loja: string, c: CatalogoExterno): boolean {
  const nomes = new Map((db.prepare('SELECT externo, nome FROM produtos WHERE loja_id = ? AND externo IS NOT NULL AND ativo = 1').all(loja) as { externo: string; nome: string }[]).map((x) => [x.externo, x.nome.toLowerCase()]));
  const comuns = c.produtos.filter((p) => nomes.has(p.externo));
  return comuns.length > 0 && comuns.filter((p) => nomes.get(p.externo) === p.nome.toLowerCase()).length * 2 > comuns.length;
}
/** Trocar de PDV: o catálogo que veio do anterior sai. O id curto ("1", "42") também existe no próximo PDV, com outro
 *  produto: solta o vínculo, para ele não herdar foto, estoque e etiqueta. O id longo (UUID) só volta no mesmo PDV. */
export function esquecerExterno(db: Banco, loja: string) {
  transacao(db, () => { for (const t of ['produtos', 'categorias']) db.prepare(`UPDATE ${t} SET ativo = 0, externo = CASE WHEN length(externo) < 32 THEN NULL ELSE externo END WHERE loja_id = ? AND externo IS NOT NULL`).run(loja); trazerGuardados(db, loja); });
}
