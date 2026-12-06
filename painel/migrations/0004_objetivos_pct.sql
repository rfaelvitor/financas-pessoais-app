-- Cada objetivo recebe uma porcentagem fixa de tudo que é investido (aplicado menos resgatado) a partir do mês de início
ALTER TABLE objetivos ADD COLUMN pct REAL NOT NULL DEFAULT 0;
