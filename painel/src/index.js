import { rotasSuporte, fecharResolvidos } from './suporte.js';
import { rotasPublico, contaDoEmail, perfilDe, marcarAcesso, ehAdmin, contarUso, lerHabitos, salvarHabitos, fixasEscondidas, regraEscondida } from './publico.js';
// API do painel. As páginas e arquivos estáticos vêm de public/ (assets do Worker)
// Quem entra passa antes pelo Cloudflare Access; aqui conferimos o token dele de novo
// e só devolvemos os dados do "dono" ligado ao e-mail na tabela acessos
import { sincronizar, avisarScriptParado, proximoDono, donosAtivos, hojeBrasil, saldoParado, EFEITO } from './automacao/nuvem.js';
import { semPrivados, soTotais, semCofrinhos, listaPraOutra, fimDaJanela } from '../public/privacidade.js';
import { resumoDoMes, montarResumo, mesAnterior, resumoDaSemana, montarResumoSemana } from './automacao/resumo.js';
import { planejar } from './automacao/cerebro.js';
import { entenderLancamento, entenderPergunta, entenderAjuste, entenderConsulta, entenderAcao, conversar, categoriaPelaIa, transcrever, testarIa } from './automacao/chat.js';
import { chavesVapid, avisar } from './push.js';
import { dividir, VALIDADE } from '../public/divisao.js';
import { SUGERIDA, ANO_BASE } from '../public/calc.js';
import { chaveFixa, lerAjustesFixas, montarFixas, aplicarMudanca, ehDaFixa, situacaoDoMes } from '../public/fixas-base.js';

const CHAVES_EDITAVEIS = new Set(['fgts', 'saldo_inv_anterior', 'investido_em', 'historico_pulado', 'salario_dia', 'cdi_percentual', 'nome']);
// a coluna base continua no banco, mas só existe a base do app (a cópia da planilha foi apagada em 06/12/2026)
const BASES = new Set(['app']);
// MÊS da planilha vem do Excel em inglês (JAN, FEB...): o app grava igual pra exportar idêntico
const MES_PLANILHA = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

let certs = { quando: 0, chaves: null };

function b64url(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s + '='.repeat((4 - (s.length % 4)) % 4)), c => c.charCodeAt(0));
}

async function chavesAccess(equipe) {
  if (certs.chaves && Date.now() - certs.quando < 3600_000) return certs.chaves;
  const r = await fetch(`https://${equipe}.cloudflareaccess.com/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error('certs do Access indisponíveis');
  certs = { quando: Date.now(), chaves: (await r.json()).keys };
  return certs.chaves;
}

async function emailDoAccess(req, env) {
  // só no wrangler dev (.dev.vars); o cabeçalho deixa testar uma segunda pessoa localmente
  if (env.DEV_EMAIL) return String(req.headers.get('x-dev-email') || env.DEV_EMAIL).toLowerCase();
  if (!env.ACCESS_EQUIPE || !env.ACCESS_AUD) return null;
  const jwt = req.headers.get('Cf-Access-Jwt-Assertion');
  if (!jwt) return null;
  const [h, p, s] = jwt.split('.');
  if (!s) return null;
  const cab = JSON.parse(new TextDecoder().decode(b64url(h)));
  const dados = JSON.parse(new TextDecoder().decode(b64url(p)));
  const jwk = (await chavesAccess(env.ACCESS_EQUIPE)).find(k => k.kid === cab.kid);
  if (!jwk || cab.alg !== 'RS256') return null;
  const chave = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', chave, b64url(s), new TextEncoder().encode(`${h}.${p}`));
  const aud = Array.isArray(dados.aud) ? dados.aud : [dados.aud];
  const aceitos = String(env.ACCESS_AUD).split(',').map(x => x.trim()).filter(Boolean);
  if (!ok || !aud.some(a => aceitos.includes(a)) || dados.exp * 1000 < Date.now()) return null;
  if (dados.iss !== `https://${env.ACCESS_EQUIPE}.cloudflareaccess.com`) return null;
  return String(dados.email || '').toLowerCase() || null;
}

const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
});

// categorias, formas e cashback sempre em dia: o que a pessoa salvou mais o que ela usou de verdade no último ano
// (planilha importada, banco, lançamentos dela). O "-" das linhas de salário e investimento não é forma de pagamento
const PADRAO_DESPESAS = ['Moradia', 'Transporte', 'Alimentação', 'Saúde / higiene', 'Lazer', 'Bem-estar / shopping', 'Educação', 'Outros'];
const PADRAO_ENTRADAS = ['Freela', 'Renda extra', 'Reembolso'];
const PADRAO_FORMAS = ['Pix', 'Débito', 'Crédito', 'Dinheiro', 'Boleto'];
const DO_APP = new Set(['Investimento', 'Resgate', 'Rendimentos', 'Rendimento', 'Salário']);
// categoria ou forma usada só em gasto escondido: o nome dela já contaria dele pra outra pessoa
function soEscondidas(ls) {
  const ficam = new Set([...PADRAO_DESPESAS, ...PADRAO_ENTRADAS, ...PADRAO_FORMAS, ...ls.filter(r => !r.privado).flatMap(r => [r.categoria, r.forma])]);
  return new Set(ls.filter(r => r.privado).flatMap(r => [r.categoria, r.forma]).filter(x => !ficam.has(x)));
}
function listasVivas(cfg, ls) {
  const desde = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  const uso = { SAÍDA: new Map(), ENTRADA: new Map(), forma: new Map() }, cbs = {};
  const conta = (m, k) => { if (k && k !== '-') m.set(k, (m.get(k) || 0) + 1); };
  for (const r of ls) {
    if (r.data < desde) continue;
    if (uso[r.tipo]) conta(uso[r.tipo], r.categoria);
    conta(uso.forma, r.forma);
    if (r.forma && r.valor > 0) (cbs[r.forma] ||= []).push(r.cashback > 0 ? r.cashback / r.valor * 100 : 0);
  }
  const lista = v => (Array.isArray(v) ? v : null);
  const junta = (salva, m, fora = new Set()) => {
    const base = salva.filter(x => x && x !== '-' && !DO_APP.has(x) && !fora.has(x));
    const novos = [...m.entries()].filter(([k]) => !base.includes(k) && !DO_APP.has(k) && !fora.has(k)).sort((a, b) => b[1] - a[1]).map(([k]) => k);
    return [...base, ...novos];
  };
  const despesas = junta(lista(cfg.lista_despesas) || PADRAO_DESPESAS, uso.SAÍDA);
  // entradas de exemplo que nunca foram usadas saem da lista
  const ent = lista(cfg.lista_entradas);
  const soPadrao = !ent || (ent.length === PADRAO_ENTRADAS.length && ent.every(x => PADRAO_ENTRADAS.includes(x)));
  const entradas = junta((ent || PADRAO_ENTRADAS).filter(x => !soPadrao || uso.ENTRADA.has(x)), uso.ENTRADA, new Set(despesas));
  const formas = junta(lista(cfg.lista_formas) || PADRAO_FORMAS, uso.forma);
  let cb = {};
  try { cb = typeof cfg.cashback_formas === 'string' ? JSON.parse(cfg.cashback_formas) : (cfg.cashback_formas || { 'InfinitePay Crédito': 1.5 }); } catch { cb = {}; }
  // cashback que a pessoa não informou: o mais comum nas compras com aquela forma (quando a maioria teve cashback)
  for (const f of formas) {
    const xs = (cbs[f] || []).filter(Boolean).sort((a, b) => a - b);
    if (cb[f] == null && xs.length >= 3 && xs.length * 2 >= cbs[f].length) cb[f] = Math.round(xs[Math.floor(xs.length / 2)] * 10) / 10;
  }
  return { lista_despesas: despesas, lista_entradas: entradas, lista_formas: formas, cashback_formas: Object.fromEntries(Object.entries(cb).filter(([f]) => formas.includes(f))) };
}

// só existe a base do app
async function basePadrao() {
  return 'app';
}

