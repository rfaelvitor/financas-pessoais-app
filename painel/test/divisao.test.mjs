// de qual gasto era o Pix: a conta por igual, o contexto e vários Pix no mesmo gasto
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sugestoes, dividir, valorOriginal } from '../public/divisao.js';

let n = 0;
const g = (data, valor, descricao, categoria = 'Alimentação', mais = {}) => ({ id: ++n, data, valor, descricao, categoria, tipo: 'SAÍDA', ...mais });
const pix = (data, valor, nome = 'Bruno Lima') => ({ data, valor, nome });
const nomes = s => s.map(x => x.descricao);
const aplicar = (ls, r) => { for (const m of r) Object.assign(ls.find(l => l.id === m.id), m); };

test('a conta exata ganha do gasto mais perto', () => {
  const ls = [g('2026-12-12', 142, 'pizzaria'), g('2026-12-14', 90, 'mercado'), g('2026-12-14', 75.5, 'padaria')];
  const s = sugestoes(ls, pix('2026-12-14', 71));
  assert.equal(s[0].descricao, 'pizzaria');
  assert.equal(s[0].motivo, 'metade de R$ 142,00');
  assert.equal(s[0].provavel, true);
});

test('viagem dividida: um terço arredondado, segundo Pix igual e depois a conta em 4 com duas cobranças', () => {
  const ls = [g('2026-12-03', 770, 'Pix para Airbnb Plataforma', 'Outros'), g('2026-12-01', 310, 'oficina', 'Transporte'), g('2026-12-10', 120, 'Pix para Airbnb Plataforma', 'Outros'), g('2026-12-10', 34.5, 'Pix para Bruno Lima', 'Outros')];
  const casa = ls[0];
  let s = sugestoes(ls.slice(0, 2), pix('2026-12-06', 257));
  assert.deepEqual([s[0].ids, s[0].motivo, s[0].provavel], [[casa.id], '1/3 de R$ 770,00', true]);
  aplicar(ls, dividir([casa], pix('2026-12-06', 257)));
  // o mesmo gasto aceita outro Pix, e a parte igual de outra pessoa pesa
  s = sugestoes(ls.slice(0, 2), pix('2026-12-09', 257, 'Clara Nunes'));
  assert.deepEqual([s[0].ids, s[0].provavel], [[casa.id], true]);
  aplicar(ls, dividir([casa], pix('2026-12-09', 257, 'Clara Nunes')));
  assert.deepEqual([casa.valor, valorOriginal(casa)], [256, 770]);
  s = sugestoes(ls, pix('2026-12-10', 222.5, 'Davi Souza'));
  assert.deepEqual([[...s[0].ids].sort(), s[0].motivo, s[0].provavel], [[casa.id, ls[2].id].sort(), '1/4 de R$ 890,00, somando 2 gastos', true]);
  aplicar(ls, dividir(ls.filter(l => s[0].ids.includes(l.id)), pix('2026-12-10', 222.5, 'Davi Souza')));
  assert.equal(casa.valor + ls[2].valor, 153.5);
  assert.equal(casa.nota, 'Divisão: o gasto original foi R$ 770,00. Bruno Lima devolveu R$ 257,00 por Pix em 06/12/2026. Clara Nunes devolveu R$ 257,00 por Pix em 09/12/2026. Davi Souza devolveu R$ 222,50 por Pix em 10/12/2026. Valor ajustado para R$ 33,50.');
});

test('quando nada bate, nenhuma sugestão se diz provável', () => {
  const ls = [g('2026-12-21', 20.4, 'restaurante por quilo'), g('2026-12-21', 15.77, 'mercado'), g('2026-12-22', 16.65, 'restaurante por quilo'), g('2026-12-16', 290, 'loja', 'Outros')];
  const s = sugestoes(ls, pix('2026-12-21', 8.91));
  assert.ok(s.length <= 3 && s.every(x => !x.provavel), JSON.stringify(s));
});

test('valor redondo que bate por acaso não vira certeza', () => {
  const s = sugestoes([g('2026-11-25', 200, 'conserto do celular', 'Outros'), g('2026-11-28', 152.98, 'sushi')], pix('2026-12-01', 50));
  assert.ok(s.every(x => !x.provavel), JSON.stringify(s));
});

test('jantar aparece antes de compra de loja, mesmo mais longe no tempo', () => {
  const ls = [g('2026-12-12', 254, 'churrascaria'), g('2026-12-16', 290, 'loja a', 'Outros'), g('2026-12-16', 209.8, 'loja b', 'Outros'), g('2026-12-15', 331.5, 'loja c', 'Outros')];
  assert.equal(nomes(sugestoes(ls, pix('2026-12-17', 200)))[0], 'churrascaria');
});

test('o costume com a pessoa pesa, e gasto que só entra depois do Pix também vale', () => {
  const ls = [g('2026-12-10', 60, 'cinema', 'Lazer'), g('2026-12-10', 58, 'lanchonete')];
  assert.equal(nomes(sugestoes(ls, pix('2026-12-10', 33), { categorias: ['Lazer'], descricoes: ['cinema'] }))[0], 'cinema');
  const depois = sugestoes([g('2026-12-19', 96.4, 'restaurante')], pix('2026-12-11', 48.2));
  assert.deepEqual([depois[0].motivo, depois[0].provavel], ['metade de R$ 96,40', true]);
});

test('aluguel, conta fixa, gasto menor que o Pix e Pix pra própria pessoa ficam de fora', () => {
  const ls = [g('2026-12-10', 80, 'aluguel', 'Moradia'), g('2026-12-10', 80, 'academia - fixo', 'Lazer'), g('2026-12-10', 30, 'lanche'), g('2026-12-10', 80, 'Pix para Bruno Lima', 'Outros')];
  assert.deepEqual(sugestoes(ls, pix('2026-12-10', 40)), []);
});

test('dividir entre dois gastos usa o maior primeiro e recusa quando o Pix não cabe', () => {
  const ls = [g('2026-12-10', 30, 'a'), g('2026-12-10', 50, 'b')];
  assert.deepEqual(dividir(ls, pix('2026-12-10', 60)).map(x => [x.id, x.valor]), [[ls[1].id, 0], [ls[0].id, 20]]);
  assert.equal(dividir(ls, pix('2026-12-10', 90)), null);
});
