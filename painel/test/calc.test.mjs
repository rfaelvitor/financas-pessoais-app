// Medidas do painel contra as fórmulas DAX do Power BI, com dados inventados
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../public/calc.js';

const api = {
  anos: {
    2025: [
      ['2025-01-10', 'Salário', 'ENTRADA', '-', 'SALÁRIO', 1000, 0],
      ['2025-01-12', 'Investimento', 'INVESTIMENTO', 'Débito', 'cofrinho', 300, 0],
    ],
    2026: [
      ['2026-01-05', 'Salário', 'ENTRADA', '-', 'SALÁRIO', 2000, 0],
      ['2026-01-06', 'Moradia', 'SAÍDA', 'Pix', 'aluguel - FIXO', 800, 0],
      ['2026-01-07', 'Lazer', 'SAÍDA', 'Pix', 'cinema /3', 45.6667, 0],
      ['2026-01-07', 'Lazer', 'SAÍDA', 'Pix', 'cinema /3', 45.6667, 0],
      ['2026-01-07', 'Lazer', 'SAÍDA', 'Pix', 'cinema /3', 45.6666, 0],
      ['2026-02-03', 'Alimentação', 'SAÍDA', 'InfinitePay Crédito', 'mercado', 100, 1.5],
      ['2026-02-04', 'Investimento', 'INVESTIMENTO', 'Débito', 'cofrinho', 500, 0],
      ['2026-02-05', 'Resgate', 'INVESTIMENTO', 'Débito', 'resgate', 120, 0],
      ['2026-02-06', 'Rendimentos', 'INVESTIMENTO', 'Débito', 'rendimento', 10, 0],
      ['2026-02-07', '-', '', 'Crédito', 'Wellhub Bia', 64.2, 0],
    ],
  },
  ajuste: [{ valor: -50 }],
  config: { fgts: '1000', saldo_inv_anterior: '5000', lista_despesas: ['Moradia', 'Transporte', 'Alimentação', 'Lazer'] },
  motivos: [{ ano: 2026, mes: 1, motivo: 'Aluguel novo' }],
};
const P = C.preparar(api);
const jan = { ...C.filtrosVazios(), periodo: { de: '2026-01-01', ate: '2026-01-31' } };

test('calendário vai do primeiro dia do ano anterior ao último lançamento', () => {
  assert.equal(P.ano, 2026);
  assert.deepEqual(P.cal, { ini: '2025-01-10', fim: '2026-02-07' });
});

test('cards de janeiro: fixo pela palavra na descrição, valores de 4 casas somam certo', () => {
  const r = C.pagina1(P, jan);
  assert.equal(r.receita, 2000);
  assert.equal(r.despesas, 937);
  assert.equal(r.fixas, 800);
  assert.equal(r.variaveis, 137);
  assert.equal(r.economia, 1063);
  assert.equal(C.pct(r.pctDespesa), '47%');
  assert.equal(r.mediaDespesa, 937);                 // um mês no filtro
  assert.deepEqual(r.distribuicao.map(d => d.categoria), ['Moradia', 'Lazer']);
  assert.equal(r.top5[0].descricao, 'aluguel - FIXO');
  assert.equal(r.top5[1].valor, 137);
});

test('sem filtro de data a média divide pelos nomes de mês do calendário inteiro', () => {
  // calendário vai de jan/2025 a fev/2026: 12 nomes de mês distintos
  assert.equal(C.mesesNoFiltro(P, C.filtrosVazios()), 12);
});

test('meta de economia muda o limite e a cor do velocímetro', () => {
  const r = C.pagina1(P, { ...jan, meta: 1200 });
  assert.equal(r.limiteGasto, 800);
  assert.equal(r.gastoLimite, -137);
  assert.equal(r.corGauge, '#ba0000');
});

test('categoria filtra despesas mas não receita, economia nem velocímetro (interações do Power BI)', () => {
  const r = C.pagina1(P, { ...jan, cats: new Set(['Lazer']) });
  assert.equal(r.receita, 2000);
  assert.equal(r.despesas, 137);
  assert.equal(r.fixas, 0);
  assert.equal(r.economia, 1063);
  assert.equal(r.gaugeDespesas, 937);
  assert.deepEqual(r.distribuicao.map(d => d.categoria), ['Lazer']);
});

