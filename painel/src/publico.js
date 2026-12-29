import { REGRAS_GERAIS } from './automacao/regras.js';
import { chaveFixa } from '../public/fixas-base.js';
// Conta de cada pessoa: cadastro aberto, boas-vindas, bancos pelo Pluggy Passport dela, importar planilha,
// exportar e excluir, limite de uso e o painel do admin. Um app só pra todo mundo: o que muda no código vale pra todos
import { cliente, instituicao, nomeGenerico, situacaoDoBanco } from './automacao/pluggy.js';
import { saldoFora } from './automacao/nuvem.js';

const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const agora = () => new Date().toISOString();
const hojeBr = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const MES_PLANILHA = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

// admin: o dono "rafael" ou e-mails na variável ADMINS (separados por vírgula)
export const ehAdmin = (env, dono, email) => dono === 'rafael' || String(env.ADMINS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean).includes(email);

// limites por dia de quem não é admin; o admin muda por pessoa (flags.limite_chat / flags.limite_audio)
const LIMITES = { chat: 80, audio: 20 };

// ---------- criptografia das chaves do Pluggy Passport (AES-GCM, chave CHAVE_CRIPTO no Worker) ----------
const b64 = u8 => btoa(String.fromCharCode(...u8));
const de64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function chave(env) {
  if (!env.CHAVE_CRIPTO) throw new Error('a chave de criptografia ainda não foi criada no servidor');
  return crypto.subtle.importKey('raw', de64(env.CHAVE_CRIPTO), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function cifrar(env, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chave(env), new TextEncoder().encode(JSON.stringify(obj))));
  return `${b64(iv)}.${b64(ct)}`;
}
export async function decifrar(env, texto) {
  const [iv, ct] = String(texto).split('.');
  const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: de64(iv) }, await chave(env), de64(ct));
  return JSON.parse(new TextDecoder().decode(claro));
}

// chave do Pluggy Passport de uma conta, guardada criptografada no banco
export async function segredoPluggy(env, dono) {
  const r = await env.DB.prepare('SELECT pluggy FROM segredos WHERE dono = ?').bind(dono).first();
  return r?.pluggy ? decifrar(env, r.pluggy) : null;
}

