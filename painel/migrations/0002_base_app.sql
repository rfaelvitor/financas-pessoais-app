-- Fase 2: duas bases de lançamentos lado a lado
--   planilha: espelho da planilha (o PC troca tudo a cada envio), como na fase 1
--   app:      lançamentos que vivem no próprio app (editados aqui, depois vindos do banco e do Telegram)
-- Até a migração de janeiro as duas rodam juntas pra comparar; depois a base app vira a fonte

CREATE TABLE lancamentos_novo (
  id INTEGER PRIMARY KEY,
  dono TEXT NOT NULL,
  base TEXT NOT NULL DEFAULT 'planilha',
  ano INTEGER NOT NULL,
  linha INTEGER NOT NULL,
  data TEXT,
  mes TEXT,
  categoria TEXT,
  tipo TEXT,
  forma TEXT,
  descricao TEXT,
  valor REAL,
  cashback REAL,
  origem TEXT,        -- planilha, copia, manual, pluggy, telegram
  ext_id TEXT,        -- id da transação no banco, pra não entrar duas vezes
  criado_em TEXT,
  alterado_em TEXT
);

INSERT INTO lancamentos_novo (dono, base, ano, linha, data, mes, categoria, tipo, forma, descricao, valor, cashback, origem)
  SELECT dono, 'planilha', ano, linha, data, mes, categoria, tipo, forma, descricao, valor, cashback, 'planilha' FROM lancamentos;

DROP TABLE lancamentos;
ALTER TABLE lancamentos_novo RENAME TO lancamentos;
CREATE INDEX idx_lanc_dono ON lancamentos (dono, base, ano, linha);
CREATE UNIQUE INDEX idx_lanc_ext ON lancamentos (dono, base, ext_id) WHERE ext_id IS NOT NULL;

CREATE TABLE ajuste_saldo_novo (
  dono TEXT NOT NULL,
  base TEXT NOT NULL DEFAULT 'planilha',
  linha INTEGER NOT NULL,
  valor REAL,
  saldo_real REAL,
  PRIMARY KEY (dono, base, linha)
);
INSERT INTO ajuste_saldo_novo (dono, base, linha, valor, saldo_real) SELECT dono, 'planilha', linha, valor, saldo_real FROM ajuste_saldo;
DROP TABLE ajuste_saldo;
ALTER TABLE ajuste_saldo_novo RENAME TO ajuste_saldo;
