import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { transacao } from './banco.ts';
import * as catalogo from './catalogo.ts';
import type { MeioPix, ResultadoEnvio, SituacaoPix } from './conectores/tipos.ts';
import type { Eventos } from './eventos.ts';
import { conflito, Erro, inteiro, invalido, naoAchei, objeto, opcional, texto, umDe } from './http.ts';
import type { Loja, Lojas } from './lojas.ts';
import { dentro } from './horario.ts';
import { RecusaPix } from './pix.ts';
import * as promocoes from './promocoes.ts';
import { type EstadoPedido, type ItemPedido, type Pedido, reais, senhaDe } from './tipos.ts';

export interface Aparelho { id: string; loja_id: string; nome: string; letra: string; imprime: number }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DIA_MS = 86_400_000;
const ESPERAS = [5_000, 15_000, 60_000, 300_000, 600_000];
/** O painel oferece "Desfazer" por 8 s; a folga cobre a rede lenta e quem parou com o dedo em cima do botão. */
const DESFAZER_MS = 20_000;
type Desfazivel = 'receber' | 'pronto' | 'concluir';
type Situacao = Pick<Pedido, 'estado' | 'pago_em' | 'pronto_em' | 'chamado_em'>;

/** CPF ou CNPJ só com dígitos, com os verificadores conferidos. */
export function documentoValido(d: string): boolean {
  if (/^(\d)\1+$/.test(d)) return false;
  const dv = (n: number, pesos: number[]) => { const r = pesos.reduce((s, p, i) => s + p * Number(d[i]), 0) % 11; return Number(d[n]) === (r < 2 ? 0 : 11 - r); };
  const desc = (de: number, n: number) => Array.from({ length: n }, (_, i) => de - i);
  if (d.length === 11) return dv(9, desc(10, 9)) && dv(10, desc(11, 10));
  const p = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  return d.length === 14 && dv(12, p.slice(1)) && dv(13, p);
}

export class Pedidos {
  private readonly emUso = new Map<string, Promise<unknown>>();
  private readonly enviando = new Map<string, Promise<ResultadoEnvio | null>>();
  private readonly conferidos = new Map<string, number>();
  /** O que cada pedido era antes do último toque no painel. Fica só na memória: vale segundos, e reiniciar encerra o prazo. */
  private readonly desfaziveis = new Map<string, { ate: number; acao: Desfazivel; antes: Situacao; depois: Situacao; envio: string | null }>();
  private readonly lojas: Lojas; private readonly eventos: Eventos;
  /** Quanto o cliente espera o PDV responder antes de ver a senha. */
  esperaPdvMs = 4_000;
  /** Quanto o servidor insiste, depois de ligar, em conferir um Pix antigo com o provedor mudo. */
  insistePixMs = 3_600_000;
  private readonly ligouEm = Date.now();
  constructor(lojas: Lojas, eventos: Eventos) { this.lojas = lojas; this.eventos = eventos; }
  private get db() { return this.lojas.db; }

  diaDe(ms: number): string { return new Intl.DateTimeFormat('en-CA', { timeZone: this.lojas.cfg.fuso }).format(ms); }

  private abrir(l: Record<string, unknown> | undefined): Pedido | null {
    if (!l) return null;
    return { ...l, itens: JSON.parse(l.itens as string), avisos: JSON.parse(l.avisos as string), pix: l.pix ? JSON.parse(l.pix as string) : null } as Pedido;
  }
  ler(id: string): Pedido | null { return this.abrir(this.db.prepare('SELECT * FROM pedidos WHERE id = ?').get(id)); }
  daLoja(loja: string, id: string): Pedido { const p = this.ler(id); if (!p || p.loja_id !== loja) throw naoAchei('Pedido'); return p; }
  private doAparelho(a: Aparelho, id: string): Pedido { const p = this.ler(id); if (!p || p.aparelho_id !== a.id) throw naoAchei('Pedido'); return p; }
  listar(loja: string, dia: string): Pedido[] { return this.db.prepare('SELECT * FROM pedidos WHERE loja_id = ? AND dia = ? ORDER BY criado_em DESC, rowid DESC LIMIT 1000').all(loja, dia).map((x) => this.abrir(x)!); }
  /** Falha de outro dia não pode sumir só porque virou a meia-noite. */
  comProblema(loja: string): Pedido[] { return this.db.prepare(`SELECT * FROM pedidos WHERE loja_id = ? AND envio IN ('falhou','incerto') AND estado <> 'cancelado' ORDER BY criado_em DESC LIMIT 200`).all(loja).map((x) => this.abrir(x)!); }
  /** Virou a meia-noite com pedido na cozinha: ele continua na lista até alguém fechar. O que ficou guardado no
   *  totem sem internet conta de quando chegou aqui: é a primeira vez que a loja o vê. */
  deOntem(loja: string, dia: string): Pedido[] { return this.db.prepare(`SELECT * FROM pedidos WHERE loja_id = ? AND estado = 'confirmado' AND dia < ? AND max(criado_em, coalesce(pago_em, 0), coalesce(chegou_em, 0)) > ? ORDER BY criado_em DESC LIMIT 200`).all(loja, dia, Date.now() - 6 * 3_600_000).map((x) => this.abrir(x)!); }
  ultimoNumero(a: Aparelho, dia: string): number { return (this.db.prepare('SELECT coalesce(max(numero), 0) n FROM pedidos WHERE loja_id = ? AND letra = ? AND dia = ?').get(a.loja_id, a.letra, dia) as { n: number }).n; }
  private avisar(p: Pick<Pedido, 'id' | 'loja_id' | 'aparelho_id'>, novo = false) {
    this.eventos.avisar(`loja:${p.loja_id}`, 'pedido', { id: p.id, novo });
    this.eventos.avisar(`aparelho:${p.aparelho_id}`, 'pedido', { id: p.id });
    this.eventos.avisar(`senhas:${p.loja_id}`, 'atualizar');
  }
  private anotar(id: string, aviso: string) { this.db.prepare(`UPDATE pedidos SET avisos = json_insert(avisos, '$[#]', ?) WHERE id = ?`).run(aviso, id); }

