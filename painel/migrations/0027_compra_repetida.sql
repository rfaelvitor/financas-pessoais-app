-- compra no cartão que entrou duas vezes em dezembro de 2026, quando o banco trocou o texto dela:
-- saem as parcelas seguintes da primeira cópia, que já estava sem a parcela 1
DELETE FROM lancamentos
WHERE base = 'app' AND origem = 'pluggy' AND ext_id LIKE 'cc:%#%' AND criado_em >= '2026-12-03' AND criado_em < '2026-12-04'
  AND NOT EXISTS (SELECT 1 FROM lancamentos m WHERE m.dono = lancamentos.dono AND m.base = 'app'
    AND m.ext_id = substr(lancamentos.ext_id, 1, instr(lancamentos.ext_id, '#') - 1))
  AND EXISTS (SELECT 1 FROM lancamentos b JOIN lancamentos p ON p.dono = b.dono AND p.base = 'app' AND p.ext_id = substr(b.ext_id, 1, instr(b.ext_id, '#') - 1)
    WHERE b.dono = lancamentos.dono AND b.base = 'app' AND b.data = lancamentos.data AND b.valor = lancamentos.valor
      AND substr(b.ext_id, 1, 23) = substr(lancamentos.ext_id, 1, 23)
      AND substr(b.ext_id, instr(b.ext_id, '#')) = substr(lancamentos.ext_id, instr(lancamentos.ext_id, '#')));