test('barra clicada filtra despesas e top 5, mas só destaca a própria distribuição', () => {
  const r = C.pagina1(P, { ...jan, xcat: 'Moradia' });
  assert.equal(r.despesas, 800);
  assert.equal(r.receita, 2000);
  assert.equal(r.top5.length, 1);
  assert.equal(r.distribuicao.length, 2);
});

test('mês clicado vale pra todos os cards do período, receita inclusive', () => {
  const tudo = { ...C.filtrosVazios(), xmes: { ym: '2026-02', origem: 'evo' } };
  const fev = { ...C.filtrosVazios(), meses: new Set(['2026-02']) };
  const r = C.pagina1(P, tudo), rf = C.pagina1(P, fev);
  assert.equal(r.despesas, 100);
  assert.equal(r.receita, rf.receita);
  assert.equal(r.economia, rf.economia);
  // a evolução ignora a linha do tempo, o combo segue o clique da evolução
  assert.equal(C.seriesMensais(P, jan, C.REGRAS.evolucao).length, 2);
  assert.deepEqual(C.seriesMensais(P, tudo, C.REGRAS.combo).map(s => s.mes), [2]);
});

test('filtro de categoria mexe só nos gastos: receita, economia, limite e investimentos ficam', () => {
  const sem = C.pagina1(P, C.filtrosVazios());
  const cat = sem.distribuicao[0].categoria;
  const com = C.pagina1(P, { ...C.filtrosVazios(), cats: new Set([cat]) });
  assert.equal(com.despesas, sem.distribuicao[0].valor);
  assert.equal(com.receita, sem.receita);
  assert.equal(com.economia, sem.economia);
  assert.equal(com.gaugeDespesas, sem.gaugeDespesas);
  assert.equal(com.pctDespesa, com.despesas / com.receita);
  assert.deepEqual(C.aportesMes(P, { ...C.filtrosVazios(), cats: new Set([cat]) }), C.aportesMes(P));
  // a barra clicada também é filtro de gasto
  const barra = C.pagina1(P, { ...C.filtrosVazios(), xcat: cat });
  assert.equal(barra.despesas, com.despesas);
  assert.equal(barra.receita, sem.receita);
});

test('cashback segue os filtros', () => {
  assert.equal(C.pagina1(P, C.filtrosVazios()).cashback, 1.5);
  assert.equal(C.pagina1(P, jan).cashback, 0);
});

test('saldos e aportes ignoram filtros', () => {
  const s = C.saldos(P);
  // a linha com TIPO vazio (Wellhub da Bia) não conta como despesa, como no DAX
  assert.equal(s.contas, -50 + 2000 - 1037 - 500 + 120 + 10);
  assert.equal(s.investimento, 5000 + 500 - 120);
  assert.equal(s.fgts, 1000);
  const a = C.aportesMes(P);
  assert.deepEqual(a.meses.map(m => m.valor), [0, 370]);
  assert.equal(a.media, 185);                        // divide pelo mês do último lançamento (fev = 2)
});

test('na virada do ano o saldo e o investido continuam de onde estavam', () => {
  const dez = C.saldos(C.preparar(api, '2026-12-31'));
  assert.deepEqual(C.saldos(C.preparar(api, '2027-01-01')), dez);
  // o primeiro lançamento de 2027 só soma o dele
  const com = C.preparar({ ...api, anos: { ...api.anos, 2027: [['2027-01-02', 'Investimento', 'INVESTIMENTO', 'Pix', 'cofrinho', 200, 0], ['2027-01-03', 'Lazer', 'SAÍDA', 'Pix', 'cinema', 30, 0]] } }, '2027-01-03');
  assert.equal(com.ano, 2027);
  assert.deepEqual([C.saldos(com).contas, C.saldos(com).investimento], [dez.contas - 230, dez.investimento + 200]);
});

test('o rendimento do cofrinho estimado entra uma vez só, no total e na linha do banco', () => {
  const R = C.preparar({ ...api, rendFora: [{ instituicao: 'Mercado Pago', valor: 7, total: 9 }] });
  const s = C.saldos(R), cart = C.carteira(R, s.pelosLanc);
  assert.equal(s.investimento, 5380 + 7);
  assert.deepEqual([cart.total, cart.lista[0].valor], [s.investimento, s.investimento]);
});

