import { invalido } from './http.ts';

export interface LinhaPlanilha { linha: number; nome: string; preco: number; categoria: string | null; codigo: string | null; descricao: string }

export interface ProblemaPlanilha { linha: number; motivo: string; nome?: string; codigo?: string }

const simples = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const COLUNAS: Record<string, string[]> = {
  nome: ['nome', 'produto', 'nomedoproduto', 'item', 'descricaodoproduto'], preco: ['preco', 'valor', 'precodevenda', 'precovenda', 'valorvenda', 'valordevenda', 'precounitario', 'vlvenda'],
  categoria: ['categoria', 'grupo', 'secao', 'departamento', 'setor'], codigo: ['codigodebarras', 'codbarras', 'ean', 'gtin', 'codigobarras', 'codigo', 'cod', 'sku'], descricao: ['descricao', 'detalhes', 'observacao', 'complemento'],
};

/** "R$ 1.234,50", "12,9", "12.90" e "1.234" (mil) → centavos. `null` quando não é um preço. */
export function lerPreco(texto: string): number | null {
  let t = texto.replace(/r\$|\s|\u00a0/gi, '');
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const v = t.lastIndexOf(','), p = t.lastIndexOf('.');
  if (v >= 0 && p >= 0) t = v > p ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (v >= 0) t = t.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const [int, dec = ''] = t.split('.');
  if (int.length > 8 || dec.replace(/0+$/, '').length > 2) return null;
  return Number(int) * 100 + Number(dec.slice(0, 2).padEnd(2, '0'));
}

function separar(texto: string, sep: string): string[][] {
  const linhas: string[][] = []; let campo = ''; let linha: string[] = []; let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) { if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += c; } else if (c === '"' && campo === '') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; } else if (c === '\n') { linha.push(campo); linhas.push(linha); linha = []; campo = ''; } else if (c !== '\r') campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

/** Planilha exportada do Excel, do LibreOffice ou do PDV: UTF-8 ou Windows-1252, com `;`, `,` ou tab. */
export function lerPlanilha(bytes: Buffer): { linhas: LinhaPlanilha[]; problemas: ProblemaPlanilha[] } {
  if (bytes.subarray(0, 2).toString('latin1') === 'PK') throw invalido('Este arquivo é do Excel (.xlsx). Salve como CSV e envie de novo.');
  let texto: string;
  try { texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { texto = new TextDecoder('windows-1252').decode(bytes); }
  texto = texto.replace(/^\ufeff/, '');
  const primeira = texto.split(/\r?\n/, 1)[0];
  const sep = [';', '\t', ','].map((s) => [s, primeira.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const [cabecalho, ...resto] = separar(texto, sep);
  const titulos = (cabecalho ?? []).map(simples);
  const onde = Object.fromEntries(Object.entries(COLUNAS).map(([k, nomes]) => [k, nomes.map((n) => titulos.indexOf(n)).find((i) => i >= 0) ?? -1]));
  // PDV que chama o nome do produto de "Descrição" e não tem coluna "Nome".
  if (onde.nome < 0 && onde.descricao >= 0) { onde.nome = onde.descricao; onde.descricao = -1; }
  if (onde.nome < 0 || onde.preco < 0) throw invalido('A primeira linha da planilha precisa ter as colunas Nome e Preço. Também leio Categoria, Código de barras e Descrição.');
  const linhas: LinhaPlanilha[] = []; const problemas: ProblemaPlanilha[] = []; const codigos = new Set<string>();
  resto.forEach((campos, i) => {
    const linha = i + 2;
    if (campos.every((c) => !c.trim())) return;
    const de = (k: string) => (onde[k] >= 0 ? (campos[onde[k]] ?? '').trim() : '');
    const nome = de('nome'), preco = lerPreco(de('preco')), codigo = de('codigo') || null;
    const motivo = !nome ? 'sem nome' : nome.length > 120 ? 'nome com mais de 120 letras' : preco === null ? `preço inválido: “${de('preco')}”` : preco > 99_999_999 ? `preço alto demais: “${de('preco')}”`
      : codigo && /^\d(?:[.,]\d+)?e\+?\d+$/i.test(codigo) ? `o Excel estragou o código de barras (“${codigo}”): formate a coluna como Texto e exporte de novo`
        : codigo && codigo.length > 40 ? 'código com mais de 40 caracteres' : codigo && codigos.has(codigo) ? `código ${codigo} repetido na planilha` : null;
    if (motivo) { problemas.push({ linha, motivo, nome: nome || undefined, codigo: codigo ?? undefined }); return; }
    if (codigo) codigos.add(codigo);
    linhas.push({ linha, nome, preco: preco!, categoria: de('categoria').slice(0, 60) || null, codigo, descricao: de('descricao').slice(0, 300) });
  });
  if (linhas.length > 20_000) throw invalido('A planilha tem mais de 20.000 produtos.');
  return { linhas, problemas };
}
