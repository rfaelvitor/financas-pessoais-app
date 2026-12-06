import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../public/calc.js';

test('parcela futura fica fora das contas na base do app', () => {
  const api = { base: 'app', anos: { 2026: [['2026-11-20', 'Salário', 'ENTRADA', '-', 'salário', 1000, 0], ['2026-11-26', 'Transporte', 'SAÍDA', 'Crédito', 'freio (1/2)', 310, 0], ['2026-12-01', 'Transporte', 'SAÍDA', 'Crédito', 'freio (2/2)', 310, 0]] } };
  const P = C.preparar(api, '2026-11-26');
  assert.equal(P.atual.length, 2);
  assert.equal(P.futuros.length, 1);
  assert.equal(C.saldos({ ...P, ajuste: 0 }).contas, 690);
});

test('parcela no ano seguinte não vira o ano do painel', () => {
  const api = { base: 'app', anos: { 2026: [['2026-11-20', 'Salário', 'ENTRADA', '-', 'salário', 1000, 0]], 2027: [['2027-01-01', 'Transporte', 'SAÍDA', 'Crédito', 'x (2/2)', 50, 0]] } };
  assert.equal(C.preparar(api, '2026-11-26').ano, 2026);
});