async function dados(env, dono, base, parceiro) {
  const [l, a, c, m, n, o, om, pe, mb, sim, sb, rv, iv, ih, ct, rf, rfm, ctx2, cf] = await env.DB.batch([
    env.DB.prepare('SELECT ano, data, categoria, tipo, forma, descricao, valor, cashback, privado, ext_id FROM lancamentos WHERE dono = ? AND base = ? ORDER BY ano, linha').bind(dono, base),
    env.DB.prepare('SELECT valor, saldo_real FROM ajuste_saldo WHERE dono = ? AND base = ? ORDER BY linha').bind(dono, base),
    env.DB.prepare("SELECT chave, valor FROM config WHERE dono = ? AND chave NOT IN ('automacao', 'pluggy_itens', 'pluggy_vence', 'pluggy_marca', 'ultima_execucao_nuvem', 'fixas_ajustes', 'conferencia')").bind(dono),
    env.DB.prepare('SELECT ano, mes, motivo FROM motivos WHERE dono = ?').bind(dono),
    env.DB.prepare('SELECT base, COUNT(*) AS n, MAX(alterado_em) AS alterado FROM lancamentos WHERE dono = ? GROUP BY base').bind(dono),
    // os próprios e os compartilhados em que a pessoa entra
    env.DB.prepare(`SELECT id, dono, nome, alvo, prazo, inicio, inicial, fonte, icone, pct, concluido_em FROM objetivos
      WHERE dono = ?1 OR id IN (SELECT objetivo_id FROM objetivo_membros WHERE dono = ?1) ORDER BY concluido_em IS NOT NULL, id`).bind(dono),
    env.DB.prepare(`SELECT id, objetivo_id, dono, mes, valor, nota FROM objetivo_movs
      WHERE objetivo_id IN (SELECT id FROM objetivos WHERE dono = ?1 UNION SELECT objetivo_id FROM objetivo_membros WHERE dono = ?1) ORDER BY mes, id`).bind(dono),
    env.DB.prepare('SELECT ano, mes, meta FROM plano_economia WHERE dono = ?').bind(dono),
    env.DB.prepare(`SELECT objetivo_id, dono, pct, inicial, inicio FROM objetivo_membros
      WHERE objetivo_id IN (SELECT id FROM objetivos WHERE dono = ?1 UNION SELECT objetivo_id FROM objetivo_membros WHERE dono = ?1)`).bind(dono),
    // cenários do simulador: os da pessoa e os do casal, cada um com quem criou
    env.DB.prepare(`SELECT id, dono, nome, params, criado_em FROM simulacoes WHERE dono = ?1 OR dono = (SELECT CASE WHEN dono_a = ?1 THEN dono_b ELSE dono_a END FROM vinculos WHERE status = 'aceito' AND (dono_a = ?1 OR dono_b = ?1) LIMIT 1) ORDER BY id`).bind(dono),
    // saldo por banco dos últimos ~70 dias (dá pra comparar com o mesmo dia do mês anterior)
    env.DB.prepare("SELECT dia, banco, valor, lido_em FROM saldos_bancos WHERE dono = ? AND dia >= date('now', '-70 days') ORDER BY dia, banco").bind(dono),
    // o que veio do banco e espera conferência (fica na base do app)
    env.DB.prepare(`SELECT (SELECT COUNT(*) FROM lancamentos WHERE dono = ?1 AND base = 'app' AND revisar IS NOT NULL${parceiro ? ' AND privado = 0' : ''})
      + (SELECT COUNT(*) FROM rateios WHERE dono = ?1 AND status = 'nova' AND data >= date('now', '-${VALIDADE} days')) AS n`).bind(dono),
    // investimentos e cartões do último retrato da Pluggy
    env.DB.prepare('SELECT ext_id, instituicao, nome, tipo, subtipo, codigo, saldo, investido, taxa, indexador, vencimento, movs, atualizado_em FROM investimentos WHERE dono = ? ORDER BY instituicao, saldo DESC').bind(dono),
    env.DB.prepare("SELECT dia, instituicao, valor, ganho FROM invest_hist WHERE dono = ? AND dia >= date('now', '-400 days') ORDER BY dia").bind(dono),
    env.DB.prepare('SELECT ext_id, instituicao, nome, final, bandeira, limite, disponivel, fatura, fechamento, vencimento, minimo, atualizado_em FROM cartoes WHERE dono = ? ORDER BY fatura DESC').bind(dono),
    // rendimentos que a leitura registrou de quem não aparece como investimento (o cofrinho do Mercado Pago)
    // valor: só o que rendeu depois de a pessoa informar o saldo (o que entra no total); total: tudo que já foi lido;
    // coberto: os cofrinhos desse banco já vêm com o saldo de verdade
    env.DB.prepare(`SELECT e.instituicao, ROUND(SUM(CASE WHEN e.data > COALESCE((SELECT valor FROM config WHERE dono = e.dono AND chave = 'investido_em'), '0000') THEN e.valor ELSE 0 END), 2) AS valor,
        ROUND(SUM(e.valor), 2) AS total, EXISTS (SELECT 1 FROM investimentos WHERE dono = e.dono AND instituicao = e.instituicao) AS coberto
      FROM extrato e JOIN nuvem_vistos v ON v.dono = e.dono AND v.tx_id = e.tx_id
      WHERE e.dono = ? AND (v.motivo LIKE '%rendimento%' OR UPPER(e.descricao) LIKE 'RENDIMENTO%') AND e.instituicao NOT IN (SELECT instituicao FROM investimentos WHERE dono = e.dono AND subtipo IS NOT 'Cofrinho') GROUP BY e.instituicao`).bind(dono),
    // os mesmos rendimentos, só no mês corrente (horário de Brasília)
    env.DB.prepare(`SELECT ROUND(SUM(e.valor), 2) AS valor, MIN(e.data) AS desde FROM extrato e JOIN nuvem_vistos v ON v.dono = e.dono AND v.tx_id = e.tx_id
      WHERE e.dono = ? AND (v.motivo LIKE '%rendimento%' OR UPPER(e.descricao) LIKE 'RENDIMENTO%') AND e.data >= strftime('%Y-%m-01', 'now', '-3 hours')
      AND e.instituicao NOT IN (SELECT instituicao FROM investimentos WHERE dono = e.dono AND subtipo IS NOT 'Cofrinho')`).bind(dono),
    env.DB.prepare('SELECT tx_id, cartao_id, data, descricao, valor, parcela_n, parcela_total, bill_id, status FROM cartao_tx WHERE dono = ? ORDER BY data DESC').bind(dono),
    env.DB.prepare('SELECT bill_id, cartao_id, vencimento, total FROM cartao_faturas WHERE dono = ? ORDER BY vencimento DESC').bind(dono),
  ]);
  const anos = {};
  // lançamentos marcados como privados: guardados à parte pra borrar só eles quando a outra pessoa olha
  const privados = { linhas: [], ext: [] };
  for (const r of l.results) {
    const ls = (anos[r.ano] ||= []);
    if (r.privado) { privados.linhas.push([r.ano, ls.length]); if (r.ext_id) privados.ext.push(String(r.ext_id)); }
    ls.push([r.data, r.categoria, r.tipo, r.forma, r.descricao, r.valor, r.cashback]);
  }
  const config = {};
  for (const r of c.results) {
    config[r.chave] = r.chave.startsWith('lista_') ? JSON.parse(r.valor || '[]') : r.valor;
  }
  const visiveis = parceiro ? l.results.filter(r => !r.privado) : l.results;
  if (parceiro) {
    const fora = soEscondidas(l.results);
    for (const k of ['lista_despesas', 'lista_entradas', 'lista_formas']) if (config[k]) config[k] = config[k].filter(x => !fora.has(x));
  }
  Object.assign(config, listasVivas(config, visiveis));
  const bases = { app: 0 };
  for (const r of n.results) if (r.base === 'app') bases.app = r.n;
  const simulacoes = sim.results.map(x => ({ ...x, params: JSON.parse(x.params || '{}') }));
  return { dono, base, bases, anos, ajuste: a.results, config, motivos: m.results, objetivos: o.results, movs: om.results, plano: pe.results, membros: mb.results, simulacoes, bancos: sb.results, revisar: rv.results[0]?.n || 0,
    investimentos: iv.results.map(x => ({ ...x, movs: JSON.parse(x.movs || '[]') })), investHist: ih.results, cartoes: ct.results, rendFora: rf.results, rendForaMes: rfm.results[0] || null, cartaoTx: ctx2.results, faturas: cf.results, privados };
}

// o que falta configurar na conta (a faixa "Configuração 3 de 5" do painel)
async function setupDe(env, dono) {
  const [cfg, imp, inv] = await env.DB.batch([
    env.DB.prepare("SELECT chave, valor FROM config WHERE dono = ? AND chave IN ('nome', 'pluggy_itens', 'habitos_em', 'historico_pulado', 'investido_em', 'saldo_inv_anterior', 'cdi_percentual', 'automacao')").bind(dono),
    // histórico: importou planilha ou já tem lançamentos de mais de um mês e meio atrás
    env.DB.prepare("SELECT 1 FROM lancamentos WHERE dono = ? AND (origem = 'importado' OR data < date('now', '-45 days')) LIMIT 1").bind(dono),
    env.DB.prepare("SELECT 1 FROM investimentos WHERE dono = ? AND subtipo IS NOT 'Cofrinho' LIMIT 1").bind(dono),
  ]);
  const c = Object.fromEntries(cfg.results.map(r => [r.chave, r.valor]));
  const seg = await env.DB.prepare('SELECT 1 FROM segredos WHERE dono = ?').bind(dono).first();
  return {
    voce: !!c.nome,
    historico: !!imp.results.length || !!c.historico_pulado,
    bancos: !!c.pluggy_itens && !!seg,
    dinheiro: (!!inv.results.length || !!c.investido_em || c.saldo_inv_anterior != null) && !!c.cdi_percentual,
    // quem já tinha regras do PC não precisa do questionário
    habitos: !!c.habitos_em || (JSON.parse(c.automacao || '{}').regras || []).length >= 5,
  };
}

// ---------- conta de casal ----------
async function parceiroDe(env, dono) {
  const v = await env.DB.prepare("SELECT dono_a, dono_b FROM vinculos WHERE status = 'aceito' AND (dono_a = ?1 OR dono_b = ?1) LIMIT 1").bind(dono).first();
  return v ? (v.dono_a === dono ? v.dono_b : v.dono_a) : null;
}
async function nomeDe(env, dono) {
  const [n, e] = await env.DB.batch([
    env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'nome'").bind(dono),
    env.DB.prepare('SELECT email FROM acessos WHERE dono = ? LIMIT 1').bind(dono),
  ]);
  const email = e.results[0]?.email || '';
  return { dono, email, nome: n.results[0]?.valor || email.split('@')[0] || dono };
}
// quem é quem: a pessoa logada, a parceira (se vinculadas) e convites pendentes
// cada pessoa escolhe se a outra vê os lançamentos dela (padrão: borrados)
async function mostraAoParceiro(env, dono) {
  const r = await env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'mostrar_ao_parceiro'").bind(dono).first();
  return r?.valor === '1';
}

async function contas(env, eu, email) {
  const par = await parceiroDe(env, eu);
  const [recebido, enviado] = await env.DB.batch([
    env.DB.prepare("SELECT dono_a FROM vinculos WHERE dono_b = ? AND status = 'pendente' LIMIT 1").bind(eu),
    env.DB.prepare("SELECT email_b FROM vinculos WHERE dono_a = ? AND status = 'pendente' LIMIT 1").bind(eu),
  ]);
  return {
    eu: { ...(await nomeDe(env, eu)), email, mostra: await mostraAoParceiro(env, eu) },
    parceiro: par ? { ...(await nomeDe(env, par)), mostra: await mostraAoParceiro(env, par) } : null,
    convite: recebido.results[0] ? await nomeDe(env, recebido.results[0].dono_a) : null,
    conviteEnviado: enviado.results[0]?.email_b || null,
  };
}
const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

