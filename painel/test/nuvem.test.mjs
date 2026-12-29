// a leitura dos bancos e os avisos dela, num banco de verdade com todas as migrações
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { avisarScriptParado, sincronizar } from '../src/automacao/nuvem.js';
import { cifrar } from '../src/publico.js';
import app from '../src/index.js';

const pasta = new URL('../migrations/', import.meta.url);
function banco() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(pasta).filter(x => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(f, pasta), 'utf8'));
  // o node:sqlite não aceita ?1, ?2
  const prepare = sql => ({
    bind(...a) {
      let i = 0;
      const ordem = [], q = db.prepare(sql.replace(/\?(\d+)?/g, (_, n) => { ordem.push(n ? n - 1 : i++); return '?'; }));
      const v = ordem.map(k => a[k]);
      return { first: async () => q.get(...v) ?? null, run: async () => ({ meta: q.run(...v) }), all: async () => ({ results: q.all(...v), meta: { changes: db.prepare('SELECT changes() AS n').get().n } }) };
    },
  });
  return { db, DB: { prepare, batch: async l => { const r = []; for (const x of l) r.push(await x.all()); return r; } } };
}

// a leitura do dia 1 lança as contas fixas do mês
test('conta fixa escondida continua escondida quando o mês vira', async t => {
  const env = { ...banco(), CHAVE_CRIPTO: Buffer.alloc(32, 1).toString('base64') };
  const { db } = env;
  const fixo = nome => ({ nome, contem: [nome.toUpperCase()], valor: 90, lancar: true, lancamento: { categoria: 'Lazer', forma: 'Pix', descricao: `${nome} - fixo`, valor: 90 } });
  const cfg = { automacao: { data_inicial: '2026-10-01', fixos: ['yoga', 'aluguel', 'terapia', 'curso'].map(fixo), regras: [], titular: [], excecoes_propria: [], valor_minimo: 0.5 }, pluggy_itens: { itens: ['b'] } };
  for (const [k, v] of Object.entries(cfg)) db.prepare("INSERT INTO config (dono, chave, valor) VALUES ('a', ?, ?)").run(k, JSON.stringify(v));
  db.prepare("INSERT INTO segredos (dono, pluggy) VALUES ('a', ?)").run(await cifrar(env, { client_id: 'x', client_secret: 'y' }));
  const lanca = (linha, data, descricao, ext, privado) => db.prepare(`INSERT INTO lancamentos (dono, base, ano, linha, data, mes, categoria, tipo, forma, descricao, valor, cashback, ext_id, privado)
    VALUES ('a', 'app', 2026, ?, ?, 'DEC', 'Lazer', 'SAÍDA', 'Pix', ?, 90, 0, ?, ?)`).run(linha, data, descricao, ext, privado);
  lanca(1, '2026-12-01', 'yoga - fixo', 'fixo:2026-12|yoga', 1);
  lanca(2, '2026-12-01', 'aluguel - fixo', 'fixo:2026-12|aluguel', 0);
  // mudou o nome no lançamento
  lanca(3, '2026-12-01', 'consulta', 'fixo:2026-12|terapia', 1);
  // escondeu um mês e depois voltou a mostrar
  lanca(4, '2026-11-01', 'curso - fixo', 'fixo:2026-11|curso', 1);
  lanca(5, '2026-12-01', 'curso - fixo', 'fixo:2026-12|curso', 0);

  t.mock.method(globalThis, 'fetch', async url => {
    const p = new URL(url).pathname;
    const corpo = p === '/auth' ? { apiKey: 'k' } : p.startsWith('/items/') ? { id: 'b', status: 'UPDATED', lastUpdatedAt: '2027-01-01T10:00:00Z' }
      : p === '/accounts' ? { results: [{ id: 'c1', type: 'BANK', name: 'Conta', balance: 100 }] }
        : p === '/v2/transactions' ? { results: [{ id: 't1', date: '2027-01-01T12:00:00Z', description: 'PADARIA DO ZE', amount: -10, type: 'DEBIT', status: 'POSTED' }] } : { results: [] };
    return new Response(JSON.stringify(corpo), { headers: { 'content-type': 'application/json' } });
  });
  const r = await sincronizar(env, 'a', 'agendada', new Date('2027-01-01T12:00:00Z'));
  assert.equal(r.ok, true, JSON.stringify(r));
  const janeiro = Object.fromEntries(db.prepare("SELECT ext_id, privado FROM lancamentos WHERE ano = 2027").all().map(l => [l.ext_id, l.privado]));
  assert.deepEqual(janeiro, { 'fixo:2027-01|yoga': 1, 'fixo:2027-01|aluguel': 0, 'fixo:2027-01|terapia': 1, 'fixo:2027-01|curso': 0, 'plg:t1': 0 });
});

