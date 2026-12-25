import type { Banco } from './banco.ts';
import * as catalogo from './catalogo.ts';
import type { Config } from './config.ts';
import { CAMPOS, conferirModelo, type ConfigGenerico, generico } from './conectores/generico.ts';
import { type ConfigModufy, modufy } from './conectores/modufy.ts';
import type { Conector, MeioPix } from './conectores/tipos.ts';
import type { Eventos } from './eventos.ts';
import { Erro, inteiro, invalido, logico, naoAchei, objeto, opcional, texto, umDe } from './http.ts';
import { dentro, lerJanelas } from './horario.ts';
import { MercadoPago, RecusaPix } from './pix.ts';
import { conferirUrl, FalhaDeSaida } from './saida.ts';
import { Cofre } from './segredos.ts';
import { CONFIG_PADRAO, type ConfigLoja } from './tipos.ts';

export type ConfigConector = { tipo: 'cupom' } | ConfigModufy | ConfigGenerico;
export interface Sincronia { em?: number; erro?: string | null; aberto?: boolean; pix?: boolean; pedeDocumento?: boolean; produtos?: number }
interface PixLoja { token: string; conta: string; teste: boolean }
export interface Loja { id: string; nome: string; email: string; config: ConfigLoja; conector: ConfigConector; pix: PixLoja | null; sincronia: Sincronia }

const url = (v: unknown, campo: string): string => {
  const t = texto(v, campo, 500);
  try { conferirUrl(t); } catch (e) { throw invalido(`${campo}: ${(e as FalhaDeSaida).message}`); }
  return t;
};

/** Onde fica o catálogo, sem o que vem depois do `?`: trocar só a chave no endereço não é trocar de PDV. */
const lugar = (u: string) => { const x = new URL(u); return x.host + x.pathname; };

/** Só endereço de imagem que o próprio servidor deu. */
const endereco = (x: unknown): string | null => { if (x === null) return null; if (typeof x === 'string' && /^\/imagens\/[0-9a-f]{32}(-r)?\.(png|jpg|webp)$/.test(x)) return x; throw invalido('Imagem: envie de novo.'); };
export class Lojas {
  private readonly sincronizando = new Map<string, Promise<Sincronia>>();
  readonly db: Banco; readonly cfg: Config; readonly cofre: Cofre; private readonly eventos: Eventos;
  constructor(db: Banco, cfg: Config, cofre: Cofre, eventos: Eventos) { this.db = db; this.cfg = cfg; this.cofre = cofre; this.eventos = eventos; }

  obter(id: string): Loja {
    const l = this.db.prepare('SELECT id, nome, email, config, conector, pix, sincronia FROM lojas WHERE id = ?').get(id) as Record<string, string | null> | undefined;
    if (!l) throw naoAchei('Loja');
    // Loja de antes da escolha de fundo sempre foi preta: não muda de cor sozinha numa atualização.
    return { id: l.id!, nome: l.nome!, email: l.email!, config: { ...CONFIG_PADRAO, fundo: 'escuro', ...JSON.parse(l.config!) }, conector: JSON.parse(l.conector!), pix: l.pix ? JSON.parse(l.pix) : null, sincronia: JSON.parse(l.sincronia!) };
  }
  /** No Modufy, quem calcula o preço é ele: promoção daqui daria um total diferente do de lá. */
  aceitaPromocao(l: Loja): boolean { return l.conector.tipo !== 'modufy'; }
  aberta(l: Loja, ms = Date.now()): boolean { return l.sincronia.aberto !== false && dentro(l.config.horarios, this.cfg.fuso, ms); }
  conector(l: Loja): Conector {
    if (l.conector.tipo === 'modufy') return modufy(l.conector, this.cofre, this.cfg.permitirRedeLocal);
    if (l.conector.tipo === 'generico') return generico(l.conector, this.cofre, this.cfg.permitirRedeLocal);
    return { idempotente: false };
  }
  /** O meio de Pix de uma ORIGEM (o do pedido já criado) ou o que a loja usa agora. */
  meioPix(l: Loja, origem?: MeioPix['origem']): MeioPix | null {
    const c = this.conector(l);
    if (c.pix && origem !== 'mercadopago') return l.sincronia.pix || origem ? { ...c.pix, conta: l.conector.tipo === 'modufy' ? `${l.conector.api} ${l.conector.loja}` : undefined, pedeDocumento: l.sincronia.pedeDocumento === true } : null;
    if (origem === 'conector' || !l.pix) return null;
    // O segredo só se abre na hora de usar: com a chave trocada, a tela de Pix precisa abrir para o lojista digitá-lo de novo.
    const token = l.pix.token; const mp = () => new MercadoPago(this.cfg.mercadoPagoUrl, this.cofre.abrir(token));
    return { origem: 'mercadopago', conta: l.pix.conta, pedeDocumento: false, criar: async (p) => mp().criar(p, l.nome), consultar: async (p) => mp().consultar(p), cancelar: async (p) => mp().cancelar(p) };
  }