async function rotasCasal(req, env, eu, email, url) {
  const agora = new Date().toISOString();
  if (url.pathname === '/api/casal/privacidade' && req.method === 'PUT') {
    const { mostrar } = await req.json().catch(() => ({}));
    await env.DB.prepare("INSERT INTO config (dono, chave, valor) VALUES (?, 'mostrar_ao_parceiro', ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor").bind(eu, mostrar ? '1' : '0').run();
    return json({ ok: true, mostrar: !!mostrar });
  }
  if (url.pathname === '/api/casal/convite' && req.method === 'POST') {
    const { email: para } = await req.json().catch(() => ({}));
    const alvo = String(para || '').trim().toLowerCase();
    if (!emailOk(alvo)) return json({ erro: 'e-mail inválido' }, 400);
    if (alvo === email) return json({ erro: 'esse é o seu próprio e-mail' }, 400);
    if (await parceiroDe(env, eu)) return json({ erro: 'você já tem uma conta de casal; desfaça antes de convidar outra pessoa' }, 409);
    let acesso = await env.DB.prepare('SELECT dono FROM acessos WHERE email = ?').bind(alvo).first();
    if (!acesso) {
      // conta nova, ainda sem nada
      const dono = `u${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
      await env.DB.prepare('INSERT INTO acessos (email, dono) VALUES (?, ?)').bind(alvo, dono).run();
      acesso = { dono };
    }
    if (acesso.dono === eu) return json({ erro: 'esse e-mail já é da sua conta' }, 400);
    if (await parceiroDe(env, acesso.dono)) return json({ erro: 'essa pessoa já tem uma conta de casal com outra pessoa' }, 409);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM vinculos WHERE dono_a = ? AND status = 'pendente'").bind(eu),
      env.DB.prepare("INSERT INTO vinculos (dono_a, dono_b, email_b, status, criado_em) VALUES (?, ?, ?, 'pendente', ?) ON CONFLICT (dono_a, dono_b) DO UPDATE SET status = 'pendente', criado_em = excluded.criado_em").bind(eu, acesso.dono, alvo, agora),
    ]);
    return json({ ok: true });
  }
  if (url.pathname === '/api/casal/aceitar' && req.method === 'POST') {
    const r = await env.DB.prepare("UPDATE vinculos SET status = 'aceito', aceito_em = ? WHERE dono_b = ? AND status = 'pendente'").bind(agora, eu).run();
    return r.meta.changes ? json({ ok: true }) : json({ erro: 'nenhum convite pendente' }, 404);
  }
  if (url.pathname === '/api/casal' && req.method === 'DELETE') {
    const par = await parceiroDe(env, eu);
    const lote = [env.DB.prepare('DELETE FROM vinculos WHERE dono_a = ?1 OR dono_b = ?1').bind(eu)];
    if (par) lote.push(env.DB.prepare('DELETE FROM objetivo_membros WHERE dono IN (?1, ?2) AND objetivo_id IN (SELECT id FROM objetivos WHERE dono IN (?1, ?2))').bind(eu, par));
    await env.DB.batch(lote);
    return json({ ok: true });
  }
  return json({ erro: 'não encontrado' }, 404);
}

// ---------- lançamentos da base app ----------
const texto = (v, max) => String(v ?? '').trim().slice(0, max);

function validar(corpo) {
  const data = texto(corpo.data, 10);
  const d = new Date(data + 'T12:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || isNaN(d) || d.toISOString().slice(0, 10) !== data) return { erro: 'data inválida' };
  const ano = d.getUTCFullYear();
  if (ano < 2000 || ano > 2100) return { erro: 'data fora do intervalo' };
  const valor = Number(String(corpo.valor ?? '').replace(',', '.'));
  if (!Number.isFinite(valor) || Math.abs(valor) >= 1e7) return { erro: 'valor inválido' };
  const cashback = Number(String(corpo.cashback ?? 0).replace(',', '.')) || 0;
  // "conta pro mês seguinte": a data vira o dia 1 do mês seguinte e o dia em que caiu fica em data_real
  let comp = data, dataReal = null;
  if (corpo.seguinte === true) {
    const n = new Date(Date.UTC(ano, d.getUTCMonth() + 1, 1));
    comp = n.toISOString().slice(0, 10); dataReal = data;
  } else if (corpo.seguinte == null && corpo.data_real && /^\d{4}-\d{2}-\d{2}$/.test(corpo.data_real)) dataReal = corpo.data_real;
  const dc = new Date(comp + 'T12:00:00Z');
  const l = {
    data: comp, data_real: dataReal, ano: dc.getUTCFullYear(), mes: MES_PLANILHA[dc.getUTCMonth()],
    categoria: texto(corpo.categoria, 60), tipo: texto(corpo.tipo, 30).toUpperCase(), forma: texto(corpo.forma, 60),
    descricao: texto(corpo.descricao, 200), valor: Math.round(valor * 1e4) / 1e4, cashback: Math.round(cashback * 1e4) / 1e4,
  };
  if (!l.categoria) return { erro: 'categoria obrigatória' };
  if (!l.tipo) return { erro: 'tipo obrigatório' };
  return { l };
}

const CAMPOS = 'id, ano, linha, data, mes, categoria, tipo, forma, descricao, valor, cashback, origem, ext_id, revisar, sugerido, opcoes, chave, nota, criado_em, alterado_em, data_real, privado';

async function proximaLinha(env, dono, base, ano) {
  const r = await env.DB.prepare('SELECT COALESCE(MAX(linha), 0) + 1 AS n FROM lancamentos WHERE dono = ? AND base = ? AND ano = ?').bind(dono, base, ano).first();
  return r.n;
}

// o que a outra pessoa do casal recebe: sem os privados (e com os saldos borrados enquanto são recentes),
// ou só os totais do mês quando a pessoa deixou tudo borrado
function censurar(d, alheio, parceiro, nome) {
  if (!parceiro) { delete d.privados; return d; }
  // o total de lançamentos conta os escondidos e entrega quantos entraram
  delete d.bases;
  semCofrinhos(d);
  return alheio ? soTotais(d, nome, hojeBrasil()) : semPrivados(d, hojeBrasil());
}

// o que a pessoa confirmou ou corrigiu vale pras próximas compras do mesmo lugar
const aprender = (env, dono, chave, categoria, descricao, agora) => env.DB.prepare(`INSERT INTO aprendizado (dono, chave, categoria, descricao, origem, quando) VALUES (?, ?, ?, ?, 'usuario', ?)
  ON CONFLICT (dono, chave) DO UPDATE SET categoria = excluded.categoria, descricao = excluded.descricao, origem = 'usuario', quando = excluded.quando`)
  .bind(dono, chave, categoria, descricao.replace(/\s*\(\d+\/\d+\)$/, ''), agora);

async function rotasLancamentos(req, env, dono, url, alheio = false, parceiro = false) {
  const agora = new Date().toISOString();
  // "Confirmar todos": aceita as categorias que a IA sugeriu e ensina a nuvem. Os que ela pôs em Outros ela não soube dizer
  if (url.pathname === '/api/lancamentos/confirmar' && req.method === 'POST' && !parceiro) {
    const quais = "dono = ? AND base = 'app' AND revisar = ? AND categoria <> 'Outros'";
    const lugares = (await env.DB.prepare(`SELECT chave, categoria, descricao FROM lancamentos WHERE ${quais} AND chave IS NOT NULL GROUP BY chave`).bind(dono, SUGERIDA).all()).results;
    const res = await env.DB.batch([
      ...lugares.map(x => aprender(env, dono, x.chave, x.categoria, x.descricao, agora)),
      env.DB.prepare(`UPDATE lancamentos SET revisar = NULL, sugerido = 0, alterado_em = ? WHERE ${quais}`).bind(agora, dono, SUGERIDA),
    ]);
    return json({ ok: true, confirmados: res.at(-1).meta.changes });
  }
  const m = url.pathname.match(/^\/api\/lancamentos(?:\/(\d+))?$/);
  if (!m) return json({ erro: 'não encontrado' }, 404);
  const id = m[1] ? Number(m[1]) : null;

  if (req.method === 'GET' && !id) {
    const base = BASES.has(url.searchParams.get('base')) ? url.searchParams.get('base') : await basePadrao(env, dono);
    const ano = Number(url.searchParams.get('ano')) || null;
    const q = ano
      ? env.DB.prepare(`SELECT ${CAMPOS} FROM lancamentos WHERE dono = ? AND base = ? AND ano = ? ORDER BY data DESC, linha DESC`).bind(dono, base, ano)
      : env.DB.prepare(`SELECT ${CAMPOS} FROM lancamentos WHERE dono = ? AND base = ? ORDER BY data DESC, linha DESC`).bind(dono, base);
    const lancamentos = (await q.all()).results;
    // pra outra pessoa: o privado nem sai daqui, e com tudo borrado nenhum lançamento sai
    if (parceiro) return json({ base, lancamentos: listaPraOutra(lancamentos, alheio), ...(alheio ? { borrado: true } : {}) });
    return json({ base, lancamentos });
  }

  // a planilha continua sendo editada no Excel até a migração: aqui só a base app aceita mudança
  if (req.method === 'POST' && !id) {
    const corpoPost = await req.json().catch(() => ({}));
    const { l, erro } = validar(corpoPost);
    if (erro) return json({ erro }, 400);
    const linha = await proximaLinha(env, dono, 'app', l.ano);
    const r = await env.DB.prepare(`INSERT INTO lancamentos (dono, base, ano, linha, data, mes, categoria, tipo, forma, descricao, valor, cashback, origem, criado_em, alterado_em, data_real, privado)
      VALUES (?, 'app', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${CAMPOS}`)
      .bind(dono, l.ano, linha, l.data, l.mes, l.categoria, l.tipo, l.forma, l.descricao, l.valor, l.cashback, corpoPost.origem === 'chat' ? 'chat' : 'manual', agora, agora, l.data_real, corpoPost.privado ? 1 : 0).first();
    // lançado pelo chat: a categoria escolhida vale pras próximas vezes que escrever o mesmo
    if (corpoPost.origem === 'chat' && corpoPost.chave && l.tipo === 'SAÍDA') {
      await aprender(env, dono, texto(corpoPost.chave, 80), l.categoria, l.descricao, agora).run();
    }
    return json({ lancamento: r }, 201);
  }

  if (!id) return json({ erro: 'não encontrado' }, 404);
  const atual = await env.DB.prepare(`SELECT ${CAMPOS}, base FROM lancamentos WHERE id = ? AND dono = ?`).bind(id, dono).first();
  if (!atual) return json({ erro: 'lançamento não encontrado' }, 404);
  if (atual.base !== 'app') return json({ erro: 'lançamentos da planilha se editam no Excel até a migração' }, 409);
  // o privado é só de quem lançou: a outra pessoa nem vê, então também não mexe
  if (parceiro && atual.privado) return json({ erro: 'esse lançamento é privado' }, 403);

  if (req.method === 'PUT') {
    const corpo = await req.json().catch(() => ({}));
    const { l, erro } = validar({ ...atual, ...corpo });
    if (erro) return json({ erro }, 400);
    const privado = corpo.privado == null || parceiro ? (atual.privado ? 1 : 0) : (corpo.privado ? 1 : 0);
    const linha = l.ano === atual.ano ? atual.linha : await proximaLinha(env, dono, 'app', l.ano);
    // salvar um lançamento que estava pra revisar confirma: sai da lista e a nuvem aprende a categoria
    const ops = [env.DB.prepare(`UPDATE lancamentos SET ano = ?, linha = ?, data = ?, mes = ?, categoria = ?, tipo = ?, forma = ?, descricao = ?, valor = ?, cashback = ?, revisar = NULL, sugerido = 0, alterado_em = ?, data_real = ?, privado = ?
      WHERE id = ? AND dono = ? RETURNING ${CAMPOS}`)
      .bind(l.ano, linha, l.data, l.mes, l.categoria, l.tipo, l.forma, l.descricao, l.valor, l.cashback, agora, l.data_real, privado, id, dono)];
    const mudou = atual.categoria !== l.categoria || atual.descricao !== l.descricao;
    if (atual.chave && l.tipo === 'SAÍDA' && (atual.revisar || mudou)) {
      ops.push(aprender(env, dono, atual.chave, l.categoria, l.descricao, agora));
    }
    // esconder uma parcela esconde a compra inteira: as outras contariam dela (parcelasSeguintes, em regras.js, monta o id)
    const juntas = atual.ext_id && (privado || atual.privado) ? ops.length : null;
    if (juntas) {
      const compra = String(atual.ext_id).split('#')[0];
      ops.push(env.DB.prepare("UPDATE lancamentos SET privado = ?, alterado_em = ? WHERE dono = ? AND base = 'app' AND id <> ? AND privado <> ? AND (ext_id = ? OR substr(ext_id, 1, ?) = ?)")
        .bind(privado, agora, dono, id, privado, compra, compra.length + 1, `${compra}#`));
    }
    // os outros do mesmo lugar que só esperavam a mesma confirmação saem da lista junto (a correção do admin mexe só no que foi pedido)
    // a que entrou direto só leva as outras quando a pessoa corrige, não quando acerta o valor ou a data
    const direto = atual.sugerido && !atual.revisar && mudou;
    const iguais = (atual.revisar === SUGERIDA || direto) && atual.chave && l.tipo === 'SAÍDA' && !url.searchParams.has('so');
    if (iguais) ops.push(env.DB.prepare(`UPDATE lancamentos SET categoria = ?1, descricao = CASE WHEN descricao = ?2 THEN ?3 ELSE descricao END, revisar = NULL, sugerido = 0, alterado_em = ?4
      WHERE dono = ?5 AND base = 'app' AND chave = ?6 AND (revisar = ?7 OR (sugerido = 1 AND revisar IS NULL)) AND id <> ?8`).bind(l.categoria, atual.descricao, l.descricao, agora, dono, atual.chave, SUGERIDA, id));
    const res = await (atual.ext_id ? saldoParado(env, dono, ops) : env.DB.batch(ops));
    return json({ lancamento: res[0].results[0], iguais: iguais ? res.at(-1).meta.changes : 0, parcelas: juntas ? res[juntas].meta.changes : 0 });
  }

  if (req.method === 'DELETE') {
    const apagar = env.DB.prepare('DELETE FROM lancamentos WHERE id = ? AND dono = ?').bind(id, dono);
    await (atual.ext_id ? saldoParado(env, dono, [apagar]) : apagar.run());
    return json({ ok: true });
  }
  return json({ erro: 'método não suportado' }, 405);
}

// ---------- anotações (texto livre nos Objetivos) ----------
// as anotações são de quem escreveu, mas o casal vê as dos dois; as "do casal" os dois podem mudar
const rotuloNota = (r, eu, par) => (r === eu || (par && r === par) ? r : 'casal');
async function rotasNotas(req, env, eu, url) {
  const agora = new Date().toISOString();
  const id = Number(url.pathname.split('/')[3]) || null;
  const par = await parceiroDe(env, eu);
  const CAMPOS_N = 'id, dono, texto, fixada, casal, rotulo, criada_em, alterada_em';
  if (!id && req.method === 'GET') {
    const r = await env.DB.prepare(`SELECT ${CAMPOS_N} FROM notas WHERE dono = ? OR dono = ? ORDER BY fixada DESC, criada_em DESC LIMIT 400`).bind(eu, par || eu).all();
    return json({ eu, parceiro: par, notas: r.results });
  }
  const c = await req.json().catch(() => ({}));
  const t = texto(c.texto, 2000);
  if (!id && req.method === 'POST') {
    if (!t) return json({ erro: 'escreva alguma coisa' }, 400);
    // rótulo: do casal (padrão) ou de uma das duas pessoas, não importa quem escreveu
    const rotulo = rotuloNota(c.rotulo, eu, par);
    const r = await env.DB.prepare(`INSERT INTO notas (dono, texto, fixada, casal, rotulo, criada_em, alterada_em) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING ${CAMPOS_N}`)
      .bind(eu, t, c.fixada ? 1 : 0, rotulo === 'casal' ? 1 : 0, rotulo, agora, agora).first();
    return json({ nota: r });
  }
  // as anotações são do casal: qualquer um dos dois muda ou apaga
  const pode = 'id = ? AND (dono = ? OR dono = ?)';
  if (id && req.method === 'PUT') {
    const rotulo = c.rotulo == null ? null : rotuloNota(c.rotulo, eu, par);
    const r = await env.DB.prepare(`UPDATE notas SET texto = COALESCE(?, texto), fixada = COALESCE(?, fixada), rotulo = COALESCE(?, rotulo), casal = CASE WHEN COALESCE(?, rotulo) = 'casal' THEN 1 ELSE 0 END, alterada_em = ? WHERE ${pode} RETURNING ${CAMPOS_N}`)
      .bind(t || null, c.fixada == null ? null : (c.fixada ? 1 : 0), rotulo, rotulo, agora, id, eu, par || eu).first();
    return r ? json({ nota: r }) : json({ erro: 'essa anotação não é sua nem do casal' }, 403);
  }
  if (id && req.method === 'DELETE') {
    const r = await env.DB.prepare(`DELETE FROM notas WHERE ${pode} RETURNING id`).bind(id, eu, par || eu).first();
    return r ? json({ ok: true }) : json({ erro: 'essa anotação não é sua nem do casal' }, 403);
  }
  return json({ erro: 'método não suportado' }, 405);
}

// ---------- objetivos e plano de economia ----------
const FONTES = new Set(['manual', 'investido', 'economia']);
const ICONES_OBJ = new Set(['pig-money', 'plane', 'home', 'car', 'gift', 'school', 'heart', 'beach', 'shopping-bag', 'target']);
const mesOk = v => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(v || ''));
const dinheiro = v => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && Math.abs(n) < 1e9 ? Math.round(n * 100) / 100 : null; };

