// Porte do financas/processamento.py: decide o que vira lançamento, com qual categoria e forma.
// Mantido igual ao Python de propósito (o teste de paridade roda os dois e compara)
import { normalizar, nomeLimpo, chave, parecePessoa, primeiroDia, proximoMes, difDias, dia } from './texto.js';

// termos das regras normalizados uma vez só (a nuvem tem pouco tempo de CPU por execução)
const termosNorm = new Map();
const norm = t => { let v = termosNorm.get(t); if (v === undefined) { v = normalizar(t); termosNorm.set(t, v); } return v; };
const contem = (textoNorm, termos) => (termos || []).some(t => textoNorm.includes(norm(t)));
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const titulo = s => s.toLowerCase().replace(/(^|[^a-z])([a-z])/g, (m, a, b) => a + b.toUpperCase());
const capitalizar = s => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s);

export function competencia(d, corte = 25, inicio = 5) {
  // lançamento de fim de mês conta pro mês seguinte, quando a conta usa esse hábito (cfg.competencia)
  if (corte && dia(d) >= corte) return proximoMes(d);
  if (dia(d) <= inicio) return primeiroDia(d);
  return d;
}

export function formaPagamento(tx) {
  const n = tx.norm, inst = normalizar(tx.instituicao), tipo = normalizar(tx.tipo_mp);
  if (n.includes('BOLETO') || tipo.includes('BOLETO') || tx.detail.includes('boleto')) return 'Boleto';
  if (tx.kind === 'saving') return 'Débito';
  if (inst === 'INFINITEPAY' && tx.eh_pagamento_cartao) return 'InfinitePay Crédito';
  if (tx.detail === 'cartao_credito') return 'Crédito';
  if (tx.detail.includes('pix') || tipo.includes('PIX') || n.startsWith('PIX')) return 'Pix';
  if (tx.detail === 'cartao') return 'Débito';
  if (tx.kind === 'transfer') return 'Pix';
  return 'Débito';
}

// fixos

export function casaFixo(f, tx, estrito) {
  if (!tx.saida || !contem(tx.norm, f.contem)) return false;
  if (f.instituicao && normalizar(f.instituicao) !== normalizar(tx.instituicao)) return false;
  if (!estrito && f.excluir_qualquer_valor) return true;
  const valores = [Number(f.valor), ...(f.valores_anteriores || []).map(Number)];
  return valores.some(v => Math.abs(tx.abs - v) <= Number(f.tolerancia ?? 1.0));
}

export const fixoDaTransacao = (cfg, tx, estrito = false) => cfg.fixos.find(f => casaFixo(f, tx, estrito)) || null;

// gastos fixos lançados no dia 1 do mês atual. jaLancados: chaves "AAAA-MM|nome"; descricoesNoMes: descrições normalizadas já no mês
export function lancamentosFixos(cfg, descricoesNoMes, jaLancados, hoje) {
  const mes = primeiroDia(hoje);
  if (mes < primeiroDia(cfg.data_inicial)) return [];
  const chaveMes = mes.slice(0, 7), novos = [];
  for (const f of cfg.fixos) {
    if (!f.lancar || !f.lancamento || cfg.naoLancar?.has(f.nome) || (f.inicio && chaveMes < f.inicio)) continue;
    const lc = f.lancamento;
    if (jaLancados.has(`${chaveMes}|${f.nome}`) || descricoesNoMes.has(normalizar(lc.descricao))) continue;
    novos.push(lanc(mes, lc.categoria, lc.forma, lc.descricao, Number(lc.valor ?? f.valor), [], '', false, `fixo:${chaveMes}|${f.nome}`, { fonte: 'fixo' }));
  }
  return novos;
}

function lanc(data, categoria, forma, descricao, valor, origem = [], tituloExtrato = '', revisar = false, motivo = '', extra = {}) {
  return { data, categoria, forma, descricao, valor, origem, titulo_extrato: tituloExtrato, revisar, motivo, chave: '', fonte: 'regra', opcoes: [], grupo: '', parcela: null, ...extra };
}

export const doTitular = (cfg, tx) => cfg.titular.some(n => tx.norm.includes(normalizar(n)));

