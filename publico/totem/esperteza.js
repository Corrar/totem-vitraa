// O que o totem decide sozinho, sem depender da tela: achar o produto digitado errado e escolher o que sugerir.
export const simples = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Como soa em português: "chesse", "xis", "assai" e "açaí" ficam perto do que a pessoa quis dizer. */
export const som = (s) => simples(s.toLowerCase().replace(/ç/g, 's')).replace(/ch|sh/g, 'x').replace(/ph/g, 'f').replace(/qu(?=[ei])|k/g, 'c').replace(/c(?=[ei])/g, 's').replace(/g(?=[ei])/g, 'j').replace(/lh/g, 'li').replace(/h/g, '').replace(/y/g, 'i').replace(/w/g, 'v').replace(/z/g, 's').replace(/([a-z])\1+/g, '$1');

/** Trocas, faltas, sobras e letras invertidas para `a` virar o começo de `b`. Para em `max`. */
function erros(a, b, max) {
  let antes = null, atual = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const novo = [i];
    for (let j = 1; j <= b.length; j++) {
      novo[j] = Math.min(atual[j] + 1, novo[j - 1] + 1, atual[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) novo[j] = Math.min(novo[j], antes[j - 2] + 1);
    }
    if (Math.min(...novo) > max) return max + 1;
    antes = atual; atual = novo;
  }
  return Math.min(...atual);
}
const palavras = (s) => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
export function procurar(produtos, categorias, busca, max = 24) {
  const termos = palavras(busca); if (simples(busca.trim()).length < 2) return [];
  const nomeCat = new Map(categorias.map((c) => [c.id, c.nome])); const achados = [];
  for (const [ordem, p] of produtos.entries()) {
    const nome = palavras(p.nome), resto = palavras(`${p.descricao} ${nomeCat.get(p.categoria) ?? ''} ${(p.etiquetas ?? []).join(' ')}`); let nota = 0;
    for (const termo of termos) {
      const t = simples(termo), s = som(termo); let melhor = 9;
      for (const [lista, extra] of [[nome, 0], [resto, 2]]) for (const w of lista) {
        const x = simples(w); if (x.startsWith(t)) melhor = Math.min(melhor, extra); else if (x.includes(t)) melhor = Math.min(melhor, extra + 1); else if (s.length >= 3 && som(w).startsWith(s)) melhor = Math.min(melhor, extra + 1.5);
        else if (s.length >= 4) { const folga = s.length >= 7 ? 2 : 1; const e = erros(s, som(w), folga); if (e <= folga) melhor = Math.min(melhor, extra + 2 + e); }
      }
      if (melhor === 9) { nota = -1; break; } nota += melhor;
    }
    if (nota >= 0) achados.push({ p, nota: nota + (p.disponivel ? 0 : 1), ordem });
  }
  // Se alguém digitou certo, os parecidos só atrapalham.
  const exato = achados.some((a) => a.nota < 2 * termos.length);
  return achados.filter((a) => !exato || a.nota < 3 * termos.length).sort((a, b) => a.nota - b.nota || a.ordem - b.ordem).slice(0, max).map((a) => a.p);
}

/** O que dá para pedir "sem", tirado da descrição ("Pão, hambúrguer, queijo e alface"). Só vale se a descrição for mesmo uma lista de ingredientes. */
export function tiraveis(descricao) {
  const partes = (descricao ?? '').replace(/[.!].*$/s, '').split(/,|;|\+|\s(?:e|com)\s/i).map((x) => x.trim().toLowerCase().replace(/ (n[ao]s?|d[ao]s?|em|ao|à) .*/, '')).filter(Boolean); if (partes.length < 3) return [];
  return [...new Set(partes)].filter((x) => x.length > 2 && x.length <= 20 && x.split(/\s+/).length <= 3 && !/\d|^(p[ãa]o|hamb|blend|burger|carne|massa|bife|feito|servid|acompanha|por[çc])/.test(x)).slice(0, 6);
}
/** O que costuma ir junto e ainda falta no pedido: uma coisa de cada seção que a pessoa não escolheu, nunca o que ela acabou de tirar.
 *  Em comida, quem já tem bebida não precisa de outra; em loja de varejo, o que se aprendeu vale também dentro da mesma seção. */
export function sugerir(est, itens, valor, max = 3, recusados = new Set()) {
  const na = new Set(itens.map((i) => i.produtoId)); const por = new Map(est.produtos.map((p) => [p.id, p])); const cats = new Set([...na].map((id) => por.get(id)?.categoria));
  const pontos = new Map(); for (const id of na) (est.combina?.[id] ?? []).forEach((x, n) => pontos.set(x, (pontos.get(x) ?? 0) + 5 - n));
  const aprendidos = [...pontos].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const serve = (id) => { const p = por.get(id); return p?.disponivel && p.preco > 0 && !na.has(id) && !recusados.has(id); };
  const vitrine = [...est.produtos.filter((p) => p.destaque).map((p) => p.id), ...(est.populares ?? [])].filter((id) => serve(id) && !cats.has(por.get(id).categoria) && por.get(id).preco <= valor);
  if (est.loja?.modo !== 'comida') return [...new Set([...aprendidos.filter(serve), ...vitrine])].slice(0, max);
  const vistas = new Set(cats), saem = []; for (const id of [...aprendidos.filter((x) => serve(x) && por.get(x).preco <= valor), ...vitrine]) { const c = por.get(id).categoria; if (!vistas.has(c)) { vistas.add(c); saem.push(id); } }
  // Sobrou lugar: o mais barato de cada seção que ainda não apareceu, para a sobremesa também ter vez.
  for (const p of [...est.produtos].sort((a, b) => a.preco - b.preco)) if (serve(p.id) && p.preco <= valor && p.imagem && !vistas.has(p.categoria)) { vistas.add(p.categoria); saem.push(p.id); }
  // Cardápio de poucas seções: melhor duas do mesmo tipo do que uma só; e, sem mais nada, vale o que se aprendeu.
  const mais = [...aprendidos, ...vitrine].filter((id) => serve(id) && por.get(id).preco <= valor && !saem.includes(id)); for (const id of mais) if (saem.length < 2 && !cats.has(por.get(id).categoria)) saem.push(id);
  if (!saem.length) saem.push(...mais);
  return saem.slice(0, max);
}

const DIAS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** A mesma conta de `src/horario.ts`, para o totem saber sem internet se a loja está aberta (o teste compara as duas). */
export function dentro(janelas, fuso, ms) {
  if (!janelas?.length) return true;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: fuso, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(ms).map((x) => [x.type, x.value]));
  const dia = DIAS.indexOf(p.weekday), minuto = Number(p.hour) * 60 + Number(p.minute), ontem = (dia + 6) % 7;
  return janelas.some((j) => (j.de < j.ate ? j.dias.includes(dia) && minuto >= j.de && minuto < j.ate : (j.dias.includes(dia) && minuto >= j.de) || (j.dias.includes(ontem) && minuto < j.ate)));
}
