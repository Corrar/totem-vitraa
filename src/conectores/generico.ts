// Qualquer PDV com API ou webhook: o lojista informa o endereço, a chave e, se o formato for outro, a
// correspondência dos campos. Sem modelo, vai o nosso JSON documentado (README).
import { createHmac } from 'node:crypto';
import { lerPreco } from '../csv.ts';
import type { Cofre } from '../segredos.ts';
import { FalhaDeSaida, requisitar } from '../saida.ts';
import { type ItemPedido, type Pedido, senhaDe } from '../tipos.ts';
import type { Conector, ResultadoEnvio } from './tipos.ts';

export const CAMPOS = ['id', 'nome', 'preco', 'categoria', 'descricao', 'imagem', 'codigo', 'disponivel'] as const;
export interface ConfigGenerico {
  tipo: 'generico';
  autenticacao: { cabecalho: string; valor: string /* selado */ } | null;
  assinatura: string | null; /* selado */
  precoEm: 'reais' | 'centavos';
  catalogo: { url: string; lista: string; campos: Partial<Record<(typeof CAMPOS)[number], string>> } | null;
  pedido: { url: string; modelo: unknown; numero: string; reconheceRepetido: boolean } | null;
}

/** Lê "dados.itens.0.nome" só em propriedades próprias (nada de `constructor` e afins). */
export function campo(v: unknown, caminho: string): unknown {
  if (!caminho) return v;
  for (const p of caminho.split('.')) {
    if (typeof v !== 'object' || v === null || !Object.hasOwn(v, p)) return undefined;
    v = (v as Record<string, unknown>)[p];
  }
  return v;
}

/** Quanto um modelo já produziu. Lista dentro de lista multiplica: sem teto, um modelo pequeno esgota a memória do servidor. */
interface Gasto { nos: number; letras: number; exato: boolean }
const gastar = (g: Gasto, letras: number) => { g.letras += letras; if (++g.nos > 50_000 || g.letras > 1_000_000) throw new Error('O modelo do pedido gera um pedido grande demais.'); };

/** Troca "{{pedido.senha}}" pelo valor. Texto que é só o marcador mantém o tipo (número continua número).
 *  Lista: { "$cada": "pedido.itens", "$como": "item", "$modelo": { … } } */
export function preencher(modelo: unknown, dados: Record<string, unknown>, g: Gasto = { nos: 0, letras: 0, exato: false }, nivel = 0): unknown {
  if (nivel > 20) throw new Error('O modelo do pedido tem níveis demais.');
  const valor = (c: string) => { const v = campo(dados, c); if (v === undefined && g.exato) throw new Error(`o campo “${c}” não existe.`); gastar(g, typeof v === 'object' && v !== null ? JSON.stringify(v).length : String(v ?? '').length); return v; };
  if (typeof modelo === 'string') {
    const so = /^\{\{\s*([\w.]+)\s*\}\}$/.exec(modelo);
    if (so) return valor(so[1]) ?? null;
    gastar(g, modelo.length);
    return modelo.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, c: string) => { const v = valor(c); return v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); });
  }
  gastar(g, 1);
  if (Array.isArray(modelo)) return modelo.map((m) => preencher(m, dados, g, nivel + 1));
  if (typeof modelo === 'object' && modelo !== null) {
    const m = modelo as Record<string, unknown>;
    if (typeof m.$cada === 'string') {
      const lista = campo(dados, m.$cada);
      if (!Array.isArray(lista)) throw new Error(`O modelo do pedido pede a lista “${m.$cada}”, que não existe.`);
      return lista.map((x) => preencher(m.$modelo, { ...dados, [typeof m.$como === 'string' ? m.$como : 'item']: x }, g, nivel + 1));
    }
    return Object.fromEntries(Object.entries(m).map(([k, v]) => { gastar(g, k.length); return [k, preencher(v, dados, g, nivel + 1)]; }));
  }
  return modelo;
}
/** Preenche com um pedido de mentira que tem tudo: campo escrito errado aparece ao salvar, e não na primeira venda. */
export function conferirModelo(modelo: unknown) {
  const item: ItemPedido = { produtoId: 'p', externo: 'p', codigo: '789', nome: 'Produto', quantidade: 1, precoUnitario: 100, total: 100, obs: 'sem gelo', opcoes: [{ id: 'o', nome: 'Opção', preco: 0, codigo: null }] };
  const p = { id: 'x', letra: 'A', numero: 1, criado_em: 0, consumo: 'aqui', nome: 'Ana', documento: null, pagamento: 'caixa', pago_em: null, total: 100, desconto: 0, cupom: null, itens: [item] } as unknown as Pedido;
  preencher(modelo, { pedido: pedidoAberto(p, 'Loja', 'reais') }, { nos: 0, letras: 0, exato: true });
}