function regraPergunta(cfg, tx) {
  // a primeira regra que bate, se ela pede pra perguntar mesmo assim (ex: iFood: "o que foi?")
  for (const r of cfg.regras) if (contem(tx.norm, r.contem)) return r.perguntar ? r : null;
  return null;
}

const somarMeses = (d, n) => { for (let i = 0; i < n; i++) d = proximoMes(d); return d; };

// pagamento do cartão no extrato da conta: "PAGAMENTO CARTAO CREDITO", "PAGAMENTO DE CONTA SANTANDER SX MASTER"
export function pagaCartao(n) {
  return /PAG(AMENTO|TO)\s+(DE\s+)?(CARTAO|CART\b|CC\b)/.test(n) || /PAG(AMENTO|TO)\s+(DE\s+)?CONTA\b.*\b(MASTER|VISA|ELO|AMEX|CARTAO)\b/.test(n);
}

// compra parcelada: a 1ª entra na data da compra e as outras no dia 1 dos meses seguintes
function parcelasSeguintes(lc, tx) {
  const [k, n] = tx.parcela;
  const base = lc.descricao.replace(/\s*\(\d+\/\d+\)$/, '');
  lc.descricao = `${base} (${k}/${n})`; lc.grupo = tx.id; lc.parcela = [k, n];
  const out = [];
  for (let i = k + 1; i <= n; i++) {
    out.push(lanc(somarMeses(primeiroDia(tx.data), i - k), lc.categoria, lc.forma, `${base} (${i}/${n})`, lc.valor, [`${tx.id}#${i}`], lc.titulo_extrato, false, '', { fonte: 'parcela', grupo: tx.id, parcela: [i, n] }));
  }
  return out;
}

// regras gerais: lugares comuns no Brasil, iguais pra todas as contas. Vêm depois das regras da pessoa
// (o que ela ensinou vale mais) e não ficam copiadas na config de ninguém, então melhorar aqui chega em todo mundo
const pergCompra = { perguntar: true, pergunta: 'O que você comprou?' };
export const REGRAS_GERAIS = [
  { contem: ['IFOOD CLUB'], categoria: 'Alimentação', descricao: 'ifood club - assinatura' },
  { contem: ['IFOOD', 'IFD*'], categoria: 'Alimentação', descricao: 'ifood', perguntar: true, pergunta: 'O que foi esse iFood?' },
  { contem: ['MCDONALD', 'MC DONALD', 'ARCOS DOURADOS'], categoria: 'Alimentação', descricao: 'mc donalds' },
  { contem: ['SUPERMERC', 'ATACAD', 'ASSAI', 'CARREFOUR', 'GIASSI', 'CONDOR', 'ANGELONI', 'BISTEK', 'KOMPRAO'], categoria: 'Alimentação', descricao: 'mercado' },
  { contem: ['PANIFICADORA', 'PADARIA'], categoria: 'Alimentação', descricao: 'padaria' },
  { contem: ['ACAI'], categoria: 'Alimentação', descricao: 'açaí' },
  { contem: ['AUTO POSTO', 'AUTOPOSTO', 'POSTO ', 'COMBUSTIV', 'SHELL', 'IPIRANGA'], categoria: 'Transporte', descricao: 'gasolina' },
  { contem: ['UBER', '99APP', '99 TECNOLOGIA'], categoria: 'Transporte', descricao: 'uber' },
  { contem: ['ESTACIONAMENTO', 'ESTAPAR'], categoria: 'Transporte', descricao: 'estacionamento' },
  { contem: ['DROGARIA', 'FARMACIA', 'PANVEL', 'DROGA RAIA', 'DROGASIL', 'PAGUE MENOS'], categoria: 'Saúde / higiene', descricao: 'farmácia' },
  { contem: ['NETFLIX', 'SPOTIFY', 'DISNEY', 'PRIME VIDEO', 'HBO MAX', 'YOUTUBE PREMIUM', 'GLOBOPLAY'], categoria: 'Lazer', descricao: 'streaming' },
  { contem: ['INGRESSO.COM', 'CINEMARK', 'CINEPOLIS'], categoria: 'Lazer', descricao: 'cinema' },
  { contem: ['BYTEDANCE', 'TIKTOK'], categoria: 'Bem-estar / shopping', descricao: 'compra - tiktok shop', ...pergCompra },
  { contem: ['MERCADOLIVRE', 'MERCADO LIVRE'], categoria: 'Bem-estar / shopping', descricao: 'compra - mercado livre', ...pergCompra },
  { contem: ['SHOPEE'], categoria: 'Bem-estar / shopping', descricao: 'compra - shopee', ...pergCompra },
  { contem: ['AMAZON', 'SHEIN', 'ALIEXPRESS', 'TEMU', 'MAGALU', 'AMERICANAS'], categoria: 'Bem-estar / shopping', descricao: 'compra online', ...pergCompra },
];
function regraConfig(cfg, tx) {
  for (const r of [...(cfg.regras || []), ...(cfg.regras_gerais === false ? [] : REGRAS_GERAIS)]) {
    if (contem(tx.norm, r.contem)) return [r.categoria, r.descricao.replace('{nome}', nomeLimpo(tx.titulo).toLowerCase())];
  }
  return null;
}

