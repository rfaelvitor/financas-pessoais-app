// transferência entre contas próprias com os bancos lidos em horas diferentes
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emTransito } from '../src/automacao/nuvem.js';

const t = (data, valor, instituicao) => ({ data, valor, instituicao });
const antes = [t('2026-12-10', -400, 'MP'), t('2026-12-10', 400, 'IP')];
const lidoEm = { MP: '2026-12-15T15:00:00Z', IP: '2026-12-15T20:00:00Z', BMG: '2026-12-15T12:00:00Z' };

test('entrou num banco e o outro, lido antes, ainda não mostra a saída: desconta', () => {
  assert.deepEqual(emTransito([...antes, t('2026-12-15', 500, 'IP')], { MP: 623.35, IP: 716.59, BMG: 900 }, lidoEm), { MP: -500 });
});

test('saiu de um e o outro, lido antes, ainda não recebeu: soma', () => {
  assert.deepEqual(emTransito([...antes, t('2026-12-15', -500, 'MP')], { MP: 123, IP: 10 }, { MP: '2026-12-15T20:00:00Z', IP: '2026-12-15T15:00:00Z' }), { IP: 500 });
});

test('com os dois lados à mostra não muda nada', () => {
  assert.deepEqual(emTransito([...antes, t('2026-12-15', 500, 'IP'), t('2026-12-15', -500, 'MP')], { MP: 123, IP: 716 }, lidoEm), {});
});

test('duas transferências iguais: só a que falta é descontada', () => {
  assert.deepEqual(emTransito([...antes, t('2026-12-14', 100, 'IP'), t('2026-12-14', -100, 'MP'), t('2026-12-15', 100, 'IP')], { MP: 300, IP: 200 }, lidoEm), { MP: -100 });
});

test('na dúvida não mexe: conta que nunca trocou dinheiro com essa, saldo que não cobre, transferência antiga', () => {
  assert.deepEqual(emTransito([t('2026-12-15', 500, 'IP')], { MP: 900, IP: 700 }, lidoEm), {});
  assert.deepEqual(emTransito([...antes, t('2026-12-15', 500, 'IP')], { MP: 80, IP: 700 }, lidoEm), {});
  assert.deepEqual(emTransito([...antes, t('2026-12-13', 500, 'IP')], { MP: 900, IP: 700 }, lidoEm), {});
  // já mandou dinheiro pra uma conta que não está conectada
  assert.deepEqual(emTransito([...antes, t('2026-12-01', 80, 'IP'), t('2026-12-15', 500, 'IP')], { MP: 900, IP: 700 }, lidoEm), {});
  // saiu no sábado e o outro banco datou na segunda
  assert.deepEqual(emTransito([...antes, t('2026-12-12', -500, 'MP'), t('2026-12-15', 500, 'IP')], { MP: 900, IP: 700 }, lidoEm), {});
});
