import type { Janela } from './horario.ts';

export interface Opcao { id: string; nome: string; preco: number; codigo: string | null }
export interface Grupo { id: string; nome: string; min: number; max: number; opcoes: Opcao[] }
export interface ItemPedido {
  produtoId: string; externo: string | null; codigo: string | null; nome: string; quantidade: number; precoUnitario: number; total: number; obs?: string; promocao?: string; precoCheio?: number;
  /** Quanto saiu mesmo do estoque: é o que volta se o pedido for cancelado. */ baixado?: number;
  opcoes: { id: string; nome: string; preco: number; codigo: string | null }[];
}
export interface ConfigLoja {
  modo: 'comida' | 'varejo'; cor: string; logo: string | null; chamada: string; perguntarConsumo: boolean;
  /** Da tela inicial, do topo e da senha: preto, a cor da loja ou branco. */ fundo: 'escuro' | 'cor' | 'claro'; cantos: 'retos' | 'suaves' | 'redondos'; /** A dos títulos: gorda, de lanchonete, ou a moderna. */ letra: 'cheia' | 'moderna';
  /** Foto da tela inicial. Sem ela, giram as fotos dos produtos. */ capa: string | null; /** O que vai no topo, quando o nome inteiro não cabe. */ nomeCurto: string;
  nomeCliente: 'nao' | 'opcional' | 'obrigatorio'; ociosidadeS: number; caixa: boolean; rodape: string; repetirCodigo: boolean;
  /** Oferecer o que combina antes de pagar. */ sugerir: boolean; observacoes: boolean; mostrarEspera: boolean; horarios: Janela[];
}
export const CONFIG_PADRAO: ConfigLoja = {
  modo: 'comida', cor: '#ff6a00', logo: null, chamada: 'Peça aqui, sem fila', fundo: 'cor', cantos: 'suaves', letra: 'cheia', capa: null, nomeCurto: '', perguntarConsumo: true, nomeCliente: 'opcional',
  ociosidadeS: 60, caixa: true, rodape: 'Obrigado pela preferência!', repetirCodigo: false,
  sugerir: true, observacoes: true, mostrarEspera: true, horarios: [],
};
export type Pagamento = 'pix' | 'caixa';
export type EstadoPedido = 'aguardando_pagamento' | 'cancelando' | 'confirmado' | 'concluido' | 'cancelado';
/** `dispensado`: a loja não tem PDV ligado (o caixa lê o cupom). */
export type Envio = 'aguardando' | 'pendente' | 'enviando' | 'enviado' | 'falhou' | 'incerto' | 'dispensado';
export interface PixGuardado { origem: 'mercadopago' | 'conector'; /** De quem é a cobrança: trocou a conta, não dá mais para conferir. */ conta?: string; idExterno?: string; copiaECola?: string }
export interface Pedido {
  id: string; loja_id: string; aparelho_id: string; letra: string; numero: number; dia: string; consumo: 'aqui' | 'levar' | null;
  nome: string | null; documento: string | null; itens: ItemPedido[]; total: number; pagamento: Pagamento; estado: EstadoPedido; pago_em: number | null;
  pix: PixGuardado | null; pix_expira: number | null; sem_internet: number; avisos: string[]; criado_em: number;
  envio: Envio; tentativas: number; proxima: number; erro: string | null; numero_externo: string | null;
  devolvido: number; desconto: number; cupom_id: string | null; cupom: string | null; pronto_em: number | null; chamado_em: number | null;
}
export const senhaDe = (p: { letra: string; numero: number }) => p.letra + String(p.numero).padStart(3, '0');
export const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