function parProprio(cfg, tx, todas) {
  // transferência sem nome (ex: "ENVIO PIX" do BMG) que caiu em outra conta do titular
  return todas.find(o => o.id !== tx.id && o.valor === -tx.valor && Math.abs(difDias(o.data, tx.data)) <= 3
    && doTitular(cfg, o) && normalizar(o.instituicao) !== normalizar(tx.instituicao)) || null;
}

function estorno(tx, candidatas, usados) {
  const k = chave(tx.titulo);
  if (!k) return null;
  return candidatas.find(o => !usados.has(o.id) && o.id !== tx.id && o.valor === -tx.valor && chave(o.titulo) === k
    && Math.abs(difDias(o.data, tx.data)) <= 3) || null;
}

// Pix de ida e volta: mandou e recebeu o mesmo valor da mesma pessoa em poucos dias. Nenhum dos dois entra
const DIAS_IDA_VOLTA = 5;
const SO_TIPO = new Set(['PIX', 'TRANSFERENCIA', 'TRANSF', 'RECEBIDA', 'RECEBIDO', 'ENVIADA', 'ENVIADO', 'TED', 'DOC', 'DE', 'DA', 'DO', 'DOS', 'DAS', 'E', 'PARA']);
const pessoa = t => new Set(nomeLimpo(t).split(' ').filter(p => p && !SO_TIPO.has(p) && p.length > 1));
function mesmaPessoa(a, b) {
  const pa = pessoa(a), pb = pessoa(b);
  const comum = [...pa].filter(x => pb.has(x));
  const contido = (x, y) => [...x].every(v => y.has(v));
  return comum.length >= 2 || (comum.length > 0 && (contido(pa, pb) || contido(pb, pa)));
}

export function paresIdaEVolta(cfg, txs, dias = DIAS_IDA_VOLTA) {
  const vistos = new Set(), cands = [];
  for (const t of txs) {
    let pix = t.eh_transferencia || (!t.eh_pagamento_cartao && t.kind !== 'payment' && parecePessoa(t.titulo));
    pix = pix && !['saving', 'release', 'investment'].includes(t.kind) && !movimentoCofrinho(t) && !fixoDaTransacao(cfg, t);
    if (vistos.has(t.id) || !pix || doTitular(cfg, t) || t.abs <= cfg.valor_minimo || !pessoa(t.titulo).size) continue;
    vistos.add(t.id); cands.push(t);
  }
  const saidas = cands.filter(t => t.saida).sort((a, b) => cmp(a.data, b.data) || cmp(a.id, b.id));
  const entradas = cands.filter(t => !t.saida);
  const usados = new Set(), pares = [];
  for (const s of saidas) {
    let melhor = null;
    for (const e of entradas) {
      if (usados.has(e.id) || Math.abs(e.abs - s.abs) >= 0.005 || Math.abs(difDias(e.data, s.data)) > dias || !mesmaPessoa(s.titulo, e.titulo)) continue;
      const k = [Math.abs(difDias(e.data, s.data)), e.id];
      if (!melhor || k[0] < melhor.k[0] || (k[0] === melhor.k[0] && k[1] < melhor.k[1])) melhor = { e, k };
    }
    if (melhor) { usados.add(melhor.e.id); pares.push([s, melhor.e]); }
  }
  return pares;
}

