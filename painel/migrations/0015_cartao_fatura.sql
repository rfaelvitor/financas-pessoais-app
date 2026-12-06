-- compras de cada cartão e as faturas, pra mostrar o que tem dentro da fatura
CREATE TABLE IF NOT EXISTS cartao_tx (
  dono TEXT NOT NULL, tx_id TEXT NOT NULL, cartao_id TEXT NOT NULL, data TEXT, descricao TEXT, valor REAL,
  parcela_n INTEGER, parcela_total INTEGER, bill_id TEXT, status TEXT,
  PRIMARY KEY (dono, tx_id)
);
CREATE TABLE IF NOT EXISTS cartao_faturas (
  dono TEXT NOT NULL, bill_id TEXT NOT NULL, cartao_id TEXT NOT NULL, vencimento TEXT, total REAL,
  PRIMARY KEY (dono, bill_id)
);