export function pedidoAberto(p: Pedido, nomeLoja: string, precoEm: 'reais' | 'centavos') {
  const din = (c: number) => (precoEm === 'centavos' ? c : c / 100);
  return {
    id: p.id, senha: senhaDe(p), loja: nomeLoja, criadoEm: new Date(p.criado_em).toISOString(), consumo: p.consumo, cliente: { nome: p.nome, documento: p.documento },
    pagamento: { meio: p.pagamento, pago: p.pago_em !== null, pagoEm: p.pago_em === null ? null : new Date(p.pago_em).toISOString() }, subtotal: din(p.total + p.desconto), desconto: din(p.desconto), cupom: p.cupom, total: din(p.total),
    itens: p.itens.map((i) => ({ id: i.externo ?? i.produtoId, codigo: i.codigo, nome: i.nome, quantidade: i.quantidade, precoUnitario: din(i.precoUnitario), total: din(i.total), ...(i.obs ? { observacao: i.obs } : {}), opcoes: i.opcoes.map((o) => ({ id: o.id, codigo: o.codigo, nome: o.nome, preco: din(o.preco) })) })),
  };
}

/** Em API, "12.500" é doze e cinquenta com três casas, e não doze mil e quinhentos como numa planilha. */
const emTexto = (t: string) => (/^\d+\.\d+$/.test(t) ? Math.round(Number(t) * 100) : lerPreco(t));
const falso = (v: unknown) => v === false || v === 0 || (typeof v === 'string' && /^(0|n|nao|não|false|inativo)$/i.test(v.trim()));

