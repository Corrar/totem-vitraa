import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derivar = promisify(scrypt) as (s: string, sal: Buffer, n: number) => Promise<Buffer>;

export const token = () => randomBytes(32).toString('base64url');
/** Token aleatório longo: um hash simples basta para guardar (não há o que adivinhar). */
export const resumo = (t: string) => createHash('sha256').update(t).digest('hex');

export function iguais(a: string, b: string): boolean {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

export async function cifrarSenha(senha: string): Promise<string> {
  const sal = randomBytes(16);
  return `${sal.toString('base64url')}.${(await derivar(senha, sal, 32)).toString('base64url')}`;
}
const FALSA = `${Buffer.alloc(16).toString('base64url')}.${Buffer.alloc(32).toString('base64url')}`;
/** Sem conta, gasta o mesmo tempo: a demora não revela quais e-mails existem. */
export async function conferirSenha(senha: string, guardada: string | null): Promise<boolean> {
  const [sal, hash] = (guardada ?? FALSA).split('.').map((x) => Buffer.from(x, 'base64url'));
  return timingSafeEqual(await derivar(senha, sal, 32), hash) && guardada !== null;
}

export class Cofre {
  private readonly chave: Buffer;
  constructor(chave: Buffer) { this.chave = chave; }
  selar(texto: string): string {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.chave, iv);
    const corpo = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
    return `s1.${Buffer.concat([iv, c.getAuthTag(), corpo]).toString('base64url')}`;
  }
  abrir(selado: string): string {
    const b = Buffer.from(selado.replace(/^s1\./, ''), 'base64url');
    const d = createDecipheriv('aes-256-gcm', this.chave, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    try { return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); } catch {
      throw new Error('Não consegui abrir um segredo guardado: a CHAVE_SEGREDOS mudou. Informe o segredo de novo no painel.');
    }
  }
}