// ---------- cadastro ----------
// primeiro acesso de um e-mail novo: cria a conta vazia, na base do app
export async function contaDoEmail(env, email) {
  const achado = await env.DB.prepare('SELECT dono FROM acessos WHERE email = ?').bind(email).first();
  if (achado) return achado.dono;
  const dono = `u${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO acessos (email, dono) VALUES (?, ?)').bind(email, dono),
    env.DB.prepare('INSERT INTO perfis (dono, email, criado_em) VALUES (?, ?, ?) ON CONFLICT (dono) DO NOTHING').bind(dono, email, agora()),
  ]);
  return dono;
}

export async function perfilDe(env, dono, email) {
  let p = await env.DB.prepare('SELECT * FROM perfis WHERE dono = ?').bind(dono).first();
  if (!p) {
    await env.DB.prepare('INSERT INTO perfis (dono, email, criado_em) VALUES (?, ?, ?) ON CONFLICT (dono) DO NOTHING').bind(dono, email, agora()).run();
    p = { dono, email, criado_em: agora(), bloqueado: 0, flags: null, termos_em: null, boas_vindas_em: null };
  }
  return { ...p, flags: p.flags ? JSON.parse(p.flags) : {} };
}

// visto por último (no máximo uma escrita por hora)
export async function marcarAcesso(env, perfil) {
  if (perfil.ultimo_acesso && Date.now() - new Date(perfil.ultimo_acesso) < 3600000) return;
  await env.DB.prepare('UPDATE perfis SET ultimo_acesso = ? WHERE dono = ?').bind(agora(), perfil.dono).run();
}

// ---------- limite de uso ----------
export async function contarUso(env, perfil, tipo, admin) {
  const dia = hojeBr();
  const r = await env.DB.prepare('INSERT INTO uso (dono, dia, tipo, n) VALUES (?, ?, ?, 1) ON CONFLICT (dono, dia, tipo) DO UPDATE SET n = n + 1 RETURNING n').bind(perfil.dono, dia, tipo).first();
  const limite = Number(perfil.flags?.[`limite_${tipo}`]) || LIMITES[tipo];
  if (!admin && r.n > limite) return `Você chegou no limite de ${limite} ${tipo === 'audio' ? 'áudios' : 'perguntas'} por dia. Amanhã libera de novo.`;
  return null;
}

// ---------- bancos ----------
async function statusBancos(env, dono) {
  const [seg, itens, ult, confQ] = await env.DB.batch([
    env.DB.prepare('SELECT atualizado_em FROM segredos WHERE dono = ?').bind(dono),
    env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'pluggy_itens'").bind(dono),
    env.DB.prepare('SELECT fim, status, resumo FROM nuvem_execucoes WHERE dono = ? ORDER BY id DESC LIMIT 1').bind(dono),
    env.DB.prepare("SELECT chave, valor FROM config WHERE dono = ? AND chave IN ('conferencia', 'pluggy_marca', 'pluggy_vence')").bind(dono),
  ]);
  const conf = itens.results[0] ? JSON.parse(itens.results[0].valor) : null;
  const u = ult.results[0], resumo = JSON.parse(u?.resumo || '{}');
  const c = Object.fromEntries(confQ.results.map(r => [r.chave, JSON.parse(r.valor)]));
  const leitura = { ultima: u && { status: u.status, item: resumo.item }, marcas: c.pluggy_marca?.itens, vence: c.pluggy_vence };
  return {
    configurado: !!seg.results[0] && !!conf?.itens?.length,
    itens: (conf?.itens || []).map(id => ({ id, nome: conf.nomes?.[id] || null, situacao: situacaoDoBanco(id, leitura) })),
    ultima: u ? { quando: u.fim, status: u.status, rodando: u.status === 'rodando', motivo: u.status === 'ok' ? null : (resumo.erro || null) } : null,
    conferencia: c.conferencia || null,
  };
}

const ITEM_ID = /^[0-9a-f-]{20,40}$/i;
async function salvarBancos(env, dono, perfil, c) {
  let client_id = String(c.client_id || '').trim(), client_secret = String(c.client_secret || '').trim();
  // o secret só aparece uma vez no Passport: sem ele, valem as chaves que já estão guardadas
  const guardadas = client_secret ? null : await segredoPluggy(env, dono);
  const usarGuardadas = !!guardadas && (!client_id || client_id.toLowerCase() === guardadas.client_id.toLowerCase());
  if (usarGuardadas) ({ client_id, client_secret } = guardadas);
  const itens = [...new Set(String(c.itens || '').split(/[\s,;]+/).map(s => s.trim()).filter(Boolean))];
  if (!client_id || !client_secret) return json({ erro: 'Cole o Client ID e o Client Secret.' }, 400);
  if (!itens.length || itens.some(i => !ITEM_ID.test(i))) return json({ erro: 'Cole o ID de cada conexão (parece com 1a2b3c4d-...).' }, 400);
  // confere de verdade antes de guardar: a chave abre e cada conexão existe
  const cli = cliente(client_id, client_secret, fetch, env.PLUGGY_API || undefined);
  const nomes = {};
  // nome que a pessoa já deu pra uma conexão continua valendo
  const antes = JSON.parse((await env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'pluggy_itens'").bind(dono).first())?.valor || '{}').nomes || {};
  try {
    for (const id of itens) {
      const it = await cli.item(id);
      // pelo Pluggy Passport o conector é sempre "MeuPluggy": o nome do banco sai das contas
      let nome = nomeGenerico(it.connector?.name) ? null : it.connector.name;
      if (!nome) {
        const contas = await cli.contas(id).catch(() => []);
        const achado = contas.map(ct => instituicao(ct, it, {})).find(n => !/^Banco [0-9a-f]{4}$/i.test(n));
        nome = achado || null;
      }
      nomes[id] = nomeGenerico(antes[id]) ? nome : antes[id];
    }
  } catch (e) {
    const m = String(e.message);
    return json({ erro: /401|403|auth/i.test(m) ? (usarGuardadas ? 'As chaves guardadas não valem mais. Toque em Trocar chaves e cole as novas.' : 'O Pluggy Passport não aceitou o Client ID e o Client Secret. Confira se copiou inteiros.') : /404/.test(m) ? 'Uma das conexões não foi encontrada. Confira os IDs.' : `O Pluggy Passport respondeu com erro: ${m.slice(0, 120)}` }, 400);
  }
  // o banco começa a lançar depois do último lançamento que já existe (planilha importada) ou 90 dias atrás
  const ult = await env.DB.prepare("SELECT MAX(data) AS d FROM lancamentos WHERE dono = ? AND base = 'app'").bind(dono).first();
  const noventa = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const depois = ult?.d ? new Date(new Date(`${ult.d}T12:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10) : null;
  const desde = depois && depois > noventa ? depois : noventa;
  const nome = (await env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'nome_completo'").bind(dono).first())?.valor || '';
  const temAuto = await env.DB.prepare("SELECT 1 FROM config WHERE dono = ? AND chave = 'automacao'").bind(dono).first();
  const ops = [
    env.DB.prepare('INSERT INTO segredos (dono, pluggy, atualizado_em) VALUES (?, ?, ?) ON CONFLICT (dono) DO UPDATE SET pluggy = excluded.pluggy, atualizado_em = excluded.atualizado_em').bind(dono, await cifrar(env, { client_id, client_secret }), agora()),
    env.DB.prepare("INSERT INTO config (dono, chave, valor) VALUES (?, 'pluggy_itens', ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor").bind(dono, JSON.stringify({ itens, nomes })),
  ];
  if (!temAuto) {
    // regras padrão de quem está começando: o resto o app aprende com as revisões
    const auto = { data_inicial: desde, fixos: [], regras: [], titular: nome ? [nome] : [], excecoes_propria: [], valor_minimo: 0.5, cartoes: { lancar: true } };
    ops.push(env.DB.prepare("INSERT INTO config (dono, chave, valor) VALUES (?, 'automacao', ?)").bind(dono, JSON.stringify(auto)));
    ops.push(env.DB.prepare("INSERT INTO config (dono, chave, valor) VALUES (?, 'nuvem_desde', ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor").bind(dono, desde));
  }
  await env.DB.batch(ops);
  return json({ ok: true, bancos: await statusBancos(env, dono), desde });
}