  // ── O totem ──
  private montar(l: Loja, bruto: unknown, semInternet: boolean, quando: number) {
    const loja = l.id; const fuso = this.lojas.cfg.fuso; const promos = this.lojas.aceitaPromocao(l) ? promocoes.dePreco(this.db, loja, fuso, quando) : [];
    const horarios = new Map(catalogo.listar(this.db, loja).categorias.map((c) => [c.id, c.horarios])); const pedidos = new Map<string, number>();
    if (!Array.isArray(bruto) || !bruto.length || bruto.length > 60) throw invalido('Itens: mande de 1 a 60.');
    const avisos: string[] = []; const fora: string[] = []; const itens: ItemPedido[] = [];
    for (const b of bruto) {
      const x = objeto(b, 'Item'); const quantidade = inteiro(x.quantidade, 'Quantidade', 1, 99);
      const visto = opcional(x.visto, 'Descrição do item', 400);
      const p = catalogo.produto(this.db, loja, texto(x.produtoId, 'Produto', 80));
      if (!p) throw naoAchei('Produto');
      if (!catalogo.aVenda(p) || !dentro(p.categoria_id ? horarios.get(p.categoria_id) : null, fuso, quando)) { if (!semInternet) { fora.push(p.nome); continue; } avisos.push(`${p.nome} saiu do cardápio ou acabou.`); }
      const ids = x.opcoes === undefined ? [] : Array.isArray(x.opcoes) && x.opcoes.length <= 60 && x.opcoes.every((o) => typeof o === 'string') ? [...new Set(x.opcoes as string[])] : (() => { throw invalido('Opções: mande uma lista de identificadores.'); })();
      const opcoes: ItemPedido['opcoes'] = [];
      for (const g of p.adicionais) {
        const escolhidas = g.opcoes.filter((o) => ids.includes(o.id));
        if (escolhidas.length < g.min || escolhidas.length > g.max) {
          const m = `${p.nome}: em “${g.nome}”, escolha ${g.min === g.max ? g.min : `de ${g.min} a ${g.max}`}.`;
          if (!semInternet) throw conflito('CATALOGO_MUDOU', m, { produtos: [p.nome] });
          avisos.push(m);
        }
        opcoes.push(...escolhidas.map(({ id, nome, preco, codigo }) => ({ id, nome, preco, codigo })));
      }
      if (opcoes.length !== ids.length) {
        if (!semInternet) { fora.push(p.nome); continue; }
        avisos.push(`Um adicional escolhido saiu do cardápio. O cliente pediu: ${visto ?? p.nome}.`);
      }
      const ja = (pedidos.get(p.id) ?? 0) + quantidade; pedidos.set(p.id, ja);
      if (p.estoque !== null && ja > p.estoque && p.estoque > 0) {
        if (!semInternet) throw conflito('CATALOGO_MUDOU', `${p.nome}: ${p.estoque === 1 ? 'só resta 1' : `só restam ${p.estoque}`}.`, { produtos: [p.nome] });
        avisos.push(`${p.nome}: pediram ${ja} e restavam ${p.estoque}.`);
      }
      const obs = l.config.observacoes ? opcional(x.obs, 'Observação', 80) : null; const pr = promocoes.precoDe(p, promos);
      const precoUnitario = pr.preco + opcoes.reduce((s, o) => s + o.preco, 0);
      itens.push({ produtoId: p.id, externo: p.externo, codigo: p.codigo, nome: p.nome, quantidade, precoUnitario, total: precoUnitario * quantidade, opcoes, ...(obs ? { obs } : {}), ...(pr.promocao ? { promocao: pr.promocao, precoCheio: precoUnitario + p.preco - pr.preco } : {}) });
    }
    if (fora.length) throw conflito('CATALOGO_MUDOU', `${fora.join(', ')}: acabou ou mudou agora há pouco. Tire da sacola ou escolha de novo.`, { produtos: fora });
    return { itens, avisos, total: itens.reduce((s, i) => s + i.total, 0) };
  }

