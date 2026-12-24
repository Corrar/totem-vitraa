// Modufy: usa o cardápio online publicado da loja e a entrada de pedidos de totem dele
// (/public/food/totem/:loja), com o código que a loja gera lá em Cardápio. Repetir o mesmo pedido devolve o que já existe.
import { Erro } from '../http.ts';
import { FalhaDeSaida, requisitar } from '../saida.ts';
import { type Pedido, senhaDe } from '../tipos.ts';
import type { Cofre } from '../segredos.ts';
import type { Conector, Importacao, SituacaoPix } from './tipos.ts';

export interface ConfigModufy { tipo: 'modufy'; api: string; loja: string; cardapio: string; /** Selado no cofre. */ codigo: string }
interface CardapioModufy {
  menu: { abertoAgora: boolean };
  categorias: { id: string; name: string; itens: { id: string; nome: string; descricao: string | null; preco: string | number; imagem: string | null; adicionais: { id: string; name: string; minSelect: number; maxSelect: number; modifiers: { id: string; name: string; price: string | number }[] }[] }[] }[];
}
interface TotemModufy { pix: boolean; pedeDocumento: boolean }
interface PedidoModufy { numero: number; total: string | number; status: string; pagamento: { status: string; qrCode: string | null } | null }
const centavos = (v: string | number) => Math.round(Number(v) * 100);
class Recusa extends Error { readonly status: number; constructor(status: number, m: string) { super(m); this.status = status; } }

export function modufy(c: ConfigModufy, cofre: Cofre, permitirLocal: boolean): Conector {
  const base = c.api.replace(/\/+$/, '');
  const loja = encodeURIComponent(c.loja);
  async function chamar<T>(metodo: 'GET' | 'POST', caminho: string, corpo?: unknown): Promise<T> {
    const cabecalhos = caminho.startsWith('/totem/') && c.codigo ? { 'x-totem-codigo': cofre.abrir(c.codigo) } : undefined;
    const r = await requisitar(`${base}/public/food${caminho}`, { metodo, cabecalhos, corpo: corpo === undefined ? undefined : JSON.stringify(corpo), permitirLocal, tempoMs: 15_000, maxBytes: 8 * 1024 * 1024 });
    let j: unknown;
    try { j = JSON.parse(r.texto); } catch { throw r.status >= 500 || r.status === 429 ? new FalhaDeSaida('O Modufy está indisponível.', true) : new Recusa(r.status, 'O endereço informado não é o da API do Modufy.'); }
    if (r.status >= 500 || r.status === 429) throw new FalhaDeSaida('O Modufy está indisponível.', true);
    if (r.status >= 400) throw new Recusa(r.status, String((j as { error?: string }).error ?? `O Modufy recusou (${r.status}).`));
    return j as T;
  }
  const corpo = (p: Pedido) => ({
    menuSlug: c.cardapio, pedidoId: p.id, senha: senhaDe(p), consumo: p.consumo, nome: p.nome ?? undefined, documento: p.documento ?? undefined, pagamento: p.pagamento === 'pix' ? 'PIX' : 'CAIXA',
    itens: p.itens.map((i) => ({ menuItemId: i.externo, quantity: i.quantidade, modifierIds: i.opcoes.map((o) => o.id), ...(i.obs ? { obs: i.obs } : {}) })),
  });
  const caminho = (p: Pedido) => `/totem/${loja}/${p.id}`;
  const situacao = (r: PedidoModufy): SituacaoPix => (r.pagamento?.status === 'PAID' ? 'pago' : r.status === 'CANCELLED' || (r.pagamento && r.pagamento.status !== 'PENDING') ? 'cancelado' : 'pendente');

  return {
    idempotente: true,
    async importar(): Promise<Importacao> {
      // Primeiro o cardápio: loja digitada errada também dá 404 no totem, e a mensagem de lá mandaria atualizar o Modufy.
      const d = await chamar<CardapioModufy>('GET', `/cardapio/${loja}/${encodeURIComponent(c.cardapio)}`);
      const t = await chamar<TotemModufy>('GET', `/totem/${loja}`).catch((e) => {
        if (e instanceof Recusa && e.status === 401) throw new Error('O Modufy não aceitou o código do totem. Gere outro lá, em Cardápio, e cole aqui.');
        if (e instanceof Recusa && e.status === 404) throw new Error('Este Modufy ainda não aceita totem. Atualize o Modufy para a versão com pedidos de totem.');
        throw e;
      });
      if (!Array.isArray(d.categorias)) throw new Error('O endereço informado não é o da API do Modufy.');
      return {
        aberto: d.menu.abertoAgora, pix: t.pix === true, pedeDocumento: t.pedeDocumento === true,
        catalogo: {
          categorias: d.categorias.map((x) => ({ externo: x.id, nome: x.name })),
          produtos: d.categorias.flatMap((x) => x.itens.map((i) => ({
            externo: i.id, categoria: x.id, nome: i.nome, descricao: i.descricao ?? '', preco: centavos(i.preco), imagem: i.imagem && /^https?:\/\//.test(i.imagem) ? i.imagem : null, codigo: null, disponivel: true,
            // Grupo sem opção: o Modufy ignora, o totem também.
            adicionais: i.adicionais.filter((g) => g.modifiers.length).map((g) => ({ id: g.id, nome: g.name, min: g.minSelect, max: Math.min(g.maxSelect, g.modifiers.length), opcoes: g.modifiers.map((m) => ({ id: m.id, nome: m.name, preco: centavos(m.price), codigo: null })) })),
          }))),
        },
      };
    },
    async enviar(p) {
      try {
        const r = await chamar<PedidoModufy>('POST', `/totem/${loja}`, corpo(p));
        return { tipo: 'enviado', numero: String(r.numero), ...(centavos(r.total) === p.total ? {} : { aviso: `No Modufy o total ficou ${(centavos(r.total) / 100).toFixed(2).replace('.', ',')}: um preço mudou lá.` }) };
      } catch (e) {
        if (e instanceof Recusa) return { tipo: 'recusado', erro: e.message, culpaDoPedido: e.status === 409 || e.status === 400 };
        if (e instanceof FalhaDeSaida) return e.definitiva ? { tipo: 'recusado', erro: e.message } : { tipo: e.talvezRecebido ? 'incerto' : 'tentar', erro: e.message };
        throw e;
      }
    },
    pix: {
      origem: 'conector',
      async criar(p) {
        let r: PedidoModufy;
        try { r = await chamar<PedidoModufy>('POST', `/totem/${loja}`, corpo(p)); } catch (e) { if (e instanceof Recusa) throw new Erro(409, 'PEDIDO_RECUSADO', e.message); throw e; }
        // O Modufy cobra pelo preço dele: se mudou, o cliente não paga um valor que não viu.
        if (centavos(r.total) !== p.total) throw new Erro(409, 'PRECO_MUDOU', 'Um preço mudou agora há pouco. Confira a sacola de novo.');
        if (!r.pagamento?.qrCode) throw new Error('O Modufy não devolveu o Pix.');
        return { copiaECola: r.pagamento.qrCode, numeroExterno: String(r.numero) };
      },
      consultar: async (p) => situacao(await chamar<PedidoModufy>('GET', caminho(p))),
      async cancelar(p) {
        // Pedido que nem chegou a nascer lá (404) não tem o que cancelar.
        try { return situacao(await chamar<PedidoModufy>('POST', `${caminho(p)}/cancelar`, {})); } catch (e) { if (e instanceof Recusa && e.status === 404) return 'cancelado'; throw e; }
      },
    },
  };
}
