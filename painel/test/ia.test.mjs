// o que a IA sugere só entra sem revisão quando ela tem certeza e errar custa pouco
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entraDireto } from '../src/automacao/nuvem.js';

const compra = (extra = {}) => ({ titulo_extrato: 'PADARIA PAO DOURADO', valor: 18.9, parcela: null, ...extra });

test('sugestão certa e de valor baixo entra direto; o resto continua pra revisar', () => {
  assert.equal(entraDireto(compra(), 'Alimentação', true), true);
  assert.equal(entraDireto(compra({ valor: 100 }), 'Alimentação', true), true);
  const revisa = [[compra({ valor: 100.01 }), 'Alimentação', true], [compra(), 'Alimentação', false], [compra(), 'Outros', true],
    [compra({ parcela: [1, 10] }), 'Alimentação', true],
    ...['MP *64430509LOSBU', 'BOLETO 12345678', 'Pagamento de conta 000123', 'COMPRA CARTAO 1234', 'Dinheiro reservado Casa'].map(t => [compra({ titulo_extrato: t }), 'Moradia', true])];
  assert.deepEqual(revisa.map(x => entraDireto(...x)), revisa.map(() => false));
  assert.equal(entraDireto(compra({ titulo_extrato: 'COMPRA CARTAO PADARIA LIMA' }), 'Alimentação', true), true);
  // categoria que a pessoa renomeou ou apagou não volta sozinha
  assert.equal(entraDireto(compra(), 'Transporte', true, ['Mobilidade', 'Alimentação', 'Outros']), false);
});