test('banco há mais de 12 horas sem atualizar avisa no celular, sem repetir nem acordar ninguém', async () => {
  const env = banco(), { db } = env;
  const leu = (dia, nome, lido) => db.prepare("INSERT OR REPLACE INTO saldos_bancos (dono, dia, banco, valor, lido_em) VALUES ('a', ?, ?, 1, ?)").run(dia, nome, lido);
  const novos = async (...horas) => {
    for (const h of horas) {
      await avisarScriptParado(env, 'a', new Date(h));
      // o avisar grava a hora de verdade
      db.prepare("UPDATE avisos SET criado_em = ? WHERE criado_em LIKE '%.%'").run(h);
    }
    const r = db.prepare('SELECT titulo, texto FROM avisos ORDER BY id').all().map(a => `${a.titulo}: ${a.texto}`);
    db.exec('DELETE FROM avisos');
    return r;
  };
  const execucao = status => db.prepare("INSERT INTO nuvem_execucoes (dono, inicio, origem, status) VALUES ('a', 'x', 'agendada', ?)").run(status);
  leu('2026-12-28', 'Banco A', '2026-12-29T00:00:30.000Z');
  leu('2026-12-28', 'Banco B', '2026-12-28T20:00:00.000Z');
  // conta que saiu do app não conta
  leu('2026-12-10', 'Banco C', '2026-12-10T10:00:00.000Z');
  // 5h da manhã, com um banco há 12 horas parado
  assert.deepEqual(await novos('2026-12-29T08:30:00Z'), []);
  const todos = ['Saldo sem atualizar há 17 horas: Nenhum banco atualizou. O script atrasou ou parou. Se parou, chega um e-mail do GitHub. Pra ver agora, toque em Atualizar saldo no painel.'];
  assert.deepEqual(await novos('2026-12-29T13:00:00Z', '2026-12-29T18:00:00Z'), todos);
  execucao('reconectar');
  assert.deepEqual(await novos('2026-12-29T13:00:00Z'), []);
  execucao('ok');
  leu('2026-12-29', 'Banco A', '2026-12-29T12:00:00.000Z');
  assert.deepEqual(await novos('2026-12-29T13:00:00Z'), ['Saldo sem atualizar há 17 horas: Banco B. Os outros atualizaram, então veja no Passport se falta alguma coisa. Pra ver agora, toque em Atualizar saldo no painel.']);
});

test('esconder uma parcela esconde a compra inteira', async () => {
  const env = { ...banco(), DEV_EMAIL: 'a@exemplo.dev', CHAVE_CRIPTO: Buffer.alloc(32, 1).toString('base64') };
  const { db } = env;
  const api = async (metodo, rota, corpo) => (await app.fetch(new Request(`http://x${rota}`, { method: metodo, body: corpo && JSON.stringify(corpo) }), env, { waitUntil() {} })).json();
  const { dono } = await api('GET', '/api/perfil');
  const lanca = (linha, data, descricao, ext) => db.prepare(`INSERT INTO lancamentos (dono, base, ano, linha, data, mes, categoria, tipo, forma, descricao, valor, cashback, ext_id)
    VALUES (?, 'app', 2026, ?, ?, 'DEC', 'Lazer', 'SAÍDA', 'Crédito', ?, 50, 0, ?) RETURNING id`).get(dono, linha, data, descricao, ext).id;
  lanca(1, '2026-10-05', 'anel (1/3)', 'cc:abc:2026-10-05:5000:JOIA:1-3');
  const id = lanca(2, '2026-11-01', 'anel (2/3)', 'cc:abc:2026-10-05:5000:JOIA:1-3#2');
  lanca(3, '2026-12-01', 'anel (3/3)', 'cc:abc:2026-10-05:5000:JOIA:1-3#3');
  lanca(4, '2026-10-05', 'outra (1/3)', 'cc:abc:2026-10-05:5000:LIVRO:1-3');
  const escondidas = () => db.prepare('SELECT descricao FROM lancamentos WHERE privado = 1 ORDER BY linha').all().map(l => l.descricao).join();
  await api('PUT', `/api/lancamentos/${id}`, { privado: true });
  assert.equal(escondidas(), 'anel (1/3),anel (2/3),anel (3/3)');
  await api('PUT', `/api/lancamentos/${id}`, { categoria: 'Outros' });
  assert.equal(escondidas(), 'anel (1/3),anel (2/3),anel (3/3)');
  // escondida pela metade antes de existir a regra: salvar de novo resolve
  db.exec("UPDATE lancamentos SET privado = 0 WHERE linha = 3");
  await api('PUT', `/api/lancamentos/${id}`, { categoria: 'Lazer' });
  assert.equal(escondidas(), 'anel (1/3),anel (2/3),anel (3/3)');
  await api('PUT', `/api/lancamentos/${id}`, { privado: false });
  assert.equal(escondidas(), '');
});

