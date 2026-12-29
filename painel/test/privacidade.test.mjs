import { test } from 'node:test';
import assert from 'node:assert/strict';
import { semPrivados, soTotais, semCofrinhos, listaPraOutra, TOTAL_MES } from '../public/privacidade.js';
import * as C from '../public/calc.js';

const linhas = () => ({
  2026: [
    ['2026-11-03', 'Alimentação', 'SAÍDA', 'Pix', 'mercado', 300, 0],
    ['2026-12-02', 'Lazer', 'SAÍDA', 'Crédito', 'presente', 450, 0],
    ['2026-12-05', 'Alimentação', 'SAÍDA', 'Pix', 'padaria', 40, 0],
    ['2026-12-05', 'Moradia', 'SAÍDA', 'Pix', 'aluguel - fixo', 1500, 0],
    ['2026-12-01', 'Salário', 'ENTRADA', 'Pix', 'salário', 5000, 0],
    ['2026-12-10', 'Investimento', 'SAÍDA', 'Pix', 'cofrinho mercado pago', 200, 0],
  ],
});

test('a outra pessoa não recebe os cofrinhos: o investido dela segue estimado, como antes', () => {
  const antes = { anos: linhas(), investimentos: [{ ext_id: 'i', instituicao: 'Inter', nome: 'CDB', subtipo: 'CDB', saldo: 50, investido: 50 }], rendFora: [{ instituicao: 'Mercado Pago', valor: 1, total: 2, coberto: 0 }] };
  const d = structuredClone(antes);
  d.investimentos.push({ ext_id: 'cof:1', instituicao: 'Mercado Pago', nome: 'Surpresa da Ana', subtipo: 'Cofrinho', saldo: 900 });
  d.rendFora[0].coberto = 1;
  semCofrinhos(d);
  assert.deepEqual(d, antes);
});

test('privado some, o saldo continua batendo e os saldos ficam borrados enquanto é recente', () => {
  const antes = C.saldos(C.preparar({ anos: linhas(), ajuste: [{ valor: 1000 }] }, '2026-12-16')).contas;
  const d = semPrivados({ anos: linhas(), ajuste: [{ valor: 1000, saldo_real: 1234 }], privados: { linhas: [[2026, 1]], ext: [] }, bancos: [{ dia: '2026-12-15', banco: 'MP', valor: 10 }], cartoes: [{ fatura: 450 }], faturas: [{ total: 450 }], cartaoTx: [{ tx_id: 'x' }] }, '2026-12-16');
  assert.ok(!d.anos[2026].some(r => r[5] === 450));
  assert.equal(C.saldos(C.preparar(d, '2026-12-16')).contas, antes);
  assert.equal(d.saldosOcultos.ate, '2027-02-28');
  assert.deepEqual([d.bancos, d.cartoes, d.faturas, d.cartaoTx], [[], [], [], []]);
  assert.ok(d.ajuste.every(a => a.saldo_real == null));
  // o valor escondido vai junto com o ajuste que já tinha, sem uma linha só dele
  assert.deepEqual(d.ajuste.map(a => a.valor), [550]);
  assert.ok(!('privados' in d));
  // nem no ranking de maiores gastos
  const r = C.pagina1(C.preparar(d, '2026-12-16'), C.filtrosVazios());
  assert.ok(!r.top10.some(t => t.valor === 450));
});

test('sem ajuste de saldo, o valor escondido não sai numa linha só dele', () => {
  const d = semPrivados({ anos: linhas(), ajuste: [], privados: { linhas: [[2026, 1]], ext: [] } }, '2026-12-16');
  assert.deepEqual(d.ajuste, []);
});

