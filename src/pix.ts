// Pix pela conta Mercado Pago do lojista. Sem webhook: o totem consulta a cobrança, então funciona
// atrás do roteador da loja, sem endereço público.
import type { PixCriado, SituacaoPix } from './conectores/tipos.ts';
import type { Pedido } from './tipos.ts';
import { senhaDe } from './tipos.ts';

interface Pagamento { id: number | string; status: string; transaction_amount?: number; point_of_interaction?: { transaction_data?: { qr_code?: string } } }

/** O Mercado Pago respondeu que não: nada foi criado e tentar de novo não muda. */
export class RecusaPix extends Error { readonly semAcesso: boolean; constructor(m: string, semAcesso = false) { super(m); this.semAcesso = semAcesso; } }

export class MercadoPago {
  private readonly url: string; private readonly token: string;
  constructor(url: string, token: string) { this.url = url; this.token = token; }

  private async chamar<T>(metodo: string, caminho: string, corpo?: unknown, chave?: string): Promise<{ status: number; json: T & { message?: string } }> {
    let r: Response;
    try {
      r = await fetch(this.url + caminho, { method: metodo, redirect: 'error', signal: AbortSignal.timeout(12_000), body: corpo === undefined ? undefined : JSON.stringify(corpo), headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json', ...(chave ? { 'x-idempotency-key': chave } : {}) } });
    } catch { throw new Error('O Mercado Pago não respondeu.'); }
    const json = (await r.json().catch(() => ({}))) as T & { message?: string };
    if (r.status === 401 || r.status === 403) throw new RecusaPix('O Mercado Pago recusou a chave de recebimento.', true);
    if (r.status >= 500 || r.status === 429) throw new Error('O Mercado Pago está indisponível.');
    return { status: r.status, json };
  }
  async conta(): Promise<{ id: string; apelido: string | null; teste: boolean }> {
    const { status, json } = await this.chamar<{ id?: number; nickname?: string }>('GET', '/users/me');
    if (status !== 200 || !json.id) throw new Error('O Mercado Pago não reconheceu esta chave.');
    return { id: String(json.id), apelido: json.nickname ?? null, teste: this.token.startsWith('TEST-') };
  }
  async criar(p: Pedido, loja: string): Promise<PixCriado> {
    // O mínimo do Mercado Pago é 30 minutos; o totem desiste bem antes e cancela a cobrança.
    const expira = new Date(Date.now() + 31 * 60_000 - 3 * 3_600_000).toISOString().replace('Z', '-03:00');
    const { status, json } = await this.chamar<Pagamento>('POST', '/v1/payments', {
      transaction_amount: p.total / 100, description: `${loja} · senha ${senhaDe(p)}`.slice(0, 120), payment_method_id: 'pix', external_reference: p.id, date_of_expiration: expira,
      payer: { email: `totem-${p.id.slice(0, 8)}@example.com`, ...(p.nome ? { first_name: p.nome.slice(0, 60) } : {}), ...(p.documento ? { identification: { type: p.documento.length === 11 ? 'CPF' : 'CNPJ', number: p.documento } } : {}) },
    }, p.id);
    const qr = json.point_of_interaction?.transaction_data?.qr_code;
    if (status >= 400 || !qr) throw new (status >= 400 && status !== 408 && status !== 409 ? RecusaPix : Error)(`O Mercado Pago não gerou o Pix${json.message ? `: ${json.message}` : ''}. Confira se a conta tem chave Pix.`);
    return { copiaECola: qr, idExterno: String(json.id) };
  }
  private situacao(p: Pedido, j: Pagamento): SituacaoPix {
    if (j.status === 'approved') {
      if (Math.round((j.transaction_amount ?? 0) * 100) < p.total) throw new Error('O valor pago no Mercado Pago é menor que o do pedido.');
      return 'pago';
    }
    return j.status === 'cancelled' || j.status === 'rejected' || j.status === 'refunded' || j.status === 'charged_back' ? 'cancelado' : 'pendente';
  }
  async consultar(p: Pedido): Promise<SituacaoPix> {
    if (!p.pix?.idExterno) {
      // A criação ficou sem resposta: procura pela referência antes de dizer que não existe.
      const { json } = await this.chamar<{ results?: Pagamento[] }>('GET', `/v1/payments/search?external_reference=${encodeURIComponent(p.id)}`);
      const achados = json.results ?? [];
      const pago = achados.find((x) => x.status === 'approved') ?? achados[0];
      if (!pago) return 'cancelado';
      p.pix = { origem: 'mercadopago', ...p.pix, idExterno: String(pago.id) };
      return this.situacao(p, pago);
    }
    const { status, json } = await this.chamar<Pagamento>('GET', `/v1/payments/${encodeURIComponent(p.pix.idExterno)}`);
    if (status !== 200) throw new Error('O Mercado Pago não achou a cobrança.');
    return this.situacao(p, json);
  }
  async cancelar(p: Pedido): Promise<SituacaoPix> {
    const antes = await this.consultar(p);
    if (antes !== 'pendente') return antes;
    const { status, json } = await this.chamar<Pagamento>('PUT', `/v1/payments/${encodeURIComponent(p.pix!.idExterno!)}`, { status: 'cancelled' });
    // Recusou o cancelamento: foi pago nesse meio-tempo, ou já caiu. Quem diz é a releitura.
    return status === 200 ? this.situacao(p, json) : this.consultar(p);
  }
}
