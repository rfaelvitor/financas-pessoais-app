-- todo mundo passa a abrir no painel; dá pra trocar de novo em Ajustes
UPDATE config SET valor = json_set(valor, '$.telaInicial', 'painel') WHERE chave = 'ui_prefs' AND json_valid(valor);
