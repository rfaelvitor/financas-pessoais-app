import test from 'node:test';
import assert from 'node:assert/strict';
import { lerAjustesFixas, montarFixas, aplicarMudanca, naoLancarNoMes, situacaoDoMes } from '../public/fixas-base.js';

const lanc = (id, data, descricao, valor) => ({ id, data, descricao, valor, categoria: 'Moradia', forma: 'Débito' });

test('valor novo vale a partir do mês da mudança e pular tira só aquele mês', () => {
  const auto = { fixos: [] }, aj = lerAjustesFixas('{}');
  assert.equal(aplicarMudanca(auto, aj, { acao: 'valor', nome: 'internet', valor: 80 }, '2026-12').erro, undefined);
  aplicarMudanca(auto, aj, { acao: 'pular', nome: 'internet', mes: '2027-01' }, '2026-12');
  const [it] = montarFixas({ auto, aj, lancamentos: [lanc(1, '2026-11-12', 'internet - fixo', 99.9)] });
  assert.equal(it.valorNovo, 80);
  assert.equal(it.desde, '2026-12');
  assert.deepEqual(aj.pular, { '2027-01': ['internet'] });
  assert.ok(naoLancarNoMes(aj, '2027-01').has('internet'));
});

test('conta fixa nova vira regra dos hábitos e some ao remover', () => {
  const auto = { fixos: [] }, aj = lerAjustesFixas('{}');
  aplicarMudanca(auto, aj, { acao: 'criar', nome: 'academia', valor: 99.9, dia: 28, categoria: 'Lazer' }, '2026-12');
  assert.equal(auto.fixos.length, 1);
  assert.equal(auto.fixos[0].lancamento.descricao, 'academia - fixo');
  assert.equal(montarFixas({ auto, aj })[0].regra, true);
  assert.match(aplicarMudanca(auto, aj, { acao: 'criar', nome: 'academia', valor: 50 }, '2026-12').erro, /já existe/);
  aplicarMudanca(auto, aj, { acao: 'remover', nome: 'academia' }, '2026-12');
  assert.equal(auto.fixos.length, 0);
});

test('sugere assinatura que se repete e avisa da fixa que sumiu', async () => {
  const { sugerirFixas } = await import('../public/fixas-base.js');
  const L = [];
  for (const mm of ['09', '10', '11']) {
    L.push({ data: `2026-${mm}-18`, tipo: 'SAÍDA', categoria: 'Lazer', forma: 'Crédito', descricao: 'Spotify', valor: 21.9 });
    L.push({ data: `2026-${mm}-03`, tipo: 'SAÍDA', categoria: 'Transporte', forma: 'Crédito', descricao: 'uber', valor: 20 });
    L.push({ data: `2026-${mm}-09`, tipo: 'SAÍDA', categoria: 'Transporte', forma: 'Crédito', descricao: 'uber', valor: 25 });
    L.push({ data: `2026-${mm}-12`, tipo: 'SAÍDA', categoria: 'Moradia', forma: 'Débito', descricao: 'internet - fixo', valor: 99.9 });
    L.push({ data: `2026-${mm}-20`, tipo: 'SAÍDA', categoria: 'Outros', forma: 'Crédito', descricao: 'loja 2/6', valor: 50 });
  }
  L.push({ data: '2026-09-15', tipo: 'SAÍDA', categoria: 'Lazer', forma: 'Crédito', descricao: 'Academia - fixo', valor: 99 });
  const aj = lerAjustesFixas('{}');
  const itens = montarFixas({ auto: {}, aj, lancamentos: L.filter(l => /fixo/.test(l.descricao)) });
  const r = sugerirFixas(L, itens, aj, '2026-12-06');
  assert.deepEqual(r.novas.map(x => x.nome), ['Spotify']);          // uber (2 por mês) e parcela ficam de fora
  assert.deepEqual(r.sumidas.map(x => x.nome), ['Academia']);
  aplicarMudanca({}, aj, { acao: 'dispensar', nome: 'Spotify' }, '2026-12');
  aplicarMudanca({}, aj, { acao: 'manter', nome: 'Academia' }, '2026-12');
  const r2 = sugerirFixas(L, itens, aj, '2026-12-06');
  assert.equal(r2.novas.length + r2.sumidas.length, 0);
});

test('conta que varia usa a média dos últimos 3 meses e desconta o que já foi', () => {
  const aj = lerAjustesFixas({});
  aplicarMudanca({}, aj, { acao: 'variavel', nome: 'gasolina' }, '2026-12');
  const l = (data, valor, id) => ({ id, data, valor, descricao: 'gasolina - fixo', categoria: 'Transporte', forma: 'Crédito' });
  const lancamentos = [l('2026-09-10', 100, 1), l('2026-09-25', 50, 2), l('2026-10-05', 90, 3), l('2026-10-20', 30, 4), l('2026-11-09', 60, 5), l('2026-11-21', 90, 6), l('2026-12-02', 40, 7)];
  const itens = montarFixas({ aj, lancamentos });
  const [g] = situacaoDoMes(itens, '2026-12', '2026-12-06');
  assert.equal(g.variavel, true);
  assert.equal(g.media, 140);
  assert.equal(g.gasto, 40);
  assert.equal(g.valor, 100);
  assert.equal(g.status, 'falta');
  aplicarMudanca({}, aj, { acao: 'variavel', nome: 'gasolina', ligar: false }, '2026-12');
  assert.equal(montarFixas({ aj, lancamentos })[0].variavel, false);
});