  /** Sem Pix, o caixa vale mesmo desligado: senão o totem ficaria aberto sem nenhuma forma de pagar. */
  temCaixa(l: Loja): boolean { return l.config.caixa || !this.meioPix(l); }

  salvarConfig(l: Loja, b: Record<string, unknown>) {
    const c = l.config;
    const nova: ConfigLoja = {
      ...c,
      modo: 'modo' in b ? umDe(b.modo, 'Tipo de loja', ['comida', 'varejo'] as const) : c.modo,
      cor: 'cor' in b ? texto(b.cor, 'Cor', 7).toLowerCase() : c.cor,
      fundo: 'fundo' in b ? umDe(b.fundo, 'Fundo', ['escuro', 'cor', 'claro'] as const) : c.fundo,
      logo: 'logo' in b ? endereco(b.logo) : c.logo, capa: 'capa' in b ? endereco(b.capa) : c.capa,
      cantos: 'cantos' in b ? umDe(b.cantos, 'Cantos', ['retos', 'suaves', 'redondos'] as const) : c.cantos,
      letra: 'letra' in b ? umDe(b.letra, 'Letra', ['cheia', 'moderna'] as const) : c.letra,
      nomeCurto: 'nomeCurto' in b ? opcional(b.nomeCurto, 'Nome curto', 22) ?? '' : c.nomeCurto,
      chamada: 'chamada' in b ? texto(b.chamada, 'Frase da tela inicial', 60) : c.chamada,
      rodape: 'rodape' in b ? opcional(b.rodape, 'Rodapé do cupom', 120) ?? '' : c.rodape,
      perguntarConsumo: 'perguntarConsumo' in b ? logico(b.perguntarConsumo, 'Comer aqui ou levar') : c.perguntarConsumo,
      nomeCliente: 'nomeCliente' in b ? umDe(b.nomeCliente, 'Nome do cliente', ['nao', 'opcional', 'obrigatorio'] as const) : c.nomeCliente,
      ociosidadeS: 'ociosidadeS' in b ? inteiro(b.ociosidadeS, 'Tempo parado', 20, 600) : c.ociosidadeS,
      caixa: 'caixa' in b ? logico(b.caixa, 'Pagar no caixa') : c.caixa,
      repetirCodigo: 'repetirCodigo' in b ? logico(b.repetirCodigo, 'Repetir código') : c.repetirCodigo,
      sugerir: 'sugerir' in b ? logico(b.sugerir, 'Sugestões') : c.sugerir,
      observacoes: 'observacoes' in b ? logico(b.observacoes, 'Observações') : c.observacoes,
      mostrarEspera: 'mostrarEspera' in b ? logico(b.mostrarEspera, 'Tempo de espera') : c.mostrarEspera,
      horarios: 'horarios' in b ? lerJanelas(b.horarios, 'Funcionamento') : c.horarios,
    };
    if (!/^#[0-9a-f]{6}$/.test(nova.cor)) throw invalido('Cor: use o formato #rrggbb.');
    if (!nova.caixa && !this.meioPix(l)) throw invalido('Sem Pix configurado, o totem precisa aceitar o pagamento no caixa.');
    const nome = 'nome' in b ? texto(b.nome, 'Nome da loja', 60) : l.nome;
    this.db.prepare('UPDATE lojas SET nome = ?, config = ? WHERE id = ?').run(nome, JSON.stringify(nova), l.id);
    this.avisarTotens(l.id);
  }

  /** Segredo em branco mantém o que já está guardado. */
  lerConector(l: Loja, b: Record<string, unknown>): ConfigConector {
    const tipo = umDe(b.tipo, 'PDV', ['cupom', 'modufy', 'generico'] as const);
    if (tipo === 'cupom') return { tipo };
    if (tipo === 'modufy') {
      const api = url(b.api, 'Endereço da API do Modufy').replace(/\/+$/, ''); const codigo = opcional(b.codigo, 'Código do totem', 200); const antes = l.conector.tipo === 'modufy' ? l.conector : null;
      if (codigo && /[^\x21-\x7e]/.test(codigo)) throw invalido('Código do totem: tem um caractere inválido. Copie de novo no Modufy.');
      if (!codigo && !antes?.codigo) throw invalido('Código do totem: gere no Modufy, em Cardápio, e cole aqui.');
      // O código guardado só segue para onde já ia.
      if (!codigo && new URL(antes!.api).origin !== new URL(api).origin) throw invalido('Código do totem: o endereço mudou, informe o código de novo.');
      return { tipo, api, loja: texto(b.loja, 'Identificador da loja', 80), cardapio: texto(b.cardapio, 'Cardápio', 80), codigo: codigo ? this.cofre.selar(codigo) : antes!.codigo };
    }
    const antigo = l.conector.tipo === 'generico' ? l.conector : null;
    const precoEm = umDe(b.precoEm, 'Formato do preço', ['reais', 'centavos'] as const);
    let autenticacao: ConfigGenerico['autenticacao'] = null;
    if (b.autenticacao) {
      const a = objeto(b.autenticacao, 'Autenticação'); const cabecalho = texto(a.cabecalho, 'Cabeçalho da chave', 60); const valor = opcional(a.valor, 'Chave', 4000);
      if (!/^[A-Za-z0-9-]+$/.test(cabecalho) || /^(host|content-length|content-type|transfer-encoding|connection|idempotency-key)$/i.test(cabecalho)) throw invalido('Cabeçalho da chave: use um nome como Authorization ou X-Api-Key.');
      if (valor && /[^\x20-\x7e]/.test(valor)) throw invalido('Chave: tem um caractere que não pode ir no cabeçalho.');
      if (!valor && !antigo?.autenticacao) throw invalido('Chave: informe o valor.');
      // A chave guardada só segue para os endereços a que ela já ia: trocar o endereço pede a chave de novo.
      autenticacao = { cabecalho, valor: valor ? this.cofre.selar(valor) : antigo!.autenticacao!.valor };
      if (!valor) this.mesmoDestino(antigo!, b);
    }
    const seg = opcional(b.assinatura, 'Segredo da assinatura', 200);
    const assinatura = b.assinatura === null ? null : seg ? this.cofre.selar(seg) : antigo?.assinatura ?? null;
    let cat: ConfigGenerico['catalogo'] = null; let ped: ConfigGenerico['pedido'] = null;
    if (b.catalogo) {
      const x = objeto(b.catalogo, 'Produtos'); const campos = objeto(x.campos ?? {}, 'Campos');
      cat = { url: url(x.url, 'Endereço dos produtos'), lista: opcional(x.lista, 'Campo da lista', 120) ?? '', campos: Object.fromEntries(CAMPOS.map((k) => [k, opcional(campos[k], `Campo ${k}`, 120)]).filter(([, v]) => v)) };
    }
    if (b.pedido) {
      const x = objeto(b.pedido, 'Pedidos');
      if (x.modelo !== null && x.modelo !== undefined && typeof x.modelo !== 'object') throw invalido('Modelo do pedido: precisa ser um objeto ou uma lista em JSON.');
      if (JSON.stringify(x.modelo ?? null).length > 20_000) throw invalido('Modelo do pedido: grande demais.');
      if (x.modelo) try { conferirModelo(x.modelo); } catch (e) { throw invalido(`Modelo do pedido: ${(e as Error).message}`); }
      ped = { url: url(x.url, 'Endereço dos pedidos'), modelo: x.modelo ?? null, numero: opcional(x.numero, 'Campo do número', 120) ?? '', reconheceRepetido: x.reconheceRepetido === true };
    }
    if (!cat && !ped) throw invalido('Informe o endereço dos produtos, o dos pedidos ou os dois.');
    return { tipo, autenticacao, assinatura, precoEm, catalogo: cat, pedido: ped };
  }
  private mesmoDestino(antigo: ConfigGenerico, b: Record<string, unknown>) {
    const antes = new Set([antigo.catalogo?.url, antigo.pedido?.url].filter(Boolean).map((u) => new URL(u!).origin));
    for (const k of ['catalogo', 'pedido'] as const) {
      const u = (b[k] as { url?: unknown } | null | undefined)?.url;
      if (typeof u === 'string' && URL.canParse(u) && !antes.has(new URL(u).origin)) throw invalido('Chave: o endereço do PDV mudou, informe a chave de novo.');
    }
  }
  verConector(l: Loja) {
    const c = l.conector;
    if (c.tipo === 'modufy') return { ...c, codigo: Boolean(c.codigo) };
    if (c.tipo !== 'generico') return c;
    return { ...c, autenticacao: c.autenticacao && { cabecalho: c.autenticacao.cabecalho, guardada: true }, assinatura: c.assinatura !== null };
  }
  private pixAberto(loja: string, origem: MeioPix['origem']): boolean {
    // Quem já saiu da tela há mais de dez minutos não segura mais a troca: fica o aviso no pedido.
    return Boolean(this.db.prepare(`SELECT 1 FROM pedidos WHERE loja_id = ? AND estado IN ('aguardando_pagamento','cancelando') AND json_extract(pix, '$.origem') = ? AND (estado = 'aguardando_pagamento' OR (json_extract(pix, '$.copiaECola') IS NOT NULL AND pix_expira > ?)) LIMIT 1`).get(loja, origem, Date.now() - 600_000));
  }
  private readonly emAndamento = () => new Erro(409, 'PIX_EM_ANDAMENTO', 'Há um Pix em andamento no totem. Espere terminar e tente de novo.');
  /** Trocar de conta no meio de um pagamento perderia a confirmação. Se a conta atual já não responde, não há o que esperar. */
  private async esperarPix(l: Loja) {
    if (!l.pix || !this.pixAberto(l.id, 'mercadopago')) return;
    let token: string; try { token = this.cofre.abrir(l.pix.token); } catch { return; }
    const recusado = await new MercadoPago(this.cfg.mercadoPagoUrl, token).conta().then(() => false, (e) => e instanceof RecusaPix && e.semAcesso);
    if (!recusado) throw this.emAndamento();
  }
  /** Só grava o que respondeu: um PDV mal configurado não derruba o totem que está vendendo. */
  async trocarConector(l: Loja, novo: ConfigConector): Promise<Sincronia> {
    const c = this.conector({ ...l, conector: novo });
    const imp = c.importar ? await c.importar().catch((e: Error) => { throw new Erro(422, 'PDV_NAO_RESPONDEU', e.message); }) : null;
    const agora = this.obter(l.id);
    const outro = agora.conector.tipo !== novo.tipo || (novo.tipo === 'modufy' && agora.conector.tipo === 'modufy' && (agora.conector.api !== novo.api || agora.conector.loja !== novo.loja || agora.conector.cardapio !== novo.cardapio)) || (novo.tipo === 'generico' && (!novo.catalogo || (agora.conector.tipo === 'generico' && agora.conector.catalogo !== null && lugar(agora.conector.catalogo.url) !== lugar(novo.catalogo.url) && !(imp && catalogo.mesmoCatalogo(this.db, l.id, imp.catalogo)))));
    if (outro && this.pixAberto(l.id, 'conector')) throw this.emAndamento();
    if (outro) catalogo.esquecerExterno(this.db, l.id);
    const sincronia: Sincronia = imp ? { em: Date.now(), erro: null, aberto: imp.aberto, pix: imp.pix, pedeDocumento: imp.pedeDocumento, ...{ produtos: catalogo.aplicarExterno(this.db, l.id, imp.catalogo, novo.tipo === 'modufy').produtos } } : {};
    this.db.prepare('UPDATE lojas SET conector = ?, sincronia = ? WHERE id = ?').run(JSON.stringify(novo), JSON.stringify(sincronia), l.id);
    this.avisarTotens(l.id);
    return sincronia;
  }
  sincronizar(id: string): Promise<Sincronia> {
    const em = this.sincronizando.get(id);
    if (em) return em;
    const p = this.sincronizarJa(id).finally(() => this.sincronizando.delete(id));
    this.sincronizando.set(id, p);
    return p;
  }
  private async sincronizarJa(id: string): Promise<Sincronia> {
    const l = this.obter(id); const antes = JSON.stringify(l.conector);
    const c = this.conector(l);
    if (!c.importar) return l.sincronia;
    let nova: Sincronia; let mudou = false;
    try {
      const imp = await c.importar();
      // Trocaram o PDV durante a leitura: este catálogo é do anterior.
      if (JSON.stringify(this.obter(id).conector) !== antes) return this.obter(id).sincronia;
      const r = catalogo.aplicarExterno(this.db, id, imp.catalogo, l.conector.tipo === 'modufy');
      nova = { em: Date.now(), erro: null, aberto: imp.aberto, pix: imp.pix, pedeDocumento: imp.pedeDocumento, produtos: r.produtos };
      mudou = r.mudou || nova.aberto !== l.sincronia.aberto || nova.pix !== l.sincronia.pix || nova.pedeDocumento !== l.sincronia.pedeDocumento;
    } catch (e) {
      if (JSON.stringify(this.obter(id).conector) !== antes) return this.obter(id).sincronia;
      nova = { ...l.sincronia, erro: (e as Error).message };
    }
    this.db.prepare('UPDATE lojas SET sincronia = ? WHERE id = ?').run(JSON.stringify(nova), id);
    if (mudou) this.avisarTotens(id); else if (nova.erro !== l.sincronia.erro) this.eventos.avisar(`loja:${id}`, 'loja');
    return nova;
  }
  async sincronizarTodas() {
    const ids = this.db.prepare(`SELECT id FROM lojas WHERE json_extract(conector, '$.tipo') <> 'cupom'`).all() as { id: string }[];
    for (let i = 0; i < ids.length; i += 5) await Promise.allSettled(ids.slice(i, i + 5).map((x) => this.sincronizar(x.id)));
  }
  async conectarPix(l: Loja, token: string) {
    const mp = new MercadoPago(this.cfg.mercadoPagoUrl, token);
    const conta = await mp.conta().catch((e: Error) => { throw new Erro(422, 'PIX_NAO_CONECTOU', e.message); });
    if (this.obter(l.id).pix?.conta !== (conta.apelido ?? conta.id)) await this.esperarPix(this.obter(l.id));
    this.db.prepare('UPDATE lojas SET pix = ? WHERE id = ?').run(JSON.stringify({ token: this.cofre.selar(token), conta: conta.apelido ?? conta.id, teste: conta.teste } satisfies PixLoja), l.id);
    this.avisarTotens(l.id);
  }
  async desconectarPix(l: Loja) {
    await this.esperarPix(l);
    this.db.prepare('UPDATE lojas SET pix = NULL WHERE id = ?').run(l.id);
    if (!l.config.caixa && !this.meioPix(this.obter(l.id))) this.db.prepare('UPDATE lojas SET config = ? WHERE id = ?').run(JSON.stringify({ ...l.config, caixa: true }), l.id);
    this.avisarTotens(l.id);
  }
  avisarTotens(loja: string) {
    this.eventos.avisar(`loja:${loja}`, 'loja');
    for (const a of this.db.prepare('SELECT id FROM aparelhos WHERE loja_id = ? AND revogado_em IS NULL').all(loja) as { id: string }[]) this.eventos.avisar(`aparelho:${a.id}`, 'atualizar');
  }
}
