import { DatabaseSync } from 'node:sqlite';

export type Banco = DatabaseSync;

const MIGRACOES = [`
CREATE TABLE lojas (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, email TEXT NOT NULL UNIQUE, senha TEXT NOT NULL,
  config TEXT NOT NULL, conector TEXT NOT NULL, pix TEXT, sincronia TEXT NOT NULL DEFAULT '{}', criado_em INTEGER NOT NULL
) STRICT;
CREATE TABLE sessoes (
  token TEXT PRIMARY KEY, loja_id TEXT NOT NULL REFERENCES lojas(id) ON DELETE CASCADE, expira INTEGER NOT NULL
) STRICT;
CREATE TABLE aparelhos (
  id TEXT PRIMARY KEY, loja_id TEXT NOT NULL REFERENCES lojas(id) ON DELETE CASCADE, nome TEXT NOT NULL, letra TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE, imprime INTEGER NOT NULL DEFAULT 0, visto_em INTEGER, criado_em INTEGER NOT NULL, revogado_em INTEGER
) STRICT;
CREATE UNIQUE INDEX aparelhos_letra ON aparelhos(loja_id, letra) WHERE revogado_em IS NULL;
CREATE TABLE vinculos (
  segredo TEXT PRIMARY KEY, codigo TEXT NOT NULL UNIQUE, expira INTEGER NOT NULL, token TEXT
) STRICT;
CREATE TABLE categorias (
  id TEXT PRIMARY KEY, loja_id TEXT NOT NULL REFERENCES lojas(id) ON DELETE CASCADE, externo TEXT, nome TEXT NOT NULL,
  posicao INTEGER NOT NULL DEFAULT 0, ativo INTEGER NOT NULL DEFAULT 1, UNIQUE(loja_id, id)
) STRICT;
CREATE INDEX categorias_loja ON categorias(loja_id, posicao);
CREATE TABLE produtos (
  id TEXT PRIMARY KEY, loja_id TEXT NOT NULL REFERENCES lojas(id) ON DELETE CASCADE, categoria_id TEXT, externo TEXT,
  nome TEXT NOT NULL, descricao TEXT NOT NULL DEFAULT '', preco INTEGER NOT NULL CHECK (preco >= 0), imagem TEXT, codigo TEXT,
  adicionais TEXT NOT NULL DEFAULT '[]', posicao INTEGER NOT NULL DEFAULT 0, disponivel INTEGER NOT NULL DEFAULT 1,
  ativo INTEGER NOT NULL DEFAULT 1, FOREIGN KEY (loja_id, categoria_id) REFERENCES categorias(loja_id, id)
) STRICT;
CREATE INDEX produtos_loja ON produtos(loja_id, ativo, posicao);
CREATE UNIQUE INDEX produtos_codigo ON produtos(loja_id, codigo) WHERE codigo IS NOT NULL AND ativo = 1;
CREATE TABLE pedidos (
  id TEXT PRIMARY KEY, loja_id TEXT NOT NULL REFERENCES lojas(id) ON DELETE CASCADE, aparelho_id TEXT NOT NULL REFERENCES aparelhos(id),
  letra TEXT NOT NULL, numero INTEGER NOT NULL, dia TEXT NOT NULL, consumo TEXT, nome TEXT, documento TEXT,
  itens TEXT NOT NULL, total INTEGER NOT NULL, pagamento TEXT NOT NULL, estado TEXT NOT NULL, pago_em INTEGER,
  pix TEXT, pix_expira INTEGER, sem_internet INTEGER NOT NULL DEFAULT 0, avisos TEXT NOT NULL DEFAULT '[]', criado_em INTEGER NOT NULL,
  envio TEXT NOT NULL, tentativas INTEGER NOT NULL DEFAULT 0, proxima INTEGER NOT NULL DEFAULT 0, erro TEXT, numero_externo TEXT
) STRICT;
CREATE INDEX pedidos_dia ON pedidos(loja_id, dia, criado_em);
CREATE INDEX pedidos_senha ON pedidos(loja_id, letra, dia, numero);
CREATE INDEX pedidos_envio ON pedidos(envio, proxima) WHERE envio IN ('pendente', 'enviando');
CREATE INDEX pedidos_pix ON pedidos(estado) WHERE estado IN ('aguardando_pagamento', 'cancelando');
`, `
ALTER TABLE produtos ADD COLUMN foto TEXT;
ALTER TABLE produtos ADD COLUMN destaque INTEGER NOT NULL DEFAULT 0;
ALTER TABLE produtos ADD COLUMN pausado INTEGER NOT NULL DEFAULT 0;
ALTER TABLE produtos ADD COLUMN estoque INTEGER;
ALTER TABLE produtos ADD COLUMN etiquetas TEXT NOT NULL DEFAULT '[]';
ALTER TABLE categorias ADD COLUMN horarios TEXT NOT NULL DEFAULT '[]';
ALTER TABLE aparelhos ADD COLUMN tipo TEXT NOT NULL DEFAULT 'totem';
ALTER TABLE vinculos ADD COLUMN tipo TEXT NOT NULL DEFAULT 'totem';
ALTER TABLE pedidos ADD COLUMN desconto INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pedidos ADD COLUMN cupom_id TEXT;
ALTER TABLE pedidos ADD COLUMN cupom TEXT;
ALTER TABLE pedidos ADD COLUMN pronto_em INTEGER;
ALTER TABLE pedidos ADD COLUMN chamado_em INTEGER;
CREATE TABLE promocoes (
  id TEXT PRIMARY KEY, loja_id TEXT NOT NULL REFERENCES lojas(id) ON DELETE CASCADE, dados TEXT NOT NULL, codigo TEXT,
  ativo INTEGER NOT NULL DEFAULT 1, usos INTEGER NOT NULL DEFAULT 0, apagada INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX promocoes_loja ON promocoes(loja_id, apagada);
CREATE TABLE passos (loja_id TEXT NOT NULL REFERENCES lojas(id) ON DELETE CASCADE, dia TEXT NOT NULL, nome TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (loja_id, dia, nome)) STRICT;
CREATE TABLE buscas (loja_id TEXT NOT NULL REFERENCES lojas(id) ON DELETE CASCADE, dia TEXT NOT NULL, termo TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (loja_id, dia, termo)) STRICT;
CREATE INDEX pedidos_pronto ON pedidos(loja_id, pronto_em) WHERE pronto_em IS NOT NULL;
CREATE INDEX pedidos_criado ON pedidos(loja_id, criado_em);
`, `
ALTER TABLE pedidos ADD COLUMN devolvido INTEGER NOT NULL DEFAULT 0;
ALTER TABLE produtos ADD COLUMN guardado INTEGER NOT NULL DEFAULT 0;
`, `
ALTER TABLE pedidos ADD COLUMN chegou_em INTEGER;
`];

export function abrirBanco(caminho: string): Banco {
  const db = new DatabaseSync(caminho);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  const { user_version: versao } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (versao > MIGRACOES.length) throw new Error('O banco é de uma versão mais nova do Totem Livre.');
  for (let i = versao; i < MIGRACOES.length; i++) {
    transacao(db, () => { db.exec(MIGRACOES[i]); db.exec(`PRAGMA user_version = ${i + 1}`); });
  }
  return db;
}

/** Síncrona de propósito: nada assíncrono pode entrar no meio de uma transação do SQLite. */
export function transacao<T>(db: Banco, f: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}
