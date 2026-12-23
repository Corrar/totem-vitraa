import { $, api, bruto, esc, html, pintar, reais } from '/comum/util.js';
const n = (x) => x.toLocaleString('pt-BR'); const semCentavos = (c) => (c >= 100_000 ? `R$ ${n(Math.round(c / 100))}` : reais(c));
const diaCurto = (d) => new Date(`${d}T12:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '');

/** Colunas de uma série só. Desenha na largura real, para o texto não encolher no celular. */
function colunas(el, pontos, { titulo, valor, eixo }) {
  const desenhar = () => {
    const L = el.clientWidth, A = 190, base = A - 24, topo = 22; if (!L) return;
    const max = Math.max(...pontos.map((p) => p.v)); const passo = L / pontos.length, larg = Math.max(2, Math.min(24, passo - 2)); const maior = pontos.findIndex((p) => p.v === max);
    const cada = Math.ceil(pontos.length / Math.max(2, Math.floor(L / 74)));
    pintar(el, bruto(`<svg width="${L}" height="${A}" role="img" aria-label="${esc(titulo)}"><line x1="0" x2="${L}" y1="${base}" y2="${base}" class="eixo"/>${pontos.map((p, i) => {
      const x = i * passo + (passo - larg) / 2, h = max ? (p.v / max) * (base - topo) : 0, r = Math.min(4, h, larg / 2); const cx = i * passo + passo / 2;
      return `${h ? `<path class="coluna" data-i="${i}" d="M${x} ${base}v${-(h - r)}q0 ${-r} ${r} ${-r}h${larg - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>` : ''}${i % cada === 0 ? `<text x="${Math.min(L - 22, Math.max(22, cx))}" y="${A - 6}" class="rot">${esc(eixo(p))}</text>` : ''}${i === maior && max ? `<text x="${Math.min(L - 40, Math.max(40, cx))}" y="${base - h - 7}" class="val">${esc(valor(p.v))}</text>` : ''}<rect class="alvo" data-i="${i}" x="${i * passo}" y="0" width="${passo}" height="${base}"/>`;
    }).join('')}</svg><p class="dica" hidden></p>`));
    const dica = $('.dica', el);
    const mostrar = (e) => { const a = e.target.closest('.alvo'); for (const c of el.querySelectorAll('.coluna.vivo')) c.classList.remove('vivo'); if (!a) { dica.hidden = true; return; } const p = pontos[a.dataset.i]; $(`.coluna[data-i="${a.dataset.i}"]`, el)?.classList.add('vivo'); pintar(dica, html`<b>${valor(p.v)}</b> ${p.nome}`); dica.hidden = false; const x = Number(a.getAttribute('x')) + passo / 2; dica.style.left = `${Math.min(L - dica.offsetWidth, Math.max(0, x - dica.offsetWidth / 2))}px`; };
    el.onpointermove = mostrar; el.onpointerdown = mostrar; el.onpointerleave = () => { dica.hidden = true; for (const c of el.querySelectorAll('.coluna.vivo')) c.classList.remove('vivo'); };
  };
  new ResizeObserver(desenhar).observe(el);
}
const variacao = (agora, antes, dias) => { if (!antes) return ''; const p = Math.round((agora / antes - 1) * 100); return html`<small>${p === 0 ? 'igual' : `${p > 0 ? '▲' : '▼'} ${Math.abs(p)}%`} ${dias === 1 ? 'contra ontem' : `contra os ${dias} dias antes`}</small>`; };

export async function numeros(c, dias = 7) {
  const r = await api('GET', `/api/painel/relatorio?dias=${dias}`); const p = r.passos; const maisVendido = Math.max(1, ...r.produtos.map((x) => x.total)); const ticketAntes = r.anterior.n ? r.anterior.total / r.anterior.n : 0;
  pintar(c, html`<div class="topo"><h1>Números e dicas</h1><div class="fila" role="group" aria-label="Período">${[[1, 'Hoje'], [7, '7 dias'], [30, '30 dias'], [90, '90 dias']].map(([d, t]) => html`<button class="b ${d === dias ? 'p' : ''}" data-dias="${d}" aria-pressed="${d === dias}">${t}</button>`)}</div></div>
    ${r.dicas.length ? html`<div class="bloco dicas"><h2>O que os números dizem</h2><ul>${r.dicas.map((d) => html`<li>${d}</li>`)}</ul></div>` : ''}
    ${r.pedidos === 0 ? html`<div class="bloco"><p class="nota">Nenhuma venda pelo totem neste período. As dicas aparecem conforme os pedidos entram.</p></div>` : html`
    <div class="fichas"><div><span>Vendido no totem</span><b>${semCentavos(r.total)}</b>${variacao(r.total, r.anterior.total, dias)}</div><div><span>Pedidos</span><b>${n(r.pedidos)}</b>${variacao(r.pedidos, r.anterior.n, dias)}</div><div><span>Valor médio</span><b>${reais(r.ticket)}</b>${variacao(r.ticket, ticketAntes, dias)}</div><div><span>Pagos com Pix</span><b>${Math.round((r.pix / r.pedidos) * 100)}%</b><small>${n(r.caixa)} no caixa</small></div>${r.desconto ? html`<div><span>Descontos de cupom</span><b>${reais(r.desconto)}</b></div>` : ''}${r.espera ? html`<div><span>Espera agora</span><b>${r.espera} min</b><small>últimos pedidos prontos</small></div>` : ''}</div>
    ${dias > 1 ? html`<div class="bloco"><h2>Vendas por dia</h2><div class="grafico" data-dia></div><details><summary>Ver em tabela</summary><table><tbody>${r.serie.map((d) => html`<tr><td>${diaCurto(d.dia)}</td><td class="fim">${d.n} pedidos</td><td class="fim">${reais(d.total)}</td></tr>`)}</tbody></table></details></div>` : ''}
    <div class="bloco"><h2>Pedidos por hora do dia</h2><div class="grafico" data-hora></div><details><summary>Ver em tabela</summary><table><tbody>${r.porHora.map((q, h) => (q ? html`<tr><td>${h}h</td><td class="fim">${q}</td></tr>` : ''))}</tbody></table></details></div>
    <div class="bloco rolar"><h2>O que mais vende</h2><table><thead><tr><th>Produto</th><th class="fim">Unidades</th><th class="fim">Vendido</th><th class="largo"><span class="oculto">Proporção</span></th></tr></thead><tbody>${r.produtos.map((x) => html`<tr><td><b>${x.nome}</b></td><td class="fim">${n(x.n)}</td><td class="fim">${reais(x.total)}</td><td class="largo"><svg width="100%" height="14" aria-hidden="true"><rect class="coluna" width="${Math.max(1, (x.total / maisVendido) * 100)}%" height="14" rx="4"/><rect class="coluna" width="4" height="14"/></svg></td></tr>`)}</tbody></table></div>`}
    ${p.comecou ? html`<div class="bloco"><h2>Onde as pessoas param</h2><table><tbody>${[['Tocaram na tela', p.comecou], ['Colocaram algo na sacola', p.colocou], ['Foram pagar', p.foi_pagar], ['Terminaram o pedido', p.terminou]].map(([t, q = 0]) => html`<tr><td>${t}</td><td class="fim"><b>${n(q)}</b></td><td class="fim">${Math.round((q / p.comecou) * 100)}%</td></tr>`)}${p.sugestao_vista ? html`<tr><td>Aceitaram uma sugestão</td><td class="fim"><b>${n(p.sugestao_aceita ?? 0)}</b></td><td class="fim">${Math.round(((p.sugestao_aceita ?? 0) / p.sugestao_vista) * 100)}% de quem viu</td></tr>` : ''}</tbody></table></div>` : ''}
    ${r.buscas.length ? html`<div class="bloco"><h2>Procuraram e não acharam</h2><p class="fila">${r.buscas.map((b) => html`<span class="tag neutra">${b.termo} · ${b.n}×</span>`)}</p></div>` : ''}`);
  if ($('[data-dia]', c)) colunas($('[data-dia]', c), r.serie.map((d) => ({ v: d.total, nome: `${diaCurto(d.dia)}, ${d.n} ${d.n === 1 ? 'pedido' : 'pedidos'}`, dia: d.dia })), { titulo: 'Vendas por dia', valor: reais, eixo: (d) => d.dia.split('-').reverse().slice(0, 2).join('/') });
  if ($('[data-hora]', c)) colunas($('[data-hora]', c), r.porHora.map((v, h) => ({ v, nome: `das ${h}h às ${h + 1}h`, h })), { titulo: 'Pedidos por hora', valor: (v) => `${v} ${v === 1 ? 'pedido' : 'pedidos'}`, eixo: (x) => `${x.h}h` });
  for (const b of c.querySelectorAll('[data-dias]')) b.onclick = () => numeros(c, Number(b.dataset.dias));
}
