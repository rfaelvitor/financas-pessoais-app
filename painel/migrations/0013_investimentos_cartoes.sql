-- dia em que o dinheiro caiu de verdade (o salário do fim do mês conta pro mês seguinte, mas aparece no dia real)
ALTER TABLE lancamentos ADD COLUMN data_real TEXT;

-- retrato dos investimentos que a Pluggy enxerga (refeito a cada leitura)
CREATE TABLE IF NOT EXISTS investimentos (
  dono TEXT NOT NULL, ext_id TEXT NOT NULL, instituicao TEXT, nome TEXT, tipo TEXT, subtipo TEXT, codigo TEXT,
  saldo REAL, investido REAL, taxa REAL, indexador TEXT, vencimento TEXT, movs TEXT, atualizado_em TEXT,
  PRIMARY KEY (dono, ext_id)
);
-- saldo investido por instituição em cada dia, pro gráfico de evolução
CREATE TABLE IF NOT EXISTS invest_hist (
  dono TEXT NOT NULL, dia TEXT NOT NULL, instituicao TEXT NOT NULL, valor REAL,
  PRIMARY KEY (dono, dia, instituicao)
);
-- cartões de crédito com limite e fatura
CREATE TABLE IF NOT EXISTS cartoes (
  dono TEXT NOT NULL, ext_id TEXT NOT NULL, instituicao TEXT, nome TEXT, final TEXT, bandeira TEXT,
  limite REAL, disponivel REAL, fatura REAL, fechamento TEXT, vencimento TEXT, minimo REAL, atualizado_em TEXT,
  PRIMARY KEY (dono, ext_id)
);
-- o extrato cru que a leitura viu: base pra mostrar rendimentos e o que não virou lançamento
CREATE TABLE IF NOT EXISTS extrato (
  dono TEXT NOT NULL, tx_id TEXT NOT NULL, data TEXT, descricao TEXT, valor REAL, instituicao TEXT,
  PRIMARY KEY (dono, tx_id)
);
CREATE INDEX IF NOT EXISTS extrato_data ON extrato (dono, data);
