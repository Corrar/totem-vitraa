// Requisições para endereços que o LOJISTA digitou (o PDV dele). Sem cuidado, seria uma porta para a
// rede interna do servidor: o endereço é conferido depois de resolvido o nome, na própria conexão, e
// redirecionamento não é seguido.
import { lookup as resolverNome } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';

const sempre = new BlockList(); const local = new BlockList();
for (const [ip, n] of [['0.0.0.0', 8], ['169.254.0.0', 16], ['192.0.0.0', 24], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) sempre.addSubnet(ip, n, 'ipv4');
for (const [ip, n] of [['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['2002::', 16]] as const) sempre.addSubnet(ip, n, 'ipv6');
sempre.addAddress('::', 'ipv6'); sempre.addAddress('fd00:ec2::254', 'ipv6');
for (const [ip, n] of [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['127.0.0.0', 8], ['100.64.0.0', 10]] as const) local.addSubnet(ip, n, 'ipv4');
local.addAddress('::1', 'ipv6'); local.addSubnet('fc00::', 7, 'ipv6');

export function enderecoProibido(ip: string, permitirLocal: boolean): string | null {
  const familia = isIP(ip) === 6 ? 'ipv6' : 'ipv4';
  if (!isIP(ip) || sempre.check(ip, familia)) return 'Este endereço não pode ser usado.';
  if (!permitirLocal && local.check(ip, familia)) return 'Este endereço é da rede interna. Para usar um PDV na rede da loja, ligue PERMITIR_REDE_LOCAL=1 no servidor do totem.';
  return null;
}

export class FalhaDeSaida extends Error {
  /** `true`: a conexão abriu, então o PDV pode ter recebido e processado o pedido. */
  readonly talvezRecebido: boolean;
  /** `true`: tentar de novo não resolve (endereço proibido ou inválido). */
  readonly definitiva: boolean;
  constructor(m: string, talvezRecebido: boolean, definitiva = false) { super(m); this.talvezRecebido = talvezRecebido; this.definitiva = definitiva; }
}

export function conferirUrl(texto: string): URL {
  let u: URL;
  try { u = new URL(texto); } catch { throw new FalhaDeSaida('Endereço inválido. Exemplo: https://meupdv.com.br/api/pedidos', false, true); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new FalhaDeSaida('Use um endereço que comece com https:// ou http://', false, true);
  if (u.username || u.password) throw new FalhaDeSaida('Não coloque usuário e senha no endereço: use o campo de autenticação.', false, true);
  return u;
}

export interface Pedida { metodo: 'GET' | 'POST'; cabecalhos?: Record<string, string>; corpo?: string; tempoMs?: number; maxBytes?: number; permitirLocal: boolean }
export interface Retorno { status: number; texto: string }

export async function requisitar(endereco: string, p: Pedida): Promise<Retorno> {
  const u = conferirUrl(endereco);
  const literal = u.hostname.replace(/^\[|\]$/g, '');
  if (isIP(literal)) { const m = enderecoProibido(literal, p.permitirLocal); if (m) throw new FalhaDeSaida(m, false, true); }
  return new Promise((ok, falhar) => {
    let conectou = false; let proibido: string | null = null; let fim = false;
    const erro = (m: string) => { if (fim) return; fim = true; clearTimeout(prazo); falhar(new FalhaDeSaida(proibido ?? m, conectou, proibido !== null)); req.destroy(); };
    const req = (u.protocol === 'https:' ? https : http).request(u, {
      method: p.metodo, agent: false,
      headers: { accept: 'application/json', 'user-agent': 'totem-livre', ...(p.corpo === undefined ? {} : { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(p.corpo) }), ...p.cabecalhos },
      lookup: (nome, opcoes, cb) => resolverNome(nome, { ...opcoes, all: true }, (e, lista) => {
        if (e) return (cb as (e: Error) => void)(e);
        proibido = lista.map((a) => enderecoProibido(a.address, p.permitirLocal)).find(Boolean) ?? null;
        if (proibido) return (cb as (e: Error) => void)(new Error(proibido));
        if ((opcoes as { all?: boolean }).all) (cb as unknown as (e: null, l: typeof lista) => void)(null, lista);
        else (cb as (e: null, a: string, f: number) => void)(null, lista[0].address, lista[0].family);
      }),
    }, (res) => {
      const partes: Buffer[] = []; let n = 0;
      res.on('data', (b: Buffer) => { n += b.length; if (n > (p.maxBytes ?? 1024 * 1024)) erro('A resposta do PDV é grande demais.'); else partes.push(b); });
      res.on('end', () => { if (fim) return; fim = true; clearTimeout(prazo); ok({ status: res.statusCode ?? 0, texto: Buffer.concat(partes).toString('utf8') }); });
      res.on('aborted', () => erro('A conexão com o PDV caiu no meio da resposta.'));
      res.on('error', () => erro('A conexão com o PDV caiu no meio da resposta.'));
    });
    const prazo = setTimeout(() => erro('O PDV não respondeu a tempo.'), p.tempoMs ?? 10_000);
    req.on('socket', (s) => s.on(u.protocol === 'https:' ? 'secureConnect' : 'connect', () => { conectou = true; }));
    req.on('error', (e: NodeJS.ErrnoException) => erro(e.code === 'ENOTFOUND' ? `Não achei o endereço ${u.hostname}.` : e.code === 'ECONNREFUSED' ? 'O PDV recusou a conexão. Ele está ligado?' : /CERT|SSL|TLS/i.test(`${e.code}${e.message}`) ? 'O certificado de segurança do PDV não é válido.' : 'Não consegui falar com o PDV.'));
    req.end(p.corpo);
  });
}
