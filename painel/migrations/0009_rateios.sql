-- Fase 3c: Pix de pessoa que pode ser divisão de um gasto (antes era pergunta no Telegram)

CREATE TABLE rateios (
  id INTEGER PRIMARY KEY,
  dono TEXT NOT NULL,
  tx_id TEXT NOT NULL,
  data TEXT NOT NULL,
  valor REAL NOT NULL,
  nome TEXT,
  chave TEXT,
  status TEXT NOT NULL DEFAULT 'nova',   -- nova, feito, nao, entrada
  lancamento_id INTEGER,
  valor_original REAL,
  quando TEXT
);
CREATE UNIQUE INDEX idx_rateio_tx ON rateios (dono, tx_id);

-- como costuma ser a divisão com cada pessoa (melhora a ordem das sugestões)
CREATE TABLE rateio_pessoas (
  dono TEXT NOT NULL,
  chave TEXT NOT NULL,
  sim INTEGER NOT NULL DEFAULT 0,
  nao INTEGER NOT NULL DEFAULT 0,
  nao_seguidos INTEGER NOT NULL DEFAULT 0,
  categorias TEXT,
  descricoes TEXT,
  PRIMARY KEY (dono, chave)
);

-- comentário do lançamento (ex: "dividido com Maria: original R$ 80,00")
ALTER TABLE lancamentos ADD COLUMN nota TEXT;
