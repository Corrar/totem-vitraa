import { $, api, aplicarMarca, bruto, html, pintar } from '/comum/util.js';
import { dizer, soletrar } from '/comum/voz.js';
const tela = $('#tela'), botao = $('#som');
let est = null, versao = null, fonte = null, som = null, semRede = false; const anunciadas = new Map(); let primeira = true;

// ── Som: o navegador só deixa tocar depois de um toque (ou com --autoplay-policy=no-user-gesture-required) ──
function sino() { if (som?.state !== 'running') return; for (const [f, t] of [[784, 0], [1047, .22]]) { const o = som.createOscillator(), g = som.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.35, som.currentTime + t); g.gain.exponentialRampToValueAtTime(.001, som.currentTime + t + .7); o.connect(g).connect(som.destination); o.start(som.currentTime + t); o.stop(som.currentTime + t + .7); } }
async function ligarSom() { try { som ??= new AudioContext(); await Promise.race([som.resume(), new Promise((ok) => setTimeout(ok, 500))]); } catch { /* aparelho sem som */ } botao.hidden = !som || som.state === 'running'; }
document.addEventListener('pointerdown', () => { void ligarSom(); document.documentElement.requestFullscreen?.().catch(() => undefined); });

const fila = []; let chamando = null;
function proxima() {
  if (chamando || !fila.length) return; chamando = fila.shift(); desenhar(); sino();
  const p = chamando; const fim = Date.now() + 7000;
  setTimeout(() => dizer(`Senha ${soletrar(p.senha)}. ${p.nome ? `${p.nome}, seu` : 'Seu'} pedido está pronto.`, 'pt-BR', { fila: true, aoFim: () => setTimeout(() => { chamando = null; desenhar(); proxima(); }, Math.max(0, fim - Date.now())) }), 900);
}
const senha = (p) => html`<li><b class="senha">${p.senha}</b>${p.nome ? html`<span>${p.nome}</span>` : ''}</li>`;
function desenhar() {
  if (!est) return;
  if (chamando) { document.body.dataset.modo = 'chamando'; pintar(tela, html`<section class="chamada" role="alert"><p>Pedido pronto</p><b class="senha">${chamando.senha}</b>${chamando.nome ? html`<p class="nome">${chamando.nome}</p>` : ''}</section>`); return; }
  document.body.dataset.modo = 'lista';
  pintar(tela, html`<header>${est.loja.logo ? html`<img class="logo" src="${est.loja.logo}" alt="${est.loja.nome}">` : html`<strong data-letra="${est.loja.nome.trim().slice(0, 1).toUpperCase()}">${est.loja.nome}</strong>`}${semRede ? html`<span class="rede">Sem conexão</span>` : ''}<time>${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time></header>
    <section class="prontos"><h1>Pode <em>retirar</em></h1><ul>${est.prontos.slice(0, 8).map(senha)}</ul>${est.prontos.length ? '' : html`<p>Sua senha aparece aqui quando ficar pronta.</p>`}</section>
    <section class="fazendo"><h2>Preparando</h2><ul>${est.preparando.slice(0, 18).map(senha)}</ul>${est.preparando.length > 18 ? html`<p>e mais ${est.preparando.length - 18}</p>` : ''}${est.espera ? html`<p class="espera">Está levando cerca de <b>${est.espera} min</b></p>` : ''}</section>`);
}
async function carregar() {
  try {
    const e = await api('GET', '/api/senhas/estado'); if (versao && versao !== e.versao) { location.reload(); return; }
    versao = e.versao; est = e; semRede = false; aplicarMarca(e.loja); document.title = `Senhas · ${e.loja.nome}`;
    // Quem já estava pronto quando a TV ligou não é chamado de novo.
    for (const p of [...e.prontos].reverse()) { if (!primeira && anunciadas.get(p.senha) !== p.chamado) { const i = fila.findIndex((x) => x.senha === p.senha); if (i < 0) fila.push(p); } anunciadas.set(p.senha, p.chamado); }
    primeira = false; ouvir(); if (chamando) return; desenhar(); proxima();
  } catch (e) {
    if (e.status === 401) { fonte?.close(); fonte = null; est = null; void vincular(); return; }
    semRede = true; if (est) desenhar(); else { pintar(tela, html`<section class="vinculo"><h1>Sem conexão com o servidor</h1></section>`); setTimeout(carregar, 4_000); }
  }
}
function ouvir() { if (fonte) return; fonte = new EventSource('/api/senhas/eventos'); fonte.addEventListener('atualizar', () => void carregar()); fonte.onopen = () => void carregar(); fonte.onerror = () => { if (fonte?.readyState === 2) fonte = null; }; }
let vinculando = false;
async function vincular() {
  if (vinculando) return; vinculando = true; document.body.dataset.modo = 'vinculo'; const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
  while (!est) {
    try {
      const v = await api('POST', '/api/vinculo', { tipo: 'senhas' });
      pintar(tela, html`<section class="vinculo"><h1>Vincule esta <em>TV</em></h1><p>No painel da loja, abra <b>Aparelhos</b> e digite:</p><p class="codigo senha">${v.codigo.slice(0, 3)} ${v.codigo.slice(3)}</p><div class="qr">${bruto(v.qr)}</div></section>`);
      const ate = Date.now() + 590_000; let s = 'esperando';
      while (s === 'esperando' && Date.now() < ate) { await pausa(2000); s = await api('GET', '/api/vinculo').then((r) => r.situacao, (e) => { if (e.status === 0) return 'esperando'; throw e; }); }
      if (s === 'vinculado') { vinculando = false; void carregar(); return; }
    } catch (e) { pintar(tela, html`<section class="vinculo"><h1>${e.message}</h1></section>`); await pausa(5000); }
  }
  vinculando = false;
}
setInterval(() => { if (est) void carregar(); }, 20_000);
const acordado = () => navigator.wakeLock?.request('screen').catch(() => undefined); document.addEventListener('visibilitychange', () => { if (!document.hidden) { void acordado(); void carregar(); } });
void acordado(); void ligarSom(); void carregar();
