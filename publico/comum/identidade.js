// O editor da identidade da loja: logo, cor, fundo, cantos, foto e textos, com o totem de verdade ao lado mudando na hora.
// Quem chama diz como salvar: o painel manda para o servidor; a vitrine guarda no navegador de quem experimenta.
import { $, contraste, coresDoLogo, html, lerLogo, medirLogo, paleta, pintar } from '/comum/util.js';

const FUNDOS = [['cor', 'Cor da loja', 'A marca toma a tela'], ['escuro', 'Preto', 'A cor e o logo se destacam'], ['claro', 'Branco', 'Leve, com a cor nos botões']];
const CANTOS = [['retos', 'Retos'], ['suaves', 'Suaves'], ['redondos', 'Redondos']];
const TELAS = [['pe', 'Totem em pé', 1080, 1920], ['deitado', 'Tela deitada', 1366, 768], ['celular', 'Celular', 390, 844]];
const PRONTAS = [['Laranja', '#ff6a00'], ['Vermelho', '#d61f26'], ['Amarelo', '#ffc400'], ['Verde', '#1f7a3d'], ['Azul', '#1257c9'], ['Roxo', '#5b2a86'], ['Rosa', '#e5398b'], ['Café', '#7a4a2b'], ['Preto', '#111111']];
const LETRAS = [['cheia', 'Gorda', 'Cara de lanchonete'], ['moderna', 'Moderna', 'Discreta, serve para tudo']];
const DAQUI = ['nome', 'nomeCurto', 'chamada', 'cor', 'fundo', 'letra', 'cantos', 'logo', 'capa'];
export const identidadeDe = (loja) => Object.fromEntries(DAQUI.map((k) => [k, loja[k] ?? (k === 'fundo' ? 'cor' : k === 'letra' ? 'cheia' : k === 'cantos' ? 'suaves' : k === 'logo' || k === 'capa' ? null : '')]));

// ── Imagem escolhida pela pessoa ──
/** O arquivo já traz o próprio fundo: os quatro cantos são cheios. */
const solido = ({ data, width: L, height: A }) => [0, L - 1, (A - 1) * L, A * L - 1].every((i) => data[i * 4 + 3] > 245);
export const comoTexto = (blob) => new Promise((ok, no) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = no; l.readAsDataURL(blob); });
/** Corta a sobra em volta do logo (transparente ou de uma cor só): é ela que deixa o logo miúdo na tela. */
function sobra(x, L, A) {
  const { data } = x.getImageData(0, 0, L, A), canto = [data[0], data[1], data[2], data[3]], cheio = (i) => (canto[3] < 12 ? data[i + 3] >= 12 : [0, 1, 2, 3].some((k) => Math.abs(data[i + k] - canto[k]) > 18));
  let x0 = L, y0 = A, x1 = -1, y1 = -1; for (let y = 0; y < A; y++) for (let c = 0; c < L; c++) if (cheio((y * L + c) * 4)) { if (c < x0) x0 = c; if (c > x1) x1 = c; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < x0 || (x1 - x0 + 1) * (y1 - y0 + 1) < 64) return [0, 0, L, A];
  // Logo com fundo pintado fica com um respiro: sem ele o desenho encosta na borda, e o fundo deixa de parecer uma placa.
  const folga = canto[3] < 12 ? 0 : Math.round(Math.max(x1 - x0, y1 - y0) * 0.09); x0 = Math.max(0, x0 - folga); y0 = Math.max(0, y0 - folga); x1 = Math.min(L - 1, x1 + folga); y1 = Math.min(A - 1, y1 + folga);
  return [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}
async function preparar(arquivo, { lado, tipo, aparar }) {
  if (arquivo.size > 25e6) throw new Error('Esse arquivo é grande demais. Use um de até 25 MB.');
  const i = new Image(); try { i.src = await comoTexto(arquivo); await i.decode(); } catch { throw new Error('Não consegui abrir essa imagem. Use PNG, JPG, WebP ou SVG.'); }
  const vetor = arquivo.type === 'image/svg+xml', maior = Math.max(i.naturalWidth, i.naturalHeight) || 300, k = vetor ? lado / maior : Math.min(1, (lado * (aparar ? 2 : 1)) / maior);
  let t = document.createElement('canvas'); t.width = Math.max(1, Math.round((i.naturalWidth || 300) * k)); t.height = Math.max(1, Math.round((i.naturalHeight || 300) * k)); let x = t.getContext('2d', { willReadFrequently: aparar });
  if (tipo === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height); } x.drawImage(i, 0, 0, t.width, t.height);
  if (aparar) { const [a, b, L, A] = sobra(x, t.width, t.height), z = Math.min(1, lado / Math.max(L, A)), n = document.createElement('canvas'); n.width = Math.max(1, Math.round(L * z)); n.height = Math.max(1, Math.round(A * z)); x = n.getContext('2d'); x.drawImage(t, a, b, L, A, 0, 0, n.width, n.height); t = n; }
  const blob = await new Promise((ok) => t.toBlob(ok, tipo, .86)); if (!blob) throw new Error('Não consegui preparar essa imagem.'); if (blob.size > 3e6) throw new Error('Essa imagem ficou pesada demais. Tente outra mais simples.');
  return { blob, url: await comoTexto(blob), largura: t.width, altura: t.height };
}