test('o que sobra do gasto escondido não chega na outra pessoa', async () => {
  const env = { ...banco(), DEV_EMAIL: 'a@exemplo.dev' };
  const { db } = env;
  const api = async (email, rota, conta, corpo) => (await app.fetch(new Request(`http://x${rota}`, { method: corpo ? 'PUT' : 'GET', body: corpo && JSON.stringify(corpo), headers: { 'x-dev-email': email, ...(conta ? { 'x-conta': conta } : {}) } }), env, { waitUntil() {} })).json();
  const a = (await api('a@exemplo.dev', '/api/perfil')).dono, b = (await api('b@exemplo.dev', '/api/perfil')).dono;
  db.prepare("INSERT INTO vinculos (dono_a, dono_b, email_b, status, criado_em) VALUES (?, ?, 'b@exemplo.dev', 'aceito', 'x')").run(a, b);
  db.prepare("INSERT INTO config (dono, chave, valor) VALUES (?, 'mostrar_ao_parceiro', '1')").run(b);
  const viu = (id, motivo) => {
    db.prepare("INSERT INTO extrato (dono, tx_id, data, descricao, valor, instituicao) VALUES (?, ?, '2026-12-10', ?, -321, 'X')").run(b, id, motivo);
    db.prepare("INSERT INTO nuvem_vistos (dono, tx_id, status, motivo) VALUES (?, ?, 'ignorada', ?)").run(b, id, motivo);
  };
  viu('t1', 'pagamento de fatura de cartão');
  viu('t2', 'transferência entre contas próprias');
  viu('t3', 'parcela 2/3: já lançada junto com a 1ª');
  const vistos = async () => (await api('a@exemplo.dev', '/api/extrato?tipo=fora', b)).itens.map(i => i.id).sort().join();
  assert.equal(await vistos(), 't1,t2');
  db.prepare(`INSERT INTO lancamentos (dono, base, ano, linha, data, mes, categoria, tipo, forma, descricao, valor, cashback, privado)
    VALUES (?, 'app', 2026, 1, date('now'), 'DEC', 'Lazer', 'SAÍDA', 'Crédito', 'anel', 50, 0, 1)`).run(b);
  assert.equal(await vistos(), 't2');
  assert.equal((await api('b@exemplo.dev', '/api/extrato?tipo=fora')).itens.length, 3);
  // regra criada pela outra pessoa não mexe no gasto escondido, nem some da tela dela
  db.exec("UPDATE lancamentos SET descricao = 'FLORICULTURA X', revisar = 'x' WHERE privado = 1");
  const regra = { lugares: [{ texto: 'FLORICULTURA', categoria: 'Outros', descricao: 'flores' }], pessoas: [], fixos: [], titular: [], salario: null };
  const r = await api('a@exemplo.dev', '/api/habitos', b, regra);
  assert.deepEqual([r.resolvidos, r.lugares.map(l => l.descricao).join()], [0, 'flores']);
  assert.equal(db.prepare('SELECT descricao FROM lancamentos WHERE privado = 1').get().descricao, 'FLORICULTURA X');
  assert.deepEqual([(await api('a@exemplo.dev', '/api/dados', b)).revisar, (await api('b@exemplo.dev', '/api/dados')).revisar], [0, 1]);
});

test('banco novo entra com as chaves que o app já tem', async () => {
  const env = { ...banco(), DEV_EMAIL: 'a@exemplo.dev', CHAVE_CRIPTO: Buffer.alloc(32, 1).toString('base64') };
  const [A, B] = ['a', 'b'].map(c => `${c.repeat(8)}-1111-4111-8111-${c.repeat(12)}`);
  const usadas = [], antes = globalThis.fetch;
  let recusa = false;
  globalThis.fetch = async (u, o = {}) => {
    if (u.endsWith('/auth')) { if (recusa) return new Response('', { status: 401 }); usadas.push(JSON.parse(o.body)); return Response.json({ apiKey: 'k' }); }
    return Response.json({ connector: { name: 'Banco Teste' } });
  };
  const salvar = async corpo => {
    const r = await app.fetch(new Request('http://x/api/bancos', { method: 'POST', body: JSON.stringify(corpo) }), env, { waitUntil() {} });
    return [r.status, (await r.json()).erro];
  };
  try {
    const pedido = 'Cole o Client ID e o Client Secret.';
    assert.deepEqual(await salvar({ itens: A }), [400, pedido]);
    assert.equal((await salvar({ client_id: 'id', client_secret: 'seg', itens: A }))[0], 200);
    assert.equal((await salvar({ client_id: '', client_secret: '', itens: `${A} ${B}` }))[0], 200);
    // página copiada com o secret escondido: o Client ID é o mesmo
    assert.equal((await salvar({ client_id: 'ID', client_secret: '', itens: `${A} ${B}` }))[0], 200);
    assert.deepEqual(await salvar({ client_id: 'outro', client_secret: '', itens: A }), [400, pedido]);
    assert.deepEqual(await salvar({ client_id: '', client_secret: 'seg', itens: A }), [400, pedido]);
    assert.deepEqual(usadas, Array(3).fill({ clientId: 'id', clientSecret: 'seg' }));
    recusa = true;
    assert.match((await salvar({ itens: A }))[1], /chaves guardadas não valem mais/);
    assert.deepEqual(JSON.parse(env.db.prepare("SELECT valor FROM config WHERE chave = 'pluggy_itens'").get().valor).itens, [A, B]);
  } finally { globalThis.fetch = antes; }
});
