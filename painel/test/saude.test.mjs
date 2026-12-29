// saúde da conta: o saldo de cada banco tem que fechar com o extrato dele
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saldoFora } from '../src/automacao/nuvem.js';

const dia = n => `2026-12-${String(n).padStart(2, '0')}`;
const dias = (banco, valores, lido = n => n) => valores.map((valor, i) => ({ banco, dia: dia(i + 1), valor, lido: dia(lido(i + 1)) }));
const gasto = (banco, n, valor) => ({ banco, data: dia(n), valor: -valor });

test('movimento que chega no extrato no mesmo dia ou com um dia de atraso não acusa', () => {
  assert.equal(saldoFora(dias('MP', [500, 500, 500, 500, 400, 400, 400]), [gasto('MP', 5, 100)]), false);
  assert.equal(saldoFora(dias('MP', [500, 500, 500, 500, 500, 400]), [gasto('MP', 5, 100)]), false);
  assert.equal(saldoFora(dias('MP', [500, 500, 500, 500, 400]), []), false);
});

test('três leituras seguidas sem o movimento acusa, e para quando ele chega', () => {
  const saldos = dias('MP', [500, 500, 500, 500, 400, 400, 400]);
  assert.equal(saldoFora(saldos, []), true);
  assert.equal(saldoFora(saldos, [gasto('MP', 5, 100)]), false);
});

test('banco sem leitura nova espera: três dias com a mesma leitura contam como uma', () => {
  assert.equal(saldoFora(dias('MP', [500, 500, 500, 500, 400, 400, 400], n => Math.min(n, 5)), []), false);
});

test('um banco não esconde a falta do outro', () => {
  const saldos = [...dias('MP', [500, 500, 500, 500, 400, 400, 400]), ...dias('BMG', [100, 100, 100, 100, 200, 200, 200])];
  assert.equal(saldoFora(saldos, []), true);
  assert.equal(saldoFora(saldos, [gasto('MP', 5, 100), gasto('BMG', 5, -100)]), false);
});

test('diferença pequena, conta nova e desvio pros dois lados não acusam', () => {
  assert.equal(saldoFora(dias('MP', [500, 500, 500, 500, 480, 480, 480]), []), false);
  assert.equal(saldoFora(dias('MP', [500, 500, 400, 400, 400]), []), false);
  assert.equal(saldoFora(dias('MP', [500, 500, 500, 500, 400, 600, 400]), []), false);
  assert.equal(saldoFora([], []), false);
});
