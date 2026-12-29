import { test } from 'node:test';
import assert from 'node:assert/strict';

test('recarregar com a conta da outra pessoa aberta traz os dados dela, não os próprios', async () => {
  globalThis.sessionStorage = { getItem: k => (k === 'conta' ? 'parceiro' : null), setItem() {} };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  globalThis.addEventListener = () => {};
  globalThis.HTMLDialogElement = class { showModal() {} close() {} };
  globalThis.document = { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], documentElement: { dataset: {}, style: {} } };
  const contas = { eu: { dono: 'ana', nome: 'Ana' }, parceiro: { dono: 'bia', nome: 'Bia' } };
  globalThis.fetch = async (u, { headers = {} } = {}) => Response.json({ dono: headers['x-conta'] || 'ana', contas, anos: {}, config: {} });
  const { carregarContas, conta } = await import('../public/contas.js');
  const { P } = await carregarContas();
  assert.equal(conta.visao, 'parceiro');
  assert.equal(P.dono, 'bia');
});

test('na visão do casal, a conversa do chat é guardada e o resto continua só pra ver', async () => {
  const { conta, instalarFetch } = await import('../public/contas.js');
  const foram = [];
  globalThis.window = globalThis;
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  globalThis.fetch = async (u, { headers } = {}) => { foram.push([u, new Headers(headers).get('x-conta')]); return Response.json({}); };
  conta.visao = 'casal';
  instalarFetch();
  await fetch('/api/chat/conversas', { method: 'POST' });
  await fetch('/api/chat/conversas/3', { method: 'DELETE' });
  await assert.rejects(fetch('/api/lancamentos', { method: 'POST' }), /só dá pra ver/);
  assert.deepEqual(foram, [['/api/chat/conversas', null], ['/api/chat/conversas/3', null]]);
});
