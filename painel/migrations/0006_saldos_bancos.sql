-- Saldo de cada banco no fim de cada dia (vem da leitura da automação); guarda o histórico pra comparar com o mês anterior
CREATE TABLE saldos_bancos (
  dono TEXT NOT NULL,
  dia TEXT NOT NULL,          -- AAAA-MM-DD
  banco TEXT NOT NULL,
  valor REAL NOT NULL,
  PRIMARY KEY (dono, dia, banco)
);
