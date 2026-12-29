// colar tudo do Pluggy Passport de uma vez: o app separa o Client ID, o Client Secret e as conexões
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { separarChaves } from '../public/chaves.js';

const [ID, SEG, A, B] = ['1', '2', 'a', 'b'].map(c => `${c.repeat(8)}-1111-4111-8111-${c.repeat(12)}`);
const certo = { client_id: ID, client_secret: SEG, itens: [A, B] };
const so = ({ client_id, client_secret, itens }) => ({ client_id, client_secret, itens });

test('a página inteira copiada, com os nomes', () => {
  const pagina = `Conexões Acesso via API\nCopie agora o Client ID e o Client Secret\nClient ID\n${ID}\nCopiar\nClient Secret\n${SEG}\nO Client Secret só aparece uma vez\nConexões na API\nNubank\nDisponível na API\n${A}\nInter\nDisponível na API\n${B.toUpperCase()}`;
  assert.deepEqual(so(separarChaves(pagina)), certo);
  assert.deepEqual(so(separarChaves(`Client ID  Client Secret\n${ID}  ${SEG}\nConexões ${A} ${B}`)), certo);
  assert.deepEqual(so(separarChaves(`client_secret=${SEG}\nclient_id=${ID}\nconexões: ${A}, ${B}`)), certo);
  assert.deepEqual(so(separarChaves(`Guarde o Client Secret, ele só aparece uma vez\nClient ID ${ID}\nClient Secret ${SEG}\nConexões ${A} ${B}`)), certo);
});

test('só os códigos, de uma vez ou um por um pelo botão de copiar', () => {
  assert.deepEqual(so(separarChaves([ID, SEG, A, B].join('\n'))), certo);
  let r = {};
  for (const c of [ID, ID, SEG, A, A, B]) r = separarChaves(c, r);
  assert.deepEqual(so(r), certo);
});

test('secret escondido na tela não vira o ID do banco', () => {
  const r = separarChaves(`Client ID ${ID} Client Secret •••••••• Conexões na API Nubank ${A}`);
  assert.deepEqual(so(r), { client_id: ID, client_secret: '', itens: [A] });
  // o secret colado depois entra no lugar dele
  assert.deepEqual(so(separarChaves(SEG, r)), { client_id: ID, client_secret: SEG, itens: [A] });
});

test('nenhum banco some da lista quando os códigos chegam fora de ordem', () => {
  const nomeados = `Client ID ${ID}\nClient Secret ${SEG}`, ordem = r => ({ ...so(r), itens: [...r.itens].sort() });
  let r = {};
  for (const c of [A, B, nomeados]) r = separarChaves(c, r);
  assert.deepEqual(ordem(r), certo);
  assert.deepEqual(ordem(separarChaves(`Nubank ${A}\nInter ${B}\n${nomeados}`)), certo);
  // trocando as chaves com um banco já conectado, o novo entra junto
  assert.deepEqual(ordem(separarChaves(nomeados, separarChaves(B, { itens: [A] }))), certo);
  assert.deepEqual(ordem(separarChaves(`Client Secret: ${SEG}`, { client_id: ID, client_secret: A, itens: [SEG, B] })), certo);
});

test('texto sem código, ou com código cortado, não muda nada', () => {
  assert.deepEqual(so(separarChaves(`${ID.slice(0, 28)}${SEG}`)), { client_id: '', client_secret: '', itens: [] });
  assert.deepEqual(separarChaves('bom dia', { itens: [A] }), { client_id: '', client_secret: '', itens: [A], achou: 0 });
});

test('em conta já conectada, código sem nome é banco novo, e com nome continua sendo chave', () => {
  assert.deepEqual(so(separarChaves(B, { itens: [A] }, true)), { client_id: '', client_secret: '', itens: [A, B] });
  assert.deepEqual(so(separarChaves(`Client ID ${ID}\nClient Secret ${SEG}\nConexões ${A} ${B}`, { itens: [] }, true)), certo);
});
