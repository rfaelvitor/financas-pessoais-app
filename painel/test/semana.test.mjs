import test from 'node:test';
import assert from 'node:assert/strict';
import { resumoDaSemana } from '../src/automacao/resumo.js';

// banco de mentira: guarda o que foi gravado e devolve uma semana com 2 gastos
function banco() {
  const gravado = [];
  const st = sql => ({
    bind: (...a) => ({
      first: async () => (sql.includes("chave = ?") ? null : null),
      run: async () => { gravado.push(sql.split(' ').slice(0, 3).join(' ')); return {}; },
      all: async () => ({ results: [] }), sql, a,
    }),
  });
  const respostas = [[{ v: 80, n: 2 }], [{ v: 0, n: 0, desde: null }], [{ categoria: 'Lazer', v: 80 }], [{ data: '2026-12-05', descricao: 'cinema', valor: 50 }], [{ n: 0 }]];
  return { gravado, DB: { prepare: st, batch: async () => respostas.map(r => ({ results: r })) } };
}

test('resumo da semana só no domingo depois das 18h, e uma vez', async () => {
  const env = banco();
  assert.equal(await resumoDaSemana(env, 'x', new Date('2026-12-05T22:00:00Z')), null);   // sábado
  assert.equal(await resumoDaSemana(env, 'x', new Date('2026-12-06T19:00:00Z')), null);   // domingo 16h em Brasília
  let aviso = null;
  const r = await resumoDaSemana(env, 'x', new Date('2026-12-06T22:00:00Z'), async (e, d, a) => { aviso = a; });
  assert.match(r.mensagens[0].texto, /saíram R\$\s?80,00 em 2 gastos/);
  assert.equal(aviso?.titulo, 'Resumo da semana');
  assert.ok(env.gravado.some(x => x.startsWith('INSERT INTO chat_conversas')));
});
