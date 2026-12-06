import { lerAjustesFixas, naoLancarNoMes } from '../../public/fixas-base.js';
import { segredoPluggy } from '../publico.js';
// Leitura dos bancos: lê o Meu Pluggy de cada conta, decide cada lançamento pelas regras e grava no banco do app.
// O agendamento roda a cada 15 min, pega uma conta por vez e só lê tudo quando o banco atualizou; tem também o botão "Atualizar agora"
import { transacao, normalizar, iso, nomeLimpo, chave as chaveDe } from './texto.js';
import { processar, lancamentosFixos, removerDuplicadas } from './regras.js';
import { cliente, ler, conexoesMudaram, PluggyErro, PluggyReconectar } from './pluggy.js';
import { avisar } from '../push.js';
import { rodarIa } from './chat.js';
import { pixDePessoas } from './rateio.js';
import { gravarAmostras } from './amostras.js';
import { avisarAdmins } from '../suporte.js';

const MES_PLANILHA = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const CATEGORIAS = ['Moradia', 'Transporte', 'Alimentação', 'Saúde / higiene', 'Lazer', 'Bem-estar / shopping', 'Educação', 'Outros'];
const DIAS_LEITURA = 15;
// o botão não roda de novo se a última leitura tiver menos que isso (o Meu Pluggy só muda 1x por dia)
const INTERVALO_BOTAO_MIN = 10;

export const hojeBrasil = (agora = new Date()) => iso(new Date(agora.getTime() - 3 * 3600000));
const tipoDe = cat => (['Investimento', 'Resgate', 'Rendimentos'].includes(cat) ? 'INVESTIMENTO' : ['Salário', 'Freela', 'Renda extra', 'Reembolso'].includes(cat) ? 'ENTRADA' : 'SAÍDA');
// o cartão da InfinitePay devolve 1,5% (é a mesma conta da coluna CASHBACK da planilha)
// cashback por forma de pagamento: o que a pessoa configurou em Ajustes; sem configuração, o do InfinitePay (1,5%)
const PADRAO_CASHBACK = { 'InfinitePay Crédito': 1.5 };
const cashbackDe = (forma, valor, tabela = PADRAO_CASHBACK) => { const p = Number(tabela?.[forma]) || 0; return p ? Math.round(valor * p) / 100 : 0; };

async function cfgDe(env, dono) {
  const q = await env.DB.prepare("SELECT chave, valor FROM config WHERE dono = ? AND chave IN ('automacao', 'pluggy_itens', 'nuvem_desde', 'base_app_copiada_em', 'cdi_percentual', 'cashback_formas', 'fixas_ajustes', 'pluggy_marca')").bind(dono).all();
  const c = Object.fromEntries(q.results.map(r => [r.chave, r.valor]));
  return {
    automacao: c.automacao ? JSON.parse(c.automacao) : null,
    itens: c.pluggy_itens ? JSON.parse(c.pluggy_itens) : null,
    desde: c.nuvem_desde || (c.base_app_copiada_em || '').slice(0, 10) || null,
    cdi: Number(String(c.cdi_percentual || '').replace(',', '.')) || null,
    fixasAjustes: lerAjustesFixas(c.fixas_ajustes),
    marca: (() => { try { return JSON.parse(c.pluggy_marca || '{}'); } catch { return {}; } })(),
    cashback: (() => { try { return c.cashback_formas ? JSON.parse(c.cashback_formas) : PADRAO_CASHBACK; } catch { return PADRAO_CASHBACK; } })(),
  };
}

// donos com a nuvem ligada: têm as conexões do Pluggy e a chave do Meu Pluggy guardada
export async function donosAtivos(env) {
  const q = await env.DB.prepare("SELECT c.dono, (SELECT 1 FROM segredos s WHERE s.dono = c.dono) AS chave FROM config c WHERE c.chave = 'pluggy_itens'").all();
  return q.results.filter(r => r.chave).map(r => r.dono);
}

// qual conta ler agora. Uma por execução: o plano grátis deixa 50 chamadas externas por execução e uma conta
// com 4 bancos já usa boa parte (duas contas juntas estouravam). O cron roda a cada 15 minutos e cada conta
// é lida a cada meia hora (o Meu Pluggy atualiza os bancos várias vezes por dia); conferência pedida (pelo admin ou pela pessoa) passa na frente
export async function proximoDono(env, agora = new Date()) {
  const donos = await donosAtivos(env);
  if (!donos.length) return null;
  const pend = await env.DB.prepare("SELECT dono FROM config WHERE chave = 'conferir_pendente'").all();
  const conferir = pend.results.map(r => r.dono).find(d => donos.includes(d));
  if (conferir) return { dono: conferir, conferir: true };
  const ult = await env.DB.prepare(`SELECT dono, MAX(inicio) AS inicio FROM nuvem_execucoes WHERE origem = 'agendada' GROUP BY dono`).all();
  const quando = Object.fromEntries(ult.results.map(r => [r.dono, r.inicio]));
  const devidos = donos.filter(d => !quando[d] || agora - new Date(quando[d]) > 25 * 60000)
    .sort((a, b) => String(quando[a] || '').localeCompare(String(quando[b] || '')));
  return devidos.length ? { dono: devidos[0], conferir: false } : null;
}

