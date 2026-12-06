-- Objetivos e plano de economia (tela Objetivos)
--   objetivos: meta de valor com prazo; o progresso vem de onde a pessoa escolher:
--     manual (o que ela marca que guardou), investido (o saldo investido de hoje) ou economia (sobra do mês, receita menos despesa)
--   objetivo_movs: o que foi guardado em cada mês nos objetivos manuais
--   plano_economia: quanto planeja economizar em cada mês; o painel usa como meta quando não tem outra

CREATE TABLE objetivos (
  id INTEGER PRIMARY KEY,
  dono TEXT NOT NULL,
  nome TEXT NOT NULL,
  alvo REAL NOT NULL,
  prazo TEXT,                -- AAAA-MM
  inicio TEXT NOT NULL,      -- AAAA-MM, de quando conta
  inicial REAL NOT NULL DEFAULT 0,
  fonte TEXT NOT NULL DEFAULT 'manual',
  icone TEXT,
  concluido_em TEXT,
  criado_em TEXT,
  alterado_em TEXT
);
CREATE INDEX objetivos_dono ON objetivos (dono);

CREATE TABLE objetivo_movs (
  id INTEGER PRIMARY KEY,
  dono TEXT NOT NULL,
  objetivo_id INTEGER NOT NULL,
  mes TEXT NOT NULL,         -- AAAA-MM
  valor REAL NOT NULL,
  nota TEXT,
  criado_em TEXT
);
CREATE INDEX objetivo_movs_obj ON objetivo_movs (dono, objetivo_id);

CREATE TABLE plano_economia (
  dono TEXT NOT NULL,
  ano INTEGER NOT NULL,
  mes INTEGER NOT NULL,
  meta REAL NOT NULL,
  PRIMARY KEY (dono, ano, mes)
);
