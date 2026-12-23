import type { CatalogoExterno } from '../catalogo.ts';
import type { Pedido } from '../tipos.ts';

export type ResultadoEnvio =
  | { tipo: 'enviado'; numero: string | null; aviso?: string }
  /** Não chegou ao PDV: pode repetir sem risco. */
  | { tipo: 'tentar'; erro: string }
  /** Pode ter chegado: só repete se o PDV reconhece o pedido repetido. */
  | { tipo: 'incerto'; erro: string }
  /** O PDV recusou. `culpaDoPedido`: loja fechada, item esgotado (o cliente precisa saber). */
  | { tipo: 'recusado'; erro: string; culpaDoPedido?: boolean };

export interface PixCriado { copiaECola: string; idExterno?: string; numeroExterno?: string }
export type SituacaoPix = 'pendente' | 'pago' | 'cancelado';
export interface MeioPix {
  origem: 'mercadopago' | 'conector'; /** De quem é a cobrança. */ conta?: string; pedeDocumento: boolean;
  criar(p: Pedido): Promise<PixCriado>;
  consultar(p: Pedido): Promise<SituacaoPix>;
  /** Devolve como ficou de verdade: pode ter sido pago um instante antes. */
  cancelar(p: Pedido): Promise<SituacaoPix>;
}
export interface Importacao { catalogo: CatalogoExterno; aberto: boolean; pix: boolean; pedeDocumento: boolean }
export interface Conector {
  /** O PDV reconhece o mesmo pedido enviado de novo? */
  idempotente: boolean;
  importar?(): Promise<Importacao>;
  enviar?(p: Pedido, nomeLoja: string): Promise<ResultadoEnvio>;
  pix?: Omit<MeioPix, 'pedeDocumento' | 'conta'>;
}
