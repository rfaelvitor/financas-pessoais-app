// a virada do ano: a leitura (SQL) e o app (calc) têm que chegar no mesmo saldo em qualquer dia
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ajustarSaldo, virarDia, saldoParado } from '../src/automacao/nuvem.js';
import * as C from '../public/calc.js';

function banco(lancs) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE lancamentos (dono, base, ano, data, data_real, categoria, tipo, forma, descricao, valor);
    CREATE TABLE ajuste_saldo (dono, base, linha, valor, saldo_real);
    CREATE TABLE saldos_bancos (dono, dia, banco, valor);
    CREATE TABLE rateios (dono, valor, status);`);
  for (const [data, categoria, tipo, valor, real, forma] of lancs) db.prepare("INSERT INTO lancamentos VALUES ('a', 'app', ?, ?, ?, ?, ?, ?, 'x', ?)").run(Number(data.slice(0, 4)), data, real || null, categoria, tipo, forma || 'Pix', valor);
  const prepare = sql => ({ bind: (...a) => ({ first: async () => db.prepare(sql).get(...a) ?? null, run: async () => db.prepare(sql).run(...a), all: async () => ({ results: db.prepare(sql).all(...a) }) }) });
  return { db, DB: { prepare, batch: async l => { const r = []; for (const x of l) r.push(await x.run()); return r; } } };
}

test('o saldo do app é o do banco antes, no dia e depois da virada', async () => {
  const lancs = [['2025-06-01', 'Salário', 'ENTRADA', 400], ['2026-03-01', 'Salário', 'ENTRADA', 9000], ['2026-04-01', 'Investimento', 'INVESTIMENTO', 3000], ['2026-05-01', 'Lazer', 'SAÍDA', 1000]];
  // o salário caiu em 30/12 e conta pro mês seguinte
  const salario = ['2027-01-01', 'Salário', 'ENTRADA', 500, '2026-12-30'];
  const anos = {};
  for (const [data, cat, tipo, valor] of [...lancs, salario]) (anos[data.slice(0, 4)] ||= []).push([data, cat, tipo, 'Pix', 'x', valor, 0]);
  const semSalario = { 2025: anos[2025], 2026: anos[2026] };
  for (const [ls, as] of [[lancs, semSalario], [[...lancs, salario], anos]]) {
    const env = banco(ls);
    for (const [hoje, real] of [['2026-12-29', 7000], ['2026-12-31', 7000], ['2027-01-01', 7000], ['2027-01-02', 7100]]) {
      const { valor } = await ajustarSaldo(env, 'a', hoje, { MP: real });
      assert.equal(C.saldos(C.preparar({ anos: as, ajuste: [{ valor }] }, hoje)).contas, real, hoje);
    }
  }
});

// leitura completa: grava o saldo do banco e refaz o ajuste
const lerBanco = async (env, dia, valor) => {
  env.db.prepare("INSERT INTO saldos_bancos VALUES ('a', ?, 'MP', ?)").run(dia, valor);
  await ajustarSaldo(env, 'a', dia, { MP: valor });
};

test('salário do fim do mês não conta em dobro no dia 1, antes de o banco atualizar', async () => {
  // 5.000 caíram em 30/12 e contam em 01/01; o gasto de 100 é do próprio dia 1 e o banco ainda não descontou
  const lancs = [['2026-03-01', 'Salário', 'ENTRADA', 9000], ['2027-01-01', 'Salário', 'ENTRADA', 5000, '2026-12-30'], ['2027-01-01', 'Lazer', 'SAÍDA', 100]];
  const anos = {};
  for (const [data, cat, tipo, valor] of lancs) (anos[data.slice(0, 4)] ||= []).push([data, cat, tipo, 'Pix', 'x', valor, 0]);
  const env = banco(lancs);
  const saldo = hoje => C.saldos(C.preparar({ anos, ajuste: env.db.prepare('SELECT valor FROM ajuste_saldo').all() }, hoje)).contas;
  await lerBanco(env, '2026-12-31', 14000);
  assert.equal(saldo('2026-12-31'), 14000);
  await virarDia(env, 'a', '2026-12-31', '2026-12-31', '2027-01-01');
  assert.equal(saldo('2027-01-01'), 13900);
  // no dia seguinte ele já entrou, e a leitura completa continua valendo o banco
  await virarDia(env, 'a', '2026-12-31', '2027-01-01', '2027-01-02');
  assert.equal(saldo('2027-01-02'), 13900);
  await lerBanco(env, '2027-01-02', 13900);
  assert.equal(saldo('2027-01-02'), 13900);
  // última leitura em 28/12, antes de o salário cair: ele foi lançado à mão e tem que somar
  await lerBanco(env, '2026-12-28', 9000);
  await virarDia(env, 'a', '2026-12-28', '2026-12-31', '2027-01-01');
  assert.equal(saldo('2027-01-01'), 13900);
});

test('parcela do cartão com data no dia 1 não baixa o saldo das contas', async () => {
  const lancs = [['2026-03-01', 'Salário', 'ENTRADA', 9000], ['2027-01-01', 'Lazer', 'SAÍDA', 200, null, 'Crédito'], ['2027-01-01', 'Lazer', 'SAÍDA', 50, null, 'InfinitePay Crédito'], ['2027-02-01', 'Lazer', 'SAÍDA', 200, null, 'Crédito']];
  const anos = {};
  for (const [data, cat, tipo, valor, , forma] of lancs) (anos[data.slice(0, 4)] ||= []).push([data, cat, tipo, forma || 'Pix', 'x', valor, 0]);
  const env = banco(lancs);
  const saldo = hoje => C.saldos(C.preparar({ anos, ajuste: env.db.prepare('SELECT valor FROM ajuste_saldo').all() }, hoje)).contas;
  // saldo informado à mão, sem banco: a parcela continua saindo dele
  await ajustarSaldo(env, 'a', '2026-12-30', { mao: 9000 });
  await virarDia(env, 'a', '2026-12-30', '2026-12-31', '2027-01-01');
  assert.equal(saldo('2027-01-01'), 8750);
  await lerBanco(env, '2026-12-31', 9000);
  assert.equal(saldo('2027-01-01'), 8750);
  await virarDia(env, 'a', '2026-12-31', '2026-12-31', '2027-01-01');
  assert.equal(saldo('2027-01-01'), 8950);   // a InfinitePay sai da conta na hora
  await lerBanco(env, '2027-01-01', 9000);
  assert.equal(saldo('2027-01-01'), 9000);
  await virarDia(env, 'a', '2027-01-01', '2027-01-31', '2027-02-01');
  assert.equal(saldo('2027-02-01'), 9000);
});

test('corrigir ou apagar o que o banco já contou não mexe no saldo', async () => {
  const env = banco([['2026-12-03', 'Lazer', 'SAÍDA', 770], ['2026-12-01', 'Salário', 'ENTRADA', 3000]]);
  await ajustarSaldo(env, 'a', '2026-12-28', { MP: 2.93 });
  const saldo = () => env.db.prepare("SELECT ROUND((SELECT SUM(CASE tipo WHEN 'ENTRADA' THEN valor ELSE -valor END) FROM lancamentos) + (SELECT valor FROM ajuste_saldo), 2) AS v").get().v;
  await saldoParado(env, 'a', [env.DB.prepare("UPDATE lancamentos SET valor = ? WHERE valor = 770").bind(33.5)]);
  assert.equal(saldo(), 2.93);
  await saldoParado(env, 'a', [env.DB.prepare('DELETE FROM lancamentos WHERE valor = ?').bind(33.5)]);
  assert.equal(saldo(), 2.93);
});
