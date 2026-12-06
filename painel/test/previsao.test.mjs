import test from 'node:test';
import assert from 'node:assert/strict';
import { previsaoMes } from '../public/calc.js';

// 3 meses fechados com R$ 30/dia no débito e R$ 10/dia no crédito, e um fixo que não entra no ritmo
function base() {
  const linhas = [];
  for (const mes of ['2026-09', '2026-10', '2026-11']) {
    const dias = new Date(2026, Number(mes.slice(5)), 0).getDate();
    linhas.push({ data: `${mes}-10`, tipo: 'SAÍDA', categoria: 'Alimentação', forma: 'Débito', descricao: 'mercado', valor: 30 * dias });
    linhas.push({ data: `${mes}-11`, tipo: 'SAÍDA', categoria: 'Lazer', forma: 'Crédito', descricao: 'cinema', valor: 10 * dias });
    linhas.push({ data: `${mes}-05`, tipo: 'SAÍDA', categoria: 'Moradia', forma: 'Boleto', descricao: 'aluguel - fixo', valor: 1000 });
  }
  linhas.push({ data: '2026-12-02', tipo: 'SAÍDA', categoria: 'Alimentação', forma: 'Pix', descricao: 'padaria', valor: 50 });
  return { linhas: { 2026: linhas }, atual: linhas, base: 'app', config: {} };
}

test('ritmo, projeção do mês e saldo até o fim do mês', () => {
  const p = base();
  p.atual = [...p.atual, { data: '2026-12-01', tipo: 'ENTRADA', categoria: 'Salário', forma: 'Pix', descricao: 's', valor: 5000 }];
  const r = previsaoMes(p, { hoje: new Date(2026, 11, 6), faltam: [{ valor: 100, forma: 'Boleto', previsto: '2026-12-10' }, { valor: 40, forma: 'Crédito', previsto: '2026-12-15' }],
    cartoes: [{ fatura: 500, vencimento: '2026-12-19' }, { fatura: 300, vencimento: '2027-01-05' }] });
  assert.equal(r.ritmoDia, 40);                    // débito + crédito, sem o fixo
  assert.equal(r.partes.ritmoDia, 30);             // só o que sai da conta
  assert.equal(r.diasRestantes, 25);
  assert.equal(r.projecaoDespesas, 50 + 140 + 40 * 25);
  assert.equal(r.partes.fixas, 100);               // o fixo no crédito vem na fatura
  assert.equal(r.partes.faturas, 500);             // só a que vence até lá
  assert.equal(r.porSalario, false);
});

test('com salário, a previsão vai até a véspera dele', () => {
  const p = base(); p.config.salario_dia = '{"tipo":"dia","dia":20}';
  const r = previsaoMes(p, { hoje: new Date(2026, 11, 6), faltam: [] });
  assert.equal(r.porSalario, true);
  // dia 20/12/2026 é domingo: o salário cai na sexta 18 e a previsão vai até a quinta 17
  assert.equal(r.ate, '2026-12-17');
  assert.equal(r.dias, 11);
});

test('sem histórico não inventa ritmo', () => {
  const r = previsaoMes({ linhas: {}, atual: [], base: 'app', config: {} }, { hoje: new Date(2026, 11, 6), faltam: [] });
  assert.equal(r.temHistorico, false);
  assert.equal(r.ritmoDia, 0);
});
