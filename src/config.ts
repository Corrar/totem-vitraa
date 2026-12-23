import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export interface Config {
  porta: number;
  pastaDados: string;
  chaveSegredos: Buffer;
  codigoInstalacao: string;
  permitirRedeLocal: boolean;
  proxies: number;
  urlPublica: string | null;
  mercadoPagoUrl: string;
  pixMinutos: number;
  fuso: string;
}

function inteiro(env: NodeJS.ProcessEnv, nome: string, padrao: number, min: number, max: number): number {
  const texto = env[nome]?.trim();
  if (!texto) return padrao;
  const n = Number(texto);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${nome} deve ser um número inteiro entre ${min} e ${max}.`);
  return n;
}

/** Segredo que o operador não informou: nasce uma vez e fica num arquivo que só o dono lê. */
function segredoEmArquivo(pasta: string, nome: string, gerar: () => string): string {
  const caminho = join(pasta, nome);
  if (existsSync(caminho)) return readFileSync(caminho, 'utf8').trim();
  const valor = gerar();
  writeFileSync(caminho, valor + '\n', { mode: 0o600, flag: 'wx' });
  return valor;
}

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const pastaDados = resolve(env.DADOS?.trim() || 'dados');
  mkdirSync(join(pastaDados, 'imagens'), { recursive: true, mode: 0o700 });
  const chave = env.CHAVE_SEGREDOS?.trim() || segredoEmArquivo(pastaDados, 'chave-segredos', () => randomBytes(32).toString('hex'));
  if (!/^[0-9a-f]{64}$/i.test(chave)) throw new Error('CHAVE_SEGREDOS deve ter 64 caracteres hexadecimais (gere com: openssl rand -hex 32).');
  const fuso = env.FUSO?.trim() || 'America/Sao_Paulo';
  try { new Intl.DateTimeFormat('pt-BR', { timeZone: fuso }); } catch { throw new Error(`FUSO desconhecido: ${fuso}.`); }
  return {
    porta: inteiro(env, 'PORT', 3500, 0, 65535),
    pastaDados,
    chaveSegredos: Buffer.from(chave, 'hex'),
    codigoInstalacao: env.CODIGO_INSTALACAO?.trim() || segredoEmArquivo(pastaDados, 'codigo-instalacao', () => randomBytes(6).toString('hex')),
    permitirRedeLocal: env.PERMITIR_REDE_LOCAL === '1',
    proxies: inteiro(env, 'PROXIES', 0, 0, 5),
    urlPublica: env.URL_PUBLICA?.trim().replace(/\/+$/, '') || null,
    mercadoPagoUrl: (env.MERCADOPAGO_URL?.trim() || 'https://api.mercadopago.com').replace(/\/+$/, ''),
    pixMinutos: inteiro(env, 'PIX_MINUTOS', 5, 1, 25),
    fuso,
  };
}
