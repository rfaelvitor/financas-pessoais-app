-- rendimento acumulado (saldo menos o investido) de cada instituição no dia: base do "rendeu este mês"
ALTER TABLE invest_hist ADD COLUMN ganho REAL;
