-- o costume de contar o cofrinho do fim do mês no mês seguinte era fixo no código; agora é hábito de cada conta.
-- Quem já usa o app continua igual; conta nova começa sem esse deslocamento
UPDATE config SET valor = json_set(valor, '$.competencia', json('{"investimento": 25, "salario": 20}')) WHERE chave = 'automacao' AND json_valid(valor) AND json_extract(valor, '$.competencia') IS NULL;
-- o CDI do cofrinho também era 115% fixo no código: quem já usa e não informou mantém o mesmo número
INSERT INTO config (dono, chave, valor) SELECT dono, 'cdi_percentual', '115' FROM config WHERE chave = 'automacao' AND dono NOT IN (SELECT dono FROM config WHERE chave = 'cdi_percentual');
