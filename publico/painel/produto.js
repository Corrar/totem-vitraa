// O formulário do produto: o que vende primeiro (foto, nome, preço), e o que é raro guardado em "Mais opções".
import { $, api, html, pintar, tirarFundo } from '/comum/util.js';
import { comoTexto } from '/comum/identidade.js';
import { ICONES } from '/totem/icones.js';
import { abrir, avisar, campo, confirmar, emCentavos, emReais, fechar, formulario, icone, janela, lista, marca } from '/painel/pecas.js';

const P = '/api/painel/', NOVA = 'nova', CAMERA = '<path d="M9 4h6l1.5 2.5H19a2.5 2.5 0 0 1 2.5 2.5v8.5A2.5 2.5 0 0 1 19 20H5a2.5 2.5 0 0 1-2.5-2.5V9A2.5 2.5 0 0 1 5 6.5h2.5ZM15.5 13a3.5 3.5 0 1 1-7 0a3.5 3.5 0 0 1 7 0"/>';

// ── Adicionais e escolhas ──
/** Quem pode levar "quantas quiser" acompanha a lista: opção nova aumenta o máximo sozinha. */
const ajeitar = (g) => { const n = g.opcoes.length; g.max = g.todas ? n : Math.max(1, Math.min(g.max, n)); g.min = Math.max(0, Math.min(g.min, g.max)); g.todas = !g.min && g.max === n; return g; };
/** As regras do dia a dia, em português. O que foge delas fica em "Ajustar". */
function regras({ min, max, todas, opcoes }) {
  const atual = todas ? 'todas' : `${min}-${max}`, r = [['todas', 'quantas quiser']]; for (let k = 1; k < opcoes.length && k <= 4; k++) r.push([`0-${k}`, `até ${k}`]); r.push(['1-1', '1, e é obrigatório']);
  if (!r.some(([v]) => v === atual)) r.push([atual, min === max ? `${min}, e é obrigatório` : min ? `de ${min} a ${max}` : `até ${max}`]); return [atual, r];
}
const vazia = () => ({ nome: '', texto: '' });
const grupo = (g, i) => { const [atual, r] = regras(g); return html`<fieldset class="grupo" data-id="${g.id ?? ''}" data-todas="${g.todas ? 1 : ''}"><div class="cab"><label>Título<input data-n value="${g.nome}" placeholder="${g.min ? 'Ponto da carne' : 'Adicionais'}" maxlength="60" required></label><button type="button" class="b m perigo" data-tira="${i}">Tirar<span class="oculto"> ${g.nome}</span></button></div>
    <div class="opcoes-g"><p class="opcao rotulos" aria-hidden="true"><span>Opção</span><span>Preço a mais</span></p>${g.opcoes.map((o, j) => html`<div class="opcao" data-id="${o.id ?? ''}"><input data-on value="${o.nome}" placeholder="${g.min ? ['Mal passado', 'Ao ponto', 'Bem passado'][j] ?? '' : ['Bacon', 'Ovo', 'Queijo'][j] ?? ''}" aria-label="Opção" maxlength="60" required><input data-op value="${o.texto ?? emReais(o.preco ?? 0)}" placeholder="0,00" inputmode="decimal" aria-label="Preço a mais"><button type="button" class="b so-icone" data-tira="${i}" data-op-i="${j}" aria-label="Tirar opção" ${g.opcoes.length === 1 ? 'disabled' : ''}>${icone(ICONES.fecha)}</button><input class="cod" data-oc value="${o.codigo ?? ''}" placeholder="Código de barras" aria-label="Código de barras" maxlength="40"></div>`)}</div>
    <p><button type="button" class="b m" data-mais="${i}">${icone(ICONES.mais)}Mais uma opção</button></p>
    ${lista('O cliente pode escolher', 'regra', atual, r)}
    <details ${g.aberto ? 'open' : ''}><summary>Ajustar</summary><div class="lado-a-lado"><label>No mínimo<input data-min type="number" inputmode="numeric" min="0" max="${g.opcoes.length}" value="${g.min}"></label><label>No máximo<input data-max type="number" inputmode="numeric" min="1" max="${g.opcoes.length}" value="${g.max}"></label></div></details></fieldset>`; };