// ---------- importar planilha ----------
const TIPOS = new Set(['ENTRADA', 'SAÍDA', 'INVESTIMENTO']);
async function importar(env, dono, corpo) {
  const linhas = Array.isArray(corpo.linhas) ? corpo.linhas.slice(0, 20000) : [];
  if (!linhas.length) return json({ erro: 'Nenhuma linha pra importar.' }, 400);
  const prox = new Map();
  const maxQ = await env.DB.prepare("SELECT ano, MAX(linha) AS n FROM lancamentos WHERE dono = ? AND base = 'app' GROUP BY ano").bind(dono).all();
  for (const r of maxQ.results) prox.set(r.ano, r.n);
  // o que já existe (mesma data, valor e descrição) não entra de novo: dá pra importar a mesma planilha duas vezes
  const chave = (d, v, t) => `${d}|${Math.round(Math.abs(Number(v)) * 100)}|${String(t || '').trim().toLowerCase().slice(0, 200)}`;
  const tem = await env.DB.prepare("SELECT data, valor, descricao FROM lancamentos WHERE dono = ? AND base = 'app'").bind(dono).all();
  const vistos = new Set(tem.results.map(r => chave(r.data, r.valor, r.descricao)));
  const ops = [], quando = agora();
  let ok = 0, repetidos = 0;
  for (const l of linhas) {
    const data = String(l.data || '').slice(0, 10);
    const valor = Number(l.valor);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !Number.isFinite(valor) || !l.categoria) continue;
    const k = chave(data, valor, l.descricao);
    if (vistos.has(k)) { repetidos++; continue; }
    vistos.add(k);
    const ano = Number(data.slice(0, 4));
    prox.set(ano, (prox.get(ano) || 0) + 1);
    const tipo = TIPOS.has(String(l.tipo || '').toUpperCase()) ? String(l.tipo).toUpperCase() : 'SAÍDA';
    ops.push(env.DB.prepare(`INSERT INTO lancamentos (dono, base, ano, linha, data, mes, categoria, tipo, forma, descricao, valor, cashback, origem, criado_em, alterado_em)
      VALUES (?, 'app', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'importado', ?, ?)`).bind(dono, ano, prox.get(ano), data, MES_PLANILHA[Number(data.slice(5, 7)) - 1],
      String(l.categoria).slice(0, 40), tipo, String(l.forma || '').slice(0, 40), String(l.descricao || '').slice(0, 200), Math.abs(Math.round(valor * 1e4) / 1e4), Math.abs(Number(l.cashback) || 0), quando, quando));
    ok++;
  }
  for (let i = 0; i < ops.length; i += 90) await env.DB.batch(ops.slice(i, i + 90));
  return json({ ok: true, importados: ok, repetidos, ignorados: linhas.length - ok - repetidos });
}