// igual ao AJUSTE SALDO do PC: depois de cada leitura, o saldo das contas no app passa a bater com o dos bancos.
// A conta é a mesma do app (receitas − despesas − investido + resgates + rendimentos do ano), sem o que foi em dinheiro vivo
// e sem parcela que ainda não chegou
export async function ajustarSaldo(env, dono, hoje, detalhe) {
  const bancos = Object.values(detalhe || {});
  if (!bancos.length) return null;
  const real = Math.round(bancos.reduce((t, v) => t + (Number(v) || 0), 0) * 100) / 100;
  const c = await env.DB.prepare(`SELECT
      COALESCE(SUM(CASE WHEN tipo = 'ENTRADA' THEN valor END), 0) - COALESCE(SUM(CASE WHEN tipo = 'SAÍDA' THEN valor END), 0)
      - COALESCE(SUM(CASE WHEN categoria = 'Investimento' THEN valor END), 0) + COALESCE(SUM(CASE WHEN categoria IN ('Resgate', 'Rendimentos') THEN valor END), 0) AS calc
    FROM lancamentos WHERE dono = ? AND base = 'app' AND ano = ? AND COALESCE(forma, '') <> 'Dinheiro' AND data <= ?`).bind(dono, Number(hoje.slice(0, 4)), hoje).first();
  const valor = Math.round((real - (c?.calc || 0)) * 1e4) / 1e4;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM ajuste_saldo WHERE dono = ? AND base = 'app'").bind(dono),
    env.DB.prepare("INSERT INTO ajuste_saldo (dono, base, linha, valor, saldo_real) VALUES (?, 'app', 1, ?, ?)").bind(dono, valor, real),
  ]);
  await vigiarSaldo(env, dono, hoje, real).catch(e => console.log('saude saldo', e.message));
  return { real, valor };
}