function validarObjetivo(c) {
  const o = {
    nome: texto(c.nome, 60), alvo: dinheiro(c.alvo), prazo: c.prazo ? texto(c.prazo, 7) : null, inicio: texto(c.inicio, 7),
    inicial: dinheiro(c.inicial ?? 0), fonte: FONTES.has(c.fonte) ? c.fonte : 'manual', icone: ICONES_OBJ.has(c.icone) ? c.icone : 'pig-money',
    concluido_em: c.concluido_em ? texto(c.concluido_em, 30) : null,
    pct: Math.round(Math.min(100, Math.max(0, Number(c.pct) || 0)) * 10) / 10,
  };
  if (!o.nome) return { erro: 'dê um nome ao objetivo' };
  if (!(o.alvo > 0)) return { erro: 'valor do objetivo inválido' };
  if (o.prazo && !mesOk(o.prazo)) return { erro: 'prazo inválido' };
  if (!mesOk(o.inicio)) return { erro: 'mês de início inválido' };
  if (o.inicial == null) return { erro: 'valor inicial inválido' };
  return { o };
}

async function rotasObjetivos(req, env, dono, url) {
  const agora = new Date().toISOString();
  const corpo = ['POST', 'PUT'].includes(req.method) ? await req.json().catch(() => ({})) : {};

  // PUT /api/plano {ano, mes, meta} (meta vazia apaga o mês); {ano, meses: [..], meta} aplica em vários
  if (url.pathname === '/api/plano' && req.method === 'PUT') {
    const ano = Number(corpo.ano);
    const meses = Array.isArray(corpo.meses) ? corpo.meses.map(Number) : [Number(corpo.mes)];
    if (!(ano > 2000 && ano < 2100) || !meses.length || meses.some(m => !(m >= 1 && m <= 12))) return json({ erro: 'mês inválido' }, 400);
    const vazio = corpo.meta === '' || corpo.meta == null;
    const meta = vazio ? null : dinheiro(corpo.meta);
    if (!vazio && (meta == null || meta < 0)) return json({ erro: 'valor inválido' }, 400);
    await env.DB.batch(meses.map(m => (vazio
      ? env.DB.prepare('DELETE FROM plano_economia WHERE dono = ? AND ano = ? AND mes = ?').bind(dono, ano, m)
      : env.DB.prepare('INSERT INTO plano_economia (dono, ano, mes, meta) VALUES (?, ?, ?, ?) ON CONFLICT (dono, ano, mes) DO UPDATE SET meta = excluded.meta').bind(dono, ano, m, meta))));
    return json({ ok: true });
  }

  // PUT /api/objetivos/divisao {itens: [{id, pct}]}: troca a porcentagem de vários de uma vez (nos compartilhados, a parte desta pessoa)
  if (url.pathname === '/api/objetivos/divisao' && req.method === 'PUT') {
    const itens = Array.isArray(corpo.itens) ? corpo.itens.map(x => ({ id: Number(x.id), pct: Math.round(Math.min(100, Math.max(0, Number(x.pct) || 0)) * 10) / 10 })) : [];
    if (!itens.length || itens.reduce((s, x) => s + x.pct, 0) > 100.05) return json({ erro: 'a soma passa de 100%' }, 400);
    await env.DB.batch(itens.flatMap(x => [
      env.DB.prepare('UPDATE objetivos SET pct = ?, alterado_em = ? WHERE id = ? AND dono = ?').bind(x.pct, agora, x.id, dono),
      env.DB.prepare('UPDATE objetivo_membros SET pct = ? WHERE objetivo_id = ? AND dono = ?').bind(x.pct, x.id, dono),
    ]));
    return json({ ok: true });
  }

  // /api/objetivos/movs/:id
  const mm = url.pathname.match(/^\/api\/objetivos\/movs\/(\d+)$/);
  if (mm && req.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM objetivo_movs WHERE id = ? AND dono = ?').bind(Number(mm[1]), dono).run();
    return json({ ok: true });
  }

  const m = url.pathname.match(/^\/api\/objetivos(?:\/(\d+))?(\/movs|\/membro|\/compartilhar)?$/);
  if (!m) return json({ erro: 'não encontrado' }, 404);
  const id = m[1] ? Number(m[1]) : null;

  // a soma das porcentagens desta pessoa (objetivos dela + a parte dela nos compartilhados) não pode passar de 100%
  const somaOutros = async ignorar => (await env.DB.prepare(`SELECT
      (SELECT COALESCE(SUM(pct), 0) FROM objetivos WHERE dono = ?1 AND concluido_em IS NULL AND id != ?2) +
      (SELECT COALESCE(SUM(m.pct), 0) FROM objetivo_membros m JOIN objetivos o ON o.id = m.objetivo_id WHERE m.dono = ?1 AND o.concluido_em IS NULL AND o.id != ?2) AS s`).bind(dono, ignorar ?? -1).first()).s;

  if (!id && req.method === 'POST') {
    const { o, erro } = validarObjetivo(corpo);
    if (erro) return json({ erro }, 400);
    const livre = 100 - (await somaOutros(null));
    if (o.pct > livre + 0.05) return json({ erro: `só sobram ${Math.max(0, Math.round(livre * 10) / 10)}% livres pra dividir` }, 400);
    const r = await env.DB.prepare(`INSERT INTO objetivos (dono, nome, alvo, prazo, inicio, inicial, fonte, icone, pct, concluido_em, criado_em, alterado_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`).bind(dono, o.nome, o.alvo, o.prazo, o.inicio, o.inicial, o.fonte, o.icone, o.pct, o.concluido_em, agora, agora).first();
    return json({ id: r.id }, 201);
  }
  if (!id) return json({ erro: 'não encontrado' }, 404);
  // dá pra mexer no objetivo se for dele ou se ele participa (compartilhado)
  const atual = await env.DB.prepare('SELECT * FROM objetivos WHERE id = ?1 AND (dono = ?2 OR id IN (SELECT objetivo_id FROM objetivo_membros WHERE dono = ?2))').bind(id, dono).first();
  if (!atual) return json({ erro: 'objetivo não encontrado' }, 404);
  const doDono = atual.dono === dono;

  // PUT /api/objetivos/:id/membro {pct, inicial, inicio}: a parte desta pessoa num objetivo compartilhado
  if (url.pathname.endsWith('/membro') && req.method === 'PUT') {
    if (doDono) return json({ erro: 'quem criou o objetivo muda a parte dele no próprio objetivo' }, 400);
    const pct = Math.round(Math.min(100, Math.max(0, Number(corpo.pct) || 0)) * 10) / 10, inicial = dinheiro(corpo.inicial ?? 0);
    if (inicial == null || (corpo.inicio && !mesOk(corpo.inicio))) return json({ erro: 'valor inválido' }, 400);
    if (pct > 100 - (await somaOutros(id)) + 0.05) return json({ erro: 'a sua soma de porcentagens passaria de 100%' }, 400);
    await env.DB.prepare('UPDATE objetivo_membros SET pct = ?, inicial = ?, inicio = COALESCE(?, inicio) WHERE objetivo_id = ? AND dono = ?').bind(pct, inicial, corpo.inicio || null, id, dono).run();
    return json({ ok: true });
  }
  // PUT /api/objetivos/:id/compartilhar {ativo}: só quem criou; a parceira entra com 0% e define a parte dela
  if (url.pathname.endsWith('/compartilhar') && req.method === 'PUT') {
    if (!doDono) return json({ erro: 'só quem criou pode mudar isso' }, 403);
    const par = await parceiroDe(env, dono);
    if (!par) return json({ erro: 'vincule a conta de casal em Ajustes primeiro' }, 400);
    const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);
    await env.DB.prepare(corpo.ativo
      ? 'INSERT INTO objetivo_membros (objetivo_id, dono, pct, inicial, inicio) VALUES (?, ?, 0, 0, ?) ON CONFLICT (objetivo_id, dono) DO NOTHING'
      : 'DELETE FROM objetivo_membros WHERE objetivo_id = ? AND dono = ? AND ? IS NOT NULL').bind(id, par, hoje).run();
    return json({ ok: true });
  }

  if (m[2] === '/movs' && req.method === 'POST') {
    const valor = dinheiro(corpo.valor);
    if (!mesOk(corpo.mes) || valor == null || valor === 0) return json({ erro: 'informe o mês e o valor' }, 400);
    const r = await env.DB.prepare('INSERT INTO objetivo_movs (dono, objetivo_id, mes, valor, nota, criado_em) VALUES (?, ?, ?, ?, ?, ?) RETURNING id')
      .bind(dono, id, corpo.mes, valor, texto(corpo.nota, 120), agora).first();
    return json({ id: r.id }, 201);
  }
  if (m[2]) return json({ erro: 'método não suportado' }, 405);

  if (req.method === 'PUT') {
    // quem participa muda só os dados comuns (nome, valor, prazo, ícone); a porcentagem dela vai em /membro
    const { o, erro } = validarObjetivo({ ...atual, ...corpo, ...(doDono ? {} : { pct: atual.pct, inicial: atual.inicial, inicio: atual.inicio }) });
    if (erro) return json({ erro }, 400);
    const livre = 100 - (await somaOutros(id));
    if (doDono && !o.concluido_em && o.pct > livre + 0.05) return json({ erro: `só sobram ${Math.max(0, Math.round(livre * 10) / 10)}% livres pra dividir` }, 400);
    await env.DB.prepare('UPDATE objetivos SET nome = ?, alvo = ?, prazo = ?, inicio = ?, inicial = ?, fonte = ?, icone = ?, pct = ?, concluido_em = ?, alterado_em = ? WHERE id = ?')
      .bind(o.nome, o.alvo, o.prazo, o.inicio, o.inicial, o.fonte, o.icone, o.pct, o.concluido_em, agora, id).run();
    return json({ ok: true });
  }
  if (req.method === 'DELETE') {
    if (!doDono) return json({ erro: 'só quem criou pode excluir; você pode sair do objetivo zerando a sua parte' }, 403);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM objetivo_movs WHERE objetivo_id = ?').bind(id),
      env.DB.prepare('DELETE FROM objetivo_membros WHERE objetivo_id = ?').bind(id),
      env.DB.prepare('DELETE FROM objetivos WHERE id = ? AND dono = ?').bind(id, dono),
    ]);
    return json({ ok: true });
  }
  return json({ erro: 'método não suportado' }, 405);
}

