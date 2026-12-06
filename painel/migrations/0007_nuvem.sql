-- Fase 3: a nuvem lê o Meu Pluggy e lança na base do app

-- o que precisa de conferência (pergunta ou motivo), se a categoria veio da IA, sugestões e a chave do aprendizado
ALTER TABLE lancamentos ADD COLUMN revisar TEXT;
ALTER TABLE lancamentos ADD COLUMN sugerido INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lancamentos ADD COLUMN opcoes TEXT;
ALTER TABLE lancamentos ADD COLUMN chave TEXT;

-- cada transação do banco já decidida (lançada, ignorada, duplicada...), pra não decidir de novo
CREATE TABLE nuvem_vistos (
  dono TEXT NOT NULL,
  tx_id TEXT NOT NULL,
  status TEXT,
  motivo TEXT,
  quando TEXT,
  PRIMARY KEY (dono, tx_id)
);

-- categoria que a pessoa escolheu pra um estabelecimento (vale nas próximas vezes)
CREATE TABLE aprendizado (
  dono TEXT NOT NULL,
  chave TEXT NOT NULL,
  categoria TEXT NOT NULL,
  descricao TEXT,
  origem TEXT NOT NULL DEFAULT 'usuario',
  quando TEXT,
  PRIMARY KEY (dono, chave)
);

CREATE TABLE nuvem_execucoes (
  id INTEGER PRIMARY KEY,
  dono TEXT NOT NULL,
  inicio TEXT NOT NULL,
  fim TEXT,
  origem TEXT,
  status TEXT,
  resumo TEXT
);
CREATE INDEX idx_exec_dono ON nuvem_execucoes (dono, id);
