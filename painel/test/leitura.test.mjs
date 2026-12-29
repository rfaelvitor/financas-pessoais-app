// a leitura econômica: o agendamento só lê tudo quando alguma conexão do Pluggy Passport mudou
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conexoesMudaram, ler, marcaItem, PluggyReconectar, situacaoDoBanco } from '../src/automacao/pluggy.js';

const cli = itens => ({ chamadas: 0, async item(id) { this.chamadas++; return itens[id]; } });
const conf = { itens: ['a', 'b'], nomes: { a: 'Banco A' } };

test('sem atualização nova no Pluggy Passport, não precisa ler tudo', async () => {
  const itens = { a: { lastUpdatedAt: '2026-12-06T10:00:00Z', status: 'UPDATED' }, b: { lastUpdatedAt: '2026-12-06T08:00:00Z', status: 'UPDATED' } };
  const marcas = { a: marcaItem(itens.a), b: marcaItem(itens.b) };
  const c = cli(itens);
  const r = await conexoesMudaram(c, conf, marcas);
  assert.equal(r.mudou, false);
  assert.equal(c.chamadas, 2);
});

test('um banco atualizou: lê tudo', async () => {
  const antes = { a: marcaItem({ lastUpdatedAt: '2026-12-05T10:00:00Z', status: 'UPDATED' }), b: marcaItem({ lastUpdatedAt: '2026-12-06T08:00:00Z', status: 'UPDATED' }) };
  const r = await conexoesMudaram(cli({ a: { lastUpdatedAt: '2026-12-06T10:00:00Z', status: 'UPDATED' }, b: { lastUpdatedAt: '2026-12-06T08:00:00Z', status: 'UPDATED' } }), conf, antes);
  assert.equal(r.mudou, true);
});

test('conexão nova (sem marca) conta como mudança', async () => {
  const r = await conexoesMudaram(cli({ a: { lastUpdatedAt: 'x', status: 'UPDATED' }, b: { lastUpdatedAt: 'y', status: 'UPDATED' } }), conf, {});
  assert.equal(r.mudou, true);
});

test('banco no meio de uma atualização espera terminar', async () => {
  const antes = { lastUpdatedAt: '2026-12-06T10:00:00Z', status: 'UPDATED' }, b = { lastUpdatedAt: '2026-12-06T08:00:00Z', status: 'UPDATED' };
  const marcas = { a: marcaItem(antes), b: marcaItem(b) };
  const meio = await conexoesMudaram(cli({ a: { ...antes, status: 'UPDATING' }, b }), conf, marcas);
  assert.deepEqual([meio.mudou, meio.atualizando], [false, true]);
  // terminou uma e já começou outra: a que terminou é lida
  const outra = await conexoesMudaram(cli({ a: { lastUpdatedAt: '2026-12-06T11:00:00Z', status: 'UPDATING' }, b }), conf, marcas);
  assert.deepEqual([outra.mudou, outra.atualizando], [true, true]);
  const fim = await conexoesMudaram(cli({ a: { lastUpdatedAt: '2026-12-06T11:00:00Z', status: 'UPDATED' }, b }), conf, marcas);
  assert.deepEqual([fim.mudou, fim.atualizando], [true, false]);
});

test('banco pedindo reconexão aparece já na checagem barata', async () => {
  await assert.rejects(conexoesMudaram(cli({ a: { status: 'LOGIN_ERROR' }, b: { status: 'UPDATED' } }), conf, {}), PluggyReconectar);
});