  /** Repetir o mesmo `id` (clique duplo, resposta perdida) devolve o pedido que já existe. */
  async criar(a: Aparelho, id: string, b: Record<string, unknown>) {
    if (!UUID.test(id)) throw invalido('Pedido: identificador inválido.');
    const existente = this.ler(id);
    if (existente) {
      this.doAparelho(a, id);
      // Veio pela fila: o totem já deu a senha e esqueceu o pedido. Se o PDV ainda está decidindo e recusar, quem resolve é a loja.
      if (b.semInternet === true) this.db.prepare('UPDATE pedidos SET sem_internet = 1 WHERE id = ?').run(id);
      return this.paraTotem(existente);
    }
    const loja = this.lojas.obter(a.loja_id);
    const semInternet = b.semInternet === true;
    const pagamento = umDe(b.pagamento, 'Pagamento', ['pix', 'caixa'] as const);
    if (semInternet && pagamento !== 'caixa') throw invalido('Sem internet, só dá para pagar no caixa.');
    const consumo = b.consumo === null || b.consumo === undefined ? null : umDe(b.consumo, 'Consumo', ['aqui', 'levar'] as const);
    const nome = opcional(b.nome, 'Nome', 40);
    const documento = opcional(b.documento, 'CPF ou CNPJ', 20)?.replace(/\D/g, '') ?? null;
    if (documento !== null && !documentoValido(documento)) throw invalido('CPF ou CNPJ inválido. Confira os números.');
    const totalVisto = inteiro(b.totalVisto, 'Total', 0, 1e10);
    const agora = Date.now();
    const feito = semInternet && typeof b.criadoEm === 'number' && b.criadoEm <= agora + 60_000 && b.criadoEm > agora - 7 * DIA_MS ? Math.trunc(b.criadoEm) : agora;
    if (!semInternet && !this.lojas.aberta(loja, agora)) throw conflito('LOJA_FECHADA', 'A loja está fechada agora.');
    const { itens, avisos, total: subtotal } = this.montar(loja, b.itens, semInternet, feito);
    const codigo = opcional(b.cupom, 'Cupom', 20);
    if (codigo && !this.lojas.aceitaPromocao(loja)) throw conflito('CUPOM_INVALIDO', 'Esta loja não aceita cupom no totem.');
    let cupom: ReturnType<typeof promocoes.cupom> | null = null;
    try { if (codigo) cupom = promocoes.cupom(this.db, loja.id, this.lojas.cfg.fuso, codigo, subtotal, feito); } catch (e) {
      // Sem internet o cliente já foi embora com a senha: o pedido entra e a loja decide.
      if (!semInternet) throw e;
      avisos.push(`Cupom ${codigo?.toUpperCase()}: ${(e as Error).message}`);
    }
    const total = subtotal - (cupom?.desconto ?? 0);
    if (total !== totalVisto) {
      if (!semInternet) throw conflito('PRECO_MUDOU', 'Um preço mudou agora há pouco. Confira a sacola de novo.');
      avisos.push(`O cliente viu ${reais(totalVisto)}; pelos preços de agora dá ${reais(total)}.`);
    }
    // Cupom que cobre tudo: não há o que pagar, então a falta do caixa não impede de concluir.
    if (pagamento === 'caixa' && total > 0 && !this.lojas.temCaixa(loja) && !semInternet) throw conflito('SEM_CAIXA', 'Esta loja só recebe por Pix no totem.');
    const meio = pagamento === 'pix' ? this.lojas.meioPix(loja) : null;
    if (pagamento === 'pix') {
      if (!meio) throw conflito('SEM_PIX', 'O Pix não está disponível agora. Pague no caixa.');
      if (total <= 0) throw conflito('SEM_PIX', 'Não há nada a pagar: toque em Concluir.');
      if (meio.pedeDocumento && !documento) throw conflito('PEDE_DOCUMENTO', 'Para pagar por Pix, informe o CPF.');
    }
    const dia = this.diaDe(feito);
    const envia = this.lojas.conector(loja).enviar !== undefined;
    let baixou = false;
    const criado = transacao(this.db, () => {
      if (this.ler(id)) return false;
      const ultimo = this.ultimoNumero(a, dia);
      // Sem internet, a senha já está na mão do cliente. Com internet, quem fecha o número é o servidor.
      const pedido = b.numero === undefined ? 0 : inteiro(b.numero, 'Número', 1, 99_999);
      const numero = semInternet && pedido ? pedido : Math.max(pedido, ultimo + 1);
      if (semInternet && this.db.prepare("SELECT 1 FROM pedidos WHERE loja_id = ? AND letra = ? AND dia = ? AND numero = ? AND NOT (estado = 'cancelado' AND envio = 'falhou')").get(a.loja_id, a.letra, dia, numero)) avisos.push('Esta senha saiu para dois pedidos. Confira pelos itens.');
      baixou = this.baixar(a.loja_id, itens);
      this.db.prepare(`INSERT INTO pedidos (id, loja_id, aparelho_id, letra, numero, dia, consumo, nome, documento, itens, total, pagamento, estado, pix_expira, sem_internet, avisos, criado_em, desconto, cupom_id, cupom, envio, pago_em, chegou_em)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, a.loja_id, a.id, a.letra, numero, dia, consumo, nome, documento, JSON.stringify(itens), total, pagamento,
        meio ? 'aguardando_pagamento' : 'confirmado', meio ? agora + this.lojas.cfg.pixMinutos * 60_000 : null, +semInternet, JSON.stringify(avisos), feito, cupom?.desconto ?? 0, cupom?.id ?? null, cupom?.codigo ?? null, meio ? 'aguardando' : envia ? 'pendente' : 'dispensado', total === 0 ? feito : null, agora);
      // Estoque, pedido e cupom são uma transação só: dois totens não vendem a última unidade nem o último cupom.
      if (cupom && !this.db.prepare(`UPDATE promocoes SET usos = usos + 1 WHERE id = ? AND (json_extract(dados, '$.limite') IS NULL OR usos < json_extract(dados, '$.limite'))`).run(cupom.id).changes && !semInternet) throw conflito('CUPOM_INVALIDO', 'Este cupom já foi usado até o limite.');
      return true;
    });
    if (baixou) this.lojas.avisarTotens(a.loja_id);
    if (criado && meio) await this.naVez(id, () => this.gerarPix(id, meio));
    else if (criado) {
      this.avisar({ id, loja_id: a.loja_id, aparelho_id: a.id }, true);
      if (envia && !semInternet) await this.esperarPdv(id);
    }
    return this.paraTotem(this.ler(id)!);
  }

  /** Desconta do que resta e anota em cada item quanto saiu. Devolve se algum produto passou a merecer aviso na tela (poucos ou nenhum). */
  private baixar(loja: string, itens: ItemPedido[]): boolean {
    let avisa = false;
    for (const i of itens) {
      const p = this.db.prepare('SELECT estoque FROM produtos WHERE loja_id = ? AND id = ?').get(loja, i.produtoId) as { estoque: number | null } | undefined;
      i.baixado = Math.min(p?.estoque ?? 0, i.quantidade);
      if (!p || p.estoque === null) continue;
      this.db.prepare('UPDATE produtos SET estoque = ? WHERE loja_id = ? AND id = ?').run(p.estoque - i.baixado, loja, i.produtoId);
      if (p.estoque - i.baixado <= 5) avisa = true;
    }
    return avisa;
  }
  /** Devolve o que o pedido tinha reservado, uma vez só: as unidades que saíram mesmo e o uso do cupom. */
  private devolver(p: Pedido): boolean {
    if (!this.db.prepare('UPDATE pedidos SET devolvido = 1 WHERE id = ? AND devolvido = 0').run(p.id).changes) return false;
    let avisa = false;
    for (const i of p.itens) {
      const n = i.baixado ?? i.quantidade;
      const r = n ? this.db.prepare('UPDATE produtos SET estoque = estoque + ? WHERE loja_id = ? AND id = ? AND estoque IS NOT NULL RETURNING estoque').get(n, p.loja_id, i.produtoId) as { estoque: number } | undefined : undefined;
      if (r && r.estoque - n <= 5) avisa = true;
    }
    if (p.cupom_id) this.db.prepare('UPDATE promocoes SET usos = max(0, usos - 1) WHERE id = ?').run(p.cupom_id);
    return avisa;
  }
  /** Loja fechada ou item esgotado no PDV: melhor o cliente saber agora do que na fila do caixa. */
  private async esperarPdv(id: string) {
    let t: NodeJS.Timeout | undefined;
    const r = await Promise.race([this.enviar(id), new Promise<null>((ok) => { t = setTimeout(() => ok(null), this.esperaPdvMs); })]);
    clearTimeout(t);
    if (r?.tipo !== 'recusado' || !r.culpaDoPedido || this.ler(id)!.sem_internet) return;
    this.mudar(id, ['confirmado'], 'cancelado');
    const loja = this.ler(id)!.loja_id;
    // O PDV recusou, então nada nasceu lá: solta o identificador. Se esta resposta se perder na rede, o
    // totem dá a senha e manda o mesmo pedido pela fila, que precisa entrar de novo, e não achar este cancelado.
    this.db.prepare('UPDATE pedidos SET id = ? WHERE id = ?').run(randomUUID(), id);
    void this.lojas.sincronizar(loja).catch(() => undefined);
    throw conflito('PEDIDO_RECUSADO', r.erro);
  }

  private async gerarPix(id: string, meio: MeioPix) {
    const p = this.ler(id)!;
    if (p.estado !== 'aguardando_pagamento') return;
    // A origem fica gravada antes: se o processo cair aqui, a conferência sabe onde procurar.
    this.db.prepare('UPDATE pedidos SET pix = ? WHERE id = ?').run(JSON.stringify({ origem: meio.origem, conta: meio.conta }), id);
    try {
      const r = await meio.criar(p);
      this.db.prepare('UPDATE pedidos SET pix = ?, numero_externo = ? WHERE id = ?').run(JSON.stringify({ origem: meio.origem, conta: meio.conta, idExterno: r.idExterno, copiaECola: r.copiaECola }), r.numeroExterno ?? null, id);
    } catch (e) {
      this.db.prepare('UPDATE pedidos SET erro = ? WHERE id = ?').run((e as Error).message, id);
      // O QR não chegou a aparecer, então ninguém vai pagar: a reserva volta já, sem esperar a conferência.
      if (e instanceof RecusaPix) this.mudar(id, ['aguardando_pagamento'], 'cancelado');
      else {
        if (transacao(this.db, () => this.devolver(p))) this.lojas.avisarTotens(p.loja_id);
        this.mudar(id, ['aguardando_pagamento'], 'cancelando');
        // O pedido pode ter nascido no PDV: sai de lá logo, antes de alguém preparar.
        void this.conferirPix(id).catch(() => undefined);
      }
      if (e instanceof Erro) { if (e.codigo === 'PRECO_MUDOU' || e.codigo === 'PEDIDO_RECUSADO') void this.lojas.sincronizar(p.loja_id).catch(() => undefined); throw e; }
      throw new Erro(502, 'PIX_INDISPONIVEL', 'O Pix não está disponível agora. Tente de novo ou pague no caixa.');
    }
  }

  async consultarNoTotem(a: Aparelho, id: string) {
    const p = this.doAparelho(a, id);
    if (p.estado === 'aguardando_pagamento' || p.estado === 'cancelando') await this.conferirPix(id).catch(() => undefined);
    return this.paraTotem(this.ler(id)!);
  }
  /** O cliente desistiu do Pix. Devolve como ficou: pode ter sido pago um instante antes. */
  async desistir(a: Aparelho, id: string) {
    this.doAparelho(a, id);
    this.mudar(id, ['aguardando_pagamento'], 'cancelando');
    this.conferidos.delete(id);
    await this.conferirPix(id).catch(() => undefined);
    return this.paraTotem(this.ler(id)!);
  }
  async paraTotem(p: Pedido) {
    const vivo = p.estado === 'aguardando_pagamento' && p.pix?.copiaECola;
    return {
      id: p.id, senha: senhaDe(p), numero: p.numero, dia: p.dia, estado: p.estado, consumo: p.consumo, nome: p.nome, total: p.total, pagamento: p.pagamento, pago: p.pago_em !== null, criadoEm: p.criado_em,
      desconto: p.desconto, cupom: p.cupom, prontoEm: p.pronto_em,
      itens: p.itens.map(({ nome, quantidade, total, codigo, opcoes, obs, promocao, precoCheio }) => ({ nome, quantidade, total, codigo, obs, promocao, economia: precoCheio ? precoCheio * quantidade - total : 0, opcoes: opcoes.map((o) => ({ nome: o.nome, preco: o.preco, codigo: o.codigo })) })),
      pix: vivo ? { copiaECola: p.pix!.copiaECola, qr: await QRCode.toString(p.pix!.copiaECola!, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }), expira: p.pix_expira, agora: Date.now() } : null,
    };
  }

  // ── Pix ──
  /** Uma coisa por vez em cada pedido: criar, conferir e cancelar a cobrança não se atropelam. */
  private naVez<T>(id: string, f: () => Promise<T>): Promise<T> {
    const antes = this.emUso.get(id) ?? Promise.resolve();
    const p = antes.catch(() => undefined).then(f);
    const fim = p.finally(() => { if (this.emUso.get(id) === fim) this.emUso.delete(id); });
    fim.catch(() => undefined);
    this.emUso.set(id, fim);
    return fim;
  }
  private mudar(id: string, de: EstadoPedido[], para: EstadoPedido): boolean {
    let voltou = false;
    const n = transacao(this.db, () => { const n = this.db.prepare(`UPDATE pedidos SET estado = ?${para === 'cancelado' ? `, envio = CASE WHEN envio IN ('aguardando','pendente') THEN 'dispensado' ELSE envio END` : ''} WHERE id = ? AND estado IN (${de.map(() => '?').join(',')})`).run(para, id, ...de).changes;
      if (n && para === 'cancelado') voltou = this.devolver(this.ler(id)!);
      return n; });
    if (n) { const p = this.ler(id)!; this.avisar(p); if (voltou) this.lojas.avisarTotens(p.loja_id); }
    return n > 0;
  }
  private conferirPix(id: string, minimoMs = 2_000): Promise<void> {
    return this.naVez(id, async () => {
      const agora = Date.now();
      if (agora - (this.conferidos.get(id) ?? 0) < minimoMs) return;
      this.conferidos.set(id, agora);
      let p = this.ler(id)!;
      if (p.estado === 'aguardando_pagamento' && (p.pix_expira! <= agora || !p.pix?.copiaECola)) { this.mudar(id, ['aguardando_pagamento'], 'cancelando'); p = this.ler(id)!; }
      if (p.estado !== 'aguardando_pagamento' && p.estado !== 'cancelando') return;
      const l = this.lojas.obter(p.loja_id);
      let meio = p.pix ? this.lojas.meioPix(l, p.pix.origem) : null;
      const visto = Boolean(p.pix?.copiaECola);
      if (meio && p.pix?.conta && p.pix.conta !== meio.conta) meio = null;
      if (!meio) { if (visto) this.anotar(id, 'A conta do Pix mudou antes de eu conferir este pagamento. Veja no extrato da conta antiga se ele entrou.'); this.mudar(id, ['aguardando_pagamento', 'cancelando'], 'cancelado'); return; }
      const antes = JSON.stringify(p.pix);
      // Depois de dois dias sem resposta, desiste; mas pergunta antes: o servidor pode ter ficado o fim de semana
      // desligado, e ligado antes da internet. Sem resposta, insiste mais uma hora; acesso recusado não tem volta.
      const velho = agora - p.criado_em > 2 * DIA_MS; let s: SituacaoPix;
      try { s = p.estado === 'cancelando' ? await meio.cancelar(p) : await meio.consultar(p); } catch (e) { if (!velho || (!(e instanceof RecusaPix) && agora - this.ligouEm < this.insistePixMs)) throw e; s = 'pendente'; }
      if (velho && s === 'pendente') { if (visto) this.anotar(id, 'Não consegui conferir se este Pix foi pago. Veja no extrato.'); s = 'cancelado'; p.estado = 'cancelando'; }
      if (JSON.stringify(p.pix) !== antes) this.db.prepare('UPDATE pedidos SET pix = ? WHERE id = ?').run(JSON.stringify(p.pix), id);
      // Cobrança que caiu no provedor: o pedido que nasceu junto lá também precisa sair.
      if (s === 'cancelado' && p.estado === 'aguardando_pagamento') { this.mudar(id, ['aguardando_pagamento'], 'cancelando'); s = await meio.cancelar(p); }
      if (s === 'pago') this.pago(id, this.lojas.conector(l).enviar !== undefined);
      else if (s === 'cancelado') this.mudar(id, ['aguardando_pagamento', 'cancelando'], 'cancelado');
    });
  }
  private pago(id: string, envia: boolean) {
    const p = this.ler(id)!;
    if (p.devolvido) transacao(this.db, () => { this.baixar(p.loja_id, p.itens); this.db.prepare('UPDATE pedidos SET devolvido = 0, itens = ? WHERE id = ?').run(JSON.stringify(p.itens), id); if (p.cupom_id) this.db.prepare('UPDATE promocoes SET usos = usos + 1 WHERE id = ?').run(p.cupom_id); });
    const envio = p.pix?.origem === 'conector' ? 'enviado' : envia ? 'pendente' : 'dispensado';
    const n = this.db.prepare(`UPDATE pedidos SET estado = 'confirmado', pago_em = ?, envio = ?, erro = NULL WHERE id = ? AND estado IN ('aguardando_pagamento','cancelando')`).run(Date.now(), envio, id).changes;
    if (!n) return;
    if (p.estado === 'cancelando') this.anotar(id, 'O Pix foi pago depois que o cliente saiu da tela. Chame pela senha ou devolva o valor.');
    this.avisar(p, true);
  }

  // ── A fila até o PDV ──
  enviar(id: string): Promise<ResultadoEnvio | null> {
    const em = this.enviando.get(id);
    if (em) return em;
    const p = this.enviarJa(id).finally(() => this.enviando.delete(id));
    this.enviando.set(id, p);
    return p;
  }
  private async enviarJa(id: string): Promise<ResultadoEnvio | null> {
    // Gravado ANTES de sair: se o processo cair no meio, a retomada sabe que o PDV pode ter recebido.
    if (!this.db.prepare(`UPDATE pedidos SET envio = 'enviando', tentativas = tentativas + 1 WHERE id = ? AND envio = 'pendente' AND estado IN ('confirmado','concluido')`).run(id).changes) return null;
    const p = this.ler(id)!;
    let r: ResultadoEnvio; let idempotente = false;
    try {
      const l = this.lojas.obter(p.loja_id); const c = this.lojas.conector(l);
      idempotente = c.idempotente;
      if (!c.enviar) { this.db.prepare(`UPDATE pedidos SET envio = 'dispensado', erro = NULL WHERE id = ?`).run(id); this.avisar(p); return null; }
      r = await c.enviar(p, l.nome);
    } catch (e) { r = { tipo: 'recusado', erro: (e as Error).message }; }
    const repete = r.tipo === 'tentar' || (r.tipo === 'incerto' && idempotente);
    const venceu = Date.now() - p.criado_em > DIA_MS && p.tentativas > ESPERAS.length;
    if (r.tipo === 'enviado') {
      this.db.prepare(`UPDATE pedidos SET envio = 'enviado', numero_externo = ?, erro = NULL WHERE id = ?`).run(r.numero, id);
      if (r.aviso) this.anotar(id, r.aviso);
    } else if (repete && !venceu) this.db.prepare(`UPDATE pedidos SET envio = 'pendente', proxima = ?, erro = ? WHERE id = ?`).run(Date.now() + ESPERAS[Math.min(p.tentativas, ESPERAS.length) - 1], r.erro, id);
    else this.db.prepare('UPDATE pedidos SET envio = ?, erro = ? WHERE id = ?').run(r.tipo === 'incerto' && !idempotente ? 'incerto' : 'falhou', r.erro, id);
    this.avisar(p);
    return r;
  }
  /** O que estava no meio do envio quando o processo caiu. */
  retomar() {
    for (const x of this.db.prepare(`SELECT id, loja_id FROM pedidos WHERE envio = 'enviando'`).all() as { id: string; loja_id: string }[]) {
      const repete = this.lojas.conector(this.lojas.obter(x.loja_id)).idempotente;
      this.db.prepare('UPDATE pedidos SET envio = ?, proxima = 0, erro = ? WHERE id = ?').run(repete ? 'pendente' : 'incerto', 'O totem reiniciou durante o envio.', x.id);
    }
  }
  async rodada() {
    const agora = Date.now();
    const env = this.db.prepare(`SELECT id FROM pedidos WHERE envio = 'pendente' AND proxima <= ? AND estado IN ('confirmado','concluido') ORDER BY proxima LIMIT 20`).all(agora) as { id: string }[];
    const pix = this.db.prepare(`SELECT id FROM pedidos WHERE estado IN ('aguardando_pagamento','cancelando')`).all() as { id: string }[];
    const vivos = new Set(pix.map((x) => x.id));
    for (const id of this.conferidos.keys()) if (!vivos.has(id)) this.conferidos.delete(id);
    await Promise.allSettled([...env.map((x) => this.enviar(x.id)), ...pix.map((x) => this.conferirPix(x.id, 8_000))]);
  }
  /** Nome e CPF não precisam ficar para sempre. */
  esquecerPessoas(dias = 90) { this.db.prepare('UPDATE pedidos SET nome = NULL, documento = NULL WHERE criado_em < ? AND (nome IS NOT NULL OR documento IS NOT NULL)').run(Date.now() - dias * DIA_MS); this.db.prepare('DELETE FROM buscas WHERE dia < ?').run(this.diaDe(Date.now() - dias * DIA_MS)); }

  // ── O painel ──
  paraPainel(p: Pedido, aparelhos: Map<string, string>) {
    return {
      id: p.id, senha: senhaDe(p), dia: p.dia, criadoEm: p.criado_em, pagoEm: p.pago_em, aparelho: aparelhos.get(p.aparelho_id) ?? '', consumo: p.consumo, nome: p.nome, total: p.total, pagamento: p.pagamento, pago: p.pago_em !== null, estado: p.estado,
      semInternet: !!p.sem_internet, avisos: p.avisos, envio: p.envio, tentativas: p.tentativas, erro: p.erro, numeroExterno: p.numero_externo,
      desconto: p.desconto, cupom: p.cupom, prontoEm: p.pronto_em,
      itens: p.itens.map(({ nome, quantidade, total, codigo, opcoes, obs, promocao, precoCheio }) => ({ nome, quantidade, total, codigo, obs, promocao, economia: precoCheio ? precoCheio * quantidade - total : 0, opcoes: opcoes.map((o) => ({ nome: o.nome, preco: o.preco, codigo: o.codigo })) })),
    };
  }
  /** O que a TV mostra: só a senha e o primeiro nome. */
  paraSenhas(loja: string) {
    const agora = Date.now(); const ver = (p: Record<string, unknown>) => ({ senha: senhaDe(p as unknown as Pedido), nome: typeof p.nome === 'string' ? p.nome.split(' ')[0] : null, chamado: p.chamado_em });
    return {
      prontos: this.db.prepare(`SELECT letra, numero, nome, chamado_em FROM pedidos WHERE loja_id = ? AND estado = 'confirmado' AND chamado_em > ? ORDER BY chamado_em DESC LIMIT 200`).all(loja, agora - 30 * 60_000).map(ver),
      preparando: this.db.prepare(`SELECT letra, numero, nome, chamado_em FROM pedidos WHERE loja_id = ? AND estado = 'confirmado' AND pago_em IS NOT NULL AND pronto_em IS NULL AND criado_em > ? ORDER BY coalesce(pago_em, criado_em) LIMIT 200`).all(loja, agora - 6 * 3_600_000).map(ver),
    };
  }
  /** Devolve por quantos ms ainda dá para desfazer (0: não dá). */
  agir(loja: string, id: string, acao: 'concluir' | 'cancelar' | 'reenviar' | 'ja-esta-no-pdv' | 'receber' | 'pronto'): number {
    const p = this.daLoja(loja, id);
    if (acao === 'receber' || acao === 'pronto') {
      const agora = Date.now();
      const n = acao === 'receber' ? this.db.prepare(`UPDATE pedidos SET pago_em = ? WHERE id = ? AND estado = 'confirmado' AND pago_em IS NULL`).run(agora, id).changes : this.db.prepare(`UPDATE pedidos SET pronto_em = coalesce(pronto_em, ?), chamado_em = ? WHERE id = ? AND estado = 'confirmado'`).run(agora, agora, id).changes;
      if (!n) throw conflito('ESTADO', acao === 'receber' ? 'Este pedido já está pago ou não está aberto.' : 'Só dá para chamar um pedido aberto.');
      this.avisar(p);
      // Indo para o PDV agora, o "pago" vai junto e não volta. E chamar de novo não muda o pedido: não há o que desfazer.
      return acao === 'receber' ? (['pendente', 'enviando'].includes(p.envio) ? 0 : this.lembrar(p, acao, p.envio)) : p.pronto_em ? 0 : this.lembrar(p, acao);
    }
    if (acao === 'concluir') { if (!this.mudar(id, ['confirmado'], 'concluido')) throw conflito('ESTADO', 'Só dá para concluir um pedido confirmado.'); return this.lembrar(p, acao); }
    if (acao === 'cancelar') {
      if (p.envio === 'enviando') throw conflito('ENVIANDO', 'O pedido está indo para o PDV agora. Tente de novo em instantes.');
      if (!this.mudar(id, ['confirmado'], 'cancelado')) throw conflito('ESTADO', 'Só dá para cancelar um pedido confirmado.');
      if (p.envio === 'enviado' || p.envio === 'incerto') { this.anotar(id, `Cancelado só no totem. ${p.envio === 'enviado' ? `Ele já estava no PDV${p.numero_externo ? ` (nº ${p.numero_externo})` : ''}` : 'Ele pode ter chegado ao PDV'}: cancele lá também.`); this.avisar(p); }
      return 0;
    }
    if (p.envio !== 'falhou' && p.envio !== 'incerto') throw conflito('ESTADO', 'Este pedido não está parado.');
    if (p.estado === 'cancelado') throw conflito('ESTADO', 'Este pedido foi cancelado.');
    this.desfaziveis.delete(id);
    this.db.prepare(acao === 'reenviar' ? `UPDATE pedidos SET envio = 'pendente', tentativas = 0, proxima = 0 WHERE id = ?` : `UPDATE pedidos SET envio = 'enviado', erro = NULL WHERE id = ?`).run(id);
    this.avisar(p);
    if (acao === 'reenviar') void this.enviar(id).catch(() => undefined);
    return 0;
  }
  /** Receber, chamar e concluir são marcas só daqui: PDV, Pix, estoque e cupom não mudam com elas, então dá para voltar.
   *  Cancelar mexe em tudo isso, e fica de fora. */
  private lembrar(p: Pedido, acao: Desfazivel, envio: string | null = null): number {
    const agora = Date.now(); for (const [k, d] of this.desfaziveis) if (d.ate < agora) this.desfaziveis.delete(k);
    const so = ({ estado, pago_em, pronto_em, chamado_em }: Pedido): Situacao => ({ estado, pago_em, pronto_em, chamado_em });
    this.desfaziveis.set(p.id, { ate: agora + DESFAZER_MS, acao, antes: so(p), depois: so(this.ler(p.id)!), envio });
    return DESFAZER_MS;
  }
  /** `acao`: o que a pessoa vê no recado dela. Se outro painel já deu o passo seguinte, é o passo dele que voltaria, e não o dela. */
  desfazer(loja: string, id: string, acao: Desfazivel) {
    const p = this.daLoja(loja, id), d = this.desfaziveis.get(id);
    if (!d || d.ate < Date.now()) throw conflito('PASSOU', `Já não dá para desfazer o pedido ${senhaDe(p)}.`);
    if (d.acao !== acao) throw conflito('ESTADO', `O pedido ${senhaDe(p)} já mudou de novo. Confira na lista.`);
    this.desfaziveis.delete(id);
    const { antes: a, depois: x } = d;
    // Só volta se ninguém mexeu no pedido depois, e se o "pago" não saiu daqui num reenvio ao PDV.
    const n = this.db.prepare(`UPDATE pedidos SET estado = ?, pago_em = ?, pronto_em = ?, chamado_em = ? WHERE id = ? AND estado = ? AND pago_em IS ? AND pronto_em IS ? AND chamado_em IS ? AND envio = coalesce(?, envio)`)
      .run(a.estado, a.pago_em, a.pronto_em, a.chamado_em, p.id, x.estado, x.pago_em, x.pronto_em, x.chamado_em, d.envio).changes;
    if (!n) throw conflito('ESTADO', `O pedido ${senhaDe(p)} já mudou de novo. Confira na lista.`);
    this.avisar(p);
  }
}
export type { Loja };
