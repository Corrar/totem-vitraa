// Tira da biblioteca icons-d2 (https://icons.d2studio.dev) só os desenhos que o totem usa e escreve publico/totem/icones.js.
// Uso: npm pack @icons-d2/svg, abra o pacote numa pasta e rode: node scripts/icones.ts <pasta>/package
import { readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';

const pacote = process.argv[2]; if (!pacote) { console.error('Diga a pasta do pacote @icons-d2/svg.'); process.exit(1); }
const atributos = (a: string) => Object.fromEntries([...a.matchAll(/([a-z-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v])) as Record<string, string>;
const caminhos = (familia: string, nome: string) => [...readFileSync(join(pacote, familia, 'svg', `${nome}.svg`), 'utf8').matchAll(/<path ([^>]*?)\/>/g)].map(([, a]) => atributos(a!));
// O que vem de fora entra na página como desenho: só passa o que é traço de SVG.
const d = (p: Record<string, string>) => { if (!/^[MmLlHhVvCcSsQqTtAaZz0-9 .,-]+$/.test(p.d ?? '')) throw new Error(`Traço estranho: ${p.d}`); return p.d!; };
const linha = (nome: string) => caminhos('vadivam', nome).map((p) => `<path d="${d(p)}"/>`).join('');

// Botões: Vadivam, traço na cor do texto.
const ICONES = { seta: 'arrow-right', volta: 'arrow-left', desce: 'arrow-down', vai: 'chevron-right', sobe: 'chevron-up', certo: 'check', fecha: 'x', apaga: 'delete', mais: 'plus', menos: 'minus', lixo: 'trash', lapis: 'pencil', cupom: 'ticket-percent', relogio: 'clock', contraste: 'contrast', alcance: 'arrow-down-to-line', letra: 'a-large-small', ouvir: 'volume-2', dedo: 'pointer', sacola: 'shopping-bag', busca: 'search', recado: 'message-square-text', trocar: 'settings-2', desfaz: 'undo-2', pessoa: 'user' };
// Blocos de escolha: os mesmos traços, grandes.
const TRACOS = { bandeja: 'utensils', sacola: 'shopping-bag', pix: 'scan-qr-code' };
// Figuras de produto: Sticker, sem o recorte branco, a sombra e as estrelinhas, e nas cores da loja. A cor dita é a do corpo; as outras viram a clara.
const FIGURAS: Record<string, [string, string]> = {
  burger: ['burger', '#ff9563'], sanduiche: ['sandwich', '#5bc6ff'], pizza: ['pizza', '#ffd43b'], salgado: ['dumpling', '#ff9563'], copo: ['cup-soda', '#ff6fb5'], cerveja: ['beer', '#3fdda4'], cafe: ['coffee', '#ff9563'], sorvete: ['ice-cream', '#ff9563'],
  bolo: ['cake', '#ff6fb5'], doce: ['candy', '#ff6fb5'], salada: ['salad', '#3fdda4'], acai: ['laddoo', '#5bc6ff'], prato: ['utensils', '#3fdda4'], frango: ['drumstick', '#a98bff'], pao: ['bread', '#ff9563'], camisa: ['shirt', '#ff6fb5'], caixa: ['package', '#5bc6ff'],
  estrela: ['star', '#ffd43b'], sacola: ['shopping-bag', '#a98bff'], loja: ['store', '#ffd43b'], pix: ['qr-code', '#ffd43b'], registradora: ['cash-register', '#3fdda4'], carne: ['beef', '#ff6fb5'],
};
const ESCURO = '#1d1530';
const figura = ([nome, corpo]: [string, string]) => {
  const texto = readFileSync(join(pacote, 'sticker', 'svg', `${nome}.svg`), 'utf8'), base = caminhos('sticker', nome).find((p) => p.id); // corpo repetido: vem uma vez em <defs> e é usado com <use>
  return [...texto.matchAll(/<(path|use) ([^>]*?)\/>/g)].map(([, tipo, a]) => {
    const p = atributos(a!); if (p.id || p['fill-opacity'] || p['stroke-opacity'] === '.3') return ''; // a definição, a sombra e o recorte
    const cor = (c: string, l = '') => `${l}${c === ESCURO ? 'b' : c === '#fff' ? 'c' : c === corpo ? 'a' : 'd'}`;
    if (tipo === 'use') return `<path class="${cor(base!.fill!)}" d="${d(base!)}"/>`;
    if (p.fill && !p.stroke && !p['fill-rule']) return ''; // cheia, solta e sem contorno: é estrelinha
    return `<path class="${[p.fill && cor(p.fill), p.stroke && cor(p.stroke, 'l')].filter(Boolean).join(' ')}"${p.stroke ? ` stroke-width="${Number(p['stroke-width'] ?? 1)}"` : ''}${p['fill-rule'] ? ' fill-rule="evenodd"' : ''} d="${d(p)}"/>`;
  }).join('');
};
// O que o Sticker não tem: o traço do Vadivam, cheio, no tamanho das outras, com um brilho nosso; no ovo, a clara é branca.
const CHEIAS = { lata: ['can-soda', 'M8.5 9v2.5'], garrafa: ['bottle-wine', 'M9.3 12.3v.8'], pudim: ['dessert', 'M9.3 8.8q.5-1.3 1.7-1.7'], pata: ['paw-print', 'M9.5 17.5q.5-1.3 1.3-1.9'], bacon: ['bacon', ''], ovo: ['egg-fried', ''], queijo: ['cheese', ''] };
const cheia = ([nome, brilho]: [string, string]) => `<g transform="translate(2.25 2.25) scale(.79)">${caminhos('vadivam', nome).map((p, i) => `<path class="${nome === 'egg-fried' && !i ? 'c' : 'a'} lb" stroke-width="2" d="${d(p)}"/>`).join('')}${brilho && `<path class="lc" stroke-width="1.3" d="${brilho}"/>`}</g>`;

const mapa = (o: Record<string, unknown>, f: (x: never) => string) => Object.entries(o).map(([k, v]) => `  ${k}: '${f(v as never)}',`).join('\n');
const licenca = readFileSync(join(pacote, 'LICENSE-ICONS.md'), 'utf8').split('Copyright (c) Praveen Juge')[1]!.split('```')[0]!.trim();
const registradora = caminhos('sticker', 'cash-register').filter((p) => p.stroke === ESCURO).map((p) => `<path d="${d(p)}"/>`).join(''), acesso = caminhos('sticker', 'accessibility').filter((p) => p.stroke === ESCURO).map((p) => `<path d="${d(p)}"/>`).join('');
const maior = (x: string, grossura: number) => `<g transform="translate(-2.84 -2.84) scale(1.263)" stroke-width="${grossura}">${x}</g>`; // do quadro do Sticker para o do Vadivam, sem engrossar o traço
writeFileSync(join(import.meta.dirname, '../publico/totem/icones.js'), `// Feito por scripts/icones.ts com desenhos da biblioteca icons-d2 (https://icons.d2studio.dev). Não mexa à mão: mude lá e rode de novo.
/*
Vadivam, Copyright (c) Praveen Juge (https://github.com/praveenjuge/vadivam)
withicons Sticker, Copyright (c) 2026 with icons contributors (https://github.com/withevergrow/withicons); recolorido, sem recorte, sombra e estrelinhas
MIT License

${licenca}
*/
export const ICONES = {
${mapa(ICONES, linha)}
  acesso: '${maior(acesso, 1.6)}',
};
export const TRACOS = {
${mapa(TRACOS, linha)}
  registradora: '${maior(registradora, 1.35)}',
};
export const FIGURAS = {
${mapa(FIGURAS, figura)}
${mapa(CHEIAS, cheia)}
};
`);