// ---------- CDI de hoje (Banco Central, série 4389: CDI anualizado base 252) ----------
// guarda 6 horas no cache da Cloudflare; se o BC não responder, usa o último que deu certo
async function cdiHoje(env) {
  const chaveCache = new Request('https://cache.interno/cdi-4389');
  const cache = caches.default;
  const guardado = await cache.match(chaveCache);
  if (guardado) return guardado.json();
  let r = null;
  try {
    const resp = await fetch('https://api.bcb.gov.br/dados/serie/bcdata.sgs.4389/dados/ultimos/1?formato=json', { headers: { accept: 'application/json' }, cf: { cacheTtl: 3600 } });
    const [ult] = await resp.json();
    const taxa = Number(String(ult?.valor ?? '').replace(',', '.'));
    if (resp.ok && taxa > 0 && taxa < 100) r = { cdi: taxa, data: ult.data, fonte: 'Banco Central' };
  } catch { /* cai no último salvo */ }
  if (r) {
    await env.DB.prepare("INSERT INTO config (dono, chave, valor) VALUES ('*', 'cdi_ultimo', ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor").bind(JSON.stringify(r)).run().catch(() => {});
    await cache.put(chaveCache, new Response(JSON.stringify(r), { headers: { 'cache-control': 'max-age=21600', 'content-type': 'application/json' } }));
    return r;
  }
  const ult = await env.DB.prepare("SELECT valor FROM config WHERE dono = '*' AND chave = 'cdi_ultimo'").first().catch(() => null);
  return ult ? { ...JSON.parse(ult.valor), antigo: true } : { cdi: null };
}

export default {
  // a cada 15 min: lê o Pluggy Passport de uma conta que está há 2 horas sem leitura
  async scheduled(evento, env, ctx) {
    const prox = await proximoDono(env);
    if (!prox) return;
    const { dono, conferir } = prox;
    ctx.waitUntil(sincronizar(env, dono, conferir ? 'conferencia' : 'agendada', new Date(), { conferir })
      .then(() => resumoDoMes(env, dono, hojeBrasil(), avisar))
      .then(() => resumoDaSemana(env, dono, new Date(), avisar, async d => ({ itensFixas: (await fixasDe(env, d, false)).itens, situacao: situacaoDoMes })))
      // por enquanto só o administrador usa o script
      .then(() => ehAdmin(env, dono) && avisarScriptParado(env, dono))
      .then(() => fecharResolvidos(env))
      .catch(e => console.log('agendada', e.message)));
  },

  async fetch(req, env) {
    const url = new URL(req.url);
    // o botão "Entrar" da apresentação vem pra cá: o Access pede o login (protege /api) e depois volta pro app
    if (url.pathname === '/api/entrar') return Response.redirect(`${url.origin}/`, 302);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);

    let email;
    try {
      email = await emailDoAccess(req, env);
    } catch (e) {
      return json({ erro: 'não deu pra conferir o login agora, tente de novo' }, 503);
    }
    if (!email) return json({ erro: 'login necessário' }, 401);
    // cadastro aberto: o primeiro acesso de um e-mail cria a conta dele
    const eu = await contaDoEmail(env, email);
    const perfil = await perfilDe(env, eu, email);
    if (perfil.bloqueado) return json({ erro: 'Sua conta está pausada. Fale com o administrador do app.' }, 403);
    const admin = ehAdmin(env, eu, email);
    await marcarAcesso(env, perfil).catch(() => {});
    // "Seus hábitos" seguem a conta aberta: na conta da outra pessoa, só com os lançamentos dela à mostra
    const xConta = req.headers.get('x-conta');
    if (url.pathname === '/api/habitos' && xConta && xConta !== eu) {
      if ((await parceiroDe(env, eu)) !== xConta) return json({ erro: 'sem acesso a essa conta' }, 403);
      if (!(await mostraAoParceiro(env, xConta))) return json({ erro: 'os hábitos são da outra pessoa, e ela deixou os lançamentos borrados', oculto: true }, 403);
      if (req.method === 'GET') return json(await lerHabitos(env, xConta, true));
      if (req.method === 'PUT') return salvarHabitos(env, xConta, await req.json().catch(() => ({})), true);
    }
    const pub = await rotasPublico(req, env, url, { eu, email, perfil, admin });
    if (pub) return pub;
    // suporte: o admin aplica uma correção pela mesma regra de edição do app, na conta de quem abriu o chamado
    const editar = (alvo, id, metodo, corpo) => rotasLancamentos(new Request(`${url.origin}/api/lancamentos/${id}`, { method: metodo, headers: { 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined }), env, alvo, new URL(`${url.origin}/api/lancamentos/${id}?so`));
    const sup = await rotasSuporte(req, env, url, { eu, perfil, admin, editar });
    if (sup) return sup;
    // conta de casal: com o vínculo aceito, a pessoa pode olhar e mexer na conta da outra (cabeçalho x-conta)
    let dono = eu;
    const outra = req.headers.get('x-conta');
    if (outra && outra !== eu) {
      if ((await parceiroDe(env, eu)) !== outra) return json({ erro: 'sem acesso a essa conta' }, 403);
      dono = outra;
    }
    // os lançamentos de quem é parceiro aparecem borrados: o texto não sai do servidor e ninguém mexe no do outro
    const alheio = dono !== eu && !(await mostraAoParceiro(env, dono));

    if (url.pathname === '/api/dados' && req.method === 'GET') {
      const pedida = url.searchParams.get('base');
      const base = BASES.has(pedida) ? pedida : await basePadrao(env, dono);
      return json({ email, contas: await contas(env, eu, email), perfil: { admin, termos_em: perfil.termos_em, boas_vindas_em: perfil.boas_vindas_em, flags: perfil.flags, setup: await setupDe(env, eu) }, ...censurar(await dados(env, dono, base, dono !== eu), alheio, dono !== eu, alheio ? (await nomeDe(env, dono)).nome : '') });
    }
    if (url.pathname.startsWith('/api/casal')) return rotasCasal(req, env, eu, email, url);
    // botão "atualizar agora": lê o Pluggy Passport na hora
    if (url.pathname === '/api/sincronizar' && req.method === 'POST') {
      const r = await sincronizar(env, dono, url.searchParams.has('volta') ? 'volta' : 'botao');
      // na conta da outra pessoa, só se deu certo: a contagem e o banco com erro são dela
      return json(dono === eu ? r : { ok: r.ok });
    }
    // pente fino dos últimos 3 meses: completa o que falta, aprende com a planilha e marca o que não bate
    if (url.pathname === '/api/bancos/conferir' && req.method === 'POST') return json(await sincronizar(env, eu, 'conferencia', new Date(), { conferir: true }));
    const mConf = url.pathname.match(/^\/api\/admin\/usuarios\/([\w-]+)\/conferir$/);
    if (mConf && req.method === 'POST') {
      if (!admin) return json({ erro: 'só o administrador' }, 403);
      return json(await sincronizar(env, mConf[1], 'conferencia', new Date(), { conferir: true }));
    }

    // cenários salvos do simulador
    if (url.pathname === '/api/simulacoes' && req.method === 'POST') {
      const c = await req.json().catch(() => ({}));
      const nome = texto(c.nome, 60), params = JSON.stringify(c.params || {});
      if (!nome || params.length > 2000) return json({ erro: 'dê um nome ao cenário' }, 400);
      const r = await env.DB.prepare('INSERT INTO simulacoes (dono, nome, params, criado_em) VALUES (?, ?, ?, ?) RETURNING id').bind(dono, nome, params, new Date().toISOString()).first();
      return json({ id: r.id }, 201);
    }
    const sm = url.pathname.match(/^\/api\/simulacoes\/(\d+)$/);
    if (sm && req.method === 'DELETE') {
      // no casal qualquer um dos dois pode apagar
      const par = await parceiroDe(env, dono);
      await env.DB.prepare('DELETE FROM simulacoes WHERE id = ? AND (dono = ? OR dono = ?)').bind(Number(sm[1]), dono, par || dono).run();
      return json({ ok: true });
    }

    if (url.pathname === '/api/cdi' && req.method === 'GET') return json(await cdiHoje(env));
    if ((url.pathname === '/api/chat' || url.pathname === '/api/chat/audio') && req.method === 'POST') {
      const barrado = await contarUso(env, perfil, url.pathname.endsWith('audio') ? 'audio' : 'chat', admin);
      if (barrado) return json({ erro: barrado, limite: true }, 429);
    }
    // o histórico é sempre de quem está logado: nele ficam os resumos, que contam até o gasto escondido
    if (url.pathname.startsWith('/api/chat/conversas')) return rotasConversas(req, env, eu, url);
    // com os lançamentos borrados, o chat fala só da própria conta (ele leria os do outro por inteiro)
    if (url.pathname.startsWith('/api/chat')) return rotasChat(req, env, alheio ? eu : dono, url, !alheio && dono !== eu);
    if (url.pathname.startsWith('/api/rateios')) return dono !== eu && req.method === 'GET' ? json({ rateios: [] }) : dono !== eu ? json({ erro: 'só a própria pessoa resolve os Pix dela' }, 403) : rotasRateios(req, env, dono, url);
    if (url.pathname.startsWith('/api/push') || url.pathname.startsWith('/api/avisos')) return rotasAvisos(req, env, eu, url);
    if (url.pathname.startsWith('/api/lancamentos')) {
      if (alheio && !(req.method === 'GET' && url.pathname === '/api/lancamentos')) return json({ erro: 'os lançamentos de quem é parceiro ficam borrados: só a própria pessoa vê e muda' }, 403);
      return rotasLancamentos(req, env, dono, url, alheio, dono !== eu);
    }
    if (url.pathname.startsWith('/api/objetivos') || url.pathname === '/api/plano') return rotasObjetivos(req, env, dono, url);
    if (url.pathname.startsWith('/api/notas')) return rotasNotas(req, env, eu, url);
    if (url.pathname === '/api/listas' && req.method === 'PUT') return alheio ? json({ erro: 'só a própria pessoa muda as categorias dela' }, 403) : salvarListas(env, dono, await req.json().catch(() => ({})), dono !== eu);
    if (url.pathname === '/api/fixas' && req.method === 'GET') return json(await fixasDe(env, dono, alheio, dono !== eu && !alheio));
    if (url.pathname === '/api/fixas' && req.method === 'PUT') return alheio ? json({ erro: 'só a própria pessoa muda as contas fixas dela' }, 403) : mudarFixa(env, dono, await req.json().catch(() => ({})));
    if (url.pathname === '/api/extrato') return alheio ? json({ itens: [] }) : extratoVisto(env, dono, url.searchParams.get('tipo'), dono !== eu);
    const mx = url.pathname.match(/^\/api\/extrato\/(.+)\/lancar$/);
    if (mx && req.method === 'POST' && !alheio) {
      // lançado à mão a partir do que tinha ficado de fora: sai da lista e o lançamento guarda de onde veio
      const id = decodeURIComponent(mx[1]), corpo = await req.json().catch(() => ({}));
      const ops = [env.DB.prepare("UPDATE nuvem_vistos SET status = 'lancada', motivo = 'lançada à mão' WHERE dono = ? AND tx_id = ?").bind(dono, id),
        env.DB.prepare("UPDATE rateios SET status = 'entrada' WHERE dono = ? AND tx_id = ? AND status IN ('nova', 'nao')").bind(dono, id)];
      // o banco já tinha contado: entra na lista sem mexer no saldo
      if (corpo.lancamento_id) ops.push(env.DB.prepare(`UPDATE ajuste_saldo SET valor = ROUND(valor - (${EFEITO} AND id = ? AND ext_id IS NULL AND data <= ?), 4) WHERE dono = ? AND base = 'app' AND linha = 1`)
        .bind(dono, ANO_BASE, Number(corpo.lancamento_id), hojeBrasil(), dono),
        env.DB.prepare('UPDATE lancamentos SET ext_id = ? WHERE dono = ? AND id = ? AND ext_id IS NULL').bind(id, dono, Number(corpo.lancamento_id)));
      await env.DB.batch(ops);
      return json({ ok: true });
    }

    // saldo real da conta na base app: guarda o ajuste que faz o calculado bater com o banco
    if (url.pathname === '/api/ajuste' && req.method === 'PUT') {
      // a conta da outra pessoa chega aqui sem os escondidos, e o ajuste sairia errado e mostrando a diferença
      if (dono !== eu) return json({ erro: 'só a própria pessoa informa o saldo dela' }, 403);
      const { valor, saldo_real } = await req.json().catch(() => ({}));
      const v = Number(valor), s = Number(saldo_real);
      if (!Number.isFinite(v) || !Number.isFinite(s)) return json({ erro: 'valor inválido' }, 400);
      await env.DB.batch([
        env.DB.prepare("DELETE FROM ajuste_saldo WHERE dono = ? AND base = 'app'").bind(dono),
        env.DB.prepare("INSERT INTO ajuste_saldo (dono, base, linha, valor, saldo_real) VALUES (?, 'app', 1, ?, ?)").bind(dono, Math.round(v * 1e4) / 1e4, Math.round(s * 100) / 100),
      ]);
      return json({ ok: true });
    }

    // aparência, animações e widgets da pessoa (sempre da própria conta, mesmo olhando a do casal)
    if (url.pathname === '/api/preferencias' && req.method === 'PUT') {
      const c = await req.json().catch(() => ({}));
      const v = JSON.stringify({ ui: c.ui && typeof c.ui === 'object' ? c.ui : {}, em: Number(c.em) || Date.now() });
      if (v.length > 6000) return json({ erro: 'preferências grandes demais' }, 413);
      await env.DB.prepare("INSERT INTO config (dono, chave, valor) VALUES (?, 'ui_prefs', ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor").bind(eu, v).run();
      return json({ ok: true });
    }

    if (url.pathname === '/api/config' && req.method === 'PUT') {
      const { chave, valor } = await req.json().catch(() => ({}));
      if (!CHAVES_EDITAVEIS.has(chave)) return json({ erro: 'campo não editável' }, 400);
      if (chave === 'cdi_percentual' && !(Number(valor) > 0 && Number(valor) <= 300)) return json({ erro: 'percentual inválido' }, 400);
      const v = valor == null ? '' : String(valor).slice(0, 200);
      await env.DB.prepare('INSERT INTO config (dono, chave, valor) VALUES (?, ?, ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor')
        .bind(dono, chave, v).run();
      return json({ ok: true });
    }

    if (url.pathname === '/api/motivo' && req.method === 'PUT') {
      const { ano, mes, motivo } = await req.json().catch(() => ({}));
      const a = Number(ano), m = Number(mes);
      if (!(a > 2000 && a < 2100 && m >= 1 && m <= 12)) return json({ erro: 'mês inválido' }, 400);
      await env.DB.prepare('INSERT INTO motivos (dono, ano, mes, motivo) VALUES (?, ?, ?, ?) ON CONFLICT (dono, ano, mes) DO UPDATE SET motivo = excluded.motivo')
        .bind(dono, a, m, String(motivo || '').slice(0, 200)).run();
      return json({ ok: true });
    }

    return json({ erro: 'não encontrado' }, 404);
  },
};