function textoIdaVolta(saida) {
  const nome = nomeLimpo(saida.titulo).split(' ').slice(0, 2).map(capitalizar).join(' ');
  return `ida e volta com ${nome}: R$ ${saida.abs.toFixed(2)} enviado e recebido de volta, não entra na planilha`;
}

function movimentoCofrinho(tx) {
  // perna interna do cofrinho do Mercado Pago (o resgate/depósito já entra pela outra perna)
  if (normalizar(tx.instituicao) !== 'MERCADO PAGO') return null;
  if (tx.norm === 'DINHEIRO RETIRADO' || tx.norm === 'DINHEIRO RESERVADO') return 'movimento interno do cofrinho (o resgate/depósito já é lançado pela outra perna)';
  if (tx.norm === 'RENDIMENTOS') return 'rendimento que fica no cofrinho';
  return null;
}

// txs: todas as transações lidas (objetos de transacao()); jaProcessados: Set de ids; aprendizado: { chave: {categoria, descricao, descricao_ia, origem} }
export function processar(cfg, txs, jaProcessados, aprendizado, hoje) {
  const res = { ida_volta: [], lancamentos: [], ignoradas: [], nao_lancadas: [], adiadas: [], para_ia: [], duplicadas: [] };
  res.ida_volta = paresIdaEVolta(cfg, txs);
  const parDe = new Map();
  for (const [s, e] of res.ida_volta) { parDe.set(s.id, e); parDe.set(e.id, s); }
  const novas = txs.filter(t => !jaProcessados.has(t.id) && t.data >= cfg.data_inicial).sort((a, b) => cmp(a.data, b.data) || cmp(a.id, b.id));
  const usados = new Set();
  const ignora = (tx, m) => res.ignoradas.push([tx, m]);

  for (const tx of novas) {
    if (usados.has(tx.id)) continue;
    const n = tx.norm, tipo = normalizar(tx.tipo_mp);
    if (tx.abs <= cfg.valor_minimo) { ignora(tx, `valor até R$ ${cfg.valor_minimo.toFixed(2)}`); continue; }
    if (n.includes('CASHBACK')) { ignora(tx, 'cashback'); continue; }
    if (tx.kind === 'investment' && (tx.detail === 'asset_management' || n.includes('RENTAB'))) { ignora(tx, 'rendimento automático da conta'); continue; }
    const cofre = movimentoCofrinho(tx);
    if (cofre) { ignora(tx, cofre); continue; }
    const f = fixoDaTransacao(cfg, tx);
    if (f) { ignora(tx, `gasto fixo ${f.nome}${f.lancar ? ' (lançado no dia 1)' : ''}`); continue; }
    if (n.includes('PAGTO ANTEC') || n.includes('FATURA') || tipo.includes('FATURA') || pagaCartao(n)) { ignora(tx, 'pagamento de fatura de cartão'); continue; }
    if (tx.detail === 'cartao_credito' && !tx.saida) { ignora(tx, 'crédito no cartão (pagamento da fatura ou estorno)'); continue; }
    if (tx.parcela && tx.parcela[1] > 1 && tx.parcela[0] > 1) { ignora(tx, `parcela ${tx.parcela[0]}/${tx.parcela[1]}: já lançada junto com a 1ª`); continue; }

    const sal = salarioDe(cfg, tx, txs);
    if (sal) { res.lancamentos.push(sal); continue; }
    if (tx.eh_transferencia && doTitular(cfg, tx)) {
      if (contem(n, cfg.excecoes_propria)) {
        if (tx.saida) res.lancamentos.push(lanc(tx.data, 'Outros', formaPagamento(tx), `transferência para ${titulo(nomeLimpo(tx.titulo))}`, tx.abs, [tx.id], tx.titulo, true, 'transferência própria para conta da exceção'));
        else res.nao_lancadas.push([tx, 'transferência própria']);
      } else ignora(tx, 'transferência entre contas próprias');
      continue;
    }
    if (parDe.has(tx.id)) {
      const s = tx.saida ? tx : parDe.get(tx.id);
      ignora(tx, textoIdaVolta(s)); continue;
    }
    if (tx.eh_transferencia && !nomeLimpo(tx.titulo).replace(/PIX/g, '').trim()) {
      const par = parProprio(cfg, tx, txs);
      if (par) { ignora(tx, `transferência própria (${par.instituicao})`); continue; }
      if (difDias(hoje, tx.data) <= 2) { res.adiadas.push(tx); continue; }
    }
    const est = estorno(tx, novas, usados);
    if (est) {
      usados.add(tx.id); usados.add(est.id);
      ignora(tx, 'estornado / devolvido'); ignora(est, 'estorno'); continue;
    }
    if (tx.valor > 0) {
      const lc = entrada(tx, cfg);
      if (lc) res.lancamentos.push(lc); else res.nao_lancadas.push([tx, 'entrada de terceiro (reembolso, divisão de conta...)']);
      continue;
    }
    const lc = saida(cfg, tx, aprendizado, res);
    const pr = regraPergunta(cfg, tx);
    if (pr && ['regra', 'aprendido', 'ia'].includes(lc.fonte) && !['Investimento', 'Resgate'].includes(lc.categoria)) { lc.revisar = true; lc.motivo = pr.pergunta || 'o que foi?'; lc.opcoes = [...(pr.opcoes || [])]; }
    res.lancamentos.push(lc);
    if (tx.parcela && tx.parcela[1] > 1) res.lancamentos.push(...parcelasSeguintes(lc, tx));
  }
  return res;
}