test('cada banco diz quando o saldo foi lido; com duas contas vale a hora mais antiga', async () => {
  const itens = { a: { id: 'a', lastUpdatedAt: '2026-12-06T10:00:00.000Z' }, b: { id: 'b', lastUpdatedAt: '2026-12-06T08:00:00.000Z' }, c: { id: 'c', lastUpdatedAt: '2026-12-06T09:00:00.000Z' } };
  const contas = { a: '0323/0001-5', b: '0323/0001-9', c: '077/0001-1' };
  const falso = { item: async id => itens[id], contas: async id => [{ id: `conta-${id}`, type: 'BANK', name: 'Conta', number: contas[id], balance: 50, ...(id === 'c' ? { bankData: { reservedBalances: [{ name: 'Férias', availableAmounts: [{ amount: 100.5, currencyCode: 'BRL', remuneration: { postFixedIndexerPercentage: 1.15, indexer: 'CDI' } }, { amount: 20, currencyCode: 'BRL', remuneration: null }] }, { name: null, availableAmounts: [{ amount: 7 }] }] } } : {}) }],
    transacoes: async () => [], investimentos: async () => [] };
  const r = await ler(falso, { itens: ['a', 'b', 'c'] }, '2026-12-06', 15);
  assert.deepEqual([r.detalhe, r.lidoEm], [{ 'Mercado Pago': 100, Inter: 50 }, { 'Mercado Pago': itens.b.lastUpdatedAt, Inter: itens.c.lastUpdatedAt }]);
  // o cofrinho vem à parte, com nome, valor e % do CDI, e não entra no saldo
  assert.deepEqual(r.cofrinhos, { Inter: [{ ext_id: 'cof:conta-c:0', instituicao: 'Inter', nome: 'Férias', saldo: 120.5, taxa: 115, indexador: 'CDI' }, { ext_id: 'cof:conta-c:1', instituicao: 'Inter', nome: 'Dinheiro reservado', saldo: 7, taxa: null, indexador: null }] });
});

test('avisa 15 dias antes de a autorização completar um ano, e para depois', async () => {
  const falso = { item: async () => ({ id: 'a', createdAt: '2026-10-15T18:36:57.671Z', status: 'UPDATED' }), contas: async () => [{ id: 'c', type: 'BANK', number: '237/0001-1', balance: 1 }], transacoes: async () => [], investimentos: async () => [] };
  const em = async hoje => (await ler(falso, { itens: ['a'] }, hoje, 15)).vencendo;
  assert.deepEqual([await em('2027-09-20'), await em('2027-10-05'), await em('2027-10-20')], [[], [{ item: 'a', ate: '2027-10-15', banco: 'Bradesco' }], []]);
});

test('cada banco diz se parou, se a autorização está no fim ou se precisa reconectar', async () => {
  const agora = new Date('2026-12-29T12:00:00Z');
  const marcas = { a: '2026-12-29T02:00:00Z|UPDATED', b: '2026-12-27T11:00:00Z|UPDATED', c: '|UPDATED' };
  const de = (id, status, extra = {}) => situacaoDoBanco(id, { ultima: { status, ...extra }, marcas, vence: { a: '2027-01-10' } }, agora);
  assert.deepEqual(de('a', 'ok'), { tipo: 'vence', ate: '2027-01-10' });
  assert.deepEqual(de('b', 'ok'), { tipo: 'parado', desde: '2026-12-27T11:00:00Z' });
  assert.deepEqual([de('c', 'ok'), de('novo', 'ok')], [null, null]);
  // data que já passou não fica na tela
  assert.equal(situacaoDoBanco('a', { ultima: { status: 'erro' }, vence: { a: '2026-12-28' } }, agora), null);
  // com a leitura falhando ou no meio, não dá pra dizer que o banco parou
  assert.deepEqual([de('b', 'erro'), de('b', 'rodando'), situacaoDoBanco('b', {})], [null, null, null]);
  assert.deepEqual([de('b', 'reconectar', { item: 'b' }), de('c', 'reconectar', { item: 'b' })], [{ tipo: 'reconectar' }, null]);
  // o erro da leitura diz qual conexão caiu
  await assert.rejects(conexoesMudaram(cli({ a: { status: 'UPDATED' }, b: { status: 'LOGIN_ERROR' } }), conf, {}), e => e.item === 'b');
});
