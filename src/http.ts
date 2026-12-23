import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIPv6 } from 'node:net';

export class Erro extends Error {
  readonly status: number; readonly codigo: string; readonly extra: Record<string, unknown>;
  constructor(status: number, codigo: string, mensagem: string, extra: Record<string, unknown> = {}) {
    super(mensagem); this.status = status; this.codigo = codigo; this.extra = extra;
  }
}
export const invalido = (m: string) => new Erro(400, 'INVALIDO', m);
export const naoAchei = (o: string) => new Erro(404, 'NAO_ENCONTRADO', `${o}: não encontrei.`);
export const conflito = (codigo: string, m: string, extra = {}) => new Erro(409, codigo, m, extra);

export interface Contexto {
  req: IncomingMessage; res: ServerResponse; params: Record<string, string>; busca: URLSearchParams; ip: string; seguro: boolean;
  corpo(): Promise<Record<string, unknown>>;
  bytes(max: number): Promise<Buffer>;
  cookie(nome: string): string | null;
  gravarCookie(nome: string, valor: string | null, segundos?: number): void;
}
/** `undefined` = o handler já respondeu (SSE, arquivo). */
export type Handler = (c: Contexto) => unknown;
interface Rota { metodo: string; partes: string[]; handler: Handler }

export class Rotas {
  private readonly lista: Rota[] = [];
  em(metodo: string, caminho: string, handler: Handler) { this.lista.push({ metodo, partes: caminho.split('/').slice(1), handler }); }
  achar(metodo: string, caminho: string): { handler: Handler; params: Record<string, string> } | 'metodo' | null {
    const partes = caminho.split('/').slice(1);
    let existe = false;
    for (const r of this.lista) {
      if (r.partes.length !== partes.length) continue;
      const params: Record<string, string> = {};
      if (!r.partes.every((p, i) => p.startsWith(':') ? (params[p.slice(1)] = partes[i]) !== '' : p === partes[i])) continue;
      if (r.metodo === metodo) return { handler: r.handler, params };
      existe = true;
    }
    return existe ? 'metodo' : null;
  }
}

async function lerCorpo(req: IncomingMessage, max: number): Promise<Buffer> {
  if (Number(req.headers['content-length'] ?? 0) > max) throw new Erro(413, 'GRANDE_DEMAIS', 'O arquivo é grande demais.');
  const partes: Buffer[] = []; let n = 0;
  for await (const p of req) { n += p.length; if (n > max) throw new Erro(413, 'GRANDE_DEMAIS', 'O arquivo é grande demais.'); partes.push(p); }
  return Buffer.concat(partes);
}

/** Em IPv6 cada casa recebe um /64 inteiro: contar endereço por endereço não limitaria nada. */
export function origem(ip: string): string {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip); if (v4) return v4[1];
  if (!isIPv6(ip)) return ip;
  const [antes, depois] = ip.split('%')[0].split('::'); const a = antes ? antes.split(':') : []; const d = depois ? depois.split(':') : [];
  const tudo = depois === undefined ? a : [...a, ...Array<string>(Math.max(0, 8 - a.length - d.length)).fill('0'), ...d];
  return tudo.slice(0, 4).map((x) => parseInt(x, 16).toString(16)).join(':') + '::/64';
}
export function criarContexto(req: IncomingMessage, res: ServerResponse, url: URL, params: Record<string, string>, proxies: number, https: boolean): Contexto {
  // Só os saltos de proxy que o operador declarou contam: o resto do cabeçalho quem escreve é o visitante.
  const cadeia = String(req.headers['x-forwarded-for'] ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const ip = origem((proxies > 0 ? cadeia.at(-proxies) : undefined) ?? req.socket.remoteAddress ?? '');
  const seguro = https || (proxies > 0 && String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim() === 'https');
  const cookies: string[] = [];
  return {
    req, res, params, busca: url.searchParams, ip, seguro,
    bytes: (max) => lerCorpo(req, max),
    async corpo() {
      const b = await lerCorpo(req, 512 * 1024);
      let v: unknown;
      try { v = JSON.parse(b.toString('utf8') || '{}'); } catch { throw invalido('O corpo não é um JSON válido.'); }
      if (typeof v !== 'object' || v === null || Array.isArray(v)) throw invalido('O corpo deve ser um objeto JSON.');
      return v as Record<string, unknown>;
    },
    cookie(nome) {
      for (const p of String(req.headers.cookie ?? '').split(';')) { const i = p.indexOf('='); if (i > 0 && p.slice(0, i).trim() === nome) return p.slice(i + 1).trim(); }
      return null;
    },
    gravarCookie(nome, valor, segundos = 0) {
      cookies.push(`${nome}=${valor ?? ''}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${valor === null ? 0 : segundos}${seguro ? '; Secure' : ''}`);
      res.setHeader('set-cookie', cookies);
    },
  };
}

/** Janela fixa em memória, por chave. Basta para um processo só, que é como o totem roda. */
export class Limite {
  private readonly usos = new Map<string, { n: number; ate: number }>();
  private readonly max: number; private readonly janela: number;
  constructor(max: number, janelaMs: number) { this.max = max; this.janela = janelaMs; }
  usar(chave: string) {
    const agora = Date.now();
    if (this.usos.size > 10_000) for (const [k, v] of this.usos) if (v.ate <= agora) this.usos.delete(k);
    const u = this.usos.get(chave);
    if (!u || u.ate <= agora) { this.usos.set(chave, { n: 1, ate: agora + this.janela }); return; }
    if (++u.n > this.max) throw new Erro(429, 'MUITAS_TENTATIVAS', 'Muitas tentativas seguidas. Espere um pouco e tente de novo.');
  }
  zerar(chave: string) { this.usos.delete(chave); }
}

// ── Leitura de campos ──
export function texto(v: unknown, campo: string, max: number, min = 1): string {
  if (typeof v !== 'string') throw invalido(`${campo}: informe um texto.`);
  const t = v.trim();
  if (t.length < min) throw invalido(min <= 1 ? `${campo}: preencha.` : `${campo}: use ao menos ${min} caracteres.`);
  if (t.length > max) throw invalido(`${campo}: use no máximo ${max} caracteres.`);
  return t;
}
export const opcional = (v: unknown, campo: string, max: number): string | null => (v === undefined || v === null || (typeof v === 'string' && !v.trim()) ? null : texto(v, campo, max));
export function inteiro(v: unknown, campo: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw invalido(`${campo}: informe um número inteiro entre ${min} e ${max}.`);
  return v;
}
export function logico(v: unknown, campo: string): boolean { if (typeof v !== 'boolean') throw invalido(`${campo}: use verdadeiro ou falso.`); return v; }
export function umDe<T extends string>(v: unknown, campo: string, opcoes: readonly T[]): T {
  if (!opcoes.includes(v as T)) throw invalido(`${campo}: escolha ${opcoes.join(', ')}.`);
  return v as T;
}
export function objeto(v: unknown, campo: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw invalido(`${campo}: formato inválido.`);
  return v as Record<string, unknown>;
}
