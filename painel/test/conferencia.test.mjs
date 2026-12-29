import test from 'node:test';
import assert from 'node:assert/strict';
import { removerDuplicadas, jaDecididas, pagaCartao } from '../src/automacao/regras.js';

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

const linha = (tx_id, valor, extra = {}) => ({ tx_id, data: '2026-12-20', descricao: 'PADARIA LIMA', valor, instituicao: 'Mercado Pago', ...extra });
const lida = (id, valor, extra = {}) => ({ id, data: '2026-12-20', titulo: 'PADARIA LIMA', valor, instituicao: 'Mercado Pago', ...extra });

test('conexão trocada: a compra que já entrou não entra de novo, a nova entra', () => {
  const vistos = new Set(['plg:a1', 'plg:a2']);
  const antes = [linha('plg:a1', -10), linha('plg:a2', -10)];
  assert.deepEqual([...jaDecididas([lida('plg:b1', -10), lida('plg:b2', -10), lida('plg:b3', -10), lida('plg:b4', -7)], vistos, antes)], ['plg:b1', 'plg:b2']);
  // o nome do banco pode ter mudado junto, mas o texto do extrato é o mesmo
  assert.equal(jaDecididas([lida('plg:b1', -10, { instituicao: 'MP novo' })], vistos, antes).size, 1);
  assert.equal(jaDecididas([lida('plg:n1', -10, { instituicao: 'Nubank', titulo: 'MERCADO' })], vistos, antes).size, 0);
});

test('conexão trocada no dia de duas compras do mesmo valor: sai a repetida, em qualquer ordem', () => {
  const nova = lida('plg:b1', -50, { titulo: 'MERCADO BOM' }), repetida = lida('plg:b2', -50);
  for (const txs of [[nova, repetida], [repetida, nova]]) assert.deepEqual([...jaDecididas(txs, new Set(['plg:a1']), [linha('plg:a1', -50)])], ['plg:b2']);
});

test('na mesma conexão duas compras iguais no dia são duas', () => {
  assert.equal(jaDecididas([lida('plg:a1', -10), lida('plg:a2', -10)], new Set(['plg:a1']), [linha('plg:a1', -10)]).size, 0);
});

test('o que a conexão antiga ainda não tinha decidido entra pela nova', () => {
  assert.equal(jaDecididas([lida('plg:b1', -10)], new Set(), [linha('plg:a1', -10)]).size, 0);
});

test('cartão por outra conexão: cada parcela casa com ela mesma', () => {
  const cc = (cartao, n) => `cc:${cartao}:2026-12-20:1000:LOJA:${n}-3`;
  const r = jaDecididas([lida(cc('bbbb', 1), -10), lida(cc('bbbb', 2), -10)], new Set([cc('aaaa', 1)]), [linha(cc('aaaa', 1), -10)]);
  assert.deepEqual([...r], [cc('bbbb', 1)]);
});

test('o banco trocou o texto da compra no cartão: continua sendo a mesma', () => {
  const cc = (texto, parcela = '1-12') => `cc:aaaa:2026-12-02:15000:${texto}:${parcela}`;
  const antes = [linha(cc('LOJA'), -150)], vistos = new Set([cc('LOJA')]);
  assert.deepEqual([...jaDecididas([lida(cc('LOJAMATRIZSP'), -150)], vistos, antes)], [cc('LOJAMATRIZSP')]);
  // as duas ainda no banco são duas compras, e outra parcela é outra coisa
  assert.equal(jaDecididas([lida(cc('LOJA'), -150), lida(cc('OUTRALOJA'), -150)], vistos, antes).size, 0);
  assert.equal(jaDecididas([lida(cc('LOJAMATRIZSP', '1-6'), -150)], vistos, antes).size, 0);
});