// ── O editor ──
const opcao = (nome, v, atual, dentro) => html`<label class="id-opcao"><input type="radio" name="${nome}" value="${v}" ${v === atual ? 'checked' : ''}>${dentro}</label>`;
const imagem = (qual, titulo, ajuda, aceita) => html`<section class="id-parte" data-imagem="${qual}"><h2>${titulo}</h2><p class="id-ajuda">${ajuda}</p><div class="id-arquivo"><label class="id-solta"><input type="file" accept="${aceita}" aria-label="${titulo}: escolher arquivo"><span class="id-ve" data-ve></span><span class="b" aria-hidden="true">Escolher arquivo</span></label><button type="button" class="b perigo" data-tirar="${qual}">Tirar</button></div><p class="id-diz" data-diz role="status"></p></section>`;
const FORMA = (d) => html`<form class="id-form" novalidate autocomplete="off">
  ${imagem('logo', 'Logo', 'PNG, SVG ou JPG. O totem corta a sobra em volta e ajusta para aparecer bem em qualquer fundo.', 'image/png,image/jpeg,image/webp,image/svg+xml')}
  <section class="id-parte"><h2>Cor da loja</h2><p class="id-ajuda">Escolha uma. O totem calcula os outros tons e garante que tudo dá para ler.</p>
    <div class="id-cores" data-do-logo hidden></div>
    <div class="id-cores" role="group" aria-label="Cores prontas">${PRONTAS.map(([n, c]) => html`<button type="button" data-cor="${c}" aria-label="${n}" title="${n}"></button>`)}</div>
    <div class="id-cor"><label>Outra cor<input type="color" name="cor" value="${d.cor}"></label><label>Código<input name="hex" value="${d.cor}" maxlength="7" spellcheck="false" autocomplete="off" inputmode="text"></label></div></section>
  <fieldset class="id-parte"><legend>Fundo da tela inicial e do topo</legend><div class="id-opcoes">${FUNDOS.map(([v, n, s]) => opcao('fundo', v, d.fundo, html`<span class="id-mini" data-mini="${v}" aria-hidden="true"><i></i><b></b><u></u></span><span><b>${n}</b><small>${s}</small></span>`))}</div></fieldset>
  <fieldset class="id-parte"><legend>Letra dos títulos</legend><div class="id-opcoes">${LETRAS.map(([v, n, s]) => opcao('letra', v, d.letra, html`<span class="id-letra" data-letra="${v}" aria-hidden="true">Peça aqui</span><span><b>${n}</b><small>${s}</small></span>`))}</div></fieldset>
  <fieldset class="id-parte"><legend>Cantos dos botões e das fotos</legend><div class="id-opcoes">${CANTOS.map(([v, n]) => opcao('cantos', v, d.cantos, html`<span class="id-canto" data-canto="${v}" aria-hidden="true"></span><span><b>${n}</b></span>`))}</div></fieldset>
  ${imagem('capa', 'Foto da tela inicial', 'A fachada, o prato da casa, a equipe. Ela abre a tela inicial e reveza com as fotos dos produtos. Prefira uma foto em pé.', 'image/png,image/jpeg,image/webp')}
  <section class="id-parte"><h2>Nome e frase</h2><div class="id-textos"><label>Nome da loja<input name="nome" value="${d.nome}" maxlength="60" required></label><label>Nome curto<small>Vai no topo das telas, quando o nome inteiro é comprido.</small><input name="nomeCurto" value="${d.nomeCurto}" maxlength="22"></label><label>Frase da tela inicial<small>O fim da frase sai em destaque.</small><input name="chamada" value="${d.chamada}" maxlength="60" required></label></div></section>
  <p class="id-salva"><span data-estado role="status"></span><button type="button" class="b" data-desfaz>Desfazer</button><button class="b p">Salvar</button></p></form>
  <aside class="id-previa" aria-label="Prévia do totem"><div class="id-telas" role="group" aria-label="Aparelho">${TELAS.map(([v, n], i) => html`<button type="button" data-tela="${v}" aria-pressed="${i === 0}">${n}</button>`)}</div><div class="id-moldura"><iframe title="Prévia do totem: funciona de verdade, com pedidos de mentira"></iframe></div><p class="id-ajuda">É o totem de verdade. Toque nele e faça um pedido de mentira. <button type="button" class="id-link" data-inicio>Voltar ao começo</button></p></aside>`;

