-- Lançamentos espelhados da planilha (a planilha é a fonte nesta fase)
CREATE TABLE IF NOT EXISTS lancamentos (
  dono TEXT NOT NULL,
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
  PRIMARY KEY (dono, ano, linha)
);

CREATE TABLE IF NOT EXISTS ajuste_saldo (
  dono TEXT NOT NULL,
  linha INTEGER NOT NULL,
  valor REAL,
  saldo_real REAL,
  PRIMARY KEY (dono, linha)
);

-- Valores digitados à mão (FGTS, saldo de anos anteriores...) e listas da planilha
CREATE TABLE IF NOT EXISTS config (
  dono TEXT NOT NULL,
  chave TEXT NOT NULL,
  valor TEXT,
  PRIMARY KEY (dono, chave)
);

-- "Motivo principal" de cada mês, que aparece ao tocar no mês
CREATE TABLE IF NOT EXISTS motivos (
  dono TEXT NOT NULL,
  ano INTEGER NOT NULL,
  mes INTEGER NOT NULL,
  motivo TEXT,
  PRIMARY KEY (dono, ano, mes)
);

-- Quem entra no painel e de quem são os dados que essa pessoa vê
CREATE TABLE IF NOT EXISTS acessos (
  email TEXT PRIMARY KEY,
  dono TEXT NOT NULL
);
