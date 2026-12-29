import { ANO_BASE } from './calc.js';

// O que a outra pessoa do casal enxerga dos lançamentos de alguém.
// Regra: nada que deixe descobrir um valor escondido por posição (maiores gastos), categoria ou subtração

// linha que junta o mês inteiro de quem deixou tudo borrado (o painel não lista nem ranqueia)
export const TOTAL_MES = '[total do mês]';
const INVEST = new Set(['Investimento', 'Resgate', 'Rendimentos']);
const cent = v => Math.round((Number(v) || 0) * 100);

// mesmo efeito que o card Contas dá pra cada linha (calc.saldos): o saldo continua batendo sem a linha
function efeito([, categoria, tipo, forma, , valor]) {
  if (forma === 'Dinheiro') return 0;
  const v = cent(valor);
  let e = tipo === 'ENTRADA' ? v : tipo === 'SAÍDA' ? -v : 0;
  if (categoria === 'Investimento') e -= v;
  else if (categoria === 'Resgate' || categoria === 'Rendimentos') e += v;
  return e;
}

// último dia do mês dois meses depois: dá tempo da compra no cartão fechar e a fatura ser paga
export function fimDaJanela(data) {
  const [a, m] = data.split('-').map(Number);
  return new Date(Date.UTC(a, m + 2, 0)).toISOString().slice(0, 10);
}

// não dá pra esconder um cofrinho só, e o nome dele pode entregar uma surpresa: a outra pessoa não recebe nenhum
// e continua vendo o investido estimado pelos lançamentos
export function semCofrinhos(d) {
  d.investimentos = (d.investimentos || []).filter(x => x.subtipo !== 'Cofrinho');
  d.rendFora = (d.rendFora || []).map(r => ({ ...r, coberto: 0 }));
}

// lançamentos marcados como "esconder de": somem de tudo. O efeito deles vai pro ajuste de saldo,
// e enquanto um deles é recente os saldos, cartões e faturas da pessoa ficam borrados (o banco já desconta a compra)
export function semPrivados(d, hoje) {
  const { linhas = [], ext = [] } = d.privados || {};
  delete d.privados;
  if (!linhas.length) return d;
  const fora = new Map();
  for (const [ano, i] of linhas) (fora.get(String(ano)) || fora.set(String(ano), new Set()).get(String(ano))).add(i);
  const tirados = [], anos = {};
  for (const [ano, ls] of Object.entries(d.anos || {})) {
    const f = fora.get(String(ano));
    anos[ano] = f ? ls.filter((r, i) => (f.has(i) ? (tirados.push(r), false) : true)) : ls;
  }
  d.anos = anos;
  // o app conta o saldo do ano base até hoje (calc.saldos)
  const soma = tirados.filter(r => r[0] && r[0] <= hoje && Number(r[0].slice(0, 4)) >= ANO_BASE).reduce((t, r) => t + efeito(r), 0);
  d.ajuste = [...(d.ajuste || [])];
  // junto com o ajuste que já existe. Sem nenhum, o valor escondido sairia inteiro, então o saldo fica sem esse desconto
  if (d.ajuste.length) d.ajuste[0] = { ...d.ajuste[0], valor: Math.round(((Number(d.ajuste[0].valor) || 0) + soma / 100) * 1e4) / 1e4 };
  // compra de cartão entra com um id montado pela compra (pluggy.js)
  const doPrivado = t => ext.some(e => e === String(t.tx_id) || e.startsWith(`${t.tx_id}`)
    || e.startsWith(`cc:${String(t.cartao_id).slice(0, 8)}:${t.data}:${Math.abs(cent(t.valor))}:`));
  d.cartaoTx = (d.cartaoTx || []).filter(t => !doPrivado(t));
  const ate = tirados.map(r => fimDaJanela(r[0] || hoje)).sort().at(-1);
  if (ate && ate >= hoje) {
    d.saldosOcultos = { ate };
    d.bancos = [];
    d.cartoes = [];
    d.faturas = [];
    d.cartaoTx = [];
    d.ajuste = d.ajuste.map(a => ({ ...a, saldo_real: null }));
  }
  return d;
}

// quem deixou os lançamentos borrados: a outra pessoa vê só o total do mês (gasto fixo, variável e entradas).
// Investimento também vira total do mês, mas guarda o que as contas do cofrinho leem no texto (Mercado Pago e o % do CDI)
export function soTotais(d, nome, hoje) {
  delete d.privados;
  // os nomes das categorias e formas da pessoa também contam no que ela gasta: o app usa as padrão
  if (d.config) { const { lista_despesas, lista_entradas, lista_formas, cashback_formas, ...config } = d.config; d.config = config; }
  const anos = {};
  for (const [ano, ls] of Object.entries(d.anos || {})) {
    const grupos = new Map();
    for (const r of ls) {
      const [data, categoria, tipo, forma, descricao, valor, cashback] = r;
      if (!data) continue;
      const ym = data.slice(0, 7), futuro = data > hoje;
      const inv = INVEST.has(categoria);
      const fixo = !inv && tipo === 'SAÍDA' && /fixo/i.test(descricao || '');
      const mp = inv && /cofrinho|mercado ?pago/i.test(descricao || '');
      const cat = inv ? categoria : tipo === 'ENTRADA' ? `Entradas de ${nome}` : `Gastos de ${nome}`;
      const vivo = forma === 'Dinheiro' ? 'Dinheiro' : '';
      const k = [ym, futuro, cat, tipo, vivo, fixo, mp].join('|');
      const g = grupos.get(k) || { ym, futuro, cat, tipo, vivo, fixo, mp, taxa: '', valor: 0, cashback: 0, data };
      g.valor += cent(valor);
      g.cashback += cent(cashback);
      if (futuro && data < g.data) g.data = data;
      if (mp && !g.taxa) g.taxa = (String(descricao).match(/\d+(?:[.,]\d+)?\s*%\s*(?:do\s*)?CDI/i) || [''])[0];
      grupos.set(k, g);
    }
    // passado vai pro dia 1 do mês (não entrega o dia de cada compra); parcela futura continua no futuro
    const texto = g => TOTAL_MES + (g.fixo ? ' - fixo' : '') + (g.mp ? ` · cofrinho Mercado Pago${g.taxa ? ` ${g.taxa}` : ''}` : '');
    anos[ano] = [...grupos.values()].filter(g => g.valor)
      .map(g => [g.futuro ? g.data : `${g.ym}-01`, g.cat, g.tipo, g.vivo, texto(g), g.valor / 100, g.cashback / 100])
      .sort((a, b) => a[0].localeCompare(b[0]));
  }
  d.anos = anos;
  d.cartaoTx = [];
  d.revisar = 0;
  d.oculto = true;
  return d;
}

// mesma ideia na lista de lançamentos: some o privado; com tudo borrado, nenhum lançamento sai
export function listaPraOutra(lancamentos, alheio) {
  if (alheio) return [];
  return lancamentos.filter(l => !l.privado);
}