/**
 * Monta o editor em `el`. `previa` é { estado, qr }: o cardápio que a prévia mostra. `salvar(d, imagens)` recebe os campos e, em `imagens`,
 * { logo, capa } só do que mudou (um Blob, ou null para tirar), e devolve a loja como ficou.
 */
export function identidade(el, { loja, previa, salvar, aviso = () => undefined }) {
  let salvo = identidadeDe(loja), agora = { ...salvo }, novas = {}, serie = 0, salvando = false; const vez = { logo: 0, capa: 0 }, preparando = new Set(); el.classList.add('identidade'); pintar(el, FORMA(agora));
  const f = $('form', el), quadro = $('iframe', el), moldura = $('.id-moldura', el), diz = $('[data-estado]', f), botao = $('.b.p', f);
  previa.estado.loja = { ...previa.estado.loja, ...agora }; window.VITRINE = previa; quadro.src = '/totem/previa.html?vidro=0';

  const medir = () => { const [, , L, A] = TELAS.find(([x]) => x === $('.id-telas [aria-pressed=true]', el).dataset.tela), cabe = Math.min(moldura.parentElement.clientWidth, L > A ? 1e4 : 460), k = Math.min(cabe / L, Math.max(360, innerHeight - 220) / A); for (const [n, x] of [['--l', `${L}px`], ['--a', `${A}px`], ['--k', k], ['--cl', `${L * k}px`], ['--ca', `${A * k}px`]]) moldura.style.setProperty(n, x); };
  const olho = new ResizeObserver(() => (el.isConnected ? medir() : olho.disconnect())); olho.observe(moldura.parentElement); medir();
  const pendente = () => preparando.size > 0 || JSON.stringify(agora) !== JSON.stringify(salvo);
  let espera, vestido; const mostrar = () => {
    // A prévia lê este mesmo objeto. Um respiro junta a sequência de letras digitadas numa mudança só.
    clearTimeout(espera); espera = setTimeout(() => { previa.estado.loja = { ...previa.estado.loja, ...agora, nome: agora.nome.trim() || salvo.nome, chamada: agora.chamada.trim() || salvo.chamada }; quadro.contentWindow?.mudou?.(); }, 120);
    const mudou = pendente(), volta = $('[data-desfaz]', f); botao.disabled = salvando || preparando.size > 0 || !mudou; volta.hidden = !mudou; volta.disabled = salvando; diz.textContent = salvando ? 'Salvando…' : mudou ? 'Ainda não está no totem.' : ''; vestido = vestir();
  };
  async function vestir() {
    const minha = ++serie, { cor, fundo } = agora;
    for (const b of f.querySelectorAll('[data-cor]')) { b.style.setProperty('--c', b.dataset.cor); b.setAttribute('aria-pressed', b.dataset.cor === cor); }
    for (const m of f.querySelectorAll('[data-mini]')) { const p = paleta(cor, m.dataset.mini); for (const [k, x] of [['fundo', p.topo], ['letra', p.sobreTopo], ['grito', p.grito], ['vivo', p.destaque], ['botao', p.noite]]) m.style.setProperty(`--${k}`, x); }
    const topo = paleta(cor, fundo).topo;
    for (const qual of ['logo', 'capa']) {
      const parte = $(`[data-imagem=${qual}]`, f), url = agora[qual], ve = $('[data-ve]', parte); parte.dataset.tem = Boolean(url); $('[data-tirar]', parte).hidden = !url; ve.style.setProperty('--fundo', topo);
      if (url) { if ($('img', ve)?.getAttribute('src') !== url) pintar(ve, html`<img src="${url}" alt="${qual === 'logo' ? 'Logo' : 'Foto'} de agora">`); } else ve.replaceChildren();
    }
    if (preparando.has('logo')) return; const doLogo = $('[data-do-logo]', f), dito = $('[data-imagem=logo] [data-diz]', f), ve = $('[data-imagem=logo] [data-ve]', f);
    if (!agora.logo) { doLogo.hidden = true; dito.textContent = 'Sem logo, o totem escreve o nome da loja com a inicial ao lado.'; ve.style.removeProperty('--placa'); }
    else try {
      const { dados, largura } = await medirLogo(agora.logo); if (minha !== serie) return; const placa = lerLogo(dados, topo), cores = coresDoLogo(dados); ve.style.setProperty('--placa', placa ?? 'transparent');
      dito.textContent = `${placa ? (solido(dados) ? 'O logo já vem com fundo. Ele virou uma placa, para não parecer colado.' : `Neste fundo, uma parte do logo sumiria: ele ganhou uma placa ${contraste(placa, '#ffffff') < 1.2 ? 'branca' : 'preta'} atrás.`) : 'O logo aparece bem neste fundo, sem placa.'}${largura < 260 ? ' O arquivo é pequeno e pode ficar borrado: se tiver um maior, use.' : ''}`;
      const chave = cores.join(); if (doLogo.dataset.de !== chave) { doLogo.dataset.de = chave; pintar(doLogo, cores.length ? html`<span>Do seu logo</span>${cores.map((c) => html`<button type="button" data-cor="${c}" aria-label="Cor do logo, ${c}" title="${c}"></button>`)}` : ''); for (const b of doLogo.querySelectorAll('[data-cor]')) { b.style.setProperty('--c', b.dataset.cor); b.setAttribute('aria-pressed', b.dataset.cor === cor); } } doLogo.hidden = !cores.length;
    } catch { if (minha === serie) { doLogo.hidden = true; dito.textContent = 'Não consegui ler este logo.'; } }
  }
  const pintarCor = (c, de) => { agora.cor = c; if (de !== 'cor') f.elements.cor.value = c; if (de !== 'hex') f.elements.hex.value = c; mostrar(); };
  const encher = () => { for (const k of ['nome', 'nomeCurto', 'chamada', 'cor']) f.elements[k].value = agora[k]; f.elements.hex.value = agora.cor; for (const k of ['fundo', 'letra', 'cantos']) f.elements[k].value = agora[k]; for (const p of f.querySelectorAll('[data-imagem=capa] [data-diz]')) p.textContent = ''; mostrar(); };

  /** Um arquivo pesado que termina depois não passa na frente do que a pessoa fez por último. */
  const largar = (qual) => { vez[qual]++; preparando.delete(qual); };
  f.addEventListener('input', (e) => {
    const { name, value } = e.target; e.target.setCustomValidity?.(''); if (name === 'cor') return pintarCor(value, 'cor');
    if (name === 'hex') { const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim()); if (m) pintarCor(`#${m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1]}`.toLowerCase(), 'hex'); return; }
    if (name in agora) { agora[name] = value; mostrar(); }
  });
  f.addEventListener('change', async (e) => {
    if (e.target.name === 'hex') { e.target.value = agora.cor; return; } if (e.target.type !== 'file' || !e.target.files[0]) return;
    const parte = e.target.closest('[data-imagem]'), qual = parte.dataset.imagem, dito = $('[data-diz]', parte), arquivo = e.target.files[0], minha = ++vez[qual]; e.target.value = ''; preparando.add(qual); mostrar(); dito.textContent = 'Preparando a imagem…';
    try { const i = await preparar(arquivo, qual === 'logo' ? { lado: 700, tipo: 'image/png', aparar: true } : { lado: 1920, tipo: 'image/jpeg', aparar: false }); if (minha !== vez[qual]) return; preparando.delete(qual); novas[qual] = i.blob; agora[qual] = i.url; dito.textContent = qual === 'capa' && i.largura > i.altura * 1.2 ? 'A foto é deitada: no totem em pé, os lados ficam de fora.' : ''; mostrar(); } catch (x) { if (minha !== vez[qual]) return; preparando.delete(qual); mostrar(); await vestido; dito.textContent = x.message; }
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.cor) pintarCor(b.dataset.cor); else if (b.dataset.tirar) { const k = b.dataset.tirar; largar(k); novas[k] = null; agora[k] = null; $(`[data-imagem=${k}] [data-diz]`, f).textContent = ''; mostrar(); $(`[data-imagem=${k}] input`, f).focus(); }
    else if (b.dataset.tela) { for (const x of el.querySelectorAll('[data-tela]')) x.setAttribute('aria-pressed', x === b); medir(); } else if ('inicio' in b.dataset) quadro.contentWindow.location.reload(); else if ('desfaz' in b.dataset) { largar('logo'); largar('capa'); agora = { ...salvo }; novas = {}; encher(); }
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); for (const k of ['nome', 'chamada']) f.elements[k].setCustomValidity(f.elements[k].value.trim() ? '' : 'Preencha este campo.');
    if (botao.disabled || !f.reportValidity()) return; salvando = true; mostrar(); const enviado = JSON.stringify(agora), imagens = { ...novas };
    try {
      const { logo: _l, capa: _c, ...campos } = agora, ficou = identidadeDe(await salvar({ ...campos, nome: campos.nome.trim(), chamada: campos.chamada.trim(), nomeCurto: campos.nomeCurto.trim() }, imagens)); salvando = false;
      // O que mudou enquanto salvava continua na tela, à espera do próximo Salvar.
      const igual = JSON.stringify(agora) === enviado; salvo = ficou; for (const k of Object.keys(imagens)) if (novas[k] === imagens[k]) { delete novas[k]; agora[k] = ficou[k]; } if (igual) { agora = { ...ficou }; encher(); diz.textContent = 'Salvo.'; } else mostrar(); aviso();
    } catch (x) { salvando = false; mostrar(); diz.textContent = x.message; }
  });
  // Sair com mudança por salvar: o navegador pergunta. E, ao voltar, ele repõe os campos antigos por conta própria; aqui eles voltam a dizer a verdade.
  addEventListener('beforeunload', (e) => { if (el.isConnected && pendente()) e.preventDefault(); }); addEventListener('pageshow', () => { if (el.isConnected) encher(); });
  encher();
}
