-- a cópia da planilha (base 'planilha') ficou sem uso desde que o app virou a fonte: já está toda na base do app.
-- O backup de 06/12/2026 guarda essas linhas, se um dia precisar
DELETE FROM lancamentos WHERE base = 'planilha';
DELETE FROM ajuste_saldo WHERE base = 'planilha';
DELETE FROM config WHERE chave = 'base_padrao';
