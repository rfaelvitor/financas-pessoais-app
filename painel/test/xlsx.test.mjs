// Exportação: o arquivo tem que abrir no Excel com a mesma tabela da planilha
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planilha, serial } from '../public/xlsx.js';

test('data vira o número de dia do Excel', () => {
  assert.equal(serial('2026-01-01'), 46023);          // mesmo valor que está na planilha de 2026
  assert.equal(serial('1970-01-01'), 25569);
});

test('gera um zip com a tabela Lançamentos_AAAA e os nomes de coluna intactos', async () => {
  const b = await planilha({ aba: 'Lançamentos', tabela: 'Lançamentos_2026',
    colunas: [{ nome: 'DATA', tipo: 'data' }, { nome: 'DESCRIÇÃO ', tipo: 'texto' }, { nome: 'VALOR', tipo: 'moeda' }],
    linhas: [['2026-11-24', 'pipoca d\'água & <x>', 45.6667]] }).arrayBuffer();
  const txt = new TextDecoder().decode(b);
  assert.equal(txt.slice(0, 2), 'PK');
  assert.match(txt, /displayName="Lançamentos_2026"/);
  assert.match(txt, /<tableColumn id="2" name="DESCRIÇÃO "\/>/);
  assert.match(txt, /pipoca d'água &amp; &lt;x&gt;/);
  assert.match(txt, /<v>46350<\/v>/);
});