// ---------- exportar e excluir ----------
const TABELAS = ['lancamentos', 'config', 'motivos', 'ajuste_saldo', 'plano_economia', 'simulacoes', 'notas', 'chat_conversas', 'avisos', 'saldos_bancos', 'investimentos', 'invest_hist', 'cartoes', 'cartao_tx', 'cartao_faturas', 'extrato', 'rateios', 'rateio_pessoas', 'aprendizado', 'nuvem_vistos', 'nuvem_execucoes', 'push_inscricoes', 'uso', 'chamados', 'chamado_msgs', 'suporte_acessos'];
async function exportar(env, dono) {
  const fora = { config: new Set(['automacao', 'pluggy_itens']) };
  const saida = { exportado_em: agora() };
  for (const t of TABELAS) {
    try {
      const r = await env.DB.prepare(`SELECT * FROM ${t} WHERE dono = ?`).bind(dono).all();
      saida[t] = r.results.map(x => { const { dono: _, ...resto } = x; return resto; }).filter(x => !(t === 'config' && fora.config.has(x.chave)));
    } catch { /* tabela que ainda não existe nessa versão */ }
  }
  const obj = await env.DB.prepare('SELECT * FROM objetivos WHERE dono = ?').bind(dono).all();
  saida.objetivos = obj.results;
  saida.objetivo_movs = (await env.DB.prepare('SELECT * FROM objetivo_movs WHERE dono = ?').bind(dono).all()).results;
  return new Response(JSON.stringify(saida, null, 1), { headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="meus-dados-${hojeBr()}.json"` } });
}

async function excluir(env, dono, email, corpo) {
  if (String(corpo.confirmar || '').trim().toLowerCase() !== email) return json({ erro: 'Digite o seu e-mail igualzinho pra confirmar.' }, 400);
  const ops = TABELAS.map(t => env.DB.prepare(`DELETE FROM ${t} WHERE dono = ?`).bind(dono));
  ops.push(
    env.DB.prepare('DELETE FROM objetivo_movs WHERE dono = ?').bind(dono),
    env.DB.prepare('DELETE FROM objetivo_membros WHERE dono = ? OR objetivo_id IN (SELECT id FROM objetivos WHERE dono = ?)').bind(dono, dono),
    env.DB.prepare('DELETE FROM objetivos WHERE dono = ?').bind(dono),
    env.DB.prepare('DELETE FROM vinculos WHERE dono_a = ? OR dono_b = ?').bind(dono, dono),
    env.DB.prepare('DELETE FROM segredos WHERE dono = ?').bind(dono),
    env.DB.prepare('DELETE FROM perfis WHERE dono = ?').bind(dono),
    env.DB.prepare('DELETE FROM acessos WHERE dono = ?').bind(dono),
  );
  // tabela que não existe derruba o lote: apaga uma por uma e ignora a que faltar
  for (const op of ops) { try { await op.run(); } catch { /* tabela ausente */ } }
  return json({ ok: true });
}

// ---------- admin ----------
async function listarUsuarios(env) {
  const q = await env.DB.prepare(`SELECT a.dono, a.email, p.criado_em, p.ultimo_acesso, p.bloqueado, p.flags, p.termos_em, p.boas_vindas_em,
      (SELECT valor FROM config c WHERE c.dono = a.dono AND c.chave = 'nome') AS nome,
      (SELECT COUNT(*) FROM lancamentos l WHERE l.dono = a.dono AND l.base = 'app') AS lancamentos,
      (SELECT COUNT(*) FROM push_inscricoes s WHERE s.dono = a.dono) AS aparelhos,
      (SELECT 1 FROM segredos s WHERE s.dono = a.dono) AS tem_chave,
      (SELECT valor FROM config c WHERE c.dono = a.dono AND c.chave = 'pluggy_itens') AS itens,
      (SELECT status || '|' || COALESCE(fim, inicio) FROM nuvem_execucoes e WHERE e.dono = a.dono ORDER BY id DESC LIMIT 1) AS leitura,
      (SELECT COALESCE(SUM(n), 0) FROM uso u WHERE u.dono = a.dono AND u.dia = ? AND u.tipo = 'chat') AS chat_hoje,
      (SELECT COALESCE(SUM(n), 0) FROM uso u WHERE u.dono = a.dono AND u.dia = ? AND u.tipo = 'audio') AS audio_hoje
    FROM acessos a LEFT JOIN perfis p ON p.dono = a.dono ORDER BY p.ultimo_acesso DESC`).bind(hojeBr(), hojeBr()).all();
  const saude = await saudeDasContas(env);
  return q.results.map(u => {
    const [st, quando] = String(u.leitura || '').split('|');
    let nItens = 0;
    try { nItens = JSON.parse(u.itens || '{}').itens?.length || 0; } catch { /* sem itens */ }
    return { ...u, itens: undefined, leitura: u.leitura ? { status: st, quando } : null, bancos: nItens, flags: u.flags ? JSON.parse(u.flags) : {}, saude: saude[u.dono] || null };
  });
}

// a linha de saúde de cada conta no Admin: quanto entrou sozinho, o que espera revisão, se o saldo do app
// acompanha o dos bancos e quantos formatos de transação nunca vistos apareceram. Tudo contagem, nada de conteúdo
async function saudeDasContas(env) {
  const d30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), d7 = new Date(Date.now() - 7 * 864e5).toISOString();
  const [lanc, saldos, extrato, formatos, primeira] = await env.DB.batch([
    env.DB.prepare(`SELECT dono, COUNT(*) AS total, SUM(CASE WHEN revisar IS NOT NULL THEN 1 ELSE 0 END) AS pendentes
      FROM lancamentos WHERE base = 'app' AND origem = 'pluggy' AND data >= ? GROUP BY dono`).bind(d30),
    env.DB.prepare("SELECT dono, banco, dia, valor, COALESCE(date(lido_em, '-3 hours'), dia) AS lido FROM saldos_bancos WHERE dia >= date('now', '-20 days') ORDER BY dia"),
    // só o que mexe na conta: compra no cartão de crédito tem id cc:, e a perna interna do cofrinho fica de fora
    env.DB.prepare(`SELECT e.dono, e.instituicao AS banco, e.data, SUM(e.valor) AS valor FROM extrato e
      LEFT JOIN nuvem_vistos v ON v.dono = e.dono AND v.tx_id = e.tx_id AND v.status = 'ignorada' AND v.motivo LIKE '%cofrinho%'
      WHERE e.tx_id LIKE 'plg:%' AND e.data >= date('now', '-40 days') AND v.tx_id IS NULL GROUP BY e.dono, e.instituicao, e.data`),
    env.DB.prepare(`SELECT c.dono, COUNT(*) AS n FROM amostras_contas c JOIN amostras_banco b ON b.assinatura = c.assinatura
      WHERE c.quando >= ? AND b.primeira >= ? GROUP BY c.dono`).bind(d7, d7),
    env.DB.prepare("SELECT dono, MIN(fim) AS fim FROM nuvem_execucoes WHERE status = 'ok' GROUP BY dono"),
  ]);
  const out = {};
  const de = dono => (out[dono] ||= { total: 0, pendentes: 0, saldo_fora: false, formatos_novos: 0, observacao: false });
  for (const r of lanc.results) Object.assign(de(r.dono), { total: r.total, pendentes: r.pendentes });
  const doDono = (q, dono) => q.results.filter(r => r.dono === dono);
  for (const dono of new Set(saldos.results.map(r => r.dono))) {
    const ds = doDono(saldos, dono);
    Object.assign(de(dono), { dias: new Set(ds.map(d => d.dia)).size, saldo_fora: saldoFora(ds, doDono(extrato, dono)) });
  }
  for (const r of formatos.results) de(r.dono).formatos_novos = r.n;
  // conta nova fica em observação nas duas primeiras semanas depois da primeira leitura boa
  for (const r of primeira.results) if (r.fim && Date.now() - new Date(r.fim) < 14 * 864e5) de(r.dono).observacao = true;
  return out;
}

// o que o Pluggy Passport diz de cada conexão: status, saúde do conector, quando atualizou cada produto e o saldo
// de cada conta com a data. Serve pra separar "o app errou" de "o Pluggy Passport está com dado velho"
async function diagnosticoPluggy(env, dono, comTx = false) {
  const seg = await segredoPluggy(env, dono).catch(() => null);
  const itensCfg = await env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'pluggy_itens'").bind(dono).first();
  if (!seg || !itensCfg) return { erro: 'conta sem Pluggy Passport configurado' };
  const cli = cliente(seg.client_id, seg.client_secret, fetch, env.PLUGGY_API || undefined);
  const hoje = new Date().toISOString().slice(0, 10), desde = new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10);
  const out = [];
  for (const id of JSON.parse(itensCfg.valor).itens || []) {
    try {
      const it = await cli.item(id);
      const contas = [];
      for (const c of await cli.contas(id)) {
        const txs = c.type === 'CREDIT' ? [] : await cli.transacoes(c.id, desde, hoje).catch(() => []);
        const datas = txs.map(t => String(t.date).slice(0, 10)).sort();
        contas.push({ nome: c.name, tipo: c.type, subtipo: c.subtype, saldo: c.balance, banco: c.bankData || null, cartao: c.creditData ? { limite: c.creditData.creditLimit, disponivel: c.creditData.availableCreditLimit, fecha: c.creditData.balanceCloseDate, vence: c.creditData.balanceDueDate } : null, atualizada: c.updatedAt, criada: c.createdAt,
          txs_20d: txs.length, ultima_tx: datas.at(-1) || null, ...(comTx ? { lista: txs.map(t => [t.date, t.amount, t.description, t.operationType || t.type, t.status]) } : {}), por_dia: Object.entries(datas.reduce((a, d) => ((a[d] = (a[d] || 0) + 1), a), {})).slice(-7) });
      }
      out.push({ banco: it.connector?.name, conector_saude: it.connector?.health || null, status: it.status, execucao: it.executionStatus,
        atualizado: it.lastUpdatedAt, criado: it.createdAt, atualizado_item: it.updatedAt, proxima: it.nextAutoSyncAt || null,
        produtos: it.statusDetail || null, erro: it.error || null, consentimento_ate: it.consentExpiresAt || null, contas });
    } catch (e) { out.push({ item: id.slice(0, 8), erro: e.message }); }
  }
  return { dono, agora: new Date().toISOString(), conexoes: out };
}

// formatos de transação de cada banco; os que apareceram nos últimos 14 dias vêm marcados como novos
async function formatosNovos(env) {
  const desde = new Date(Date.now() - 14 * 864e5).toISOString();
  const q = await env.DB.prepare(`SELECT b.instituicao, b.cartao, b.exemplo, b.decisao, b.vezes, b.primeira,
      (SELECT COUNT(*) FROM amostras_contas c WHERE c.assinatura = b.assinatura) AS contas
    FROM amostras_banco b ORDER BY b.instituicao, b.primeira DESC LIMIT 400`).all();
  const lista = q.results.map(r => ({ ...r, exemplo: JSON.parse(r.exemplo), novo: r.primeira >= desde }));
  return { total: lista.length, bancos: new Set(lista.map(x => x.instituicao)).size, novos: lista.filter(x => x.novo).length, formatos: lista };
}

// ---------- rotas ----------
// ---------- hábitos: as regras da automação que a pessoa ensina num questionário ----------
// lugares (texto do extrato -> categoria e nome), pessoas de Pix, contas fixas e outros nomes dela no banco.
// Ficam dentro da config "automacao", a mesma que o leitor dos bancos usa
const curtoTxt = (v, n) => String(v ?? '').trim().slice(0, n);
// as regras gerais ficam no motor (regras.js) e valem pra todo mundo; aqui só as da pessoa
async function automacaoDe(env, dono) {
  const r = await env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'automacao'").bind(dono).first();
  return r ? JSON.parse(r.valor) : null;
}
// a conta fixa de um gasto escondido: quem olha de fora não pode ver nem o nome dela
export async function fixasEscondidas(env, dono) {
  const q = await env.DB.prepare("SELECT DISTINCT descricao FROM lancamentos WHERE dono = ? AND base = 'app' AND tipo = 'SAÍDA' AND privado = 1").bind(dono).all();
  const fora = new Set(q.results.map(r => chaveFixa(r.descricao)).filter(Boolean));
  // a regra pode ter um nome e lançar com outro
  for (const f of (await automacaoDe(env, dono))?.fixos || []) if (fora.has(chaveFixa(f.lancamento?.descricao))) fora.add(chaveFixa(f.nome));
  return nome => fora.has(chaveFixa(nome));
}

const so = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
// regra que só serviu pra gasto escondido: quem olha de fora também não vê
export async function regraEscondida(env, dono) {
  const [ruins, boas] = (await env.DB.batch([1, 0].map(p => env.DB.prepare(`SELECT DISTINCT chave, descricao FROM lancamentos
    WHERE dono = ? AND base = 'app' AND tipo = 'SAÍDA' AND privado = ? AND EXISTS (SELECT 1 FROM lancamentos WHERE dono = ? AND privado = 1)`).bind(dono, p, dono))))
    .map(q => q.results.map(l => [so(l.chave || l.descricao), so(l.descricao)]));
  return r => {
    // a que a própria pessoa de fora criou não some da tela dela
    if (r.do_par) return false;
    const contem = (r.contem || []).map(so), nome = so(r.descricao), bate = ([alvo, desc]) => desc === nome || contem.some(t => alvo.includes(t));
    return ruins.some(bate) && !boas.some(bate);
  };
}

// parceiro: quem olha é a outra pessoa do casal
export async function lerHabitos(env, dono, parceiro = false) {
  const a = await automacaoDe(env, dono) || {};
  const fora = parceiro ? await fixasEscondidas(env, dono) : () => false;
  const regraFora = parceiro ? await regraEscondida(env, dono) : () => false;
  const nome = (await env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'nome_completo'").bind(dono).first())?.valor || '';
  // todas as regras aparecem pra editar, inclusive as que vieram do PC. Os campos que o questionário não mostra
  // (pergunta, opções, reembolso...) vão em "orig" e voltam intactos no salvar
  const ehPessoa = r => r.quiz === 'pessoa';
  const regra = (r, i) => ({ i, texto: (r.contem || []).join(', '), categoria: r.categoria, descricao: r.descricao, pergunta: !!r.perguntar });
  return {
    lugares: (a.regras || []).map(regra).filter((x, i) => !ehPessoa(a.regras[i]) && !regraFora(a.regras[i])),
    pessoas: (a.regras || []).map(regra).filter((x, i) => ehPessoa(a.regras[i]) && !regraFora(a.regras[i])),
    fixos: (a.fixos || []).map((f, i) => ({ i, nome: f.nome, texto: (f.contem || []).join(', '), valor: f.valor, parte: f.lancamento?.valor ?? null, categoria: f.lancamento?.categoria || '', forma: f.lancamento?.forma || '', sem_lancar: !f.lancamento })).filter(f => !fora(f.nome)),
    salario: a.salario ? { texto: (a.salario.contem || []).join(', '), valor: a.salario.valor || null, ate_dia: a.salario.ate_dia || 10, descricao: a.salario.descricao || '' } : null,
    titular: (a.titular || []).filter(n => n !== nome),
    respondido: !!(await env.DB.prepare("SELECT 1 FROM config WHERE dono = ? AND chave = 'habitos_em'").bind(dono).first()),
    aprendido: await aprendidoDe(env, dono, !a.salario, parceiro),
  };
}
// o que o app já descobriu sozinho pelos lançamentos e pelas correções; aparece pronto na tela de hábitos
async function aprendidoDe(env, dono, querSalario, parceiro) {
  const desde = new Date(Date.now() - 125 * 864e5).toISOString().slice(0, 10);
  const [sal, ap] = await env.DB.batch([
    env.DB.prepare("SELECT data, descricao, valor FROM lancamentos WHERE dono = ? AND base = 'app' AND categoria = 'Salário' AND tipo = 'ENTRADA' AND data >= ? AND (privado = 0 OR ? = 0) ORDER BY data DESC LIMIT 12").bind(dono, desde, parceiro ? 1 : 0),
    env.DB.prepare("SELECT chave, categoria, descricao FROM aprendizado WHERE dono = ? AND origem = 'usuario' ORDER BY quando DESC").bind(dono),
  ]);
  let salario = null;
  const ls = sal.results;
  if (querSalario && ls.length) {
    const meses = new Set(ls.map(l => l.data.slice(0, 7)));
    const desc = String(ls[0].descricao || '').trim();
    salario = { valor: ls[0].valor, descricao: desc && desc === desc.toUpperCase() ? desc.toLowerCase() : desc || 'salário', meses: meses.size };
  }
  return { salario, gerais: REGRAS_GERAIS.length, correcoes: { n: ap.results.length, exemplos: parceiro ? [] : ap.results.slice(0, 10).map(r => ({ texto: r.chave, categoria: r.categoria, descricao: r.descricao || '' })) } };
}
const termos = t => String(t || '').split(/\s*[,;]\s*/).map(x => x.trim().toUpperCase().slice(0, 40)).filter(x => x.length >= 2).slice(0, 12);
const numBr = v => { const n = Number(String(v ?? '').replace(/[R$\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0; };
export async function salvarHabitos(env, dono, c, parceiro = false) {
  const a = await automacaoDe(env, dono) || { data_inicial: agora().slice(0, 10), fixos: [], regras: [], titular: [], excecoes_propria: [], valor_minimo: 0.5, cartoes: { lancar: true } };
  const velhasR = a.regras || [], velhasF = a.fixos || [];
  // a outra pessoa não recebeu as escondidas, então elas voltam como estavam
  const guardadas = parceiro ? velhasR.filter(await regraEscondida(env, dono)) : [];
  const regra = (x, tipo) => {
    const orig = Number.isInteger(x.i) && velhasR[x.i] ? velhasR[x.i] : {};
    // sem mexer no texto, ficam os termos originais (alguns têm vírgula ou espaço no fim de propósito)
    const contem = orig.contem && orig.contem.join(', ') === String(x.texto || '') ? orig.contem : termos(x.texto);
    if (!contem.length) return null;
    return { ...orig, contem, categoria: curtoTxt(x.categoria, 40) || orig.categoria || 'Outros', descricao: curtoTxt(x.descricao, 60) || orig.descricao || contem[0].toLowerCase(), quiz: tipo, ...(parceiro && !orig.contem ? { do_par: true } : {}) };
  };
  // o mais específico primeiro: "IFOOD CLUB" antes de "IFOOD", "AMAZON PRIME" antes de "AMAZON"
  const maior = r => Math.max(...r.contem.map(t => t.length));
  const lugares = (Array.isArray(c.lugares) ? c.lugares : []).slice(0, 80).map(x => regra(x, 'lugar')).filter(Boolean).concat(guardadas.filter(r => r.quiz !== 'pessoa')).map((r, i) => [r, i]).sort((x, y) => maior(y[0]) - maior(x[0]) || x[1] - y[1]).map(([r]) => r);
  const pessoas = (Array.isArray(c.pessoas) ? c.pessoas : []).slice(0, 50).map(x => regra(x, 'pessoa')).filter(Boolean).concat(guardadas.filter(r => r.quiz === 'pessoa'));
  const fixos = (Array.isArray(c.fixos) ? c.fixos : []).slice(0, 40).map(x => {
    const orig = Number.isInteger(x.i) && velhasF[x.i] ? velhasF[x.i] : {};
    const nome = curtoTxt(x.nome, 40), valor = numBr(x.valor);
    if (!nome || !(valor > 0)) return null;
    const parte = x.parte === '' || x.parte == null ? valor : numBr(x.parte);
    const mesmos = orig.contem && orig.contem.join(', ') === String(x.texto || '');
    const f = { ...orig, nome, contem: mesmos ? orig.contem : termos(x.texto).length ? termos(x.texto) : [nome.toUpperCase()], valor, tolerancia: orig.tolerancia ?? Math.max(1, Math.round(valor * 0.05 * 100) / 100), lancar: true, quiz: true };
    // fixo de outra pessoa que você paga e recebe de volta: reconhece a cobrança e não lança nada
    if (x.sem_lancar) delete f.lancamento;
    else f.lancamento = { ...(orig.lancamento || {}), categoria: curtoTxt(x.categoria, 40) || orig.lancamento?.categoria || 'Moradia', forma: curtoTxt(x.forma, 30) || orig.lancamento?.forma || 'Débito', descricao: orig.lancamento?.descricao || `${nome.toLowerCase()} - fixo`, valor: parte };
    return f;
  }).filter(Boolean);
  if (c.salario && (termos(c.salario.texto).length || numBr(c.salario.valor) > 0)) {
    const v = numBr(c.salario.valor);
    a.salario = { contem: termos(c.salario.texto), valor: v || null, min: v ? Math.round(v * 0.6) : null, max: v ? Math.round(v * 1.5) : null, ate_dia: Math.min(31, Math.max(1, Number(c.salario.ate_dia) || 10)), descricao: curtoTxt(c.salario.descricao, 60) || 'salário' };
  } else if (c.salario === null) delete a.salario;
  const nome = (await env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'nome_completo'").bind(dono).first())?.valor;
  const outrosNomes = (Array.isArray(c.titular) ? c.titular : []).map(n => curtoTxt(n, 60)).filter(n => n.length >= 3).slice(0, 8);
  // a ordem importa: a primeira regra que bate é a que vale, então as pessoas (nomes inteiros) vêm antes dos lugares
  a.regras = [...pessoas, ...lugares];
  const fora = parceiro ? await fixasEscondidas(env, dono) : () => false;
  a.fixos = [...fixos, ...velhasF.filter(f => fora(f.nome))];
  if (Array.isArray(c.titular)) a.titular = [...new Set([...(nome ? [nome] : []), ...outrosNomes])];
  await env.DB.batch([
    env.DB.prepare("INSERT INTO config (dono, chave, valor) VALUES (?, 'automacao', ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor").bind(dono, JSON.stringify(a)),
    env.DB.prepare("INSERT INTO config (dono, chave, valor) VALUES (?, 'habitos_em', ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor").bind(dono, agora()),
  ]);
  // o que ainda está pra revisar e bate com uma regra nova já se resolve
  const pend = await env.DB.prepare("SELECT id, chave, descricao FROM lancamentos WHERE dono = ? AND base = 'app' AND revisar IS NOT NULL AND tipo = 'SAÍDA' AND (privado = 0 OR ? = 0) LIMIT 400").bind(dono, parceiro ? 1 : 0).all();
  const ops = [];
  for (const l of pend.results) {
    const alvo = so(l.chave || l.descricao);
    const r = [...pessoas, ...lugares].find(x => x.contem.some(t => alvo.includes(so(t))));
    if (r) ops.push(env.DB.prepare('UPDATE lancamentos SET categoria = ?, descricao = ?, revisar = NULL, sugerido = 0, alterado_em = ? WHERE id = ? AND dono = ?').bind(r.categoria, r.descricao, agora(), l.id, dono));
  }
  for (let i = 0; i < ops.length; i += 80) await env.DB.batch(ops.slice(i, i + 80));
  return json({ ok: true, resolvidos: ops.length, ...(await lerHabitos(env, dono, parceiro)) });
}

export async function rotasPublico(req, env, url, { eu, email, perfil, admin }) {
  const p = url.pathname, m = req.method;
  const minhas = ['/api/perfil', '/api/bancos', '/api/importar', '/api/conta', '/api/admin/usuarios', '/api/admin/ia', '/api/admin/formatos', '/api/admin/pluggy', '/api/habitos'];
  if (!minhas.some(r => p === r || p.startsWith(`${r}/`))) return null;
  // só lê o corpo das rotas daqui: as outras ainda vão precisar dele
  const corpo = m === 'POST' || m === 'PUT' || m === 'DELETE' ? await req.json().catch(() => ({})) : {};

  if (p === '/api/perfil' && m === 'GET') return json({ email, dono: eu, admin, termos_em: perfil.termos_em, boas_vindas_em: perfil.boas_vindas_em, flags: perfil.flags, bancos: await statusBancos(env, eu), limites: LIMITES });
  if (p === '/api/perfil/termos' && m === 'POST') { await env.DB.prepare('UPDATE perfis SET termos_em = ? WHERE dono = ?').bind(agora(), eu).run(); return json({ ok: true }); }
  if (p === '/api/perfil/boas-vindas' && m === 'POST') {
    // cada passo salva o que já tem; o último marca as boas-vindas como feitas
    const ops = [];
    const nome = String(corpo.nome || '').trim().slice(0, 40), completo = String(corpo.nome_completo || '').trim().slice(0, 80);
    if (nome) ops.push(env.DB.prepare("INSERT INTO config (dono, chave, valor) VALUES (?, 'nome', ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor").bind(eu, nome));
    if (completo) ops.push(env.DB.prepare("INSERT INTO config (dono, chave, valor) VALUES (?, 'nome_completo', ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor").bind(eu, completo));
    if (corpo.final) ops.push(env.DB.prepare('UPDATE perfis SET boas_vindas_em = ? WHERE dono = ?').bind(agora(), eu));
    if (ops.length) await env.DB.batch(ops);
    return json({ ok: true });
  }
  if (p === '/api/bancos' && m === 'POST') return salvarBancos(env, eu, perfil, corpo);
  if (p === '/api/habitos' && m === 'GET') return json(await lerHabitos(env, eu));
  if (p === '/api/habitos' && m === 'PUT') return salvarHabitos(env, eu, corpo);
  if (p === '/api/bancos/nomes' && m === 'PUT') {
    // a pessoa dá nome pra cada conexão (vira o nome do banco nos lançamentos e no saldo)
    const atual = JSON.parse((await env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'pluggy_itens'").bind(eu).first())?.valor || 'null');
    if (!atual) return json({ erro: 'Conecte os bancos primeiro.' }, 400);
    for (const [id, nome] of Object.entries(corpo.nomes || {})) if (atual.itens.includes(id)) atual.nomes = { ...atual.nomes, [id]: String(nome || '').trim().slice(0, 40) || null };
    await env.DB.prepare("UPDATE config SET valor = ? WHERE dono = ? AND chave = 'pluggy_itens'").bind(JSON.stringify(atual), eu).run();
    return json({ ok: true, bancos: await statusBancos(env, eu) });
  }
  if (p === '/api/bancos' && m === 'DELETE') {
    await env.DB.batch([env.DB.prepare('DELETE FROM segredos WHERE dono = ?').bind(eu), env.DB.prepare("DELETE FROM config WHERE dono = ? AND chave IN ('pluggy_itens', 'pluggy_marca', 'pluggy_vence')").bind(eu)]);
    return json({ ok: true });
  }
  if (p === '/api/importar' && m === 'POST') return importar(env, eu, corpo);
  if (p === '/api/conta/exportar' && m === 'GET') return exportar(env, eu);
  if (p === '/api/conta' && m === 'DELETE') return excluir(env, eu, email, corpo);

  if (p.startsWith('/api/admin')) {
    if (!admin) return json({ erro: 'só o administrador' }, 403);
    if (p === '/api/admin/usuarios' && m === 'GET') return json({ usuarios: await listarUsuarios(env) });
    if (p === '/api/admin/formatos' && m === 'GET') return json(await formatosNovos(env));
    const dg = p.match(/^\/api\/admin\/pluggy\/([\w-]+)$/);
    if (dg && m === 'GET') return json(await diagnosticoPluggy(env, dg[1], url.searchParams.get('tx') === '1'));
    // gasto estimado da cota grátis de IA nos últimos 14 dias (a conta toda divide 10.000 neurons por dia)
    if (p === '/api/admin/ia' && m === 'GET') {
      const desde = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
      const q = await env.DB.prepare("SELECT dia, tipo, n FROM uso WHERE dono = '_ia' AND dia >= ? ORDER BY dia DESC").bind(desde).all();
      const dias = {};
      for (const r of q.results) {
        const d = (dias[r.dia] ||= { dia: r.dia, neurons: 0, chamadas: 0, cota: 0, modelos: {}, real: null, medido_em: null });
        if (r.tipo === 'neurons_c') d.neurons = Math.round(r.n / 100);
        // o número de verdade vem da Cloudflare, lido pelo GitHub a cada 3 horas (conta também os testes, que rodam fora do app)
        else if (r.tipo === 'neurons_real') d.real = Math.round(r.n / 100);
        else if (r.tipo === 'medido_min') d.medido_em = new Date(r.n * 60000).toISOString();
        else if (r.tipo === 'cota') d.cota = r.n;
        else if (r.tipo.startsWith('chamadas:')) { d.chamadas += r.n; d.modelos[r.tipo.slice(9)] = r.n; }
      }
      return json({ cota: 10000, dias: Object.values(dias) });
    }
    const mu = p.match(/^\/api\/admin\/usuarios\/([\w-]+)$/);
    if (mu && m === 'PUT') {
      const alvo = mu[1];
      if (alvo === eu && corpo.bloqueado) return json({ erro: 'não dá pra bloquear a própria conta' }, 400);
      const atual = await perfilDe(env, alvo, null);
      const flags = corpo.flags && typeof corpo.flags === 'object' ? corpo.flags : atual.flags;
      await env.DB.prepare('UPDATE perfis SET bloqueado = ?, flags = ? WHERE dono = ?').bind(corpo.bloqueado ? 1 : 0, JSON.stringify(flags), alvo).run();
      return json({ ok: true });
    }
  }
  return null;
}
