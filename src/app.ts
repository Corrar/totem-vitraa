import { createHash, randomInt, randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { extname, join } from 'node:path';
import QRCode from 'qrcode';
import { abrirBanco, transacao } from './banco.ts';
import * as catalogo from './catalogo.ts';
import type { Config } from './config.ts';
import { lerPlanilha } from './csv.ts';
import { Eventos } from './eventos.ts';
import { dentro } from './horario.ts';
import { type Contexto, criarContexto, Erro, inteiro, invalido, Limite, logico, naoAchei, objeto, Rotas, texto, umDe } from './http.ts';
import * as inteligencia from './inteligencia.ts';
import { type Loja, Lojas } from './lojas.ts';
import { type Aparelho, Pedidos } from './pedidos.ts';
import * as promocoes from './promocoes.ts';
import { cifrarSenha, Cofre, conferirSenha, iguais, resumo, token } from './segredos.ts';
import { CONFIG_PADRAO } from './tipos.ts';
import { ESTILOS_DO_VIDRO } from './vidro.ts';

const TIPOS: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const CSP = `default-src 'self'; style-src 'self' ${ESTILOS_DO_VIDRO.join(' ')}; img-src 'self' https: http: data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'`;
const HORA = 3_600_000; const SESSAO_S = 30 * 86_400; const APARELHO_S = 400 * 86_400;

function carregarPublico(pasta: string) {
  const arquivos = new Map<string, { corpo: Buffer; tipo: string; etag: string }>();
  const ler = (sub: string) => { for (const e of readdirSync(join(pasta, sub), { withFileTypes: true })) { const c = `${sub}/${e.name}`; if (e.isDirectory()) ler(c); else arquivos.set(c, { corpo: readFileSync(join(pasta, c)), tipo: TIPOS[extname(e.name)] ?? 'application/octet-stream', etag: '' }); } };
  ler('');
  const h = createHash('sha256');
  for (const [k, a] of [...arquivos].sort((x, y) => x[0].localeCompare(y[0]))) h.update(k).update(a.corpo);
  const versao = h.digest('hex').slice(0, 12);
  const sw = arquivos.get('/totem/sw.js');
  if (sw) sw.corpo = Buffer.from(sw.corpo.toString('utf8').replaceAll('__VERSAO__', versao));
  for (const a of arquivos.values()) a.etag = `"${createHash('sha256').update(a.corpo).digest('hex').slice(0, 20)}"`;
  return { arquivos, versao };
}

export interface App { servidor: Server; lojas: Lojas; pedidos: Pedidos; parar(): Promise<void> }

const COOKIE = { totem: 'aparelho', senhas: 'tela' } as const;
export function criarApp(cfg: Config, opcoes: { rodadas?: boolean } = {}): App {
  const db = abrirBanco(join(cfg.pastaDados, 'totem.db'));
  const eventos = new Eventos(); const cofre = new Cofre(cfg.chaveSegredos);
  const lojas = new Lojas(db, cfg, cofre, eventos); const pedidos = new Pedidos(lojas, eventos);
  const { arquivos, versao } = carregarPublico(join(import.meta.dirname, '..', 'publico'));
  const rotas = new Rotas();
  const limites = { entrar: new Limite(10, 15 * 60_000), entrarIp: new Limite(60, 15 * 60_000), cadastro: new Limite(10, HORA), vinculo: new Limite(60, 10 * 60_000), vincular: new Limite(15, 10 * 60_000), pedido: new Limite(60, 60_000), testar: new Limite(30, 60_000), cupom: new Limite(20, 60_000), passos: new Limite(60, 60_000) };

  // Reler milhares de vendas a cada consulta do totem seria desperdício: o que ele aprende muda devagar.
  const memoria = new Map<string, { ate: number; dados: inteligencia.Aprendido }>();
  const aprendido = (loja: string) => { let m = memoria.get(loja); if (!m || m.ate < Date.now()) memoria.set(loja, m = { ate: Date.now() + 10 * 60_000, dados: inteligencia.aprender(db, loja) }); return m.dados; };

  // ── Quem está falando ──
  const lojaDe = (c: Contexto): Loja => {
    const t = c.cookie('sessao');
    const s = t ? (db.prepare('SELECT loja_id FROM sessoes WHERE token = ? AND expira > ?').get(resumo(t), Date.now()) as { loja_id: string } | undefined) : undefined;
    if (!s) throw new Erro(401, 'ENTRE', 'Entre com o e-mail e a senha da loja.');
    return lojas.obter(s.loja_id);
  };
  /** O totem dá sinal a cada minuto, no máximo: mais que isso em silêncio, está desligado. */
  const ligado = (visto: number | null, agora: number) => (visto ?? 0) > agora - 100_000;
  const aparelhoDe = (c: Contexto, tipo: 'totem' | 'senhas' = 'totem'): Aparelho => {
    const t = c.cookie(COOKIE[tipo]);
    const a = t ? (db.prepare('SELECT id, loja_id, nome, letra, imprime, visto_em FROM aparelhos WHERE token = ? AND tipo = ? AND revogado_em IS NULL').get(resumo(t), tipo) as unknown as (Aparelho & { visto_em: number | null }) | undefined) : undefined;
    if (!a) throw new Erro(401, 'SEM_VINCULO', 'Este aparelho não está vinculado a uma loja.');
    const agora = Date.now(); if ((a.visto_em ?? 0) < agora - 30_000) db.prepare('UPDATE aparelhos SET visto_em = ? WHERE id = ?').run(agora, a.id);
    // Ligou agora, ou voltou: o painel aberto fica sabendo sem recarregar.
    if (!ligado(a.visto_em, agora)) eventos.avisar(`loja:${a.loja_id}`, 'loja');
    return a;
  };
  const abrirSessao = (c: Contexto, loja: string) => {
    const t = token();
    db.prepare('INSERT INTO sessoes (token, loja_id, expira) VALUES (?,?,?)').run(resumo(t), loja, Date.now() + SESSAO_S * 1000);
    c.gravarCookie('sessao', t, SESSAO_S);
  };
  const painel = (metodo: string, caminho: string, f: (c: Contexto, l: Loja) => unknown) => rotas.em(metodo, `/api/painel${caminho}`, (c) => f(c, lojaDe(c)));
  const totem = (metodo: string, caminho: string, f: (c: Contexto, a: Aparelho) => unknown) => rotas.em(metodo, `/api/totem${caminho}`, (c) => f(c, aparelhoDe(c)));

  // ── Conta da loja ──
  rotas.em('POST', '/api/painel/cadastro', async (c) => {
    limites.cadastro.usar(c.ip);
    const b = await c.corpo();
    if (!iguais(texto(b.codigoInstalacao, 'Código de instalação', 200), cfg.codigoInstalacao)) throw new Erro(403, 'CODIGO_ERRADO', 'O código de instalação não confere. Confira com quem instalou o sistema.');
    const nome = texto(b.nome, 'Nome da loja', 60); const email = texto(b.email, 'E-mail', 200).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalido('E-mail inválido.');
    const senha = await cifrarSenha(texto(b.senha, 'Senha', 200, 10));
    if (db.prepare('SELECT 1 FROM lojas WHERE email = ?').get(email)) throw new Erro(409, 'JA_EXISTE', 'Já existe uma loja com este e-mail.');
    const id = randomUUID();
    db.prepare('INSERT INTO lojas (id, nome, email, senha, config, conector, criado_em) VALUES (?,?,?,?,?,?,?)').run(id, nome, email, senha, JSON.stringify(CONFIG_PADRAO), '{"tipo":"cupom"}', Date.now());
    abrirSessao(c, id);
    return { ok: true };
  });
  rotas.em('POST', '/api/painel/entrar', async (c) => {
    const b = await c.corpo(); const email = texto(b.email, 'E-mail', 200).toLowerCase(); const senha = texto(b.senha, 'Senha', 200);
    limites.entrarIp.usar(c.ip); limites.entrar.usar(`${c.ip} ${email}`);
    const l = db.prepare('SELECT id, senha FROM lojas WHERE email = ?').get(email) as { id: string; senha: string } | undefined;
    if (!(await conferirSenha(senha, l?.senha ?? null)) || !l) throw new Erro(401, 'SENHA_ERRADA', 'E-mail ou senha não conferem.');
    limites.entrar.zerar(`${c.ip} ${email}`);
    abrirSessao(c, l.id);
    return { ok: true };
  });
  rotas.em('POST', '/api/painel/sair', (c) => { const t = c.cookie('sessao'); if (t) db.prepare('DELETE FROM sessoes WHERE token = ?').run(resumo(t)); c.gravarCookie('sessao', null); return { ok: true }; });
  rotas.em('GET', '/api/painel/inicio', () => ({ primeiraVez: !db.prepare('SELECT 1 FROM lojas LIMIT 1').get() }));

  // ── Painel ──
  /** O PDV não recebe o pedido sozinho: quem está no caixa lê os códigos. */
  const codigosNoCupom = (l: Loja) => l.conector.tipo === 'cupom' || !lojas.conector(l).enviar;
  /** O Modufy só vende o que está no cardápio dele. */
  const soDoPdv = (l: Loja) => l.conector.tipo === 'modufy';
  const semCadastro = (l: Loja) => { if (soDoPdv(l)) throw new Erro(409, 'VEM_DO_PDV', 'Com o Modufy ligado, os produtos vêm todos de lá. Cadastre no Modufy e sincronize.'); };
  const verLoja = (l: Loja) => {
    const con = lojas.conector(l); const meio = lojas.meioPix(l);
    return { nome: l.nome, email: l.email, config: l.config, conector: lojas.verConector(l), sincronia: l.sincronia, importa: !!con.importar, envia: !!con.enviar, pixDoPdv: !!con.pix, pix: l.pix && { conta: l.pix.conta, teste: l.pix.teste }, pixAtivo: meio !== null, aceitaPromocao: lojas.aceitaPromocao(l), aberta: lojas.aberta(l), codigosNoCupom: codigosNoCupom(l), soDoPdv: soDoPdv(l), redeLocal: cfg.permitirRedeLocal, hoje: pedidos.diaDe(Date.now()) };
  };
  painel('GET', '/loja', (_c, l) => verLoja(l));
  painel('PATCH', '/loja', async (c, l) => { const b = await c.corpo(); lojas.salvarConfig(lojas.obter(l.id), b); return verLoja(lojas.obter(l.id)); });
  painel('POST', '/senha', async (c, l) => {
    const b = await c.corpo(); limites.entrar.usar(`senha ${l.id}`);
    const atual = db.prepare('SELECT senha FROM lojas WHERE id = ?').get(l.id) as { senha: string };
    if (!(await conferirSenha(texto(b.atual, 'Senha atual', 200), atual.senha))) throw new Erro(403, 'SENHA_ERRADA', 'A senha atual não confere.');
    const nova = await cifrarSenha(texto(b.nova, 'Senha nova', 200, 10));
    transacao(db, () => { db.prepare('UPDATE lojas SET senha = ? WHERE id = ?').run(nova, l.id); db.prepare('DELETE FROM sessoes WHERE loja_id = ?').run(l.id); });
    abrirSessao(c, l.id);
    return { ok: true };
  });
  painel('GET', '/eventos', (c, l) => { eventos.ouvir(`loja:${l.id}`, c.res); });

  const guardarImagem = async (c: Contexto): Promise<string> => {
    const b = await c.bytes(3 * 1024 * 1024); const ini = b.subarray(0, 12).toString('latin1');
    const ext = ini.startsWith('\xff\xd8\xff') ? 'jpg' : ini.startsWith('\x89PNG\r\n\x1a\n') ? 'png' : ini.startsWith('RIFF') && ini.endsWith('WEBP') ? 'webp' : null;
    if (!ext) throw invalido('Envie uma foto JPG, PNG ou WebP de até 3 MB.');
    /* `-r`: foto recortada, sem fundo. Vai no nome para o totem saber antes de abrir a foto, mesmo sem internet. */ const nome = `${createHash('sha256').update(b).digest('hex').slice(0, 32)}${c.busca.get('recorte') === '1' && ext !== 'jpg' ? '-r' : ''}.${ext}`; const destino = join(cfg.pastaDados, 'imagens', nome);
    if (!existsSync(destino)) await writeFile(destino, b, { mode: 0o600 });
    return `/imagens/${nome}`;
  };
  /** Guarda a imagem e devolve o endereço. Quem a põe na loja é o PATCH, junto com o resto: ou muda tudo, ou nada. */
  painel('POST', '/imagens', async (c) => ({ imagem: await guardarImagem(c) }));

  painel('GET', '/catalogo', (_c, l) => { const x = catalogo.listar(db, l.id); return { ...x, produtos: x.produtos.map((p) => ({ ...p, imagem: p.foto ?? p.imagem })), etiquetas: catalogo.ETIQUETAS }; });
  const mudouCatalogo = (l: Loja) => lojas.avisarTotens(l.id);
  painel('POST', '/produtos', async (c, l) => { semCadastro(l); const id = catalogo.salvarProduto(db, l.id, null, await c.corpo()); mudouCatalogo(l); return { id }; });
  painel('PATCH', '/produtos/:id', async (c, l) => { catalogo.salvarProduto(db, l.id, c.params.id, await c.corpo()); mudouCatalogo(l); return { ok: true }; });
  painel('DELETE', '/produtos/:id', (c, l) => { catalogo.apagarProduto(db, l.id, c.params.id); mudouCatalogo(l); return { ok: true }; });
  painel('PUT', '/produtos/:id/imagem', async (c, l) => {
    const p = catalogo.produto(db, l.id, c.params.id);
    if (!p?.ativo) throw naoAchei('Produto');
    const imagem = await guardarImagem(c);
    db.prepare('UPDATE produtos SET foto = ? WHERE loja_id = ? AND id = ?').run(imagem, l.id, p.id); mudouCatalogo(l);
    return { imagem };
  });
  painel('POST', '/categorias', async (c, l) => { const id = catalogo.salvarCategoria(db, l.id, null, await c.corpo()); mudouCatalogo(l); return { id }; });
  painel('PATCH', '/categorias/:id', async (c, l) => { catalogo.salvarCategoria(db, l.id, c.params.id, await c.corpo()); mudouCatalogo(l); return { ok: true }; });
  painel('PUT', '/categorias', async (c, l) => { catalogo.ordenarCategorias(db, l.id, (await c.corpo()).ordem); mudouCatalogo(l); return { ok: true }; });
  painel('DELETE', '/categorias/:id', (c, l) => { catalogo.apagarCategoria(db, l.id, c.params.id); mudouCatalogo(l); return { ok: true }; });
  /** Sem `aplicar=1`, só confere: o lojista vê o que vai mudar antes. */
  painel('POST', '/planilha', async (c, l) => {
    semCadastro(l);
    const { linhas, problemas } = lerPlanilha(await c.bytes(5 * 1024 * 1024));
    if (c.busca.get('aplicar') !== '1') {
      const x = catalogo.planejar(db, l.id, linhas, problemas);
      return { total: x.destino.size, novos: x.novos, alterados: x.alterados, problemas: x.problemas.slice(0, 50), quantosProblemas: x.problemas.length, amostra: linhas.slice(0, 5), sairiam: { quantos: x.saem.length, nomes: x.saem.slice(0, 20).map((p) => p.nome) } };
    }
    const r = catalogo.importarPlanilha(db, l.id, linhas, problemas, c.busca.get('desativarFora') === '1'); mudouCatalogo(l);
    return r;
  });

  painel('PUT', '/conector', async (c, l) => { limites.testar.usar(l.id); const b = await c.corpo(); const s = await lojas.trocarConector(l, lojas.lerConector(l, b)); return { sincronia: s }; });
  painel('POST', '/conector/sincronizar', async (_c, l) => { limites.testar.usar(l.id); const s = await lojas.sincronizar(l.id); if (s.erro) throw new Erro(422, 'PDV_NAO_RESPONDEU', s.erro); return { sincronia: s }; });
  painel('PUT', '/pix', async (c, l) => { limites.testar.usar(l.id); const t = texto((await c.corpo()).token, 'Chave de recebimento', 300, 20); if (!/^[\x21-\x7e]+$/.test(t)) throw invalido('Essa chave não serve: copie de novo, sem espaços no meio.'); await lojas.conectarPix(l, t); return { ok: true }; });
  painel('DELETE', '/pix', async (_c, l) => { await lojas.desconectarPix(l); return { ok: true }; });

  /** A TV conta, a cada consulta, se o som dela está ligado: muda, ela chama a senha e ninguém ouve. */
  const somDaTv = new Map<string, boolean>();
  /** As TVs ligadas agora. `som`: true, false ou null (ainda não contou). */
  const tvs = (loja: string) => (db.prepare(`SELECT id FROM aparelhos WHERE loja_id = ? AND tipo = 'senhas' AND revogado_em IS NULL AND visto_em > ?`).all(loja, Date.now() - 100_000) as { id: string }[]).map(({ id }) => ({ id, som: somDaTv.get(id) ?? null }));
  painel('GET', '/aparelhos', (_c, l) => {
    const agora = Date.now(), som = new Map(tvs(l.id).map((x) => [x.id, x.som])), as = db.prepare('SELECT id, nome, letra, imprime, tipo, visto_em AS vistoEm, criado_em AS criadoEm FROM aparelhos WHERE loja_id = ? AND revogado_em IS NULL ORDER BY letra').all(l.id) as { id: string; vistoEm: number | null }[];
    return { aparelhos: as.map((a) => ({ ...a, ligado: ligado(a.vistoEm, agora), som: som.get(a.id) ?? null })), agora };
  });
  /** Até onde a loja nova já andou. */
  painel('GET', '/comeco', (_c, l) => {
    const conta = (sql: string) => (db.prepare(`SELECT count(*) AS n FROM ${sql}`).get(l.id) as { n: number }).n;
    return {
      produtos: conta('produtos WHERE loja_id = ? AND ativo = 1'), aparelhos: conta(`aparelhos WHERE loja_id = ? AND tipo = 'totem' AND revogado_em IS NULL`), pedidos: conta('(SELECT 1 FROM pedidos WHERE loja_id = ? LIMIT 1)') > 0,
      identidade: (['cor', 'logo', 'capa', 'fundo', 'letra', 'cantos'] as const).some((k) => l.config[k] !== CONFIG_PADRAO[k]),
    };
  });
  painel('POST', '/aparelhos', async (c, l) => {
    limites.vincular.usar(l.id);
    const b = await c.corpo(); const codigo = texto(b.codigo, 'Código', 20).replace(/\D/g, ''); const nome = texto(b.nome, 'Nome do aparelho', 40); const imprime = b.imprime === undefined ? false : logico(b.imprime, 'Imprime');
    const t = token(); const id = randomUUID();
    const letra = transacao(db, () => {
      const v = db.prepare('SELECT segredo, tipo FROM vinculos WHERE codigo = ? AND expira > ? AND token IS NULL').get(codigo, Date.now()) as { segredo: string; tipo: string } | undefined;
      if (!v) throw new Erro(404, 'CODIGO_ERRADO', 'Não achei este código. Confira os 6 números na tela do aparelho: eles mudam a cada 10 minutos.');
      const usadas = new Set((db.prepare('SELECT letra FROM aparelhos WHERE loja_id = ? AND revogado_em IS NULL').all(l.id) as { letra: string }[]).map((x) => x.letra));
      // I e O ficam de fora: na senha, parecem 1 e 0.
      const letras = [...'ABCDEFGHJKLMNPQRSTUVWXYZ']; const livre = v.tipo === 'senhas' ? `tela ${id}` : [...letras, ...letras.flatMap((x) => letras.map((y) => x + y))].find((x) => !usadas.has(x))!;
      db.prepare('INSERT INTO aparelhos (id, loja_id, nome, letra, token, imprime, criado_em, tipo) VALUES (?,?,?,?,?,?,?,?)').run(id, l.id, nome, livre, resumo(t), +(imprime && v.tipo === 'totem'), Date.now(), v.tipo);
      db.prepare('UPDATE vinculos SET token = ? WHERE segredo = ?').run(t, v.segredo);
      return v.tipo === 'senhas' ? null : livre;
    });
    return { id, letra, tipo: letra === null ? 'senhas' : 'totem' };
  });
  const aparelhoDaLoja = (l: Loja, id: string) => { if (!db.prepare('SELECT 1 FROM aparelhos WHERE loja_id = ? AND id = ? AND revogado_em IS NULL').get(l.id, id)) throw naoAchei('Aparelho'); };
  painel('PATCH', '/aparelhos/:id', async (c, l) => {
    aparelhoDaLoja(l, c.params.id); const b = await c.corpo();
    if ('nome' in b) db.prepare('UPDATE aparelhos SET nome = ? WHERE id = ?').run(texto(b.nome, 'Nome', 40), c.params.id);
    if ('imprime' in b) db.prepare('UPDATE aparelhos SET imprime = ? WHERE id = ?').run(+logico(b.imprime, 'Imprime'), c.params.id);
    eventos.avisar(`aparelho:${c.params.id}`, 'atualizar');
    return { ok: true };
  });
  painel('DELETE', '/aparelhos/:id', (c, l) => { aparelhoDaLoja(l, c.params.id); db.prepare('UPDATE aparelhos SET revogado_em = ? WHERE id = ?').run(Date.now(), c.params.id); eventos.avisar(`aparelho:${c.params.id}`, 'atualizar'); eventos.encerrar(`aparelho:${c.params.id}`); return { ok: true }; });

  // ── Promoções, números e alertas ──
  const semPromocao = (l: Loja) => { if (!lojas.aceitaPromocao(l)) throw new Erro(409, 'VEM_DO_PDV', 'Com o Modufy, o preço é o de lá. Faça a promoção no Modufy.'); };
  painel('GET', '/promocoes', (_c, l) => ({ promocoes: promocoes.listar(db, l.id) }));
  painel('POST', '/promocoes', async (c, l) => { semPromocao(l); const id = promocoes.salvar(db, l.id, null, await c.corpo()); mudouCatalogo(l); return { id }; });
  painel('PATCH', '/promocoes/:id', async (c, l) => { promocoes.salvar(db, l.id, c.params.id, await c.corpo()); mudouCatalogo(l); return { ok: true }; });
  painel('DELETE', '/promocoes/:id', (c, l) => { promocoes.apagar(db, l.id, c.params.id); mudouCatalogo(l); return { ok: true }; });
  painel('GET', '/relatorio', (c, l) => { const d = Number(c.busca.get('dias') ?? 7); if (![1, 7, 30, 90].includes(d)) throw invalido('Período: 1, 7, 30 ou 90 dias.'); return inteligencia.relatorio(db, l.id, cfg.fuso, d); });
  painel('GET', '/alertas', (_c, l) => ({ alertas: inteligencia.alertas(db, l.id, { aberto: lojas.aberta(l), erroPdv: l.sincronia.erro ?? null, soCaixa: !l.config.caixa && lojas.temCaixa(l) }) }));

  painel('GET', '/pedidos', (c, l) => {
    const hoje = pedidos.diaDe(Date.now()); const dia = c.busca.get('dia') ?? hoje;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) throw invalido('Dia: use AAAA-MM-DD.');
    const nomes = new Map((db.prepare('SELECT id, nome FROM aparelhos WHERE loja_id = ?').all(l.id) as { id: string; nome: string }[]).map((a) => [a.id, a.nome]));
    const ver = (x: ReturnType<Pedidos['listar']>) => x.map((p) => pedidos.paraPainel(p, nomes));
    return { dia, hoje, pedidos: ver([...pedidos.listar(l.id, dia), ...(dia === hoje ? pedidos.deOntem(l.id, hoje) : [])]), problemas: ver(pedidos.comProblema(l.id)), agora: Date.now(), tvMuda: tvs(l.id).some((x) => x.som === false) };
  });
  painel('POST', '/pedidos/:id/:acao', async (c, l) => {
    const acao = umDe(c.params.acao, 'Ação', ['concluir', 'cancelar', 'reenviar', 'ja-esta-no-pdv', 'receber', 'pronto', 'desfazer'] as const);
    if (acao !== 'desfazer') return { ok: true, desfazMs: pedidos.agir(l.id, c.params.id, acao) };
    pedidos.desfazer(l.id, c.params.id, umDe((await c.corpo()).acao, 'O que desfazer', ['receber', 'pronto', 'concluir'] as const)); return { ok: true, desfazMs: 0 };
  });

  // ── Vínculo do aparelho ──
  rotas.em('POST', '/api/vinculo', async (c) => {
    limites.vinculo.usar(c.ip);
    const tipo = umDe((await c.corpo()).tipo ?? 'totem', 'Tipo', ['totem', 'senhas'] as const);
    const agora = Date.now(); db.prepare('DELETE FROM vinculos WHERE expira < ?').run(agora);
    const segredo = token(); let codigo = '';
    do codigo = String(randomInt(1_000_000)).padStart(6, '0'); while (db.prepare('SELECT 1 FROM vinculos WHERE codigo = ?').get(codigo));
    db.prepare('INSERT INTO vinculos (segredo, codigo, expira, tipo) VALUES (?,?,?,?)').run(resumo(segredo), codigo, agora + 600_000, tipo);
    c.gravarCookie('vinculo', segredo, 600);
    const base = cfg.urlPublica ?? `${c.seguro ? 'https' : 'http'}://${c.req.headers.host ?? ''}`;
    return { codigo, expiraEmS: 600, qr: await QRCode.toString(`${base}/painel/#/aparelhos?codigo=${codigo}`, { type: 'svg', margin: 0 }) };
  });
  rotas.em('GET', '/api/vinculo', (c) => {
    const s = c.cookie('vinculo');
    const v = s ? (db.prepare('SELECT token, tipo FROM vinculos WHERE segredo = ? AND expira > ?').get(resumo(s), Date.now()) as { token: string | null; tipo: 'totem' | 'senhas' } | undefined) : undefined;
    if (!v) return { situacao: 'vencido' };
    if (!v.token) return { situacao: 'esperando' };
    db.prepare('DELETE FROM vinculos WHERE segredo = ?').run(resumo(s!));
    c.gravarCookie('vinculo', null); c.gravarCookie(COOKIE[v.tipo], v.token, APARELHO_S);
    return { situacao: 'vinculado' };
  });

  // ── Totem ──
  /** O que o totem precisa saber para se desenhar. A prévia do painel usa o mesmo, com um aparelho de mentira. */
  const estadoDe = (l: Loja, aparelho: { nome: string; letra: string; imprime: boolean }, ultimoNumero: number) => {
    const meio = lojas.meioPix(l); const cat = catalogo.listar(db, l.id); const dia = pedidos.diaDe(Date.now());
    const agora = Date.now(); const promos = lojas.aceitaPromocao(l) ? promocoes.dePreco(db, l.id, cfg.fuso, agora) : []; const sabe = aprendido(l.id);
    // Categoria fora do horário some da tela: café da manhã não aparece no jantar.
    const naHora = new Set(cat.categorias.filter((x) => dentro(x.horarios, cfg.fuso, agora)).map((x) => x.id));
    const produtos = cat.produtos.filter((p) => !p.categoria_id || naHora.has(p.categoria_id)); const usadas = new Set(produtos.map((p) => p.categoria_id)); const ativos = new Set(produtos.map((p) => p.id));
    return {
      versao, aparelho, dia, fuso: cfg.fuso, ultimoNumero,
      loja: { nome: l.nome, ...l.config, caixa: lojas.temCaixa(l), aberto: lojas.aberta(l), abertoPdv: l.sincronia.aberto !== false, cupons: lojas.aceitaPromocao(l) && promocoes.listar(db, l.id).some((p) => p.tipo === 'cupom' && p.ativo), espera: l.config.mostrarEspera ? inteligencia.espera(db, l.id) : null, pix: meio !== null, pedeDocumento: meio?.pedeDocumento ?? false, codigosNoCupom: codigosNoCupom(l) },
      categorias: cat.categorias.filter((x) => usadas.has(x.id)).map(({ id, nome }) => ({ id, nome })),
      populares: inteligencia.populares(sabe, cfg.fuso, agora).filter((x) => ativos.has(x)).slice(0, 8),
      combina: Object.fromEntries(Object.entries(sabe.combina).filter(([x]) => ativos.has(x)).map(([x, ys]) => [x, ys.map((y) => y.id).filter((y) => ativos.has(y))]).filter(([, ys]) => ys.length)),
      produtos: produtos.map((p) => {
        const { preco, promocao } = promocoes.precoDe(p, promos);
        return { id: p.id, categoria: p.categoria_id, nome: p.nome, descricao: p.descricao, preco, ...(promocao ? { precoCheio: p.preco, promocao } : {}), imagem: p.foto ?? p.imagem, codigo: p.codigo, disponivel: catalogo.aVenda(p), destaque: !!p.destaque, etiquetas: p.etiquetas, ...(p.estoque !== null ? { estoque: p.estoque } : {}), adicionais: p.adicionais };
      }),
    };
  };
  totem('GET', '/estado', (c, a) => {
    c.gravarCookie('aparelho', c.cookie('aparelho')!, APARELHO_S);
    return estadoDe(lojas.obter(a.loja_id), { nome: a.nome, letra: a.letra, imprime: !!a.imprime }, pedidos.ultimoNumero(a, pedidos.diaDe(Date.now())));
  });
  painel('GET', '/previa', async (_c, l) => ({ estado: estadoDe(l, { nome: 'Prévia', letra: 'A', imprime: false }, 0), qr: await QRCode.toString('PREVIA: este QR nao cobra nada', { type: 'svg', margin: 0 }) }));
  totem('GET', '/eventos', (c, a) => { eventos.ouvir(`aparelho:${a.id}`, c.res); });
  totem('PUT', '/pedidos/:id', async (c, a) => { limites.pedido.usar(a.id); return pedidos.criar(a, c.params.id, await c.corpo()); });
  totem('GET', '/pedidos/:id', (c, a) => pedidos.consultarNoTotem(a, c.params.id));
  totem('POST', '/cupom', async (c, a) => {
    limites.cupom.usar(a.id); const b = await c.corpo(); const l = lojas.obter(a.loja_id);
    if (!lojas.aceitaPromocao(l)) throw new Erro(409, 'CUPOM_INVALIDO', 'Esta loja não aceita cupom no totem.');
    const { codigo, desconto } = promocoes.cupom(db, a.loja_id, cfg.fuso, texto(b.codigo, 'Cupom', 20), inteiro(b.total, 'Total', 0, 1e10), Date.now());
    return { codigo, desconto };
  });
  /** Contagem anônima do que acontece na tela: é o que alimenta as dicas do relatório. */
  const lotes = new Map<string, string[]>();
  totem('POST', '/passos', async (c, a) => {
    limites.passos.usar(a.id); const b = await c.corpo(); const passos: Record<string, number> = {};
    for (const [k, n] of Object.entries(objeto(b.passos ?? {}, 'Passos'))) passos[umDe(k, 'Passo', inteligencia.PASSOS)] = inteiro(n, 'Passo', 1, 1000);
    if (b.buscas !== undefined && (!Array.isArray(b.buscas) || b.buscas.length > 20)) throw invalido('Buscas: lista inválida.');
    const buscas = ((b.buscas ?? []) as unknown[]).map((x) => texto(x, 'Busca', 30).toLowerCase());
    // O totem repete o lote quando a resposta se perde no caminho: o que já entrou não conta de novo.
    const lote = b.lote === undefined ? null : texto(b.lote, 'Lote', 40), vistos = lotes.get(a.id) ?? []; if (lote && vistos.includes(lote)) return { ok: true };
    transacao(db, () => inteligencia.contar(db, a.loja_id, pedidos.diaDe(Date.now()), passos, buscas)); if (lote) lotes.set(a.id, [...vistos, lote].slice(-20)); return { ok: true };
  });

  // ── TV de senhas ──
  rotas.em('GET', '/api/senhas/estado', (c) => { const a = aparelhoDe(c, 'senhas'); const som = c.busca.get('som'); if (som === '0' || som === '1') { if (somDaTv.get(a.id) !== (som === '1')) eventos.avisar(`loja:${a.loja_id}`, 'tv'); somDaTv.set(a.id, som === '1'); } c.gravarCookie('tela', c.cookie('tela')!, APARELHO_S); const l = lojas.obter(a.loja_id); return { versao, loja: { nome: l.nome, cor: l.config.cor, logo: l.config.logo, fundo: l.config.fundo, cantos: l.config.cantos, letra: l.config.letra }, espera: inteligencia.espera(db, l.id), ...pedidos.paraSenhas(l.id) }; });
  rotas.em('GET', '/api/senhas/eventos', (c) => { const a = aparelhoDe(c, 'senhas'); eventos.ouvir([`senhas:${a.loja_id}`, `aparelho:${a.id}`], c.res); });
  totem('POST', '/pedidos/:id/desistir', (c, a) => pedidos.desistir(a, c.params.id));

  rotas.em('GET', '/saude', () => { db.prepare('SELECT 1').get(); return { ok: true, versao }; });

  // ── HTTP ──
  const servidor = createServer((req, res) => { void atender(req, res); });
  servidor.requestTimeout = 60_000; servidor.headersTimeout = 20_000;
  async function atender(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) {
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer'); res.setHeader('content-security-policy', CSP);
    const responder = (status: number, corpo: unknown) => { if (res.headersSent) { res.end(); return; } res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(corpo)); };
    try {
      const url = new URL(req.url ?? '/', 'http://totem'); const metodo = req.method ?? 'GET';
      if (metodo === 'GET' || metodo === 'HEAD') if (servirArquivo(url.pathname)) return;
      const r = rotas.achar(metodo, url.pathname);
      if (r === null) throw new Erro(404, 'NAO_ENCONTRADO', 'Endereço não encontrado.');
      if (r === 'metodo') throw new Erro(405, 'METODO', 'Método não aceito neste endereço.');
      // Formulário de outro site não consegue mandar este cabeçalho.
      if (metodo !== 'GET' && req.headers['x-totem'] !== '1') throw new Erro(403, 'ORIGEM', 'Requisição recusada.');
      const c = criarContexto(req, res, url, r.params, cfg.proxies, cfg.urlPublica?.startsWith('https:') ?? false);
      const corpo = await r.handler(c);
      if (corpo !== undefined) responder(200, corpo);
    } catch (e) {
      if (e instanceof Erro) { if (e.status === 413) res.setHeader('connection', 'close'); responder(e.status, { erro: { codigo: e.codigo, mensagem: e.message, ...e.extra } }); } else {
        console.error(`${req.method} ${String(req.url).split('?')[0]}:`, e);
        responder(500, { erro: { codigo: 'INTERNO', mensagem: 'Algo deu errado aqui. Tente de novo.' } });
      }
    }
    function servirArquivo(caminho: string): boolean {
      if (caminho === '/') { res.writeHead(302, { location: '/totem/' }).end(); return true; }
      if (['/totem', '/painel', '/senhas'].includes(caminho)) { res.writeHead(302, { location: `${caminho}/` }).end(); return true; }
      const img = /^\/imagens\/([0-9a-f]{32}(?:-r)?\.(?:jpg|png|webp))$/.exec(caminho);
      if (img) {
        const f = join(cfg.pastaDados, 'imagens', img[1]);
        if (!existsSync(f)) return false;
        res.writeHead(200, { 'content-type': TIPOS[extname(f)], 'cache-control': 'public, max-age=31536000, immutable' }).end(readFileSync(f)); return true;
      }
      const a = arquivos.get(caminho.endsWith('/') ? `${caminho}index.html` : caminho);
      if (!a) return false;
      // O service worker guarda as fotos que vêm do PDV: a busca dele obedece à política com que ele foi servido.
      if (caminho === '/totem/sw.js') res.setHeader('content-security-policy', `${CSP}; connect-src 'self' https: http:`);
      if (req.headers['if-none-match'] === a.etag) { res.writeHead(304, { etag: a.etag }).end(); return true; }
      res.writeHead(200, { 'content-type': a.tipo, etag: a.etag, 'cache-control': caminho.startsWith('/fontes/') ? 'public, max-age=31536000, immutable' : 'no-cache' }).end(a.corpo); return true;
    }
  }

  // ── Trabalho de fundo ──
  pedidos.retomar();
  const relogios: NodeJS.Timeout[] = [];
  if (opcoes.rodadas !== false) {
    let ocupado = false;
    relogios.push(setInterval(() => { if (ocupado) return; ocupado = true; pedidos.rodada().catch((e) => console.error('rodada:', e)).finally(() => { ocupado = false; }); }, 2_000));
    relogios.push(setInterval(() => { void lojas.sincronizarTodas(); }, 5 * 60_000));
    const faxina = () => { pedidos.esquecerPessoas(); db.prepare('DELETE FROM sessoes WHERE expira < ?').run(Date.now()); };
    faxina(); relogios.push(setInterval(faxina, 6 * HORA));
    void lojas.sincronizarTodas();
  }
  return {
    servidor, lojas, pedidos,
    async parar() { relogios.forEach(clearInterval); eventos.fechar(); await new Promise<void>((ok) => { servidor.close(() => ok()); servidor.closeIdleConnections(); setTimeout(() => servidor.closeAllConnections(), 3_000).unref(); }); db.close(); },
  };
}
