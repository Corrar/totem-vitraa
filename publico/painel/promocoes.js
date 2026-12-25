import { $, api, html, pintar, reais } from '/comum/util.js';
import { abrir, avisar, campo, confirmar, emCentavos, emReais, fechar, formulario, horarioDito, horarios, janela, marca } from '/painel/pecas.js';
const P = '/api/painel/';
const dia = (d) => d.split('-').reverse().slice(0, 2).join('/');

export async function promocoes(c, loja, refazer) {
  if (!loja.aceitaPromocao) { pintar(c, html`<h1>Promoções</h1><div class="bloco"><p class="nota">Com o Modufy, quem calcula o preço é ele. Faça a promoção lá e ela aparece aqui sozinha.</p></div>`); return; }
  const [{ promocoes: ps }, cat] = await Promise.all([api('GET', P + 'promocoes'), api('GET', P + 'catalogo')]);
  const nome = (id) => cat.categorias.find((x) => x.id === id)?.nome ?? cat.produtos.find((x) => x.id === id)?.nome;
  const onde = (p) => [...p.categorias, ...p.produtos].map(nome).filter(Boolean);
  const resumo = (p) => [p.tipo === 'cupom' ? `cupom ${p.codigo}` : onde(p).slice(0, 4).join(', ') + (onde(p).length > 4 ? '…' : '') || (p.categorias.length || p.produtos.length ? 'nenhum produto: o que estava escolhido saiu do totem' : 'a loja toda'), p.minimo ? `a partir de ${reais(p.minimo)}` : '', p.horarios.length ? horarioDito(p.horarios) : '', p.de || p.ate ? `${p.de ? `de ${dia(p.de)} ` : ''}${p.ate ? `até ${dia(p.ate)}` : ''}` : '', p.tipo === 'cupom' ? `${p.usos}${p.limite ? ` de ${p.limite}` : ''} usos` : ''].filter(Boolean).join(' · ');
  pintar(c, html`<div class="topo"><h1>Promoções</h1><div class="fila"><button class="b p" data-novo="preco">Baixar preços</button><button class="b" data-novo="cupom">Criar cupom</button></div></div><p class="nota">Promoção de preço entra e sai sozinha no horário. Cupom é o código que o cliente digita antes de pagar.${loja.conector.tipo === 'cupom' ? ' No cupom impresso sai quanto o caixa deve descontar.' : ''}</p>
    ${ps.length ? html`<div class="bloco"><ul class="linhas">${ps.map((p) => html`<li class="topo"><span><b>${p.percentual ? `${p.percentual}%` : reais(p.valor)} · ${p.nome}</b><br><small>${resumo(p)}</small></span><span class="fila"><label class="marca"><input type="checkbox" data-liga="${p.id}" ${p.ativo ? 'checked' : ''} aria-label="Ligada: ${p.nome}">Ligada</label><button class="b m" data-edita="${p.id}">Editar</button><button class="b m perigo" data-apaga="${p.id}">Apagar</button></span></li>`)}</ul></div>` : html`<div class="bloco"><h2>Nenhuma promoção ainda</h2><p class="nota">Uma ideia: 20% nas bebidas nas tardes de terça, quando a loja está vazia. O totem mostra o preço riscado e volta ao normal sozinho.</p></div>`}`);
  c.onclick = async (e) => {
    const n = e.target.closest('[data-novo]'), ed = e.target.closest('[data-edita]'), ap = e.target.closest('[data-apaga]');
    if (n) editar({ tipo: n.dataset.novo }, cat, refazer); if (ed) editar(ps.find((p) => p.id === ed.dataset.edita), cat, refazer);
    if (ap && await confirmar('Apagar esta promoção?', 'Ela sai do totem na hora.', 'Apagar')) { try { await api('DELETE', `${P}promocoes/${ap.dataset.apaga}`); } catch (erro) { avisar(erro.message); } refazer(); }
  };
  c.onchange = async (e) => { const i = e.target.closest('[data-liga]'); if (!i) return; try { await api('PATCH', `${P}promocoes/${i.dataset.liga}`, { ativo: i.checked }); } catch (erro) { i.checked = !i.checked; avisar(erro.message); } };
}
function editar(p, cat, refazer) {
  const cupom = p.tipo === 'cupom'; const escolhidos = [...(p.categorias ?? []), ...(p.produtos ?? [])];
  // O que saiu do cardápio pode voltar: continua na promoção, senão ela passaria a valer para tudo.
  const some = (ids, atuais) => (ids ?? []).filter((id) => !atuais.some((x) => x.id === id)); const catFora = some(p.categorias, cat.categorias), prodFora = some(p.produtos, cat.produtos);
  abrir(html`<form><h2>${p.id ? p.nome : cupom ? 'Novo cupom' : 'Baixar preços'}</h2><div class="lado-a-lado">${campo('Nome', 'nome', p.nome, { obrigatorio: true, dica: cupom ? 'Volta às aulas' : 'Tarde do suco', ajuda: 'O cliente vê.' })}${cupom ? campo('Código', 'codigo', p.codigo, { obrigatorio: true, dica: 'VOLTA10', ajuda: 'Letras e números.' }) : ''}${campo('Desconto em %', 'percentual', p.percentual ?? '', { tipo: 'number', min: 1, max: 95, obrigatorio: !cupom })}${cupom ? campo('ou em reais', 'valor', p.valor ? emReais(p.valor) : '', { dica: '5,00' }) : ''}</div>
    ${cupom ? html`<div class="lado-a-lado">${campo('Pedido mínimo', 'minimo', p.minimo ? emReais(p.minimo) : '', { dica: 'sem mínimo' })}${campo('Quantas vezes pode ser usado', 'limite', p.limite ?? '', { tipo: 'number', min: 1, dica: 'sem limite' })}</div>`
    : html`<fieldset><b>Vale para</b>${marca('A loja toda', 'tudo', Boolean(p.id) && !escolhidos.length)}${catFora.length + prodFora.length ? html`<p class="nota">${catFora.length + prodFora.length} do que estava escolhido saiu do totem. Se voltar, volta com a promoção.</p>` : ''}<div class="fila">${cat.categorias.map((x) => marca(x.nome, `c_${x.id}`, p.categorias?.includes(x.id)))}</div><details ${p.produtos?.length ? 'open' : ''}><summary>Escolher produtos</summary><div class="escolher">${cat.produtos.map((x) => marca(`${x.nome} (${reais(x.preco)})`, `p_${x.id}`, p.produtos?.includes(x.id)))}</div></details></fieldset>`}
    <div class="lado-a-lado">${campo('Começa em', 'de', p.de, { tipo: 'date', ajuda: 'Vazio: já.' })}${campo('Termina em', 'ate', p.ate, { tipo: 'date', ajuda: 'Vazio: sem fim.' })}</div><b>Horário</b><div data-h></div><p class="fila rodape"><button class="b p">Salvar</button><button type="button" class="b" data-fechar>Voltar</button></p></form>`);
  const ler = horarios($('[data-h]', janela), p.horarios ?? [], 'O dia inteiro, todos os dias.');
  formulario($('form', janela), async (d) => {
    const marcados = (k) => Object.keys(d).filter((x) => x.startsWith(k)).map((x) => x.slice(2));
    const cs = [...marcados('c_'), ...catFora], prods = [...marcados('p_'), ...prodFora];
    if (!cupom && !d.tudo && !cs.length && !prods.length) throw new Error('Escolha onde vale: a loja toda, categorias ou produtos.');
    if (!cupom && d.tudo && marcados('c_').length + marcados('p_').length) throw new Error('Você marcou a loja toda e também itens. Deixe só um dos dois.');
    const corpo = { tipo: p.tipo, nome: d.nome, percentual: d.percentual ? Number(d.percentual) : null, horarios: ler(), de: d.de || null, ate: d.ate || null, ...(cupom ? { codigo: d.codigo.trim(), valor: d.valor.trim() ? emCentavos(d.valor) : null, minimo: d.minimo.trim() ? emCentavos(d.minimo) : 0, limite: d.limite ? Number(d.limite) : null } : { categorias: d.tudo ? [] : cs, produtos: d.tudo ? [] : prods }) };
    if (p.id) await api('PATCH', `${P}promocoes/${p.id}`, corpo); else await api('POST', P + 'promocoes', corpo);
    fechar(); avisar('Salvo. O totem já mudou.'); refazer();
  });
}