// salário que a pessoa ensinou (questionário): pelo texto do extrato, ou no nome dela até o dia combinado, na faixa de valor.
// Vem antes do filtro de transferência própria porque muita empresa paga em nome da pessoa. Entra no dia 1 do mês
function salarioDe(cfg, tx, txs) {
  const s = cfg.salario;
  if (!s || tx.saida || !(tx.valor > 0)) return null;
  if ((s.min && tx.abs < s.min) || (s.max && tx.abs > s.max)) return null;
  const peloTexto = s.contem?.length && contem(tx.norm, s.contem);
  const peloNome = doTitular(cfg, tx) && Number(tx.data.slice(8, 10)) <= (s.ate_dia || 10);
  if (!peloTexto && !peloNome) return null;
  if (parProprio(cfg, tx, txs)) return null;
  return lanc(primeiroDia(tx.data), 'Salário', '-', s.descricao || 'salário', tx.abs, [tx.id], tx.titulo);
}

function entrada(tx, cfg = {}) {
  const n = tx.norm, tipo = normalizar(tx.tipo_mp);
  if (tx.detail === 'folha_pagamento' || tipo.includes('SALARIO') || n.includes('C/SAL')) return lanc(competencia(tx.data, cfg.competencia?.salario ?? 20), 'Salário', '-', 'SALÁRIO', tx.abs, [tx.id], tx.titulo);
  if (tx.kind === 'release' || tipo.includes('DINHEIRO RETIRADO')) return lanc(tx.data, 'Resgate', '-', `resgate cofrinho Mercado Pago (${cfg.cdi || 100}% CDI)`, tx.abs, [tx.id], tx.titulo);
  if (tx.detail.includes('rendimento_aplic') || n.startsWith('PGT REND')) return lanc(tx.data, 'Rendimentos', '-', `rendimento CDB - ${tx.instituicao}`, tx.abs, [tx.id], tx.titulo);
  if (tx.detail.includes('resgate_aplic') || n.startsWith('RESG') || n.startsWith('RES PARC')) return lanc(tx.data, 'Resgate', '-', `resgate CDB - ${tx.instituicao}`, tx.abs, [tx.id], tx.titulo, true, 'resgate inclui rendimento, separe se quiser');
  return null;
}