// ---------- chat (texto e áudio) ----------
// outra: quem pergunta é a outra pessoa do casal (os privados ficam de fora dos resumos)
async function rotasChat(req, env, dono, url, outra = false) {
  if (url.pathname === '/api/chat/ia' && req.method === 'GET') return json(await testarIa(env));
  if (req.method !== 'POST') return json({ erro: 'método não suportado' }, 405);
  const corpo = await req.json().catch(() => ({}));
  if (url.pathname === '/api/chat/resumo') {
    // resumo de um mês fechado: o pedido, ou o anterior ao atual
    const ym = /^\d{4}-\d{2}$/.test(String(corpo.mes || '')) ? corpo.mes : mesAnterior(hojeBrasil().slice(0, 7));
    const r = await montarResumo(env, dono, ym, outra);
    return json(r ? { mensagens: r.mensagens, titulo: r.titulo } : { mensagens: [{ de: 'bot', tipo: 'texto', texto: 'Ainda não tem lançamentos nesse mês pra resumir.' }] });
  }
  if (url.pathname === '/api/chat/semana') {
    const r = await montarResumoSemana(env, dono, hojeBrasil(), { itensFixas: (await fixasDe(env, dono, false, outra)).itens, situacao: situacaoDoMes, semPrivados: outra });
    return json(r || { mensagens: [{ de: 'bot', tipo: 'texto', texto: 'Nenhum gasto nos últimos 7 dias.' }] });
  }
  if (url.pathname === '/api/chat/ajuste') {
    const t = texto(corpo.texto, 1500);
    const candidatos = (Array.isArray(corpo.candidatos) ? corpo.candidatos : []).slice(0, 60).map(c => ({
      id: Number(c.id), data: texto(c.data, 10), descricao: texto(c.descricao, 80), valor: Number(c.valor) || 0, categoria: texto(c.categoria, 40), forma: texto(c.forma, 40), revisar: !!c.revisar,
    })).filter(c => c.id > 0);
    const categorias = (Array.isArray(corpo.categorias) ? corpo.categorias : []).map(c => texto(c, 40)).filter(Boolean).slice(0, 30);
    const exemplos = (Array.isArray(corpo.exemplos) ? corpo.exemplos : []).map(c => texto(c, 60)).filter(Boolean).slice(0, 20);
    if (!t || !candidatos.length) return json({ ajuste: null, ajustes: [] });
    const ajustes = await entenderAjuste(env, t, { candidatos, categorias: categorias.length ? categorias : undefined, exemplos });
    return json({ ajuste: ajustes[0] || null, ajustes });
  }
  if (url.pathname === '/api/chat/acao') {
    const t = texto(corpo.texto, 500);
    const lista = k => (Array.isArray(corpo[k]) ? corpo[k] : []).map(c => texto(c, 50)).filter(Boolean).slice(0, 60);
    if (!t) return json({ acoes: [] });
    const cats = lista('categorias');
    return json({ acoes: (await entenderAcao(env, t, { fixas: lista('fixas'), categorias: cats.length ? cats : undefined, formas: lista('formas'), objetivos: lista('objetivos') })) || [] });
  }
  if (url.pathname === '/api/chat/audio') {
    const b64 = String(corpo.audio || '');
    if (!b64 || b64.length > 4_000_000) return json({ erro: 'áudio vazio ou grande demais (até uns 2 minutos)' }, 400);
    try { return json({ texto: await transcrever(env, b64) }); } catch (e) { return json({ erro: `não consegui transcrever: ${e.message}` }, 502); }
  }
  const t = texto(corpo.texto, 600);
  if (!t) return json({ erro: 'mensagem vazia' }, 400);
  // modo demonstração: só a IA trabalha, nada da conta (regras, aprendizado, histórico) entra na resposta
  const demo = req.headers.get('x-demo') === '1';
  let cfg = null, aprendizado = {};
  if (!demo) {
    const [cfgQ, apQ] = await env.DB.batch([
      env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'automacao'").bind(dono),
      // na conta da outra pessoa, o que ela ensinou com um gasto escondido fica de fora
      env.DB.prepare(`SELECT chave, categoria, descricao FROM aprendizado a WHERE dono = ?${outra ? ' AND NOT EXISTS (SELECT 1 FROM lancamentos l WHERE l.dono = a.dono AND l.privado = 1 AND (l.chave = a.chave OR l.descricao = a.descricao))' : ''}`).bind(dono),
    ]);
    cfg = cfgQ.results[0] ? JSON.parse(cfgQ.results[0].valor) : null;
    if (outra && cfg?.regras) { const fora = await regraEscondida(env, dono); cfg.regras = cfg.regras.filter(r => !fora(r)); }
    aprendizado = Object.fromEntries(apQ.results.map(r => [r.chave, r]));
  }
  // o cérebro: a IA lê a mensagem com a conversa e devolve um plano que o app executa
  const historico0 = (Array.isArray(corpo.historico) ? corpo.historico : []).filter(h => h && typeof h.texto === 'string').slice(-10);
  const cx = corpo.contexto && typeof corpo.contexto === 'object' ? corpo.contexto : null;
  if (cx) {
    const lista = (a, n, max = 60) => (Array.isArray(a) ? a : []).map(x => texto(x, max)).filter(Boolean).slice(0, n);
    const contexto = { nome: texto(cx.nome, 40), parceiro: texto(cx.parceiro, 40), categorias: lista(cx.categorias, 40, 50), entradas: lista(cx.entradas, 20, 50), formas: lista(cx.formas, 20, 40),
      fixas: lista(cx.fixas, 60, 80), fixasNomes: lista(cx.fixasNomes, 60), objetivos: lista(cx.objetivos, 30), termos: lista(cx.termos, 60, 30) };
    if (!contexto.categorias.length) contexto.categorias = undefined;
    try {
      const { plano, modelo, ms } = await planejar(env, t, { historico: historico0, contexto: { ...contexto, categorias: contexto.categorias || ['Moradia', 'Transporte', 'Alimentação', 'Saúde / higiene', 'Lazer', 'Bem-estar / shopping', 'Educação', 'Outros'] }, hoje: hojeBrasil() });
      // gasto novo: valor, data e forma do jeito determinístico; categoria pelo que a pessoa já ensinou (regras e aprendizado) antes da IA
      if (plano.tipo === 'lancamento') {
        const l = plano.lancamentos.length === 1 ? entenderLancamento(t, { cfg, aprendizado }) : null;
        for (const x of plano.lancamentos) {
          if (l && l.valor === x.valor) { if (l.categoria && l.tipo === x.tipo) x.categoria = l.categoria; if (/\b(pix|credito|debito|dinheiro|boleto|cartao)\b/i.test(t.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) && !x.forma) x.forma = l.forma; x.chave = l.chave; }
          x.chave ||= x.descricao ? x.descricao.toLowerCase() : null;
          if (!x.categoria && x.descricao && !demo) {
            const h = await env.DB.prepare(`SELECT categoria, COUNT(*) AS n FROM lancamentos WHERE dono = ? AND tipo = 'SAÍDA'${outra ? ' AND privado = 0' : ''} AND lower(descricao) LIKE ? GROUP BY categoria ORDER BY n DESC LIMIT 1`)
              .bind(dono, `%${x.descricao.toLowerCase().replace(/[%_]/g, '')}%`).first();
            if (h) x.categoria = h.categoria;
          }
          if (!x.categoria) { x.categoria = 'Outros'; x.sugerido = true; }
        }
      }
      return json({ plano, modelo, ms });
    } catch (e) {
      console.log('cerebro falhou', e.message);
      if (e.cota) return json({ semIa: true });
    }
  }
  const l = entenderLancamento(t, { cfg, aprendizado });
  if (l) {
    if (!l.categoria && l.descricao && demo) { l.categoria = await categoriaPelaIa(env, l.descricao, l.valor); l.sugerido = !!l.categoria; }
    else if (!l.categoria && l.descricao) {
      // o que já foi lançado com essa descrição decide antes de perguntar pra IA
      const h = await env.DB.prepare(`SELECT categoria, COUNT(*) AS n FROM lancamentos WHERE dono = ? AND tipo = 'SAÍDA'${outra ? ' AND privado = 0' : ''} AND lower(descricao) LIKE ? GROUP BY categoria ORDER BY n DESC LIMIT 1`)
        .bind(dono, `%${l.descricao.toLowerCase().replace(/[%_]/g, '')}%`).first();
      if (h) l.categoria = h.categoria;
      else { l.categoria = await categoriaPelaIa(env, l.descricao, l.valor); l.sugerido = !!l.categoria; }
    }
    l.categoria ||= 'Outros';
    return json({ lancamento: l });
  }
  const historico = (Array.isArray(corpo.historico) ? corpo.historico : []).filter(h => h && typeof h.texto === 'string').slice(-6);
  const categorias = (Array.isArray(corpo.categorias) ? corpo.categorias : []).map(c => texto(c, 40)).filter(Boolean).slice(0, 40);
  // pergunta sobre os dados vira um filtro que o app executa; só o que não é pergunta vai pra conversa solta
  const c = await entenderConsulta(env, t, { historico, categorias: categorias.length ? categorias : undefined });
  if (c && c.tipo !== 'conversa') return json({ consulta: c });
  if (!c) { const pergunta = await entenderPergunta(env, t); if (pergunta) return json({ pergunta }); }
  return json({ pergunta: null, resposta: await conversar(env, t, historico) });
}

