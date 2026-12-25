// O totem de ensaio: responde dentro do próprio navegador. Serve à prévia do painel (o cardápio vem da página que a abriu)
// e à vitrine (vem de dados.js). Pedido e Pix são de mentira, e nada sai do aparelho.
(() => {
  const dentro = !window.VITRINE; const { estado, qr } = window.VITRINE ?? window.parent.VITRINE, pedidos = new Map(), deVerdade = window.fetch.bind(window); let numero = 0;
  // Dentro do painel, no mesmo endereço do totem de verdade: a prévia guarda tudo na memória e não encosta na fila de pedidos nem na contagem das senhas dele.
  window.ENSAIO = true;
  if (dentro) { const m = new Map(); Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: (k) => m.get(k) ?? null, setItem: (k, x) => void m.set(k, String(x)), removeItem: (k) => void m.delete(k) } }); }
  const responder = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
  const erro = (status, codigo, mensagem) => responder({ erro: { codigo, mensagem } }, status);
  const mostrar = (p) => {
    // O Pix de mentira "cai" sozinho depois de alguns segundos, para dar para ver a tela da senha.
    if (p.estado === 'aguardando_pagamento' && Date.now() > p.cai) { p.estado = 'confirmado'; p.pago = true; }
    return { ...p, pix: p.estado === 'aguardando_pagamento' ? { copiaECola: '', qr, expira: p.criadoEm + 300_000, agora: Date.now() } : null };
  };
  function receber(id, corpo) {
    if (pedidos.has(id)) return pedidos.get(id);
    const produtos = new Map(estado.produtos.map((p) => [p.id, p]));
    const itens = corpo.itens.map((i) => { const p = produtos.get(i.produtoId), opcoes = p.adicionais.flatMap((g) => g.opcoes).filter((o) => i.opcoes.includes(o.id)); return { nome: p.nome, quantidade: i.quantidade, total: (p.preco + opcoes.reduce((s, o) => s + o.preco, 0)) * i.quantidade, obs: i.obs ?? null, economia: ((p.precoCheio ?? p.preco) - p.preco) * i.quantidade, codigo: p.codigo, opcoes }; });
    const cheio = itens.reduce((s, i) => s + i.total, 0), pix = corpo.pagamento === 'pix'; numero = Math.max(numero + 1, corpo.numero ?? 1);
    const p = { id, numero, senha: estado.aparelho.letra + String(numero).padStart(3, '0'), estado: pix ? 'aguardando_pagamento' : 'confirmado', consumo: corpo.consumo, nome: corpo.nome, itens, total: corpo.totalVisto, desconto: cheio - corpo.totalVisto, cupom: corpo.cupom ?? null, pagamento: corpo.pagamento, pago: !corpo.totalVisto, criadoEm: Date.now(), cai: Date.now() + 9000 };
    pedidos.set(id, p); return p;
  }
  const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
  window.fetch = async (alvo, op = {}) => {
    const caminho = new URL(typeof alvo === 'string' ? alvo : alvo.url, location.href).pathname; if (!caminho.startsWith('/api/')) return deVerdade(alvo, op);
    const corpo = typeof op.body === 'string' ? JSON.parse(op.body) : null; const m = /^\/api\/totem\/pedidos\/([^/]+)(\/desistir)?$/.exec(caminho);
    if (caminho === '/api/totem/estado') return responder({ ...estado, agora: Date.now() });
    if (caminho === '/api/totem/cupom') return /^praca10$/i.test(corpo.codigo.trim()) ? responder({ codigo: 'PRACA10', desconto: Math.round(corpo.total / 10) }) : erro(409, 'CUPOM_INVALIDO', 'Este cupom não existe. Na demonstração, use PRACA10.');
    if (m && op.method === 'PUT') { await esperar(700); return responder(mostrar(receber(m[1], corpo))); }
    if (m) { const p = pedidos.get(m[1]); if (!p) return erro(404, 'NAO_ENCONTRADO', 'Pedido não encontrado.'); if (m[2] && p.estado === 'aguardando_pagamento') p.estado = 'cancelado'; return responder(mostrar(p)); }
    return responder({ ok: true });
  };
  window.EventSource = class { constructor() { this.readyState = 1; setTimeout(() => this.onopen?.(), 0); } addEventListener(tipo, f) { if (tipo === 'atualizar') window.mudou = f; } close() { this.readyState = 2; } };
  // O aparelho guarda o estado para funcionar sem internet; na vitrine não há aplicativo para instalar.
  if ('serviceWorker' in navigator) navigator.serviceWorker.register = () => Promise.resolve();
})();