function saida(cfg, tx, aprendizado, res) {
  const n = tx.norm, tipo = normalizar(tx.tipo_mp), forma = formaPagamento(tx);
  if (tx.kind === 'saving' || tipo.includes('DINHEIRO RESERVADO')) return lanc(competencia(tx.data, cfg.competencia?.investimento ?? 0), 'Investimento', 'Débito', `cofrinho Mercado Pago (${cfg.cdi || 100}% CDI)`, tx.abs, [tx.id], tx.titulo);
  if (n.startsWith('APLIC') || (tx.kind === 'other' && n.includes('INVESTIMENTO'))) return lanc(tx.data, 'Investimento', '-', `CDB - ${tx.instituicao}`, tx.abs, [tx.id], tx.titulo, true, 'aplicação, confira o produto');
  const k = chave(tx.titulo), base = regraConfig(cfg, tx), ap = k ? aprendizado[k] : null;
  if (ap && ap.origem === 'usuario') {
    const desc = ap.descricao || (base ? base[1] : null) || ap.descricao_ia || nomeLimpo(tx.titulo).toLowerCase();
    return lanc(tx.data, ap.categoria, forma, desc, tx.abs, [tx.id], tx.titulo, false, '', { chave: k, fonte: 'aprendido' });
  }
  if (base) return lanc(tx.data, base[0], forma, base[1], tx.abs, [tx.id], tx.titulo, false, '', { chave: k, fonte: 'regra' });
  if (ap) return lanc(tx.data, ap.categoria, forma, ap.descricao || ap.descricao_ia, tx.abs, [tx.id], tx.titulo, false, '', { chave: k, fonte: 'ia' });
  if (tx.eh_transferencia) return lanc(tx.data, 'Outros', forma, `Pix para ${titulo(nomeLimpo(tx.titulo))}`, tx.abs, [tx.id], tx.titulo, true, 'Pix para pessoa, descreva o que foi');
  const lc = lanc(tx.data, 'Outros', forma, nomeLimpo(tx.titulo).toLowerCase() || tx.titulo, tx.abs, [tx.id], tx.titulo, true, 'estabelecimento novo', { chave: k, fonte: 'padrao' });
  res.para_ia.push(lc);
  return lc;
}

// cada conexão dá outro id pra mesma transação. Se uma igual já foi decidida e o id dela sumiu da leitura (a conexão
// foi trocada), é a mesma. extrato: linhas guardadas das leituras anteriores
export function jaDecididas(txs, vistos, extrato) {
  const lidas = new Set(txs.flatMap(t => [t.id, t.id_antigo])), livres = new Map(), out = new Set();
  // no cartão o id já diz a compra e a parcela: só o pedaço do cartão muda
  const rastro = (id, data, valor) => id.startsWith('cc:') ? id.split(':').slice(2).join(':') : `${data}|${Math.round(valor * 100)}`;
  for (const l of extrato) {
    if (!vistos.has(l.tx_id) || lidas.has(l.tx_id)) continue;
    const k = rastro(l.tx_id, l.data, l.valor);
    livres.set(k, [...(livres.get(k) || []), l]);
  }
  const banco = (l, t) => l.instituicao === t.instituicao, texto = (l, t) => normalizar(l.descricao) === normalizar(t.titulo);
  // a mais parecida primeiro: duas compras do mesmo valor no dia não podem trocar de lugar
  for (const bate of [(l, t) => banco(l, t) && texto(l, t), texto, banco]) for (const t of txs) {
    if (vistos.has(t.id) || out.has(t.id)) continue;
    const iguais = livres.get(rastro(t.id, t.data, t.valor)) || [];
    const i = iguais.findIndex(l => bate(l, t));
    if (i >= 0) { iguais.splice(i, 1); out.add(t.id); }
  }
  // às vezes o banco troca o texto da compra no cartão depois de confirmar: mesmo cartão, dia, valor e parcela, e o texto antigo sumiu
  const semTexto = id => id.split(':').filter((_, i) => i !== 4).join(':'), sobras = [...livres.values()].flat().filter(l => l.tx_id.startsWith('cc:'));
  for (const t of txs) {
    if (!t.id.startsWith('cc:') || vistos.has(t.id) || out.has(t.id)) continue;
    const i = sobras.findIndex(l => semTexto(l.tx_id) === semTexto(t.id));
    if (i >= 0) { sobras.splice(i, 1); out.add(t.id); }
  }
  return out;
}