test('privado antigo no cartão: a compra não volta na tela de cartões', () => {
  const compra = (tx_id, cartao_id, data, valor) => ({ tx_id, cartao_id, data, valor, descricao: 'x' });
  const cartaoTx = [compra('1', 'aaaaaaaa-1', '2026-12-02', 450), compra('2', 'aaaaaaaa-1', '2026-12-02', 45), compra('3', 'aaaaaaaa-1', '2026-12-03', 450), compra('4', 'bbbbbbbb-1', '2026-12-02', 450)];
  const d = semPrivados({ anos: linhas(), ajuste: [], cartaoTx, privados: { linhas: [[2026, 1]], ext: ['cc:aaaaaaaa:2026-12-02:45000:LOJA:'] } }, '2027-03-01');
  assert.deepEqual(d.cartaoTx.map(t => t.tx_id), ['2', '3', '4']);
});

test('privado antigo: some, mas os saldos voltam a aparecer', () => {
  const d = semPrivados({ anos: linhas(), ajuste: [], privados: { linhas: [[2026, 0]], ext: [] }, bancos: [{ dia: '2026-12-15', banco: 'MP', valor: 10 }] }, '2027-02-01');
  assert.ok(!d.saldosOcultos);
  assert.equal(d.bancos.length, 1);
});

test('na virada do ano o privado de 2026 continua fora sem mudar o saldo', () => {
  const anos = () => ({ ...linhas(), 2027: [['2027-01-02', 'Alimentação', 'SAÍDA', 'Pix', 'padaria', 10, 0]] });
  const antes = C.saldos(C.preparar({ anos: anos(), ajuste: [{ valor: 1000 }] }, '2027-01-02')).contas;
  const d = semPrivados({ anos: anos(), ajuste: [{ valor: 1000 }], privados: { linhas: [[2026, 1]], ext: [] } }, '2027-01-02');
  assert.ok(!d.anos[2026].some(r => r[5] === 450));
  assert.equal(C.saldos(C.preparar(d, '2027-01-02')).contas, antes);
});

test('tudo borrado: só o total do mês, sem categoria, forma, dia ou item no ranking', () => {
  const d = soTotais({ anos: linhas(), cartaoTx: [{ tx_id: 1 }], config: { nome: 'Bia', lista_despesas: ['Terapia'], lista_entradas: ['Bico'], lista_formas: ['Vale'], cashback_formas: { Vale: 1 } } }, 'Bia', '2026-12-16');
  assert.deepEqual(d.config, { nome: 'Bia' });
  const ls = d.anos[2026];
  const gastos = ls.filter(l => l[1] === 'Gastos de Bia');
  assert.ok(gastos.every(l => l[4].startsWith(TOTAL_MES) && l[3] === '' && l[0].endsWith('-01')));
  // dezembro: variável 490 (presente + padaria) e fixo 1500 separados; novembro 300
  assert.deepEqual(gastos.map(l => [l[0], l[4], l[5]]).sort(), [['2026-11-01', TOTAL_MES, 300], ['2026-12-01', TOTAL_MES, 490], ['2026-12-01', `${TOTAL_MES} - fixo`, 1500]].sort());
  assert.ok(ls.some(l => l[1] === 'Entradas de Bia' && l[5] === 5000));
  assert.ok(ls.some(l => l[1] === 'Investimento' && l[4].startsWith(TOTAL_MES) && /mercado pago/i.test(l[4])));
  assert.deepEqual(d.cartaoTx, []);
  const P = C.preparar(d, '2026-12-16');
  const r = C.pagina1(P, C.filtrosVazios());
  assert.equal(r.top10.length, 0);
  assert.equal(r.despesas, 300 + 490 + 1500 + 200);
  assert.equal(r.fixas, 1500);
  // o saldo de quem borrou continua o mesmo
  assert.equal(C.saldos(P).contas, C.saldos(C.preparar({ anos: linhas() }, '2026-12-16')).contas);
});

test('lista pra outra pessoa', () => {
  const ls = [{ id: 1, privado: 0 }, { id: 2, privado: 1 }];
  assert.deepEqual(listaPraOutra(ls, false).map(l => l.id), [1]);
  assert.deepEqual(listaPraOutra(ls, true), []);
});
