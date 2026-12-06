-- formato de cada tipo de transação de cada banco, sem dado pessoal (uma amostra por formato)
CREATE TABLE amostras_banco (
  assinatura TEXT PRIMARY KEY,
  instituicao TEXT NOT NULL,
  cartao INTEGER NOT NULL DEFAULT 0,
  exemplo TEXT NOT NULL,
  decisao TEXT,
  vezes INTEGER NOT NULL DEFAULT 1,
  primeira TEXT NOT NULL,
  ultima TEXT NOT NULL
);
-- quais contas já mandaram cada formato (e quando foi a primeira vez)
CREATE TABLE amostras_contas (
  assinatura TEXT NOT NULL,
  dono TEXT NOT NULL,
  quando TEXT NOT NULL,
  PRIMARY KEY (assinatura, dono)
);
CREATE INDEX idx_amostras_contas_dono ON amostras_contas (dono, quando);
-- diferença entre o saldo que o app calcula e o dos bancos, um registro por dia
CREATE TABLE saude_contas (
  dono TEXT NOT NULL,
  dia TEXT NOT NULL,
  diferenca REAL NOT NULL,
  real REAL,
  PRIMARY KEY (dono, dia)
);
