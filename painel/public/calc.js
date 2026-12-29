// Medidas do painel, portadas do Power BI (Dashboard Financeiro Pessoal - 2026.pbix)
// Cada função diz de qual medida DAX veio. Sem DOM aqui: dá pra testar no node

export const MESES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
export const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const SAIDA = 'SAÍDA';
// linha que junta o mês de quem deixou os lançamentos borrados (vem pronta do servidor): entra nos totais, nunca em lista
export const TOTAL_MES = '[total do mês]';
const totalDoMes = r => (r.descricao || '').startsWith(TOTAL_MES);
const ENTRADA = 'ENTRADA';

// linhas chegam da API como [data, categoria, tipo, forma, descricao, valor, cashback]
function objeto(l) {
  return { data: l[0], categoria: l[1] || '', tipo: l[2] || '', forma: l[3] || '', descricao: l[4] || '', valor: Math.round((Number(l[5]) || 0) * 10000) / 10000, cashback: Number(l[6]) || 0, quem: l[7] || '' };
}

export function hojeIso(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function preparar(api, hoje = hojeIso()) {
  const linhas = {}, futuros = [];
  for (const [ano, ls] of Object.entries(api.anos || {})) {
    linhas[ano] = ls.map(objeto);
    // parcela com data que ainda não chegou fica fora de toda conta até o dia dela
    futuros.push(...linhas[ano].filter(r => r.data > hoje));
    linhas[ano] = linhas[ano].filter(r => !r.data || r.data <= hoje);
  }
  const anos = Object.keys(linhas).map(Number).filter(a => linhas[a].length).sort();
  const ano = anos.length ? anos.at(-1) : new Date().getFullYear();
  const anoAnt = ano - 1;
  // Calendário do Power Query: do menor dia do ano anterior até o maior dia do ano atual
  const datas = l => (l || []).map(r => r.data).filter(Boolean).sort();
  const dAnt = datas(linhas[anoAnt]), dAtual = datas(linhas[ano]);
  const ini = dAnt[0] || dAtual[0] || `${ano}-01-01`;
  const fim = dAtual.at(-1) || `${ano}-12-31`;
  const cfg = api.config || {};
  const lista = (k, padrao) => Array.isArray(cfg[k]) ? cfg[k] : padrao;
  return {
    ano, anoAnt, linhas, cal: { ini, fim }, futuros,
    atual: linhas[ano] || [], anterior: linhas[anoAnt] || [],
    ajuste: (api.ajuste || []).reduce((s, a) => s + Math.round((Number(a.valor) || 0) * 10000), 0) / 10000,
    config: cfg,
    listas: {
      despesas: lista('lista_despesas', ['Moradia', 'Transporte', 'Alimentação', 'Saúde / higiene', 'Lazer', 'Bem-estar / shopping', 'Educação', 'Outros']),
      formas: lista('lista_formas', []),
    },
    motivos: api.motivos || [],
    investimentos: api.investimentos || [], investHist: api.investHist || [], cartoes: api.cartoes || [], rendFora: api.rendFora || [], rendForaMes: api.rendForaMes || null, cartaoTx: api.cartaoTx || [], faturas: api.faturas || [],
    objetivos: api.objetivos || [],
    movs: api.movs || [],
    plano: api.plano || [],
  };
}

export function filtrosVazios() {
  // xcat: barra clicada na distribuição; xmes: mês clicado num gráfico ({ ym, origem: 'evo' | 'combo' | 'aportes' })
  return { meta: 0, cats: null, formas: null, periodo: null, meses: null, xcat: null, xmes: null };
}

const mesDe = d => Number(d.slice(5, 7));

// Cada visual do Power BI escuta só alguns filtros (Formatar > Editar interações).
// As letras dizem quais valem pra cada um:
// T linha do tempo, D "Data" do menu, C categoria, F forma de pagamento,
// B barra clicada na distribuição, E mês clicado na evolução, K mês clicado no combo/economia, A mês clicado nos aportes
export const REGRAS = {
  receita: 'TDEKA',        // receita: só o período; categoria, forma e a barra clicada são filtros de gasto
  despesa: 'TDCFBEKA',     // despesas, fixas, variáveis, médias e % de fixas/variáveis
  relacao: 'TDEKA',        // economia e % economia: receita menos todos os gastos do período
  gauge: 'TDEKA',          // limite de gastos: vale pro gasto todo, não pra uma categoria
  distrib: 'TDCFEKA',      // a barra clicada só destaca, não filtra o próprio gráfico
  top5: 'TDCFBEKA',
  cashback: 'TDCFBEKA',
  evolucao: 'CFB',
  combo: 'E',
  area: 'E',               // sobra x meta é da conta inteira: forma de pagamento não muda
  aportes: '',             // investimentos: o ano todo, sem filtro de gasto (o período só destaca)
};

function xmesVale(f, r) {
  if (!f.xmes) return false;
  const o = f.xmes.origem;
  return (o === 'evo' && r.includes('E')) || (o === 'combo' && r.includes('K')) || (o === 'aportes' && r.includes('A'));
}

// filtros de data (linha do tempo, "Data" do menu e mês clicado) passam pelo Calendário
export function dataOk(f, d, r = 'TDEKA') {
  const T = r.includes('T') && f.periodo, D = r.includes('D') && f.meses, X = xmesVale(f, r);
  if (!T && !D && !X) return true;
  if (!d) return false;
  if (T && (d < f.periodo.de || d > f.periodo.ate)) return false;
  if (D && !f.meses.has(d.slice(0, 7))) return false;
  if (X && d.slice(0, 7) !== f.xmes.ym) return false;
  return true;
}

function catOk(f, row, r) {
  if (r.includes('C') && f.cats && !f.cats.has(row.categoria)) return false;
  if (r.includes('F') && f.formas && !f.formas.has(row.forma)) return false;
  if (r.includes('B') && f.xcat && row.categoria !== f.xcat) return false;
  return true;
}
export const linhaOk = (f, row, r = 'TDCFBEKA') => dataOk(f, row.data, r) && catOk(f, row, r);
const filtrar = (p, f, r) => p.atual.filter(row => linhaOk(f, row, r));

// o Power BI soma moeda com 4 casas fixas (tem lançamento dividido por 3, tipo 45,6667);
// em ponto flutuante o saldo saía 4.239,32 em vez de 4.239,33
const F = 10000;
const soma = (rs, p) => rs.reduce((s, r) => (p(r) ? s + Math.round(r.valor * F) : s), 0) / F;
const somaCent = (a, b) => (Math.round(a * F) + Math.round(b * F)) / F;
const fixo = r => r.tipo === SAIDA && /fixo/i.test(r.descricao);
// DIVIDE do DAX: divisão por zero vira vazio
const divide = (a, b) => (b ? a / b : null);

// [despesas todas], [receita], [despesas fixas], [despesas pessoais], [economia]
export function basicos(rs) {
  const despesas = soma(rs, r => r.tipo === SAIDA);
  const receita = soma(rs, r => r.tipo === ENTRADA);
  const fx = soma(rs, fixo);
  const fixas = fx > 0 ? fx : 0;
  const dif = somaCent(despesas, -fixas);
  const variaveis = dif > 0 ? dif : 0;
  return { despesas, receita, fixas, variaveis, economia: somaCent(receita, -despesas) };
}

// [aportes de investimento]: Investimento menos Resgate e Rendimentos
export function aportes(rs) {
  return somaCent(soma(rs, r => r.categoria === 'Investimento'), -soma(rs, r => r.categoria === 'Resgate' || r.categoria === 'Rendimentos'));
}

// DISTINCTCOUNT('Calendário'[MÊS]): nomes de mês distintos nos dias do calendário que passam no filtro de data
export function mesesNoFiltro(p, f, r = 'TDEKA') {
  const vistos = new Set();
  const d = new Date(p.cal.ini + 'T12:00:00Z');
  const fim = new Date(p.cal.fim + 'T12:00:00Z');
  while (d <= fim) {
    const iso = d.toISOString().slice(0, 10);
    if (dataOk(f, iso, r)) vistos.add(mesDe(iso));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return vistos.size;
}

function diasNoFiltro(p, f, r = 'TD') {
  let min = null, max = null;
  const d = new Date(p.cal.ini + 'T12:00:00Z');
  const fim = new Date(p.cal.fim + 'T12:00:00Z');
  while (d <= fim) {
    const iso = d.toISOString().slice(0, 10);
    if (dataOk(f, iso, r)) { min = min || iso; max = iso; }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return { min, max };
}

// Página "Finanças": cada grupo de cards com as interações do Power BI
export function pagina1(p, f) {
  const media = (v, r) => divide(v, mesesNoFiltro(p, f, r)) ?? 0;
  const meta = Number(f.meta) || 0;

  const rec = basicos(filtrar(p, f, REGRAS.receita)).receita;
  const desp = filtrar(p, f, REGRAS.despesa);
  const d = basicos(desp);
  const rel = basicos(filtrar(p, f, REGRAS.relacao));
  const g = basicos(filtrar(p, f, REGRAS.gauge));
  const limite = g.receita - meta;            // [Diferença entre receita e meta de economia]

  const porCat = new Map(), deGasto = new Set();
  for (const r of filtrar(p, f, REGRAS.distrib)) { porCat.set(r.categoria, somaCent(porCat.get(r.categoria) || 0, r.valor)); if (r.tipo === SAIDA) deGasto.add(r.categoria); }
  // categoria que saiu da lista (ou que só existe nos lançamentos) continua aparecendo: gasto não some do gráfico
  const distribuicao = [...p.listas.despesas, ...[...deGasto].filter(c => c && !p.listas.despesas.includes(c))]
    .filter(c => porCat.has(c) && porCat.get(c) !== 0)
    .map(c => ({ categoria: c, valor: porCat.get(c) }))
    .sort((a, b2) => b2.valor - a.valor);

  // no casal, o mesmo nome de gasto de cada um fica separado e com a etiqueta de quem
  const porDesc = new Map();
  for (const r of filtrar(p, f, REGRAS.top5)) {
    if (r.tipo !== SAIDA || totalDoMes(r)) continue;
    const k = `${r.quem}\u0000${r.descricao}`;
    porDesc.set(k, somaCent(porDesc.get(k) || 0, r.valor));
  }
  const top10 = [...porDesc].map(([k, valor]) => { const [quem, descricao] = k.split('\u0000'); return { descricao, quem, valor }; }).sort((a, b2) => b2.valor - a.valor).slice(0, 10);
  const top5 = top10.slice(0, 5);

  const cb = filtrar(p, f, REGRAS.cashback).reduce((s, r) => s + Math.round(r.cashback * F), 0) / F;

  return {
    receita: rec, mediaReceita: media(rec, REGRAS.receita),
    despesas: d.despesas, fixas: d.fixas, variaveis: d.variaveis,
    mediaDespesa: media(d.despesas, REGRAS.despesa), mediaFixas: media(d.fixas, REGRAS.despesa), mediaVariaveis: media(d.variaveis, REGRAS.despesa),
    pctFixas: divide(d.fixas, d.despesas), pctVariaveis: divide(d.variaveis, d.despesas),
    // % da receita que foi pros gastos filtrados (com uma categoria, quanto dela come da receita)
    pctDespesa: divide(d.despesas, rec),
    economia: rel.economia, pctEconomia: divide(rel.economia, rel.receita), mediaEconomia: media(rel.economia, REGRAS.relacao),
    gaugeReceita: g.receita, gaugeDespesas: g.despesas,
    meta, limiteGasto: limite, gastoLimite: limite - g.despesas,
    corGauge: g.despesas <= limite ? '#ffe570' : '#ba0000',   // [cor target]
    distribuicao, top5, top5Total: top5.reduce((s, t) => somaCent(s, t.valor), 0),
    top10, top10Total: top10.reduce((s, t) => somaCent(s, t.valor), 0),
    cashback: cb,
  };
}

// o ajuste das contas e o investido informado valem a partir deste ano, no app e no servidor.
// Não muda quando o ano vira, senão o acumulado some em 1º de janeiro
export const ANO_BASE = 2026;
// marca do que a IA categorizou e só espera um "confere"
export const SUGERIDA = 'categoria sugerida pela IA, confira';
export const desdeBase = p => Object.entries(p.linhas || {}).flatMap(([ano, ls]) => (Number(ano) >= ANO_BASE ? ls : []));

// Saldos: o Power BI não deixa os filtros mexerem nesses cards
export function saldos(p) {
  // dinheiro vivo não sai do banco: o ajuste da nuvem também é calculado sem ele
  const rs = desdeBase(p).filter(r => r.forma !== 'Dinheiro');
  const b = basicos(rs);
  const inv = soma(rs, r => r.categoria === 'Investimento');
  const res = soma(rs, r => r.categoria === 'Resgate');
  const ren = soma(rs, r => r.categoria === 'Rendimentos');
  const anterior = Number(p.config.saldo_inv_anterior) || 0;
  const contas = [b.receita, -b.despesas, -inv, res, ren].reduce(somaCent, p.ajuste);   // [saldo contas correntes]
  const pelosLanc = [inv, -res].reduce(somaCent, anterior);                               // [saldo investimento]
  // com a carteira lida pela Pluggy, vale o saldo de verdade (com os rendimentos)
  // sem carteira da Pluggy, o cofrinho entra estimado: aplicado pelos lançamentos + rendimentos que a leitura registrou
  const investimento = p.investimentos?.length || p.rendFora?.length ? carteira(p, pelosLanc).total : pelosLanc;
  return { contas, investimento, pelosLanc, total: somaCent(contas, investimento), fgts: Number(p.config.fgts) || 0 };
}

// o que a pessoa informou e lançou e os bancos não mostram. O saldo lido dos cofrinhos já traz o rendimento e o
// informado não, então ele volta pra conta. Com cofrinho lido, sobra de poucos reais é imposto ou arredondamento
function restoDe(p, pelosLanc) {
  const principal = (p.investimentos || []).reduce((t, a) => somaCent(t, a.investido ?? a.saldo ?? 0), 0);
  const rend = (p.rendFora || []).filter(r => r.coberto).reduce((t, r) => somaCent(t, r.valor || 0), 0);
  const resto = somaCent(somaCent(pelosLanc, -principal), rend);
  return rend && resto <= 5 ? 0 : Math.max(resto, 0);
}

// cofrinho lido do banco (o estimado pelos lançamentos tem ext_id 'cofrinho')
export const ehCofrinho = a => a.subtipo === 'Cofrinho' && a.ext_id !== 'cofrinho';

// carteira por instituição. O que a Pluggy enxerga entra com saldo e rendimento reais (os cofrinhos, só com o saldo);
// o resto é o aplicado pelos lançamentos menos o que a Pluggy já cobre, somado aos rendimentos que a leitura registrou
export function carteira(p, pelosLanc) {
  const grupos = new Map();
  for (const a of p.investimentos || []) {
    const g = grupos.get(a.instituicao) || { instituicao: a.instituicao, valor: 0, investido: 0, ativos: [] };
    g.valor = somaCent(g.valor, a.saldo || 0);
    g.investido = somaCent(g.investido, a.investido ?? a.saldo ?? 0);
    g.ativos.push(a);
    grupos.set(a.instituicao, g);
  }
  const lista = [...grupos.values()].sort((x, y) => y.valor - x.valor);
  // no casal a conta é de cada um: o que o banco mostra de uma pessoa não desconta do informado pela outra
  const restoAplicado = p.dono === 'casal' && p.porDono ? Object.values(p.porDono).reduce((t, q) => somaCent(t, restoDe(q, saldos(q).pelosLanc)), 0) : restoDe(p, pelosLanc);
  const rendFora = (p.rendFora || []).filter(r => !r.coberto && !grupos.has(r.instituicao));
  // aplicações e resgates do cofrinho vêm dos lançamentos
  const todas = Object.values(p.linhas || {}).flat();
  const doCofrinho = todas.filter(r => ['Investimento', 'Resgate'].includes(r.categoria) && /cofrinho|mercado ?pago/i.test(r.descricao || ''));
  const movs = doCofrinho.map(r => ({ data: r.data, tipo: r.categoria === 'Resgate' ? 'SELL' : 'BUY', valor: r.valor })).sort((a, b) => b.data.localeCompare(a.data));
  // cofrinhos que o banco mandou: o que já renderam está no saldo, aqui é só pra mostrar
  let cofrinhoMp = null;
  for (const g of lista) if (g.ativos.some(ehCofrinho)) {
    g.cofrinhos = true;
    // no casal o banco vem com o nome de quem é
    g.rendLido = (p.rendFora || []).filter(r => r.coberto && r.instituicao.split(' · ')[0] === g.instituicao).reduce((t, r) => somaCent(t, r.total || 0), 0);
    if (/mercado ?pago/i.test(g.instituicao)) { cofrinhoMp = g; g.movs = movs; }
  }
  if (restoAplicado > 0.5 || rendFora.length) {
    const temMp = !cofrinhoMp && desdeBase(p).some(r => r.categoria === 'Investimento' && /mercado ?pago/i.test(r.descricao || ''));
    const nome = rendFora[0]?.instituicao || (temMp ? 'Mercado Pago' : 'Outros investimentos');
    // valor: rendimentos depois de a pessoa dizer quanto tinha (entram no saldo); total: tudo que a leitura já viu (só pra mostrar)
    const rend = rendFora.reduce((t, r) => somaCent(t, r.valor || 0), 0);
    const rendLido = rendFora.reduce((t, r) => somaCent(t, r.total ?? r.valor ?? 0), 0);
    const aplicado = Math.max(restoAplicado, 0), saldo = somaCent(aplicado, rend);
    // o cofrinho estimado vira um ativo como os outros
    const taxaTxt = doCofrinho.map(r => (r.descricao || '').match(/(\d+(?:[.,]\d+)?)\s*%\s*(?:do\s*)?CDI/i)).find(Boolean);
    const taxa = taxaTxt ? Number(taxaTxt[1].replace(',', '.')) : Number(String(p.config?.cdi_percentual || '').replace(',', '.')) || null;
    const ehMp = temMp || /mercado ?pago/i.test(nome);
    const ativo = { ext_id: 'cofrinho', instituicao: nome, nome: ehMp ? 'Cofrinho Mercado Pago' : 'Outros investimentos', subtipo: ehMp ? 'Cofrinho' : null, codigo: null,
      saldo, investido: aplicado, taxa, indexador: taxa ? 'CDI' : null, vencimento: null, movs: cofrinhoMp ? [] : movs, rendDesde: rendFora.length ? true : null, rendLido };
    lista.push({ instituicao: nome, valor: saldo, investido: aplicado, ativos: [ativo], estimado: true, rendLido });
  }
  const total = lista.reduce((t, g) => somaCent(t, g.valor), 0);
  // o ganho mostrado do cofrinho é o que a leitura já viu render, mesmo antes da data em que a pessoa informou o saldo
  const ganho = lista.reduce((t, g) => somaCent(t, g.estimado ? Math.max(g.rendLido || 0, somaCent(g.valor, -g.investido)) : somaCent(somaCent(g.valor, -g.investido), g.rendLido || 0)), 0);
  return { total, ganho, lista };
}

// Gráficos por mês da página 1 (evolução, combo e economia), cada um com as suas interações
export function seriesMensais(p, f, r) {
  const meses = [];
  for (let m = 1; m <= 12; m++) {
    const rs = p.atual.filter(x => x.data && mesDe(x.data) === m && linhaOk(f, x, r));
    if (!rs.length) continue;
    meses.push({ mes: m, ...basicos(rs) });
  }
  return meses;
}

// "Investimento por mês": a linha do tempo não mexe; menu e cliques sim
export function aportesMes(p, f = filtrosVazios()) {
  const ultimo = p.ultimoMes ?? mesDe(p.cal.fim);
  const meses = [];
  const rs = filtrar(p, f, REGRAS.aportes);
  for (let m = 1; m <= ultimo; m++) {
    meses.push({ mes: m, valor: aportes(rs.filter(r => r.data && mesDe(r.data) === m)) });
  }
  const total = meses.reduce((s, x) => somaCent(s, x.valor), 0);
  return { meses, total, media: divide(total, ultimo) ?? 0 };   // [aportes média]: divide pelo mês do último dia do calendário
}

// Página "Análise": ano atual contra o anterior. No Power BI essa página não tem menu,
// então nada filtra (os filtros de lá ficam escondidos e vazios)
export function pagina2(p) {
  const despesas = [];
  const aportesMes2 = [];
  for (let m = 1; m <= 12; m++) {
    const doMes = rs => rs.filter(r => r.data && mesDe(r.data) === m);
    const ant = doMes(p.anterior), atu = doMes(p.atual);
    const dAnt = soma(ant, r => r.tipo === SAIDA);
    const dAtu = soma(atu, r => r.tipo === SAIDA);
    if (dAnt || dAtu) despesas.push({ mes: m, anterior: dAnt || null, atual: dAtu || null });
    if (ant.length || atu.length) aportesMes2.push({ mes: m, anterior: ant.length ? aportes(ant) : null, atual: atu.length ? aportes(atu) : null });
  }
  const total = somaCent(aportes(p.anterior), aportes(p.atual));
  // [aportes média total]: meses entre o primeiro e o último dia do calendário
  const { min, max } = diasNoFiltro(p, filtrosVazios());
  const qtd = min ? (Number(max.slice(0, 4)) - Number(min.slice(0, 4))) * 12 + mesDe(max) - mesDe(min) + 1 : 0;
  return { despesas, aportes: aportesMes2, total, media: divide(total, qtd) ?? 0 };
}

export function motivo(p, ano, mes) {
  const m = p.motivos.find(x => Number(x.ano) === ano && Number(x.mes) === mes);
  return m && m.motivo && m.motivo.trim() ? m.motivo.trim() : 'Nenhuma observação';
}

// formatos
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brl0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
export const moeda = v => (v == null ? '' : brl.format(v));
export const moedaInteira = v => (v == null ? '' : brl0.format(v));
export const pct = v => (v == null ? '' : `${Math.round(v * 100)}%`);
export const numero = v => (v == null ? '' : new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v));
// eixo do Power BI em "Mil": R$ 5 Mil, R$ 0 Mil, -R$ 5 Mil
export function mil(v) {
  if (v == null) return '';
  return `${v < 0 ? '-' : ''}R$ ${(Math.abs(v) / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} Mil`;
}
export function anoMes(ano, mes) { return `${MESES_CURTOS[mes - 1]}/${ano}`; }

// previsão pro fim do mês: o saldo de hoje menos as contas fixas que saíram no mês passado e ainda não
// apareceram neste. Lançamento com data futura já está no saldo, então conta como pago
const chaveFixa = d => String(d || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\(.*?\)/g, '').replace(/[-–]?\s*fixo\b/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
export function contasFixasPendentes(P, hoje = new Date()) {
  const ymDe = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const atual = ymDe(hoje), anterior = ymDe(new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1));
  const todas = Object.values(P.linhas || {}).flat();
  const grupo = ym => {
    const g = new Map();
    for (const l of todas) {
      if (l.tipo !== 'SAÍDA' || !/fixo/i.test(l.descricao) || totalDoMes(l) || !l.data?.startsWith(ym)) continue;
      const k = chaveFixa(l.descricao), x = g.get(k) || { nome: l.descricao.replace(/\s*-\s*fixo\b/i, '').trim(), total: 0, n: 0, dia: l.data.slice(8), quem: l.quem };
      x.total += l.valor || 0; x.n++; g.set(k, x);
    }
    return g;
  };
  const antes = grupo(anterior), agora = grupo(atual), faltam = [];
  for (const [k, x] of antes) {
    const pagos = agora.get(k)?.n || 0;
    if (pagos >= x.n) continue;
    faltam.push({ nome: x.nome, quem: x.quem, valor: Math.round(x.total * (x.n - pagos) / x.n * 100) / 100, dia: x.dia });
  }
  return faltam.sort((a, b) => a.dia.localeCompare(b.dia));
}

// quanto a carteira rendeu no mês: rendimento acumulado de hoje menos o do último retrato do mês passado
// (ou o primeiro deste mês, enquanto não há retrato anterior), mais os rendimentos registrados do cofrinho
export function rendeuNoMes(p, hoje = hojeIso()) {
  const ini = `${hoje.slice(0, 7)}-01`;
  const porDia = new Map();
  for (const x of p.investHist || []) if (x.ganho != null) porDia.set(x.dia, somaCent(porDia.get(x.dia) || 0, x.ganho));
  const dias = [...porDia.keys()].sort();
  const ult = dias.at(-1);
  const base = dias.filter(d => d < ini).at(-1) || dias.find(d => d >= ini);
  let valor = 0, desde = null;
  if (ult && base && ult !== base) { valor = somaCent(porDia.get(ult), -porDia.get(base)); desde = base >= ini ? base : null; }
  const fora = Number(p.rendForaMes?.valor) || 0;
  if (fora) { valor = somaCent(valor, fora); if (!desde && !(base && base < ini)) desde = p.rendForaMes.desde; }
  if (!valor && !(ult && base && ult !== base)) return null;
  return { valor, desde };
}

// ---------- dia do salário ----------
// regra guardada em config.salario_dia: { tipo: 'ultimo' | 'ultimo_util' | 'dia' | 'util' | 'quinzenal' | 'cada14', dia, n, base }
const FERIADOS = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];
const dataLocal = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const ehUtil = d => d.getDay() !== 0 && d.getDay() !== 6 && !FERIADOS.includes(dataLocal(d).slice(5));
function antesUtil(d) { const x = new Date(d); while (!ehUtil(x)) x.setDate(x.getDate() - 1); return x; }

export function lerRegraSalario(v) {
  if (!v) return null;
  try { const r = typeof v === 'string' ? JSON.parse(v) : v; return r && r.tipo ? r : null; } catch { return null; }
}

// datas de pagamento de um mês (ano, mes 0-11)
function pagamentosDoMes(r, ano, mes) {
  const ultimo = new Date(ano, mes + 1, 0);
  if (r.tipo === 'ultimo') return [ultimo];
  if (r.tipo === 'ultimo_util') return [antesUtil(ultimo)];
  if (r.tipo === 'dia') return [antesUtil(new Date(ano, mes, Math.min(Number(r.dia) || 1, ultimo.getDate())))];
  if (r.tipo === 'util') {
    let k = 0;
    for (let d = 1; d <= ultimo.getDate(); d++) { const x = new Date(ano, mes, d); if (ehUtil(x) && ++k === (Number(r.n) || 5)) return [x]; }
    return [ultimo];
  }
  if (r.tipo === 'quinzenal') return [antesUtil(new Date(ano, mes, 15)), antesUtil(ultimo)];
  return [];
}

// próximo dia de pagamento a partir de hoje (hoje conta, se for o dia)
export function proximoSalario(regra, hoje = new Date()) {
  const r = lerRegraSalario(regra);
  if (!r) return null;
  const h = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  if (r.tipo === 'cada14' && /^\d{4}-\d{2}-\d{2}$/.test(r.base || '')) {
    const b = new Date(`${r.base}T00:00:00`);
    const passos = Math.max(0, Math.ceil((h - b) / (14 * 864e5)));
    return new Date(b.getFullYear(), b.getMonth(), b.getDate() + passos * 14);
  }
  for (let i = 0; i < 3; i++) {
    const ds = pagamentosDoMes(r, h.getFullYear(), h.getMonth() + i).filter(d => d >= h);
    if (ds.length) return ds[0];
  }
  return null;
}

// previsão do mês: no ritmo dos últimos 3 meses fechados, quanto ainda vai sair até o fim do mês (pro gráfico)
// e quanto sobra na conta até o próximo salário (pro painel). faltam: as contas fixas que ainda não saíram, com previsto e forma
const credito = r => /cr[eé]dito/i.test(r.forma || '');
const INVEST = new Set(['Investimento', 'Resgate', 'Rendimentos']);
export function previsaoMes(p, { hoje = new Date(), faltam = [], cartoes = [] } = {}) {
  const h = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const ym = iso(h).slice(0, 7), fimMes = new Date(h.getFullYear(), h.getMonth() + 1, 0);
  const ini3 = new Date(h.getFullYear(), h.getMonth() - 3, 1), fim3 = new Date(h.getFullYear(), h.getMonth(), 0);
  const dias3 = Math.round((fim3 - ini3) / 864e5) + 1;
  const todas = Object.values(p.linhas || {}).flat();
  const variavel = r => r.tipo === SAIDA && !INVEST.has(r.categoria) && !fixo(r);
  const tres = todas.filter(r => r.data >= iso(ini3) && r.data <= iso(fim3) && variavel(r));
  // só conta o ritmo se tem histórico de verdade nos 3 meses
  const temHistorico = new Set(tres.map(r => r.data.slice(0, 7))).size >= 2;
  const ritmoDia = temHistorico ? soma(tres, () => true) / dias3 : 0;
  const ritmoBancoDia = temHistorico ? soma(tres, r => !credito(r) && r.forma !== 'Dinheiro') / dias3 : 0;
  const diasRestantes = Math.round((fimMes - h) / 864e5);
  const jaSaiu = soma(todas.filter(r => r.data.startsWith(ym)), r => r.tipo === SAIDA && !INVEST.has(r.categoria));
  const fixasFaltam = faltam.reduce((s, x) => s + Math.round(x.valor * F), 0) / F;
  const projecaoDespesas = Math.round((jaSaiu + fixasFaltam + ritmoDia * diasRestantes) * 100) / 100;
  // até o salário (ou o fim do mês): saldo das contas menos fixas fora do cartão, faturas que vencem e o ritmo no débito e Pix
  const sal = proximoSalario(p.config?.salario_dia, hoje);
  const alvo = sal && sal <= new Date(h.getFullYear(), h.getMonth() + 1, 15) ? new Date(sal.getFullYear(), sal.getMonth(), sal.getDate() - 1) : fimMes;
  const dAlvo = Math.max(0, Math.round((alvo - h) / 864e5));
  const fixasConta = faltam.filter(x => !credito(x) && (!x.previsto || x.previsto <= iso(alvo))).reduce((s, x) => s + Math.round(x.valor * F), 0) / F;
  const faturas = cartoes.filter(c => c.vencimento && c.vencimento >= iso(h) && c.vencimento <= iso(alvo)).reduce((s, c) => s + Math.round((Number(c.fatura) || 0) * F), 0) / F;
  const ritmo = Math.round(ritmoBancoDia * dAlvo * 100) / 100;
  const contas = saldos(p).contas;
  return {
    ym, ritmoDia: Math.round(ritmoDia * 100) / 100, diasRestantes, jaSaiu, fixasFaltam, projecaoDespesas, temHistorico,
    ate: iso(alvo), porSalario: !!sal && alvo !== fimMes, dias: dAlvo,
    saldo: Math.round((contas - fixasConta - faturas - ritmo) * 100) / 100, partes: { contas, fixas: fixasConta, faturas, ritmo, ritmoDia: Math.round(ritmoBancoDia * 100) / 100 },
  };
}
