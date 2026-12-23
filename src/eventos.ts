import type { ServerResponse } from 'node:http';

type Canal = string; // `loja:<id>` (painel), `aparelho:<id>` ou `senhas:<loja>` (TV)

/** Avisos em tempo real por SSE. Só dizem "mudou": o conteúdo quem lê é a tela, com a permissão dela. */
export class Eventos {
  private readonly ouvintes = new Map<Canal, Set<ServerResponse>>();
  private readonly pulso: NodeJS.Timeout;
  constructor() {
    this.pulso = setInterval(() => { for (const s of this.ouvintes.values()) for (const r of s) r.write(': pulso\n\n'); }, 25_000);
    this.pulso.unref();
  }
  ouvir(canais: Canal | Canal[], res: ServerResponse) {
    const lista = [canais].flat();
    if (lista.some((c) => (this.ouvintes.get(c)?.size ?? 0) >= 50)) { res.writeHead(429).end(); return; }
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
    res.write('retry: 3000\n\n');
    for (const canal of lista) {
      const s = this.ouvintes.get(canal) ?? new Set(); this.ouvintes.set(canal, s); s.add(res);
      res.on('close', () => { s.delete(res); if (!s.size && this.ouvintes.get(canal) === s) this.ouvintes.delete(canal); });
    }
  }
  avisar(canal: Canal, tipo: string, dados: unknown = {}) {
    for (const r of this.ouvintes.get(canal) ?? []) r.write(`event: ${tipo}\ndata: ${JSON.stringify(dados)}\n\n`);
  }
  encerrar(canal: Canal) { for (const r of this.ouvintes.get(canal) ?? []) r.end(); }
  fechar() { clearInterval(this.pulso); for (const s of this.ouvintes.values()) for (const r of s) r.end(); }
}