// conversas guardadas: lista, abre, cria, salva (as mensagens vão inteiras) e apaga
async function rotasConversas(req, env, dono, url) {
  const agora = new Date().toISOString();
  const id = Number(url.pathname.split('/')[4]) || null;
  if (!id && req.method === 'GET') {
    const r = await env.DB.prepare('SELECT id, titulo, criada_em, atualizada_em FROM chat_conversas WHERE dono = ? ORDER BY atualizada_em DESC LIMIT 60').bind(dono).all();
    return json({ conversas: r.results });
  }
  if (!id && req.method === 'POST') {
    const c = await req.json().catch(() => ({}));
    const msgs = JSON.stringify(Array.isArray(c.mensagens) ? c.mensagens.slice(-200) : []);
    if (msgs.length > 200_000) return json({ erro: 'conversa grande demais' }, 413);
    const r = await env.DB.prepare('INSERT INTO chat_conversas (dono, titulo, mensagens, criada_em, atualizada_em) VALUES (?, ?, ?, ?, ?) RETURNING id')
      .bind(dono, texto(c.titulo, 80) || 'Nova conversa', msgs, agora, agora).first();
    return json({ id: r.id });
  }
  if (!id) return json({ erro: 'método não suportado' }, 405);
  if (req.method === 'GET') {
    const r = await env.DB.prepare('SELECT id, titulo, mensagens, atualizada_em FROM chat_conversas WHERE id = ? AND dono = ?').bind(id, dono).first();
    if (!r) return json({ erro: 'conversa não encontrada' }, 404);
    return json({ ...r, mensagens: JSON.parse(r.mensagens || '[]') });
  }
  if (req.method === 'PUT') {
    const c = await req.json().catch(() => ({}));
    const msgs = JSON.stringify(Array.isArray(c.mensagens) ? c.mensagens.slice(-200) : []);
    if (msgs.length > 200_000) return json({ erro: 'conversa grande demais' }, 413);
    await env.DB.prepare('UPDATE chat_conversas SET titulo = COALESCE(?, titulo), mensagens = ?, atualizada_em = ? WHERE id = ? AND dono = ?')
      .bind(texto(c.titulo, 80) || null, msgs, agora, id, dono).run();
    return json({ ok: true });
  }
  if (req.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM chat_conversas WHERE id = ? AND dono = ?').bind(id, dono).run();
    return json({ ok: true });
  }
  return json({ erro: 'método não suportado' }, 405);
}