// saúde da conta: a mesma conta, mas pela data em que o dinheiro mexeu de verdade (salário e cofrinho que contam
// pro mês seguinte não fazem a diferença pular). Ela pode ser qualquer valor; o que importa é ela ficar parada.
// Um salto de um dia pro outro quer dizer lançamento faltando, sobrando ou duplicado, e o admin fica sabendo
async function vigiarSaldo(env, dono, hoje, real) {
  const c = await env.DB.prepare(`SELECT
      COALESCE(SUM(CASE WHEN tipo = 'ENTRADA' THEN valor END), 0) - COALESCE(SUM(CASE WHEN tipo = 'SAÍDA' THEN valor END), 0)
      - COALESCE(SUM(CASE WHEN categoria = 'Investimento' THEN valor END), 0) + COALESCE(SUM(CASE WHEN categoria IN ('Resgate', 'Rendimentos') THEN valor END), 0) AS calc
    FROM lancamentos WHERE dono = ? AND base = 'app' AND ano = ? AND COALESCE(forma, '') <> 'Dinheiro' AND COALESCE(data_real, data) <= ?`).bind(dono, Number(hoje.slice(0, 4)), hoje).first();
  const dif = Math.round((real - (c?.calc || 0)) * 100) / 100;
  const ant = await env.DB.prepare('SELECT dia, diferenca FROM saude_contas WHERE dono = ? AND dia < ? ORDER BY dia DESC LIMIT 1').bind(dono, hoje).first();
  await env.DB.prepare('INSERT INTO saude_contas (dono, dia, diferenca, real) VALUES (?, ?, ?, ?) ON CONFLICT (dono, dia) DO UPDATE SET diferenca = excluded.diferenca, real = excluded.real').bind(dono, hoje, dif, real).run();
  if (!ant || ant.dia.slice(0, 4) !== hoje.slice(0, 4) || (new Date(hoje) - new Date(ant.dia)) / 864e5 > 3) return;
  const salto = Math.round((dif - ant.diferenca) * 100) / 100;
  if (Math.abs(salto) < Math.max(30, Math.abs(real) * 0.01)) return;
  const nome = (await env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'nome'").bind(dono).first())?.valor || dono;
  const brl = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  await avisarAdmins(env, `saldo|${dono}|${hoje}`, `Saldo de ${nome} se afastou do banco`,
    `${salto > 0 ? 'O banco tem' : 'O app conta'} ${brl(Math.abs(salto))} a mais desde ${ant.dia.split('-').reverse().join('/')}. Pode ser lançamento faltando ou duplicado.`, '/#admin');
}

async function guardarConfig(env, dono, chave, valor) {
  await env.DB.prepare('INSERT INTO config (dono, chave, valor) VALUES (?, ?, ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor').bind(dono, chave, valor).run();
}

// IA gratuita da Cloudflare só pros estabelecimentos que nenhuma regra conhece: vai o texto do extrato e o valor, mais nada.
// Ela sugere a categoria; a descrição sai do próprio extrato. Os exemplos servem pro estilo da categoria, nunca pra copiar
// (antes ela pegava "padaria lima" dos exemplos pra uma compra que no extrato era "MP *64430509LOSBU")
const palavras = t => new Set(normalizar(t).split(/[^A-Z0-9]+/).filter(w => w.length >= 3 && !/^\d+$/.test(w)));
// texto de extrato que não diz o lugar: código de maquininha, só números, "MP *123ABC"
export const extratoOpaco = t => { const ws = [...palavras(nomeLimpo(t) || t)].filter(w => !/\d/.test(w) && w.length >= 4); return ws.length === 0; };

async function sugerirComIa(env, lancs, exemplos) {
  if (!env.AI || !lancs.length) return {};
  const cats = [...new Set([...CATEGORIAS, ...exemplos.map(([, c]) => c).filter(Boolean)])];
  const itens = lancs.map((lc, i) => ({ id: i, extrato: lc.titulo_extrato, valor: lc.valor }));
  const sistema = `Você classifica gastos pessoais de um brasileiro pelo texto do extrato do banco. Categorias possíveis: ${cats.join(', ')}.
Responda só com JSON: uma lista de objetos {"id", "categoria", "descricao", "certeza"}.
- descricao: o nome do lugar como está no extrato, limpo e em minúsculas (ex: "AUTO POSTO SANTOS DUMO" -> "auto posto santos dumont"). Nunca invente um lugar e nunca copie a descrição de outro gasto. Se o extrato não diz o lugar (código, números, "MP *64430509LOSBU"), devolva descricao null.
- categoria: pela natureza do lugar (posto -> Transporte, mercado/padaria/restaurante -> Alimentação, farmácia -> Saúde / higiene). Se não der pra saber, "Outros".
- certeza: "alta" só quando o tipo de lugar é óbvio pelo nome.`;
  const usuario = `Estilo de categoria da pessoa (descrição -> categoria), só de referência:\n${exemplos.slice(0, 25).map(([d, c]) => `- ${d} -> ${c}`).join('\n')}\n\nClassifique:\n${JSON.stringify(itens)}`;
  try {
    const texto = await rodarIa(env, [{ role: 'system', content: sistema }, { role: 'user', content: usuario }], 900, { forte: true });
    const lista = JSON.parse(texto.slice(texto.indexOf('['), texto.lastIndexOf(']') + 1));
    const out = {};
    for (const x of lista) {
      const i = Number(x.id);
      if (!(i >= 0 && i < lancs.length)) continue;
      const lc = lancs[i], doExtrato = palavras(lc.titulo_extrato);
      let desc = typeof x.descricao === 'string' ? x.descricao.trim().toLowerCase().slice(0, 80) : '';
      // a descrição tem que ter alguma palavra do extrato; senão é invenção e fica o nome do extrato
      if (!desc || /fixo/.test(desc) || ![...palavras(desc)].some(w => doExtrato.has(w))) desc = '';
      const cat = cats.includes(x.categoria) ? x.categoria : 'Outros';
      out[i] = [cat, desc || null, x.certeza === 'alta'];
    }
    return out;
  } catch (e) {
    console.log('ia: sem sugestão', e.message);
    return {};
  }
}

// origem: 'agendada' | 'botao'. Devolve um resumo pro app e pro registro de execuções
// conferir: lê ~3 meses, completa o que falta, aprende com a planilha da pessoa e marca o que não bate com o banco
export async function sincronizar(env, dono, origem = 'agendada', agora = new Date(), { conferir = false } = {}) {
  const inicio = agora.toISOString();
  const hoje = hojeBrasil(agora);
  const conf = await cfgDe(env, dono);
  const segredo = await segredoPluggy(env, dono).catch(() => null);
  if (!conf.automacao || !conf.itens || !segredo) return { ok: false, motivo: 'Seus bancos ainda não estão conectados. Conecte em Ajustes → Conta → Seus bancos', configurar: true };

  // trava simples: uma execução por vez, e o botão não repete leitura muito recente
  const ult = await env.DB.prepare("SELECT inicio, fim, status, resumo FROM nuvem_execucoes WHERE dono = ? ORDER BY id DESC LIMIT 1").bind(dono).first();
  if (ult && !ult.fim && agora - new Date(ult.inicio) < 5 * 60000) return { ok: false, motivo: 'já tem uma leitura rodando agora', rodando: true };
  if (origem === 'botao' && ult?.fim && ult.status === 'ok' && agora - new Date(ult.fim) < INTERVALO_BOTAO_MIN * 60000) {
    return { ...JSON.parse(ult.resumo || '{}'), ok: true, recente: true, lido_em: ult.fim, libera_em: new Date(new Date(ult.fim).getTime() + INTERVALO_BOTAO_MIN * 60000).toISOString() };
  }
  const exec = await env.DB.prepare('INSERT INTO nuvem_execucoes (dono, inicio, origem, status) VALUES (?, ?, ?, ?) RETURNING id').bind(dono, inicio, origem, 'rodando').first();
  const fechar = async (status, resumo) => {
    await env.DB.prepare('UPDATE nuvem_execucoes SET fim = ?, status = ?, resumo = ? WHERE id = ?').bind(new Date().toISOString(), status, JSON.stringify(resumo), exec.id).run();
    return resumo;
  };

  try {
    // o PowerShell às vezes manda o segredo com BOM na frente
    const { client_id: id, client_secret: sec } = segredo;
    // a primeira leitura de uma conta nova puxa ~3 meses; as seguintes, a janela curta de sempre
    const jaLeu = await env.DB.prepare("SELECT 1 FROM nuvem_execucoes WHERE dono = ? AND status = 'ok' LIMIT 1").bind(dono).first();
    // na primeira, só o que falta depois do histórico importado (menos chamadas e menos CPU), até ~3 meses
    const faltam = conf.desde ? Math.ceil((new Date(`${hoje}T12:00:00Z`) - new Date(`${conf.desde}T12:00:00Z`)) / 86400000) + 3 : 95;
    const dias = conferir ? 95 : jaLeu ? DIAS_LEITURA : Math.max(DIAS_LEITURA, Math.min(95, faltam));
    const inicioConf = iso(new Date(new Date(`${hoje}T00:00:00Z`).getTime() - 92 * 86400000));
    // investimentos e faturas mudam pouco: só a cada 6 horas (ou na primeira leitura)
    const extrasEm = (await env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave = 'nuvem_extras_em'").bind(dono).first())?.valor;
    const extras = !conferir && (!jaLeu || !extrasEm || agora - new Date(extrasEm) > 6 * 3600000);
    const cli = cliente(id, sec, fetch, env.PLUGGY_API || undefined);
    // o Meu Pluggy atualiza cada banco uma vez por dia, numa hora que não dá pra saber. O agendamento só pergunta
    // se alguma conexão mudou (uma chamada por banco) e faz a leitura completa quando mudou, ou se faz 24h sem ler
    if (origem === 'agendada' && !conferir && jaLeu && conf.marca.lido_em && agora - new Date(conf.marca.lido_em) < 24 * 3600000) {
      const { mudou } = await conexoesMudaram(cli, conf.itens, conf.marca.itens || {});
      if (!mudou) {
        const resumo = { sem_novidade: true, novos: 0, revisar: 0, lidas: 0 };
        await guardarConfig(env, dono, 'ultima_execucao_nuvem', JSON.stringify({ quando: new Date().toISOString(), status: 'ok', novos: 0 }));
        await fechar('ok', resumo);
        return { ok: true, ...resumo };
      }
    }
    const lido = await ler(cli, conf.itens, hoje, dias, conf.automacao.cartoes || {}, { extras });
    if (extras) await guardarConfig(env, dono, 'nuvem_extras_em', agora.toISOString());
    // conta fixa parada ou pulada no mês não é lançada no dia 1
    const cfg = { ...conf.automacao, cdi: conf.cdi, naoLancar: naoLancarNoMes(conf.fixasAjustes, hoje.slice(0, 7)) };
    if (conf.desde && conf.desde > cfg.data_inicial) cfg.data_inicial = conf.desde;
    if (conferir) cfg.data_inicial = inicioConf;
    const txs = lido.txs.map(transacao);

    const [vistosQ, aprendQ, existQ, mesQ, exemplosQ] = await env.DB.batch([
      env.DB.prepare('SELECT tx_id, status, motivo FROM nuvem_vistos WHERE dono = ?').bind(dono),
      env.DB.prepare('SELECT chave, categoria, descricao, origem FROM aprendizado WHERE dono = ?').bind(dono),
      env.DB.prepare("SELECT id, data, valor, categoria, descricao, forma, tipo, origem FROM lancamentos WHERE dono = ? AND base = 'app' AND (origem IS NULL OR origem NOT IN ('pluggy', 'fixo')) AND data >= ?").bind(dono, conferir ? iso(new Date(new Date(`${inicioConf}T00:00:00Z`).getTime() - 6 * 86400000)) : iso(new Date(new Date(`${hoje}T00:00:00Z`).getTime() - (DIAS_LEITURA + 3) * 86400000))),
      env.DB.prepare("SELECT descricao FROM lancamentos WHERE dono = ? AND base = 'app' AND data >= ?").bind(dono, `${hoje.slice(0, 7)}-01`),
      env.DB.prepare("SELECT descricao, categoria, COUNT(*) n FROM lancamentos WHERE dono = ? AND base = 'app' AND tipo = 'SAÍDA' GROUP BY descricao, categoria ORDER BY n DESC LIMIT 60").bind(dono),
    ]);
    const vistos = new Set(vistosQ.results.map(r => r.tx_id));
    // compras de cartão que já entraram com o id antigo da Pluggy não entram de novo com o id novo
    for (const t of lido.txs) if (t.id_antigo && vistos.has(t.id_antigo)) vistos.add(t.id);
    const aprendizado = Object.fromEntries(aprendQ.results.map(r => [r.chave, { categoria: r.categoria, descricao: r.descricao, descricao_ia: r.origem === 'ia' ? r.descricao : null, origem: r.origem }]));

    // só decide o que ainda não foi visto; das já vistas fica só a vizinhança (ida e volta, estorno),
    // que é tudo que as regras olham. Mantém o tempo de CPU baixo (o plano grátis dá pouco por execução)
    const novasDatas = txs.filter(t => !vistos.has(t.id) && t.data >= cfg.data_inicial).map(t => t.data).sort();
    const janela = novasDatas.length ? iso(new Date(new Date(`${novasDatas[0]}T00:00:00Z`).getTime() - 6 * 86400000)) : hoje;
    const res = processar(cfg, novasDatas.length ? txs.filter(t => t.data >= janela) : [], vistos, aprendizado, hoje);
    const fixosLancados = new Set([...vistos].filter(v => v.startsWith('fixo:')).map(v => v.slice(5)));
    res.lancamentos.push(...lancamentosFixos(cfg, new Set(mesQ.results.map(r => normalizar(r.descricao))), fixosLancados, hoje));
    removerDuplicadas(res, existQ.results, conferir ? { tolerancia: 3, parcelaNoMes: true } : {});
    // na conferência, guardar e resgatar do cofrinho antes de hoje não entra: o "quanto você tem investido" já conta isso
    if (conferir && conf.desde) res.lancamentos = res.lancamentos.filter(lc => {
      const fica = lc.fonte === 'fixo' || lc.data >= conf.desde || !['Investimento', 'Resgate', 'Rendimentos'].includes(lc.categoria);
      if (!fica) for (const id of lc.origem) res.ignoradas.push([{ id }, 'movimento de investimento antes da conferência']);
      return fica;
    });
    res.para_ia = res.para_ia.filter(lc => res.lancamentos.includes(lc));
    // na conferência, o que veio do banco e não estava na planilha entra marcado pra ela ver
    if (conferir) for (const lc of res.lancamentos) if (lc.fonte !== 'fixo' && !lc.daPlanilha && conf.desde && lc.data < conf.desde && !lc.revisar && !lc.sugerido) { lc.revisar = true; lc.motivo = 'veio do banco na conferência: não estava na sua planilha'; }

    const sugestoes = await sugerirComIa(env, res.para_ia, exemplosQ.results.map(r => [r.descricao, r.categoria]));
    res.para_ia.forEach((lc, i) => {
      if (extratoOpaco(lc.titulo_extrato)) { lc.motivo = 'o extrato não diz o lugar: conte o que foi'; }
      if (!sugestoes[i]) return;
      const [cat, desc] = sugestoes[i];
      lc.categoria = cat;
      if (desc) lc.descricao = desc;
      lc.sugerido = true;
      if (!extratoOpaco(lc.titulo_extrato)) lc.motivo = 'categoria sugerida pela IA, confira';
    });

    // grava: lançamentos novos na base do app e o que já foi decidido (pra não decidir de novo)
    const agoraIso = new Date().toISOString();
    const linhas = new Map();
    const proxLinha = async ano => {
      if (!linhas.has(ano)) linhas.set(ano, (await env.DB.prepare("SELECT COALESCE(MAX(linha), 0) AS n FROM lancamentos WHERE dono = ? AND base = 'app' AND ano = ?").bind(dono, ano).first()).n);
      linhas.set(ano, linhas.get(ano) + 1);
      return linhas.get(ano);
    };
    const ops = [];
    // quando a regra muda o mês (salário e cofrinho do fim do mês), a data em que o dinheiro mexeu fica guardada
    const dataTx = new Map(lido.txs.map(t => [t.id, t.data]));
    for (const lc of res.lancamentos) {
      const ano = Number(lc.data.slice(0, 4)), tipo = tipoDe(lc.categoria);
      const real = lc.fonte === 'fixo' ? null : dataTx.get(lc.origem[0]);
      const ext = lc.fonte === 'fixo' ? lc.motivo : (lc.origem[0] || null);
      ops.push(env.DB.prepare(`INSERT INTO lancamentos (dono, base, ano, linha, data, mes, categoria, tipo, forma, descricao, valor, cashback, origem, ext_id, revisar, sugerido, opcoes, chave, criado_em, alterado_em, data_real)
        VALUES (?, 'app', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
        .bind(dono, ano, await proxLinha(ano), lc.data, MES_PLANILHA[Number(lc.data.slice(5, 7)) - 1], lc.categoria, tipo, lc.forma, lc.descricao, lc.valor,
          tipo === 'SAÍDA' ? cashbackDe(lc.forma, lc.valor, conf.cashback) : 0, lc.fonte === 'fixo' ? 'fixo' : 'pluggy', ext,
          lc.revisar || lc.sugerido ? (lc.motivo || 'confira') : null, lc.sugerido ? 1 : 0, lc.opcoes?.length ? JSON.stringify(lc.opcoes) : null, lc.chave || null, agoraIso, agoraIso, real && real !== lc.data ? real : null));
    }
    const visto = (id, status, motivo) => env.DB.prepare('INSERT INTO nuvem_vistos (dono, tx_id, status, motivo, quando) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING').bind(dono, id, status, String(motivo || '').slice(0, 200), agoraIso);
    for (const lc of res.lancamentos) for (const id of lc.fonte === 'fixo' ? [lc.motivo] : lc.origem) ops.push(visto(id, 'lancada', lc.descricao));
    for (const [t, m] of res.ignoradas) ops.push(visto(t.id, 'ignorada', m));
    for (const [t, m] of res.nao_lancadas) ops.push(visto(t.id, 'nao_lancada', m));
    for (const [lc, m] of res.duplicadas) for (const id of lc.origem) ops.push(visto(id, 'duplicada', m));
    let conferencia = null;
    if (conferir) {
      // aprende com a planilha: o texto do extrato vira o nome e a categoria que a pessoa usou (sem passar por cima de correção dela)
      let aprendidas = 0;
      const pares = new Set();
      for (const [lc, , linha] of res.duplicadas) {
        if (!linha) continue;
        pares.add(linha.id);
        const desc = String(linha.descricao || '').replace(/\s*-?\s*\(?\d+\s*\/\s*\d+\)?\s*$/, '').trim();
        const k = lc.chave || chaveDe(lc.titulo_extrato || '');
        if (!k || !desc || /fixo/i.test(desc) || !linha.categoria || linha.tipo !== 'SAÍDA') continue;
        if (aprendizado[k]?.origem === 'usuario') continue;
        aprendidas++;
        ops.push(env.DB.prepare("INSERT INTO aprendizado (dono, chave, categoria, descricao, origem, quando) VALUES (?, ?, ?, ?, 'historico', ?) ON CONFLICT (dono, chave) DO UPDATE SET categoria = excluded.categoria, descricao = excluded.descricao, origem = excluded.origem, quando = excluded.quando WHERE aprendizado.origem <> 'usuario'")
          .bind(dono, k, linha.categoria, desc.toLowerCase().slice(0, 80), agoraIso));
      }
      // o que está na planilha, foi pago por banco e não apareceu no extrato fica marcado pra ela conferir
      const ate = conf.desde ? iso(new Date(new Date(`${conf.desde}T00:00:00Z`).getTime() - 4 * 86400000)) : hoje;
      const semPar = existQ.results.filter(l => l.data >= inicioConf && l.data < ate && !pares.has(l.id) && l.origem === 'importado'
        && /pix|d[eé]bito|cr[eé]dito|boleto|transfer/i.test(l.forma || '') && l.valor >= 1
        // fixo entra no dia 1 e a cobrança do banco é ignorada pela regra; fatura e parcela futura também não têm par
        && !/fixo|fatura|\d+\s*[\/x]\s*\d+/i.test(l.descricao || ''));
      for (const l of semPar) ops.push(env.DB.prepare("UPDATE lancamentos SET revisar = 'não achei no extrato do banco: confira valor e data' WHERE id = ? AND dono = ? AND revisar IS NULL").bind(l.id, dono));
      conferencia = { quando: agoraIso, desde: inicioConf, novos: res.lancamentos.length, conferidos: pares.size, aprendidas, sem_par: semPar.length };
      ops.push(env.DB.prepare("INSERT INTO config (dono, chave, valor) VALUES (?, 'conferencia', ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor").bind(dono, JSON.stringify(conferencia)));
      ops.push(env.DB.prepare("DELETE FROM config WHERE dono = ? AND chave = 'conferir_pendente'").bind(dono));
    }
    // Pix de pessoa: pode ser a parte dela num gasto (vira pergunta no app)
    // depois de 3 "não era divisão" seguidos, a pessoa para de virar pergunta (igual ao PC)
    const pessoasQ = (await env.DB.prepare('SELECT chave, nao_seguidos FROM rateio_pessoas WHERE dono = ?').bind(dono).all()).results;
    const calados = new Set(pessoasQ.filter(p => p.nao_seguidos >= 3).map(p => p.chave));
    // Pix antigo que a conferência leu não vira pergunta: a planilha já resolveu isso
    const pix = pixDePessoas(cfg, res.nao_lancadas, new Set(pessoasQ.map(p => p.chave))).filter(p => !calados.has(p.chave) && !(conferir && conf.desde && p.data < conf.desde));
    for (const p of pix) {
      ops.push(env.DB.prepare('INSERT INTO rateios (dono, tx_id, data, valor, nome, chave, status, quando) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING')
        .bind(dono, p.tx_id, p.data, p.valor, p.nome, p.chave, 'nova', agoraIso));
    }
    // saldo de cada banco no dia (o mesmo retrato que o PC manda)
    for (const [banco, valor] of Object.entries(lido.detalhe)) {
      ops.push(env.DB.prepare('INSERT INTO saldos_bancos (dono, dia, banco, valor) VALUES (?, ?, ?, ?) ON CONFLICT (dono, dia, banco) DO UPDATE SET valor = excluded.valor').bind(dono, hoje, banco, valor));
    }
    // extrato cru da janela lida: mostra rendimentos e o que não virou lançamento, com o motivo
    for (const t of lido.txs) {
      ops.push(env.DB.prepare('INSERT INTO extrato (dono, tx_id, data, descricao, valor, instituicao) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (dono, tx_id) DO UPDATE SET data = excluded.data, descricao = excluded.descricao, valor = excluded.valor, instituicao = excluded.instituicao')
        .bind(dono, t.id, t.data, String(t.titulo || '').slice(0, 160), t.valor, t.instituicao || null));
      // salário do fim do mês: lançado no mês seguinte, mas aparece no dia em que caiu
      if (t.valor > 0) ops.push(env.DB.prepare("UPDATE lancamentos SET data_real = ?1 WHERE dono = ?2 AND ext_id = ?3 AND categoria = 'Salário' AND data <> ?1 AND data_real IS NULL").bind(t.data, dono, t.id));
    }
    if (lido.investimentos?.length) {
      ops.push(env.DB.prepare('DELETE FROM investimentos WHERE dono = ?').bind(dono));
      const porInst = {}, ganhoInst = {};
      for (const iv of lido.investimentos) {
        ops.push(env.DB.prepare('INSERT INTO investimentos (dono, ext_id, instituicao, nome, tipo, subtipo, codigo, saldo, investido, taxa, indexador, vencimento, movs, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(dono, iv.ext_id, iv.instituicao, iv.nome, iv.tipo, iv.subtipo, iv.codigo, iv.saldo, iv.investido, iv.taxa, iv.indexador, iv.vencimento, JSON.stringify(iv.movs || []), agoraIso));
        porInst[iv.instituicao] = Math.round(((porInst[iv.instituicao] || 0) + (iv.saldo || 0)) * 100) / 100;
        if (iv.investido != null) ganhoInst[iv.instituicao] = Math.round(((ganhoInst[iv.instituicao] || 0) + (iv.saldo || 0) - iv.investido) * 100) / 100;
      }
      for (const [inst, v] of Object.entries(porInst)) ops.push(env.DB.prepare('INSERT INTO invest_hist (dono, dia, instituicao, valor, ganho) VALUES (?, ?, ?, ?, ?) ON CONFLICT (dono, dia, instituicao) DO UPDATE SET valor = excluded.valor, ganho = excluded.ganho').bind(dono, hoje, inst, v, ganhoInst[inst] ?? null));
    }
    if (lido.cartoes?.length) {
      ops.push(env.DB.prepare('DELETE FROM cartoes WHERE dono = ?').bind(dono));
      for (const c of lido.cartoes) ops.push(env.DB.prepare('INSERT INTO cartoes (dono, ext_id, instituicao, nome, final, bandeira, limite, disponivel, fatura, fechamento, vencimento, minimo, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(dono, c.ext_id, c.instituicao, c.nome, c.final, c.bandeira, c.limite, c.disponivel, c.fatura, c.fechamento, c.vencimento, c.minimo, agoraIso));
    }
    if (lido.cartoes?.length) {
      ops.push(env.DB.prepare('DELETE FROM cartao_tx WHERE dono = ?').bind(dono));
      if (lido.faturas?.length) ops.push(env.DB.prepare('DELETE FROM cartao_faturas WHERE dono = ?').bind(dono));
      for (const t of lido.cartaoTx || []) ops.push(env.DB.prepare('INSERT OR REPLACE INTO cartao_tx (dono, tx_id, cartao_id, data, descricao, valor, parcela_n, parcela_total, bill_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(dono, t.tx_id, t.cartao_id, t.data, t.descricao, t.valor, t.parcela_n, t.parcela_total, t.bill_id, t.status));
      for (const f of lido.faturas || []) ops.push(env.DB.prepare('INSERT OR REPLACE INTO cartao_faturas (dono, bill_id, cartao_id, vencimento, total) VALUES (?, ?, ?, ?, ?)').bind(dono, f.bill_id, f.cartao_id, f.vencimento, f.total));
    }
    // formatos de transação de cada banco, sem dado pessoal (Admin e testes)
    ops.push(...gravarAmostras(env, dono, lido.brutos || [], res, cfg.titular || [], agoraIso, new Map(vistosQ.results.map(r => [r.tx_id, [r.status, r.motivo]]))));
    for (let i = 0; i < ops.length; i += 80) await env.DB.batch(ops.slice(i, i + 80));
    await ajustarSaldo(env, dono, hoje, lido.detalhe).catch(e => console.log('ajuste', e.message));

    const resumo = {
      novos: res.lancamentos.length, revisar: res.lancamentos.filter(l => l.revisar || l.sugerido).length, dividir: pix.length,
      ignoradas: res.ignoradas.length, duplicadas: res.duplicadas.length, adiadas: res.adiadas.length, ...(conferencia ? { conferencia } : {}),
      lidas: txs.length, bancos: lido.info, avisos: lido.avisos,
    };
    await guardarConfig(env, dono, 'ultima_execucao_nuvem', JSON.stringify({ quando: agoraIso, status: 'ok', novos: resumo.novos }));
    if (lido.marcas) await guardarConfig(env, dono, 'pluggy_marca', JSON.stringify({ itens: lido.marcas, lido_em: agoraIso }));
    // conta nova que trouxe planilha: depois da primeira leitura, a conferência de 3 meses roda sozinha na próxima rodada
    if (!jaLeu && !conferir) {
      const [imp, feita] = await env.DB.batch([
        env.DB.prepare("SELECT 1 FROM lancamentos WHERE dono = ? AND origem = 'importado' LIMIT 1").bind(dono),
        env.DB.prepare("SELECT 1 FROM config WHERE dono = ? AND chave IN ('conferencia', 'conferir_pendente') LIMIT 1").bind(dono),
      ]);
      if (imp.results.length && !feita.results.length) await guardarConfig(env, dono, 'conferir_pendente', agoraIso);
    }
    await fechar('ok', resumo);
    await avisosDepois(env, dono, hoje, resumo, exec.id).catch(e => console.log('avisos', e.message));
    return { ok: true, ...resumo };
  } catch (e) {
    const reconectar = e instanceof PluggyReconectar;
    const resumo = { erro: String(e.message || e).slice(0, 300), reconectar };
    await guardarConfig(env, dono, 'ultima_execucao_nuvem', JSON.stringify({ quando: new Date().toISOString(), status: reconectar ? 'reconectar' : 'erro', erro: resumo.erro }));
    await fechar(reconectar ? 'reconectar' : 'erro', resumo);
    if (reconectar) {
      await avisar(env, dono, { tipo: 'reconectar', chave: `reconectar|${hoje}`, titulo: 'Um banco precisa ser reconectado',
        texto: `${resumo.erro.replace(/^a conexão do /, 'A conexão do ')}. Sem isso, as compras desse banco param de chegar.`, url: '/#painel' }).catch(() => {});
    }
    // nenhuma leitura boa há mais de um dia: avisa uma vez por dia, seja qual for o erro
    const boa = await env.DB.prepare("SELECT MAX(fim) AS fim FROM nuvem_execucoes WHERE dono = ? AND status = 'ok'").bind(dono).first().catch(() => null);
    if (!reconectar && (!boa?.fim || Date.now() - new Date(boa.fim) > 26 * 3600000)) {
      await avisar(env, dono, { tipo: 'reconectar', chave: `parada|${hoje}`, titulo: 'A leitura dos bancos está parada',
        texto: `Nenhuma leitura deu certo nas últimas 26 horas. Último erro: ${resumo.erro.slice(0, 120)}`, url: '/#painel' }).catch(() => {});
    }
    if (!(e instanceof PluggyErro)) console.log('nuvem: erro inesperado', e.stack || e);
    return { ok: false, ...resumo };
  }
}

// avisos escolhidos: compras pra revisar, limite de gastos em 80% e 100% (uma vez por mês cada)
async function avisosDepois(env, dono, hoje, resumo, execId) {
  const n = resumo.revisar + (resumo.dividir || 0);
  if (n > 0) {
    const partes = [resumo.revisar ? `${resumo.revisar} ${resumo.revisar === 1 ? 'compra' : 'compras'} pra revisar` : '', resumo.dividir ? `${resumo.dividir} Pix pra dividir` : ''].filter(Boolean);
    await avisar(env, dono, { tipo: 'revisar', chave: `revisar|${execId}`, titulo: partes.join(' e '),
      texto: resumo.dividir ? 'Diga de qual gasto era a parte de quem te mandou Pix, ou confira as categorias.' : 'Confira a categoria ou diga o que foi. As próximas desse lugar já vêm certas.', url: '/#lancamentos-revisar' });
  }
  const mes = hoje.slice(0, 7), [ano, mm] = mes.split('-').map(Number);
  const [somas, plano] = await env.DB.batch([
    env.DB.prepare("SELECT tipo, SUM(valor) AS v FROM lancamentos WHERE dono = ? AND base = 'app' AND data >= ? AND data <= ? GROUP BY tipo").bind(dono, `${mes}-01`, hoje),
    env.DB.prepare('SELECT meta FROM plano_economia WHERE dono = ? AND ano = ? AND mes = ?').bind(dono, ano, mm),
  ]);
  const por = Object.fromEntries(somas.results.map(r => [r.tipo, r.v || 0]));
  const receita = por['ENTRADA'] || 0, gasto = por['SAÍDA'] || 0, meta = plano.results[0]?.meta || 0;
  const limite = receita - meta;
  // sem receita no mês ainda (o salário cai depois) não dá pra falar em limite
  if (receita <= 0 || limite <= 0) return;
  const usado = gasto / limite;
  const brl = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  if (usado >= 1) {
    await avisar(env, dono, { tipo: 'limite100', chave: `limite100|${mes}`, titulo: 'Passou do limite de gastos do mês',
      texto: `Gastou ${brl(gasto)} de ${brl(limite)}${meta ? ` (receita menos a meta de investir ${brl(meta)})` : ''}.`, url: '/#painel' });
  } else if (usado >= 0.8) {
    await avisar(env, dono, { tipo: 'limite80', chave: `limite80|${mes}`, titulo: `Já usou ${Math.round(usado * 100)}% do limite do mês`,
      texto: `Gastou ${brl(gasto)} de ${brl(limite)}. Ainda cabem ${brl(limite - gasto)}.`, url: '/#painel' });
  }
}
