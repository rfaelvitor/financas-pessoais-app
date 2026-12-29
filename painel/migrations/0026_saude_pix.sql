-- a diferença de cada dia passa a descontar o Pix de pessoa que não virou lançamento, senão a primeira conta nova pareceria um salto
UPDATE saude_contas SET diferenca = ROUND(diferenca - COALESCE((SELECT SUM(r.valor) FROM rateios r
  WHERE r.dono = saude_contas.dono AND r.status IN ('nova', 'nao') AND r.data <= saude_contas.dia), 0), 2);