test('cofrinho lido do banco vale pelo estimado, sem dobrar com o que foi informado à mão', () => {
  const cof = (nome, saldo) => ({ ext_id: `cof:${nome}`, instituicao: 'Mercado Pago', nome, subtipo: 'Cofrinho', saldo, investido: null, taxa: 110, indexador: 'CDI', movs: [] });
  const conta = (investimentos, rendFora = [{ instituicao: 'Mercado Pago', valor: 7, total: 9, coberto: 1 }]) => {
    const Q = C.preparar({ ...api, investimentos, rendFora }), s = C.saldos(Q);
    return { s, cart: C.carteira(Q, s.pelosLanc) };
  };
  // informado e lançado: 5380. O banco diz 5400: vale o do banco, e o rendimento já está nele
  const { s, cart } = conta([cof('Viagem', 5000), cof('Casa', 400)]);
  assert.equal(s.investimento, 5400);
  assert.equal(s.contas, C.saldos(P).contas);
  assert.deepEqual([cart.lista.length, cart.lista[0].ativos.length, cart.lista[0].rendLido, cart.ganho], [1, 2, 9, 9]);
  // o que foi informado e o banco não mostra continua, à parte, sem perder o rendimento
  const sobra = conta([cof('Viagem', 1000)]);
  assert.equal(sobra.s.investimento, 5387);
  assert.deepEqual(sobra.cart.lista.map(g => [g.instituicao, g.valor, g.ativos[0].movs.length]), [['Mercado Pago', 1000, 0], ['Outros investimentos', 4387, 0]]);
  // nem quando ele já passou do que sobra, e diferença de poucos reais não vira outro investimento
  const rendeu = v => [{ instituicao: 'Mercado Pago', valor: v, total: v, coberto: 1 }];
  assert.equal(conta([cof('Viagem', 5300 + 200)], rendeu(200)).s.investimento, 5380 + 200);
  assert.equal(conta([cof('Viagem', 5377 + 200)], rendeu(200)).s.investimento, 5377 + 200);
  // no casal, o cofrinho de um não desconta do que o outro informou
  const um = C.preparar({ ...api, config: {}, investimentos: [cof('Viagem', 9000)] });
  const casal = { ...C.preparar({ ...api, anos: { 2026: [...api.anos[2026], ...api.anos[2026]] }, investimentos: um.investimentos }), dono: 'casal', porDono: { um, outro: P } };
  assert.equal(C.saldos(casal).investimento, 9000 + 5380);
  // e o rendimento vem com o nome da pessoa e também não soma
  assert.equal(conta([cof('Viagem', 5400)], [{ instituicao: 'Mercado Pago · Ana', valor: 7, total: 9, coberto: 1 }]).s.investimento, 5400);
});

test('página 2 compara com o ano anterior', () => {
  const r = C.pagina2(P);
  assert.equal(r.total, 300 + 370);
  assert.equal(r.media, (300 + 370) / 14);           // jan/2025 a fev/2026
  assert.deepEqual(r.despesas.find(d => d.mes === 1), { mes: 1, anterior: null, atual: 937 });
});

test('motivo do mês para a dica do gráfico', () => {
  assert.equal(C.motivo(P, 2026, 1), 'Aluguel novo');
  assert.equal(C.motivo(P, 2026, 2), 'Nenhuma observação');
});

test('previsão do fim do mês: fixas do mês passado que ainda não saíram neste', () => {
  const l = (data, descricao, valor) => [data, 'Moradia', 'SAÍDA', 'Pix', descricao, valor, 0];
  const P = C.preparar({ anos: { 2026: [
    l('2026-10-05', 'aluguel - fixo', 1200), l('2026-10-10', 'Plano Claro - fixo', 59.9), l('2026-10-01', 'Wellhub - fixo', 64.2),
    l('2026-10-01', 'Wellhub - fixo', 64.2), l('2026-10-12', 'padaria', 10),
    l('2026-11-05', 'aluguel - fixo', 1250), l('2026-11-01', 'Wellhub (Bia) - fixo', 64.2),
  ] } });
  const f = C.contasFixasPendentes(P, new Date(2026, 10, 20));
  assert.deepEqual(f.map(x => [x.nome, x.valor]), [['Wellhub', 64.2], ['Plano Claro', 59.9]]);
});