export function generico(c: ConfigGenerico, cofre: Cofre, permitirLocal: boolean): Conector {
  const auth = (): Record<string, string> => (c.autenticacao ? { [c.autenticacao.cabecalho]: cofre.abrir(c.autenticacao.valor) } : {});
  const cat = c.catalogo; const ped = c.pedido;
  return {
    idempotente: ped?.reconheceRepetido ?? false,
    ...(cat ? {
      async importar() {
        const r = await requisitar(cat.url, { metodo: 'GET', cabecalhos: auth(), permitirLocal, tempoMs: 20_000, maxBytes: 20 * 1024 * 1024 });
        if (r.status !== 200) throw new Error(r.status === 401 || r.status === 403 ? 'O PDV recusou a chave de acesso.' : `O PDV respondeu com erro ${r.status} no endereço dos produtos.`);
        let j: unknown;
        try { j = JSON.parse(r.texto); } catch { throw new Error('O endereço dos produtos não devolveu JSON.'); }
        const lista = campo(j, cat.lista);
        if (!Array.isArray(lista)) throw new Error(cat.lista ? `Não achei uma lista de produtos em “${cat.lista}”.` : 'A resposta não é uma lista. Informe em que campo ela está.');
        const de = (x: unknown, k: (typeof CAMPOS)[number]) => campo(x, cat.campos[k] || k);
        const txt = (v: unknown, n: number) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, n) : '');
        const cats = new Map<string, string>(); const vistos = new Set<string>();
        const produtos = lista.map((x, i) => {
          const externo = txt(de(x, 'id'), 120), nome = txt(de(x, 'nome'), 120), bruto = de(x, 'preco'), categoria = txt(de(x, 'categoria'), 60) || null, imagem = txt(de(x, 'imagem'), 1000);
          const num = typeof bruto === 'number' ? bruto : null;
          const preco = c.precoEm === 'centavos' ? (num ?? (/^\d+$/.test(txt(bruto, 20)) ? Number(bruto) : null)) : num !== null ? Math.round(num * 100) : emTexto(txt(bruto, 30));
          if (!externo || !nome || preco === null || !Number.isInteger(preco) || preco < 0 || preco > 99_999_999) throw new Error(`O produto ${i + 1} da lista veio sem ${!externo ? 'identificador' : !nome ? 'nome' : 'preço válido'}. Confira a correspondência dos campos.`);
          if (vistos.has(externo)) throw new Error(`O identificador ${externo} aparece em dois produtos.`);
          vistos.add(externo);
          if (categoria) cats.set(categoria, categoria);
          return { externo, categoria, nome, preco, descricao: txt(de(x, 'descricao'), 300), imagem: /^https?:\/\//.test(imagem) ? imagem : null, codigo: txt(de(x, 'codigo'), 40) || null, disponivel: !falso(de(x, 'disponivel')), adicionais: [] };
        });
        return { catalogo: { categorias: [...cats].map(([externo, nome]) => ({ externo, nome })), produtos }, aberto: true, pix: false, pedeDocumento: false };
      },
    } : {}),
    ...(ped ? {
      async enviar(p: Pedido, nomeLoja: string): Promise<ResultadoEnvio> {
        const dados = pedidoAberto(p, nomeLoja, c.precoEm);
        const corpo = JSON.stringify(ped.modelo ? preencher(ped.modelo, { pedido: dados }) : dados);
        const t = Math.floor(Date.now() / 1000);
        try {
          const r = await requisitar(ped.url, { metodo: 'POST', corpo, permitirLocal, tempoMs: 15_000, cabecalhos: { ...auth(), 'idempotency-key': p.id, ...(c.assinatura ? { 'x-totem-assinatura': `t=${t},v1=${createHmac('sha256', cofre.abrir(c.assinatura)).update(`${t}.${corpo}`).digest('hex')}` } : {}) } });
          if (r.status >= 200 && r.status < 300) {
            let numero: unknown;
            try { numero = ped.numero ? campo(JSON.parse(r.texto), ped.numero) : undefined; } catch { /* resposta sem JSON também vale */ }
            return { tipo: 'enviado', numero: typeof numero === 'string' || typeof numero === 'number' ? String(numero).slice(0, 60) : null };
          }
          if (r.status === 429 || r.status === 503) return { tipo: 'tentar', erro: `O PDV está ocupado (${r.status}).` };
          // Redirecionou ou demorou: o pedido pode ter entrado antes disso.
          if (r.status < 400 || r.status === 408) return { tipo: 'incerto', erro: r.status === 408 ? 'O PDV demorou demais (408). Confira se o pedido entrou.' : `O PDV respondeu com um redirecionamento (${r.status}). Confira se o pedido entrou e use o endereço final.` };
          if (r.status >= 500) return { tipo: 'incerto', erro: `O PDV respondeu com erro ${r.status}.` };
          return { tipo: 'recusado', erro: r.status === 401 || r.status === 403 ? 'O PDV recusou a chave de acesso.' : `O PDV recusou o pedido (${r.status}): ${r.texto.replace(/\s+/g, ' ').slice(0, 200)}` };
        } catch (e) {
          if (!(e instanceof FalhaDeSaida)) throw e;
          return e.definitiva ? { tipo: 'recusado', erro: e.message } : { tipo: e.talvezRecebido ? 'incerto' : 'tentar', erro: e.message };
        }
      },
    } : {}),
  };
}