// ---------- avisos e notificações ----------
// sempre os de quem está logado, mesmo com a conta da outra pessoa aberta
async function rotasAvisos(req, env, eu, url) {
  const agora = new Date().toISOString();
  if (url.pathname === '/api/push/chave' && req.method === 'GET') return json({ publica: (await chavesVapid(env)).publica });
  if (url.pathname === '/api/push/inscrever') {
    const { endpoint } = await req.json().catch(() => ({}));
    // endpoint do Firefox no Android pode ser bem comprido
    if (!/^https:\/\//.test(String(endpoint || '')) || String(endpoint).length > 4000) return json({ erro: `inscrição inválida (${String(endpoint || '').slice(0, 40)}…)` }, 400);
    if (req.method === 'POST') await env.DB.prepare('INSERT INTO push_inscricoes (endpoint, dono, criado_em) VALUES (?, ?, ?) ON CONFLICT (endpoint) DO UPDATE SET dono = excluded.dono, falhas = 0').bind(endpoint, eu, agora).run();
    else if (req.method === 'DELETE') await env.DB.prepare('DELETE FROM push_inscricoes WHERE endpoint = ?').bind(endpoint).run();
    return json({ ok: true });
  }
  if (url.pathname === '/api/push/teste' && req.method === 'POST') {
    const r = await avisar(env, eu, { tipo: 'teste', titulo: 'Aviso de teste', texto: 'É assim que os avisos do app vão chegar.', url: '/#painel' }, url.origin);
    return json({ ok: !!r?.entregues, ...(r || {}) });
  }
  // o service worker pede os avisos que ainda não mostrou (vale pra quem está logado neste aparelho)
  if (url.pathname === '/api/avisos/novos' && req.method === 'GET') {
    // chamado pelo aparelho quando a notificação chega: anota que ele recebeu e devolve os avisos recentes.
    // Vários aparelhos podem pedir o mesmo aviso; a notificação usa o id como tag e não repete
    const ep = url.searchParams.get('ep');
    if (ep) await env.DB.prepare('UPDATE push_inscricoes SET recebido_em = ? WHERE endpoint = ? AND dono = ?').bind(agora, ep, eu).run();
    const limite = new Date(Date.now() - 15 * 60000).toISOString();
    const r = await env.DB.prepare('SELECT id, tipo, titulo, texto, url, criado_em FROM avisos WHERE dono = ? AND (entregue = 0 OR criado_em >= ?) ORDER BY id DESC LIMIT 5').bind(eu, limite).all();
    if (r.results.length) await env.DB.prepare(`UPDATE avisos SET entregue = 1 WHERE dono = ? AND id IN (${r.results.map(() => '?').join(',')})`).bind(eu, ...r.results.map(x => x.id)).run();
    return json({ avisos: r.results });
  }
  if (url.pathname === '/api/push/aparelhos' && req.method === 'GET') {
    const r = await env.DB.prepare('SELECT endpoint, criado_em, recebido_em FROM push_inscricoes WHERE dono = ? ORDER BY criado_em').bind(eu).all();
    return json({ aparelhos: r.results.map(a => ({ servico: new URL(a.endpoint).host, criado_em: a.criado_em, recebido_em: a.recebido_em, fim: a.endpoint.slice(-12) })) });
  }
  if (url.pathname === '/api/avisos' && req.method === 'GET') {
    const r = await env.DB.prepare('SELECT id, tipo, titulo, texto, url, criado_em, lido FROM avisos WHERE dono = ? ORDER BY id DESC LIMIT 30').bind(eu).all();
    return json({ avisos: r.results });
  }
  if (url.pathname === '/api/avisos/lidos' && req.method === 'POST') {
    await env.DB.prepare('UPDATE avisos SET lido = 1 WHERE dono = ?').bind(eu).run();
    return json({ ok: true });
  }
  return json({ erro: 'não encontrado' }, 404);
}

// ---------- divisão de contas (Pix de pessoa que pode ser a parte dela num gasto) ----------
async function rotasRateios(req, env, dono, url) {
  const agora = new Date().toISOString();
  if (url.pathname === '/api/rateios' && req.method === 'GET') {
    const abertos = (await env.DB.prepare(`SELECT id, data, valor, nome, chave FROM rateios WHERE dono = ? AND status = 'nova' AND data >= date('now', '-${VALIDADE} days') ORDER BY data DESC`).bind(dono).all()).results;
    if (!abertos.length) return json({ rateios: [] });
    const pessoas = (await env.DB.prepare('SELECT chave, categorias, descricoes FROM rateio_pessoas WHERE dono = ?').bind(dono).all()).results;
    const porPessoa = Object.fromEntries(pessoas.map(p => [p.chave, { categorias: JSON.parse(p.categorias || '[]'), descricoes: JSON.parse(p.descricoes || '[]') }]));
    // de qual gasto era quem calcula é o aparelho, que já tem a lista toda (aqui passaria do limite de processamento do plano grátis)
    return json({ rateios: abertos.map(r => ({ ...r, pessoa: porPessoa[r.chave] })) });
  }
  const m = url.pathname.match(/^\/api\/rateios\/(\d+)$/);
  if (!m || req.method !== 'POST') return json({ erro: 'não encontrado' }, 404);
  const r = await env.DB.prepare("SELECT * FROM rateios WHERE id = ? AND dono = ? AND status = 'nova'").bind(Number(m[1]), dono).first();
  if (!r) return json({ erro: 'esse Pix já foi resolvido' }, 409);
  const { acao, lancamento_id, lancamento_ids } = await req.json().catch(() => ({}));
  const pessoa = await env.DB.prepare('SELECT * FROM rateio_pessoas WHERE dono = ? AND chave = ?').bind(dono, r.chave).first() || { sim: 0, nao: 0, nao_seguidos: 0, categorias: '[]', descricoes: '[]' };
  const salvarPessoa = (sim, gasto) => {
    const cats = JSON.parse(pessoa.categorias || '[]'), descs = JSON.parse(pessoa.descricoes || '[]');
    if (gasto && !cats.includes(gasto.categoria)) cats.push(gasto.categoria);
    if (gasto && !descs.includes(gasto.descricao)) descs.push(gasto.descricao);
    return env.DB.prepare(`INSERT INTO rateio_pessoas (dono, chave, sim, nao, nao_seguidos, categorias, descricoes) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (dono, chave) DO UPDATE SET sim = excluded.sim, nao = excluded.nao, nao_seguidos = excluded.nao_seguidos, categorias = excluded.categorias, descricoes = excluded.descricoes`)
      .bind(dono, r.chave, pessoa.sim + (sim ? 1 : 0), pessoa.nao + (sim ? 0 : 1), sim ? 0 : pessoa.nao_seguidos + 1, JSON.stringify(cats.slice(-5)), JSON.stringify(descs.slice(-8)));
  };
  if (acao === 'dividir') {
    const ids = [...new Set((Array.isArray(lancamento_ids) ? lancamento_ids : [lancamento_id]).map(Number).filter(Number.isInteger))].slice(0, 20);
    const gastos = (await env.DB.prepare(`SELECT id, valor, descricao, categoria, nota FROM lancamentos WHERE dono = ? AND base = 'app' AND tipo = 'SAÍDA' AND id IN (${ids.map(() => '?').join() || 'NULL'})`).bind(dono, ...ids).all()).results;
    if (!ids.length || gastos.length !== ids.length) return json({ erro: 'gasto não encontrado' }, 404);
    const mudam = dividir(gastos, r);
    if (!mudam) return json({ erro: 'esse Pix é maior que o gasto. Marque mais de um' }, 400);
    const g = gastos.find(x => x.id === mudam[0].id);
    await saldoParado(env, dono, [
      ...mudam.map(x => env.DB.prepare('UPDATE lancamentos SET valor = ?, nota = ?, alterado_em = ? WHERE id = ? AND dono = ?').bind(x.valor, x.nota, agora, x.id, dono)),
      env.DB.prepare("UPDATE rateios SET status = 'feito', lancamento_id = ?, valor_original = ?, quando = ? WHERE id = ?").bind(g.id, g.valor, agora, r.id),
      salvarPessoa(true, g),
    ]);
    return json({ ok: true, novo: mudam[0].valor });
  }
  if (acao === 'nao') {
    await env.DB.batch([env.DB.prepare("UPDATE rateios SET status = 'nao', quando = ? WHERE id = ?").bind(agora, r.id), salvarPessoa(false)]);
    return json({ ok: true });
  }
  if (acao === 'entrada') {
    // não era divisão: entra como dinheiro recebido
    const ano = Number(r.data.slice(0, 4));
    const linha = await proximaLinha(env, dono, 'app', ano);
    await saldoParado(env, dono, [
      env.DB.prepare(`INSERT INTO lancamentos (dono, base, ano, linha, data, mes, categoria, tipo, forma, descricao, valor, cashback, origem, ext_id, criado_em, alterado_em)
        VALUES (?, 'app', ?, ?, ?, ?, 'Renda extra', 'ENTRADA', 'Pix', ?, ?, 0, 'pluggy', ?, ?, ?) ON CONFLICT DO NOTHING`)
        .bind(dono, ano, linha, r.data, MES_PLANILHA[Number(r.data.slice(5, 7)) - 1], `Pix de ${r.nome}`, r.valor, r.tx_id, agora, agora),
      env.DB.prepare("UPDATE rateios SET status = 'entrada', quando = ? WHERE id = ?").bind(agora, r.id),
      salvarPessoa(false),
    ]);
    return json({ ok: true });
  }
  return json({ erro: 'ação inválida' }, 400);
}

// o que a leitura viu e não virou lançamento: os rendimentos do dia a dia e o resto, cada um com o motivo
const E_RENDIMENTO = "(v.motivo LIKE '%rendimento%' OR UPPER(e.descricao) LIKE 'RENDIMENTO%')";
// categorias, formas de pagamento e cashback de cada pessoa. Renomear muda também os lançamentos, o que a nuvem aprendeu e as regras
const RESERVADAS = new Set(['Investimento', 'Resgate', 'Rendimentos', 'Salário']);
async function salvarListas(env, dono, c, parceiro) {
  const limpa = (a, n = 40) => [...new Set((Array.isArray(a) ? a : []).map(x => texto(x, 50)).filter(Boolean))].slice(0, n);
  const despesas = limpa(c.despesas).filter(x => !RESERVADAS.has(x)), entradas = limpa(c.entradas).filter(x => !RESERVADAS.has(x) && !despesas.includes(x)), formas = limpa(c.formas);
  if (!despesas.length) return json({ erro: 'deixe pelo menos uma categoria de gasto' }, 400);
  const cashback = {};
  for (const [f, v] of Object.entries(c.cashback || {})) { const n = Number(String(v).replace(',', '.')); if (formas.includes(f) && n > 0 && n <= 20) cashback[f] = Math.round(n * 100) / 100; }
  const resposta = json({ ok: true, despesas, entradas, formas, cashback });
  if (parceiro) {
    // a outra pessoa não recebeu as escondidas, então elas voltam como estavam, sem ela saber
    const [ls, cf] = await env.DB.batch([
      env.DB.prepare("SELECT DISTINCT categoria, forma, privado FROM lancamentos WHERE dono = ? AND base = 'app'").bind(dono),
      env.DB.prepare("SELECT chave, valor FROM config WHERE dono = ? AND chave IN ('lista_despesas', 'lista_entradas', 'lista_formas', 'cashback_formas')").bind(dono),
    ]);
    const fora = soEscondidas(ls.results), salvo = Object.fromEntries(cf.results.map(r => [r.chave, JSON.parse(r.valor || 'null')]));
    for (const [k, nova] of [['lista_despesas', despesas], ['lista_entradas', entradas], ['lista_formas', formas]]) nova.push(...(salvo[k] || []).filter(x => fora.has(x) && !nova.includes(x)));
    for (const [f, n] of Object.entries(salvo.cashback_formas || {})) if (fora.has(f)) cashback[f] ??= n;
  }
  const agora = new Date().toISOString();
  const ops = [];
  const cfg = (k, v) => env.DB.prepare('INSERT INTO config (dono, chave, valor) VALUES (?, ?, ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor').bind(dono, k, v);
  ops.push(cfg('lista_despesas', JSON.stringify(despesas)), cfg('lista_entradas', JSON.stringify(entradas)), cfg('lista_formas', JSON.stringify(formas)), cfg('cashback_formas', JSON.stringify(cashback)));
  const ren = { categoria: c.renomear?.categoria || {}, forma: c.renomear?.forma || {} };
  let auto = null;
  const a = await env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'automacao'").bind(dono).first();
  try { auto = a ? JSON.parse(a.valor) : null; } catch { auto = null; }
  for (const campo of ['categoria', 'forma']) for (const [de, para] of Object.entries(ren[campo])) {
    const v = texto(para, 50), d = texto(de, 50);
    if (!v || !d || v === d || RESERVADAS.has(d)) continue;
    ops.push(env.DB.prepare(`UPDATE lancamentos SET ${campo} = ?, alterado_em = ? WHERE dono = ? AND base = 'app' AND ${campo} = ?`).bind(v, agora, dono, d));
    if (campo === 'categoria') ops.push(env.DB.prepare('UPDATE aprendizado SET categoria = ? WHERE dono = ? AND categoria = ?').bind(v, dono, d));
    if (auto) {
      for (const r of auto.regras || []) if (r[campo] === d) r[campo] = v;
      for (const f of auto.fixos || []) if (f.lancamento?.[campo] === d) f.lancamento[campo] = v;
    }
  }
  if (auto) ops.push(cfg('automacao', JSON.stringify(auto)));
  await env.DB.batch(ops);
  return resposta;
}

// contas fixas: as das regras (com a cobrança que o banco mostrou) e as que a pessoa marca como fixo nos lançamentos.
// O app decide pago/falta por mês; aqui vêm só os fatos dos últimos meses. A montagem é a mesma da demonstração (fixas-base.js)
// semPrivados: quem olha é a outra pessoa, então lançamento "esconder de" não vira conta fixa.
// alheio: está tudo borrado, então a escondida vai sem nome no meio das outras (os totais do mês contam ela)
async function fixasDe(env, dono, alheio, semPrivados = false) {
  const sp = semPrivados ? ' AND privado = 0' : '';
  const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const d = new Date(`${hoje.slice(0, 7)}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 4);
  const desde = d.toISOString().slice(0, 10);
  const [cfgQ, pagQ, lancQ, ajQ] = await env.DB.batch([
    env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'automacao'").bind(dono),
    env.DB.prepare(`SELECT e.data, e.valor, v.motivo FROM extrato e JOIN nuvem_vistos v ON v.dono = e.dono AND v.tx_id = e.tx_id
      WHERE e.dono = ? AND v.motivo LIKE 'gasto fixo %' AND e.data >= ? ORDER BY e.data`).bind(dono, desde),
    env.DB.prepare(`SELECT id, data, data_real, descricao, valor, categoria, forma FROM lancamentos
      WHERE dono = ? AND base = 'app' AND tipo = 'SAÍDA' AND data >= ? AND lower(descricao) LIKE '%fixo%'${sp} ORDER BY data`).bind(dono, desde),
    env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'fixas_ajustes'").bind(dono),
  ]);
  const aj = lerAjustesFixas(ajQ.results[0]?.valor);
  let auto = {};
  try { auto = JSON.parse(cfgQ.results[0]?.valor || '{}'); } catch { /* sem regras */ }
  // contas criadas antes de virar regra: o pagamento é o lançamento do mês com o nome delas
  const daNovas = {};
  for (const n of aj.novas) {
    const k = chaveFixa(n.nome);
    daNovas[n.nome] = (await env.DB.prepare(`SELECT id, data, data_real, valor FROM lancamentos WHERE dono = ? AND base = 'app' AND tipo = 'SAÍDA' AND data >= ? AND lower(descricao) LIKE ?${sp} ORDER BY data LIMIT 20`)
      .bind(dono, desde, `%${k.replace(/[%_]/g, '')}%`).all()).results;
  }
  let itens = montarFixas({ auto, aj, pagamentos: pagQ.results, lancamentos: lancQ.results, daNova: nome => daNovas[nome] || [] });
  let pular = aj.pular;
  if (semPrivados) {
    const fora = await fixasEscondidas(env, dono);
    itens = itens.filter(it => !fora(it.nome));
    pular = Object.fromEntries(Object.entries(pular).map(([mes, nomes]) => [mes, nomes.filter(n => !fora(n))]));
  }
  if (alheio) itens.forEach((it, i) => Object.assign(it, { nome: `Conta fixa ${i + 1}`, descricao: '', categoria: '', forma: '', oculto: true }));
  return { hoje, itens, pular: alheio ? {} : pular, ...(semPrivados || alheio ? {} : { dispensadas: aj.dispensadas, mantidas: aj.mantidas }) };
}

// mudança pedida na janela das contas fixas ou no chat. Fixa das regras muda também nos hábitos, pra a cobrança
// nova continuar sendo reconhecida; o lançamento do mês que ainda não foi cobrado acompanha o valor novo
async function mudarFixa(env, dono, c) {
  const [ajQ, autoQ] = await env.DB.batch([
    env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'fixas_ajustes'").bind(dono),
    env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'automacao'").bind(dono),
  ]);
  const aj = lerAjustesFixas(ajQ.results[0]?.valor);
  let auto = null;
  try { auto = autoQ.results[0] ? JSON.parse(autoQ.results[0].valor) : null; } catch { auto = null; }
  auto ||= { data_inicial: new Date().toISOString().slice(0, 10), fixos: [], regras: [], titular: [], excecoes_propria: [], valor_minimo: 0.5, cartoes: { lancar: true } };
  const mesAtual = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);
  const r = aplicarMudanca(auto, aj, c, mesAtual);
  if (r.erro) return json({ erro: r.erro }, 400);
  // limpa meses antigos pra não crescer pra sempre
  const corte = new Date(Date.now() - 400 * 86400000).toISOString().slice(0, 7);
  for (const k of Object.keys(aj.pular)) if (k < corte || !aj.pular[k].length) delete aj.pular[k];
  const salvar = (k, v) => env.DB.prepare('INSERT INTO config (dono, chave, valor) VALUES (?, ?, ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor').bind(dono, k, v);
  const ops = [salvar('fixas_ajustes', JSON.stringify(aj)), ...(r.mudouAuto ? [salvar('automacao', JSON.stringify(auto))] : [])];
  const mes = /^\d{4}-\d{2}$/.test(String(c.mes || '')) ? c.mes : mesAtual;
  const novo = Math.round(Number(String(c.valor ?? '').replace(',', '.')) * 100) / 100;
  if (c.acao === 'valor' && r.regra?.lancamento && novo > 0 && r.valorAntigo && r.valorAntigo !== novo) {
    const pagoNoMes = await env.DB.prepare("SELECT 1 FROM extrato e JOIN nuvem_vistos v ON v.dono = e.dono AND v.tx_id = e.tx_id WHERE e.dono = ? AND v.motivo LIKE ? AND e.data >= ? LIMIT 1")
      .bind(dono, `gasto fixo ${r.regra.nome}%`, `${mes}-01`).first();
    if (!pagoNoMes) ops.push(env.DB.prepare("UPDATE lancamentos SET valor = ?, alterado_em = ? WHERE dono = ? AND base = 'app' AND tipo = 'SAÍDA' AND data >= ? AND lower(descricao) = ? AND valor = ?")
      .bind(novo, new Date().toISOString(), dono, `${mes}-01`, String(r.regra.lancamento.descricao || '').toLowerCase(), r.valorAntigo));
  }
  if (r.renomearLanc) {
    const ls = await env.DB.prepare("SELECT id, descricao FROM lancamentos WHERE dono = ? AND base = 'app' AND tipo = 'SAÍDA' AND lower(descricao) LIKE '%fixo%'").bind(dono).all();
    const agora = new Date().toISOString();
    for (const l of ls.results) if (ehDaFixa(l.descricao, r.renomearLanc.de))
      ops.push(env.DB.prepare('UPDATE lancamentos SET descricao = ?, alterado_em = ? WHERE id = ? AND dono = ?').bind(`${r.renomearLanc.para} - fixo`, agora, l.id, dono));
  }
  for (let k = 0; k < ops.length; k += 80) await env.DB.batch(ops.slice(k, k + 80));
  return json({ ok: true });
}

async function extratoVisto(env, dono, tipo, parceiro) {
  const rend = tipo === 'rendimentos';
  const q = await env.DB.prepare(`SELECT e.tx_id AS id, e.data, e.descricao, e.valor, e.instituicao, v.status, v.motivo
    FROM extrato e JOIN nuvem_vistos v ON v.dono = e.dono AND v.tx_id = e.tx_id
    WHERE e.dono = ? AND v.status IN ('ignorada', 'nao_lancada', 'duplicada') AND ${rend ? '' : 'NOT '}${E_RENDIMENTO}
    ORDER BY e.data DESC LIMIT 400`).bind(dono).all();
  if (!parceiro) return json({ itens: q.results });
  // a repetida pode ser de um gasto escondido lançado à mão, a parcela pode ser da compra dele, e a cobrança de conta fixa traz o nome dela
  const fora = await fixasEscondidas(env, dono);
  // com as faturas borradas, o pagamento delas também fica
  const ult = await env.DB.prepare("SELECT MAX(data) AS d FROM lancamentos WHERE dono = ? AND base = 'app' AND privado = 1").bind(dono).first();
  const semFatura = !!ult?.d && fimDaJanela(ult.d) >= hojeBrasil();
  return json({ itens: q.results.filter(x => x.status !== 'duplicada' && !/^parcela \d/.test(x.motivo || '') && !(semFatura && /fatura/.test(x.motivo || '')) && !fora(String(x.motivo || '').match(/^gasto fixo (.*)$/)?.[1])) });
}
