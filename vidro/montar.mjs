// Junta as peças num arquivo só, pronto para o navegador: node montar.mjs (depois de npm install aqui dentro).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { marcaDasFontes } from './fontes.mjs';

const aqui = import.meta.dirname, saida = `${aqui}/../publico/vidro`; mkdirSync(saida, { recursive: true });
const CREDITO = '/*! Liquid Glass UI (github.com/bilalgursen/liquid-glass) (c) 2026 Bilal Abdullah Gursen, MIT. React, MIT. UI SDK, Apache-2.0. Textos das licencas em /vidro/LICENCAS.txt */';
const r = await build({ entryPoints: [`${aqui}/ilhas.tsx`], outfile: `${saida}/ilhas.js`, bundle: true, format: 'esm', minify: true, target: 'es2022', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, legalComments: 'none', banner: { js: `${CREDITO}\n// fontes ${marcaDasFontes()}` }, metafile: true });
execFileSync(`${aqui}/node_modules/.bin/tailwindcss`, ['-i', `${aqui}/estilo.css`, '-o', `${saida}/ilhas.css`, '--minify'], { cwd: aqui, stdio: ['ignore', 'ignore', 'inherit'] });

// O kit põe folhas de estilo na página. A política de segurança do totem não aceita estilo solto: libera só estas, pela impressão digital.
const lidas = await build({ stdin: { contents: `import { renderToStaticMarkup as m } from 'react-dom/server'; import { GlassStyles } from './liquid-glass/glass-layer'; import { GlassCounter } from './liquid-glass/glass-counter'; import { SWEEP_CSS } from './liquid-glass/glass-sweep';
  const css = (x) => /<style[^>]*>([\\s\\S]*?)<\\/style>/.exec(m(x))[1]; export default ['', css(<GlassStyles />), css(<GlassCounter value={1} />), SWEEP_CSS];`, resolveDir: aqui, loader: 'tsx' }, bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, banner: { js: "import { createRequire } from 'node:module'; const require = createRequire('/');" } });
const folhas = (await import(`data:text/javascript;base64,${Buffer.from(lidas.outputFiles[0].text).toString('base64')}`)).default;
writeFileSync(`${aqui}/../src/vidro.ts`, `// Feito por vidro/montar.mjs: não mude à mão. As folhas de estilo que as peças de vidro põem na página, pela impressão digital.\nexport const ESTILOS_DO_VIDRO = [\n${folhas.map((f) => `  "'sha256-${createHash('sha256').update(f).digest('base64')}'",`).join('\n')}\n];\n`);

// A vitrine da Vercel usa a mesma política.
const vercel = `${aqui}/../vercel.json`, v = JSON.parse(readFileSync(vercel, 'utf8')); const regra = v.headers[0].headers.find((h) => h.key === 'Content-Security-Policy');
regra.value = `${regra.value.replace(/; style-src[^;]*/, '')}; style-src 'self' ${folhas.map((f) => `'sha256-${createHash('sha256').update(f).digest('base64')}'`).join(' ')}`; writeFileSync(vercel, `${JSON.stringify(v, null, 2)}\n`);
const usadas = Object.keys(r.metafile.inputs).filter((f) => f.includes('liquid-glass/'));
if (process.argv.includes('--usadas')) console.log(usadas.join('\n'));
console.log(`${(readFileSync(`${saida}/ilhas.js`).length / 1024).toFixed(0)} KB de código, ${(readFileSync(`${saida}/ilhas.css`).length / 1024).toFixed(0)} KB de estilo, marca ${createHash('sha256').update(readFileSync(`${saida}/ilhas.js`)).digest('hex').slice(0, 8)}`);
// As licenças andam junto com o código, como cada uma pede.
const licenca = (nome, arquivo) => `${'='.repeat(20)} ${nome} ${'='.repeat(20)}\n\n${readFileSync(`${aqui}/${arquivo}`, 'utf8').trim()}\n`;
writeFileSync(`${saida}/LICENCAS.txt`, [licenca('Liquid Glass UI (github.com/bilalgursen/liquid-glass)', 'liquid-glass/LICENSE'), licenca('React, React DOM, Scheduler', 'node_modules/react/LICENSE'), licenca('@ui-sdk/core, @ui-sdk/react', 'node_modules/@ui-sdk/core/LICENSE'), `${'='.repeat(20)} Trechos citados dentro do Liquid Glass UI ${'='.repeat(20)}\n\n${usadas.flatMap((f) => [...readFileSync(`${aqui}/${f}`, 'utf8').matchAll(/\/\*[\s\S]*?\*\//g)].filter((m) => /MIT License|Permission is hereby granted|licen[cs]ed under/i.test(m[0])).map((m) => `${f}\n${m[0]}\n`)).join('\n')}`].join('\n'));
