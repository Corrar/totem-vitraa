// A vitrine: o totem de verdade numa página parada, para ver o desenho em qualquer aparelho sem instalar nada.
// `node scripts/vitrine.ts` monta a pasta `vitrine/`. O cardápio é o da demonstração; pedido e Pix são de mentira.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import QRCode from 'qrcode';

const raiz = join(import.meta.dirname, '..'), saida = join(raiz, 'vitrine'), dados = mkdtempSync(join(tmpdir(), 'vitrine-'));
Object.assign(process.env, { DADOS: dados, PORT: process.env.PORT ?? '3591' });
await import('./demo.ts');
const base = `http://127.0.0.1:${process.env.PORT}`;
/** Cada um com o seu cookie: o lojista e o aparelho. */
const quem = () => { const pote = new Map<string, string>(); return async (metodo: string, caminho: string, corpo?: unknown) => { const r = await fetch(base + caminho, { method: metodo, headers: { 'x-totem': '1', cookie: [...pote].map((c) => c.join('=')).join('; '), 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined }); for (const c of r.headers.getSetCookie()) { const [n, v] = c.split(';')[0]!.split('='); if (v) pote.set(n!, v); else pote.delete(n!); } if (!r.ok) throw new Error(`${metodo} ${caminho}: ${r.status} ${await r.text()}`); return r.json() as Promise<any>; }; };
const lojista = quem(), aparelho = quem();
await lojista('POST', '/api/painel/entrar', { email: 'demo@totem.test', senha: 'demonstracao' });
const { codigo } = await aparelho('POST', '/api/vinculo', {}); await lojista('POST', '/api/painel/aparelhos', { codigo, nome: 'Vitrine' }); await aparelho('GET', '/api/vinculo');
const estado = await aparelho('GET', '/api/totem/estado'); estado.loja.pix = true; estado.loja.caixa = true;

rmSync(saida, { recursive: true, force: true }); mkdirSync(saida, { recursive: true });
for (const p of ['comum', 'fontes', 'totem', 'vidro']) if (existsSync(join(raiz, 'publico', p))) cpSync(join(raiz, 'publico', p), join(saida, p), { recursive: true });
rmSync(join(saida, 'totem', 'sw.js')); cpSync(join(dados, 'imagens'), join(saida, 'imagens'), { recursive: true });
const qr = await QRCode.toString('DEMONSTRACAO: este QR nao cobra nada', { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
writeFileSync(join(saida, 'dados.js'), `window.VITRINE = ${JSON.stringify({ estado, qr }).replaceAll('<', '\\u003c')};\ntry { Object.assign(window.VITRINE.estado.loja, JSON.parse(localStorage.getItem('vitrine-marca'))); } catch { /* navegador sem memória: fica a marca de fábrica */ }\n`);
// `/marca/`: experimentar outra identidade. O que a pessoa salva lá veste também o totem em tela cheia.
cpSync(join(import.meta.dirname, 'vitrine-marca'), join(saida, 'marca'), { recursive: true }); mkdirSync(join(saida, 'painel')); cpSync(join(raiz, 'publico', 'painel', 'estilo.css'), join(saida, 'painel', 'estilo.css'));
const pagina = join(saida, 'totem', 'index.html'), html = readFileSync(pagina, 'utf8'), app = '<script type="module" src="/totem/app.js"></script>';
if (!html.includes(app)) throw new Error('O index.html do totem mudou: ajuste a vitrine.');
writeFileSync(pagina, html.replace(app, `<script src="/dados.js"></script>\n<script src="/totem/ensaio.js"></script>\n${app}`).replace('<title>Totem</title>', '<title>Totem (demonstração)</title>\n<meta name="robots" content="noindex">'));
rmSync(dados, { recursive: true, force: true }); console.log(`Vitrine pronta em ${saida}`); process.exit(0);
