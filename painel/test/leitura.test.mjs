// a leitura econômica: o agendamento só lê tudo quando alguma conexão do Meu Pluggy mudou
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conexoesMudaram, marcaItem, PluggyReconectar } from '../src/automacao/pluggy.js';

const cli = itens => ({ chamadas: 0, async item(id) { this.chamadas++; return itens[id]; } });
const conf = { itens: ['a', 'b'], nomes: { a: 'Banco A' } };

test('sem atualização nova no Meu Pluggy, não precisa ler tudo', async () => {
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

test('banco pedindo reconexão aparece já na checagem barata', async () => {
  await assert.rejects(conexoesMudaram(cli({ a: { status: 'LOGIN_ERROR' }, b: { status: 'UPDATED' } }), conf, {}), PluggyReconectar);
});