/** `cat` é o catálogo da página; `refazer(quieta)` atualiza a lista atrás da janela; `categoria`, a do produto cadastrado logo antes. */
export function editarProduto(p, { cat, refazer, categoria = '' }) {
  const deFora = Boolean(p?.externo); let grupos = structuredClone(p?.adicionais ?? []).map((g) => ajeitar({ ...g, todas: !g.min && g.max >= g.opcoes.length }));
  // Código por opção só interessa a quem cobra lendo código. Quem nunca cadastrou um não precisa ver o campo.
  const temCodigo = cat.produtos.some((x) => x.codigo || x.adicionais.some((g) => g.opcoes.some((o) => o.codigo)));
  const resumo = p ? [p.codigo && `código ${p.codigo}`, p.estoque !== null && `restam ${p.estoque}`, p.destaque && 'em destaque', ...p.etiquetas].filter(Boolean).join(', ') : 'código, quantos restam, destaque';
  const raro = html`<div class="lado-a-lado">${deFora ? '' : campo('Código de barras', 'codigo', p?.codigo, { ajuda: 'O mesmo do seu PDV.' })}${campo('Quantos restam', 'estoque', p?.estoque ?? '', { tipo: 'number', min: '0', modo: 'numeric', ajuda: 'Vazio: não conta. Com número, cada venda desconta e o produto sai sozinho quando acaba.' })}</div>${marca('Dar destaque: aparece primeiro e nas sugestões', 'destaque', p?.destaque)}<fieldset class="fila">${cat.etiquetas.map((e) => marca(e[0].toUpperCase() + e.slice(1), `e_${e}`, p?.etiquetas.includes(e)))}</fieldset>`;
  abrir(html`<form class="produto"><div class="cabeca"><h2>${p ? p.nome : 'Novo produto'}</h2><button type="button" class="b so-icone" data-fechar aria-label="Fechar">${icone(ICONES.fecha)}</button></div>
    <div class="foto-nova"><label class="foto-solta"><input type="file" name="foto" accept="image/*" aria-label="Foto: tirar ou escolher">${p?.imagem ? html`<img src="${p.imagem}" alt="Foto de agora">` : ''}<span class="b" aria-hidden="true">${icone(CAMERA)}<span class="foto-chama">${p?.imagem ? 'Trocar a foto' : 'Tirar foto ou escolher'}</span></span><small>Em fundo liso, de preferência branco, a comida sai recortada e fica bem maior no totem.</small></label><div data-foto hidden><span class="foto-ve"><img alt="Como a foto vai ficar"></span><span><span data-foto-diz role="status"></span><label class="marca" data-foto-corta><input type="checkbox" name="recortar" checked>Tirar o fundo</label><label class="marca" data-foto-furos><input type="checkbox" name="furos">Tirar também o fundo que aparece dentro dos furos</label></span></div></div>
    ${deFora ? raro : html`<div class="dois">${campo('Nome', 'nome', p?.nome, { obrigatorio: true, dica: 'X-Salada' })}${campo('Preço', 'preco', p ? emReais(p.preco) : '', { obrigatorio: true, dica: '12,90', modo: 'decimal' })}</div>
    <div class="lado-a-lado">${lista('Categoria', 'categoriaId', p ? p.categoria_id : categoria, [['', 'Sem categoria'], ...cat.categorias.map((x) => [x.id, x.nome]), [NOVA, '+ Nova categoria']])}<label data-nova-cat hidden>Nome da categoria<input name="categoriaNova" maxlength="60" placeholder="Lanches" autocomplete="off"></label></div>${campo('Descrição', 'descricao', p?.descricao, { dica: 'O que vem nele' })}
    <div data-grupos></div><div class="mais-grupos"><button type="button" class="b" data-mais-grupo="pagos">${icone(ICONES.mais)}<span>Adicionais pagos<small>bacon, ovo</small></span></button><button type="button" class="b" data-mais-grupo="escolha">${icone(ICONES.mais)}<span>Escolha obrigatória<small>ponto da carne</small></span></button></div>
    <details class="mais-opcoes" ${p && p.estoque !== null ? 'open' : ''}><summary>Mais opções${resumo ? html`<small>${resumo}</small>` : ''}</summary>${raro}</details>`}
    <p class="fila rodape"><button class="b p">Salvar</button>${p ? '' : html`<button class="b" data-outro>Salvar e cadastrar outro</button>`}${p && !deFora ? html`<button type="button" class="b perigo" data-apagar>Apagar</button>` : ''}</p></form>`);
  const f = $('form', janela); janela.scrollTop = 0;
  // No celular, pôr o cursor no nome abriria o teclado por cima da foto.
  if (!p && matchMedia('(pointer: fine)').matches) f.elements.nome?.focus({ preventScroll: true });
  const ler = () => { grupos = [...f.querySelectorAll('.grupo')].map((g) => ajeitar({ id: g.dataset.id || undefined, nome: $('[data-n]', g).value, todas: Boolean(g.dataset.todas), aberto: $('details', g).open, min: Number($('[data-min]', g).value), max: Number($('[data-max]', g).value) || 1, opcoes: [...g.querySelectorAll('.opcao[data-id]')].map((o) => ({ id: o.dataset.id || undefined, nome: $('[data-on]', o).value, texto: $('[data-op]', o).value, codigo: $('[data-oc]', o).value.trim() || null })) })); };
  const desenhar = (foco) => { const d = $('[data-grupos]', f); if (!d) return; pintar(d, grupos.map(grupo)); if (!foco) return; const e = $(foco, d); if (e) e.focus(); else setTimeout(() => $(foco, d)?.focus()); /* a lista só ganha o botão dela logo depois */ };
  const comCodigo = () => f.classList.toggle('com-codigo', temCodigo || Boolean(f.elements.codigo?.value.trim()));
  desenhar(); comCodigo(); f.elements.codigo?.addEventListener('input', comCodigo);
  // Campo errado dentro do que está recolhido: abre, senão o navegador não tem onde mostrar o aviso.
  f.addEventListener('invalid', (e) => { const d = e.target.closest('details'); if (d) d.open = true; }, true);
  f.addEventListener('change', (e) => {
    const nova = $('[data-nova-cat]', f), i = [...f.querySelectorAll('.grupo')].indexOf(e.target.closest('.grupo'));
    if (e.target.name === 'categoriaId') { const sim = e.target.value === NOVA; nova.hidden = !sim; $('input', nova).required = sim; if (sim) $('input', nova).focus(); }
    else if (e.target.name === 'regra') { ler(); const g = grupos[i], v = e.target.value; g.todas = v === 'todas'; if (g.todas) g.min = 0; else [g.min, g.max] = v.split('-').map(Number); ajeitar(g); desenhar(`.grupo:nth-child(${i + 1}) [role=combobox]`); }
    else if (e.target.matches('[data-min], [data-max]')) { const g = e.target.closest('.grupo'), qual = e.target.matches('[data-min]') ? '[data-min]' : '[data-max]'; g.dataset.todas = ''; /* o que foi digitado vale, e o outro lado cede */ const lim = (x) => Math.max(0, Math.min(Number(x) || 0, g.querySelectorAll('.opcao[data-id]').length)), min = $('[data-min]', g), max = $('[data-max]', g); if (qual === '[data-min]') max.value = Math.max(lim(max.value), lim(min.value)); else min.value = Math.min(lim(min.value), lim(max.value)); ler(); desenhar(`.grupo:nth-child(${i + 1}) ${qual}`); }
  });
  f.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return; const i = Number(b.dataset.tira ?? b.dataset.mais);
    if (b.dataset.maisGrupo) { ler(); const paga = b.dataset.maisGrupo === 'pagos'; grupos.push(paga ? { nome: '', todas: true, min: 0, max: 1, opcoes: [vazia()] } : { nome: '', todas: false, min: 1, max: 1, opcoes: [vazia(), vazia()] }); desenhar('.grupo:last-child [data-n]'); $('.grupo:last-child', f).scrollIntoView({ block: 'nearest' }); }
    else if (b.dataset.mais) { ler(); grupos[i].opcoes.push(vazia()); ajeitar(grupos[i]); desenhar(`.grupo:nth-child(${i + 1}) .opcao:last-child [data-on]`); }
    else if (b.dataset.tira) { ler(); if (b.dataset.opI !== undefined) { grupos[i].opcoes.splice(b.dataset.opI, 1); ajeitar(grupos[i]); } else grupos.splice(i, 1); desenhar(b.dataset.opI === undefined ? undefined : `.grupo:nth-child(${i + 1}) [data-mais]`); if (b.dataset.opI === undefined) $('[data-mais-grupo]', f).focus(); }
    else if ('apagar' in b.dataset && await confirmar(`Apagar ${p.nome}?`, 'Ele sai do totem na hora. Os pedidos antigos continuam guardados.', 'Apagar')) { try { await api('DELETE', `${P}produtos/${p.id}`); } catch (erro) { avisar(erro.message); } refazer(); }
  });
  let salvo = p?.id, pronta = null, vezFoto = 0; const nova = $('[data-foto]', f);
  /** Mostra a foto como ela vai sair no totem, antes de salvar. Foto grande demora: só vale a última que a pessoa escolheu. */
  const escolhida = (x) => (x.solta && f.elements.recortar.checked ? (f.elements.furos.checked && x.vazada) || x.solta : x.cheia);
  const verFoto = async () => {
    const minha = ++vezFoto, arquivo = f.elements.foto.files[0]; pronta = null; if (!arquivo) { nova.hidden = true; return; }
    const tenta = reduzir(arquivo, 900); tenta.catch(() => undefined); pronta = tenta;
    try { const x = await tenta; if (minha !== vezFoto) return; const usa = escolhida(x), solta = usa !== x.cheia; $('img', nova).src = await comoTexto(usa); nova.hidden = false; nova.dataset.solta = solta; $('[data-foto-corta]', nova).hidden = !x.solta; $('[data-foto-furos]', nova).hidden = !(solta && x.vazada); $('[data-foto-diz]', nova).textContent = !x.solta ? 'Não deu para separar a comida do fundo com segurança, então a foto vai inteira.' : solta ? 'O fundo saiu sozinho. Se o contorno não ficou bom, desligue.' : 'A foto vai inteira, com o fundo.'; } catch (e) { if (minha === vezFoto) { nova.hidden = true; avisar(e.message); } }
  };
  // Foto nova começa sempre pela tentativa de recorte: o "não" valia só para a anterior.
  f.elements.foto.onchange = () => { f.elements.recortar.checked = true; f.elements.furos.checked = false; return verFoto(); }; f.elements.recortar.onchange = f.elements.furos.onchange = verFoto;
  // A venda mudou a contagem com a janela aberta: ao fechar, a lista se atualiza, e abrir de novo mostra o número certo.
  const mudar = (corpo) => api('PATCH', `${P}produtos/${salvo}`, corpo).catch((e) => { if (e.codigo === 'ESTOQUE_MUDOU') janela.addEventListener('close', () => void refazer(true), { once: true }); throw e; });
  /** A categoria escrita aqui mesmo: se já existe com esse nome, é ela; se não, nasce agora. */
  const categoriaDe = async (d) => {
    if (d.categoriaId !== NOVA) return d.categoriaId || null; const nome = d.categoriaNova.trim(); if (!nome) throw new Error('Escreva o nome da categoria.');
    let x = cat.categorias.find((y) => y.nome.toLowerCase() === nome.toLowerCase()); if (!x) { x = { id: (await api('POST', P + 'categorias', { nome })).id, nome, horarios: [], externo: null }; cat.categorias.push(x); } return x.id;
  };
  formulario(f, async (d, _f, botao) => {
    const outro = botao?.dataset.outro !== undefined, resta = d.estoque === '' ? null : Number(d.estoque), restava = p?.estoque ?? null; let categoriaId = null;
    // Só manda a contagem se ela foi mexida, e com o número que estava na tela: o totem pode ter vendido enquanto isso.
    const daqui = { destaque: Boolean(d.destaque), ...(resta !== restava ? { estoque: resta, ...(p ? { estoqueVisto: restava } : {}) } : {}), etiquetas: cat.etiquetas.filter((e) => d[`e_${e}`]) };
    // A foto que não abre avisa antes de salvar metade.
    const feita = d.foto?.size ? await (pronta ?? reduzir(d.foto, 900)) : null, foto = feita && escolhida(feita), solta = Boolean(feita) && foto !== feita.cheia;
    if (deFora) await mudar(daqui);
    if (!deFora) { ler(); const corpo = { ...daqui, nome: d.nome, preco: emCentavos(d.preco), codigo: d.codigo.trim() || null, descricao: d.descricao, adicionais: grupos.map(({ id, nome, min, max, opcoes }) => ({ id, nome, min, max, opcoes: opcoes.map(({ texto, ...o }) => ({ ...o, preco: emCentavos(texto || '0') })) })) }; corpo.categoriaId = categoriaId = await categoriaDe(d); if (salvo) await mudar(corpo); else salvo = (await api('POST', P + 'produtos', corpo)).id; }
    if (p) p.estoque = resta; // se a foto falhar, a próxima tentativa parte do que já ficou salvo
    if (foto) await api('PUT', `${P}produtos/${salvo}/imagem${solta ? '?recorte=1' : ''}`, foto, { tipo: foto.type, tempo: 60_000 });
    if (outro) { void refazer(true); editarProduto(null, { cat, refazer, categoria: categoriaId ?? '' }); avisar(`${d.nome.trim()} já está no totem. Agora, o próximo.`); return; }
    fechar(); avisar(p ? 'Salvo.' : `Salvo. ${d.nome.trim()} já está no totem.`); refazer();
  });
}
async function reduzir(arquivo, lado, tipo = 'image/jpeg') {
  const i = await createImageBitmap(arquivo).catch(() => { throw new Error('Não consegui abrir essa foto. Use JPG, PNG ou WebP.'); }); const k = Math.min(1, lado / Math.max(i.width, i.height)); const t = document.createElement('canvas'); t.width = Math.max(1, Math.round(i.width * k)); t.height = Math.max(1, Math.round(i.height * k)); const x = t.getContext('2d'); if (tipo === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height); } x.drawImage(i, 0, 0, t.width, t.height);
  const vira = (c, como, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Não consegui preparar essa foto. Tente outra.'))), como, q));
  const solta = document.createElement('canvas'), y = solta.getContext('2d', { willReadFrequently: true });
  // O Safari não escreve WebP e devolve PNG: serve do mesmo jeito, só é maior.
  const recorta = async (furos) => { solta.width = t.width; solta.height = t.height; y.drawImage(i, 0, 0, t.width, t.height); const pontos = y.getImageData(0, 0, t.width, t.height), onde = tirarFundo(pontos, { furos }); if (!onde) return {}; y.putImageData(pontos, 0, 0); const so = y.getImageData(...onde.caixa); solta.width = so.width; solta.height = so.height; y.putImageData(so, 0, 0); return { foto: await vira(solta, 'image/webp', .88), ilhas: onde.ilhas }; };
  const inteira = await recorta(false), vazada = inteira.ilhas ? await recorta(true) : {};
  return { cheia: await vira(t, tipo, .82), solta: inteira.foto ?? null, vazada: vazada.foto ?? null };
}
