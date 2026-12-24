import { createServer, type IncomingMessage, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { type App, criarApp } from '../src/app.ts';
import { lerConfig } from '../src/config.ts';

export class Cliente {
  readonly base: string; cookies = new Map<string, string>();
  constructor(base: string) { this.base = base; }
  async chamar(metodo: string, caminho: string, corpo?: unknown, cabecalhos: Record<string, string> = { 'x-totem': '1' }): Promise<{ status: number; json: any }> {
    const bruto = corpo instanceof Uint8Array;
    const r = await fetch(this.base + caminho, { method: metodo, redirect: 'manual', headers: { ...cabecalhos, cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') }, body: corpo === undefined ? undefined : bruto ? corpo as BodyInit : JSON.stringify(corpo) });
    for (const c of r.headers.getSetCookie()) { const [par] = c.split(';'); const i = par.indexOf('='); if (/Max-Age=0/.test(c)) this.cookies.delete(par.slice(0, i)); else this.cookies.set(par.slice(0, i), par.slice(i + 1)); }
    const t = await r.text(); let json: any = null; try { json = JSON.parse(t); } catch { json = t; }
    return { status: r.status, json };
  }
  async ok(metodo: string, caminho: string, corpo?: unknown): Promise<any> { const r = await this.chamar(metodo, caminho, corpo); if (r.status !== 200) throw new Error(`${metodo} ${caminho}: ${r.status} ${JSON.stringify(r.json)}`); return r.json; }
}
export interface Ambiente { app: App; base: string; pasta: string; cliente(): Cliente; loja(nome?: string): Promise<Cliente>; aparelho(painel: Cliente, nome?: string): Promise<Cliente>; reabrir(): Promise<void>; fim(): Promise<void> }

export async function subir(env: Record<string, string> = {}, rodadas = false): Promise<Ambiente> {
  const pasta = mkdtempSync(join(tmpdir(), 'totem-'));
  const cfg = lerConfig({ DADOS: pasta, CODIGO_INSTALACAO: 'instalar', PERMITIR_REDE_LOCAL: '1', PORT: '0', ...env });
  const a = { pasta } as Ambiente;
  const abrir = async () => { a.app = criarApp(cfg, { rodadas }); await new Promise<void>((ok) => a.app.servidor.listen(0, '127.0.0.1', ok)); a.base = `http://127.0.0.1:${(a.app.servidor.address() as AddressInfo).port}`; };
  await abrir();
  a.cliente = () => new Cliente(a.base);
  a.loja = async (nome = 'Loja') => { const c = a.cliente(); await c.ok('POST', '/api/painel/cadastro', { codigoInstalacao: 'instalar', nome, email: `${randomUUID()}@loja.test`, senha: 'senha-bem-longa' }); return c; };
  a.aparelho = async (painel, nome = 'Entrada') => {
    const t = a.cliente(); const { codigo } = await t.ok('POST', '/api/vinculo', {});
    await painel.ok('POST', '/api/painel/aparelhos', { codigo, nome }); const r = await t.ok('GET', '/api/vinculo');
    if (r.situacao !== 'vinculado') throw new Error('não vinculou'); return t;
  };
  a.reabrir = async () => { await a.app.parar(); await abrir(); };
  a.fim = async () => { await a.app.parar(); rmSync(pasta, { recursive: true, force: true }); };
  return a;
}
/** PDV de mentira: guarda o que recebeu e responde o que o teste mandar. */
export async function pdv(responder: (r: { metodo: string; caminho: string; corpo: any; bruto: string; req: IncomingMessage }) => { status?: number; json?: unknown; texto?: string } | 'cair' | 'mudo' | Promise<{ status?: number; json?: unknown } | 'cair'>) {
  const recebidos: { metodo: string; caminho: string; corpo: any; bruto: string; req: IncomingMessage }[] = [];
  const s: Server = createServer(async (req, res) => {
    let bruto = ''; for await (const p of req) bruto += p;
    const r = { metodo: req.method!, caminho: req.url!, corpo: bruto ? JSON.parse(bruto) : null, bruto, req }; recebidos.push(r);
    const x = await responder(r);
    if (x === 'cair') { req.socket.destroy(); return; } if (x === 'mudo') return;
    res.writeHead(x.status ?? 200, { 'content-type': 'application/json' }).end('texto' in x ? x.texto as string : JSON.stringify(x.json ?? {}));
  });
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, recebidos, fim: () => new Promise<void>((ok) => { s.closeAllConnections(); s.close(() => ok()); }) };
}
export const uuid = () => randomUUID();
export async function ate(f: () => Promise<boolean> | boolean, ms = 5_000) { const fim = Date.now() + ms; while (Date.now() < fim) { if (await f()) return; await new Promise((ok) => setTimeout(ok, 25)); } throw new Error('não aconteceu a tempo'); }
/** A conferência do Pix espera uns segundos entre uma e outra; o teste não. */
export const esquecerConferencia = (app: App) => (app.pedidos as unknown as { conferidos: Map<string, number> }).conferidos.clear();