// tira o que já existe na base (lançado à mão ou vindo da planilha), comparando data (±1 dia) e valor.
// existentes: [{data, valor}] das linhas que não vieram desta automação
// tolerancia: dias pra cada lado; na conferência a planilha da pessoa pode ter a data uns dias diferente do banco
// e parcela costuma estar no dia 1 do mês. A linha achada volta junto (a conferência aprende com ela)
export function removerDuplicadas(res, existentes, { tolerancia = 1, parcelaNoMes = false } = {}) {
  const livres = existentes.filter(l => l.data && l.valor != null).map(l => ({ l, usado: false }));
  const dia = (s, delta) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + delta); return d.toISOString().slice(0, 10); };
  const centavos = v => Math.round(Number(v) * 100);
  const parcelaDe = s => { const m = String(s || '').match(/(\d+)\s*[\/x]\s*(\d+)/i); return m ? [Number(m[1]), Number(m[2])] : null; };
  const deltas = [0];
  for (let i = 1; i <= tolerancia; i++) deltas.push(-i, i);
  // valor exato primeiro; na conferência aceita diferença de centavos (parcela arredondada tipo 275,26 x 275,28)
  const folga = parcelaNoMes ? 5 : 0;
  const acha = (data, valor, filtro = () => true) => {
    for (const f of folga ? [0, folga] : [0]) for (const delta of deltas) {
      const d = dia(data, delta);
      const x = livres.find(e => !e.usado && e.l.data === d && Math.abs(centavos(e.l.valor) - centavos(valor)) <= f && filtro(e.l));
      if (x) return x;
    }
    return null;
  };
  const noMes = (lc, k, n) => livres.find(e => !e.usado && e.l.data.slice(0, 7) === lc.data.slice(0, 7) && Math.abs(centavos(e.l.valor) - centavos(lc.valor)) <= 5
    && (() => { const p = parcelaDe(e.l.descricao); return !p || (p[1] === n && (k == null || p[0] === k)); })());
  // na conferência a planilha pode contar a parcela 1 no mês da fatura e não no da compra: acha o deslocamento da série inteira
  if (parcelaNoMes) {
    const series = new Map();
    for (const lc of res.lancamentos) if (lc.parcela && lc.grupo) { if (!series.has(lc.grupo)) series.set(lc.grupo, []); series.get(lc.grupo).push(lc); }
    for (const ls of series.values()) {
      let melhor = 0, pontos = -1;
      for (const off of [0, 1]) {
        const p = ls.filter(lc => noMes({ ...lc, data: somarMeses(primeiroDia(lc.data), off) }, lc.parcela[0], lc.parcela[1])).length;
        if (p > pontos) { pontos = p; melhor = off; }
      }
      if (melhor && pontos > 0) for (const lc of ls) lc.data = somarMeses(primeiroDia(lc.data), melhor);
    }
  }
  const ficam = [];
  for (const lc of res.lancamentos) {
    if (lc.fonte === 'fixo') { ficam.push(lc); continue; }
    let x = acha(lc.data, lc.valor);
    // parcela: mesmo valor (com folga de centavos) no mesmo mês, com "x/y" batendo quando a planilha tiver
    if (!x && parcelaNoMes && lc.parcela) x = noMes(lc, lc.parcela[0], lc.parcela[1]);
    if (x) {
      x.usado = true;
      res.duplicadas.push([lc, `já estava na base em ${x.l.data.slice(8, 10)}/${x.l.data.slice(5, 7)}`, x.l]);
    } else ficam.push(lc);
  }
  // as parcelas que faltam da série ganham o nome e a categoria que a pessoa usou nas que já estavam
  if (parcelaNoMes) for (const lc of ficam) {
    const par = lc.grupo && res.duplicadas.find(([o, , l]) => o.grupo === lc.grupo && l?.descricao);
    if (!par) continue;
    const base = String(par[2].descricao).replace(/\s*-?\s*\(?\d+\s*[\/x]\s*\d+\)?.*$/i, '').trim();
    if (base) lc.descricao = `${base} - ${lc.parcela[0]}/${lc.parcela[1]}`;
    if (par[2].categoria) lc.categoria = par[2].categoria;
    lc.revisar = false; lc.motivo = ''; lc.daPlanilha = true;
  }
  res.lancamentos = ficam;
  res.para_ia = res.para_ia.filter(lc => ficam.includes(lc) && !lc.daPlanilha);
}
