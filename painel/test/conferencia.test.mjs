import test from 'node:test';
import assert from 'node:assert/strict';
import { removerDuplicadas, pagaCartao } from '../src/automacao/regras.js';

test('série parcelada alinha com a planilha que conta a 1ª no mês da fatura', () => {
  const mk = (d, k) => ({ data: d, descricao: `nuv (${k}/4)`, valor: 275.28, parcela: [k, 4], grupo: 'g', fonte: k === 1 ? 'regra' : 'parcela', origem: [`x${k}`], categoria: 'Outros' });
  const res = { lancamentos: [mk('2026-09-20', 1), mk('2026-10-01', 2), mk('2026-11-01', 3), mk('2026-12-01', 4)], duplicadas: [], para_ia: [] };
  removerDuplicadas(res, [
    { id: 1, data: '2026-10-01', valor: 275.2575, descricao: 'Cadeira super Vita - 1/4', categoria: 'Lazer' },
    { id: 2, data: '2026-11-02', valor: 275.25, descricao: 'Cadeira super Vita - 2/4', categoria: 'Lazer' },
  ], { tolerancia: 3, parcelaNoMes: true });
  assert.equal(res.duplicadas.length, 2);
  assert.deepEqual(res.lancamentos.map(l => [l.data, l.descricao, l.categoria]), [
    ['2026-12-01', 'Cadeira super Vita - 3/4', 'Lazer'], ['2027-01-01', 'Cadeira super Vita - 4/4', 'Lazer']]);
});

test('fora da conferência o valor continua exato', () => {
  const res = { lancamentos: [{ data: '2026-11-10', descricao: 'x', valor: 10.02, origem: ['a'] }], duplicadas: [], para_ia: [] };
  removerDuplicadas(res, [{ id: 1, data: '2026-11-10', valor: 10 }]);
  assert.equal(res.lancamentos.length, 1);
});

test('pagamento de cartão no extrato da conta', () => {
  assert.ok(pagaCartao('PAGAMENTO CARTAO CREDITO BCE CARTAO MASTER'));
  assert.ok(pagaCartao('PAGAMENTO DE CONTA SANTANDER SX MASTER'));
  assert.ok(!pagaCartao('PAGAMENTO DE CONTA ENERGIA CELESC'));
});
