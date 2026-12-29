// Leitura do Pluggy Passport na nuvem, porte do financas/pluggy.py.
// O Passport (antigo Meu Pluggy) atualiza os bancos sozinho, e a pessoa pode pedir lá no botão "Atualizar": aqui só se lê o que já está lá
import { normalizar } from './texto.js';

const API = 'https://api.pluggy.ai';
const STATUS_RUINS = new Set(['LOGIN_ERROR', 'OUTDATED', 'WAITING_USER_INPUT', 'WAITING_USER_ACTION']);

// marca de cada conexão: muda quando o Pluggy Passport atualiza o banco (ou quando o status da conexão muda)
export const marcaItem = item => `${item?.lastUpdatedAt || item?.updatedAt || ''}|${String(item?.status || '').toUpperCase()}`;

// a checagem barata: uma chamada por conexão. Diz quais mudaram desde a última leitura completa
export async function conexoesMudaram(cli, conf, marcas = {}) {
  const nomes = conf.nomes || {}, atuais = {};
  let atualizando = false;
  for (const itemId of conf.itens) {
    const item = await cli.item(itemId);
    const st = String(item.status || '').toUpperCase();
    if (STATUS_RUINS.has(st)) throw new PluggyReconectar(`a conexão do ${nomes[itemId] || itemId.slice(0, 8)} no Pluggy Passport está com status ${st}; reconecte em passport.pluggy.ai (ou em dashboard.pluggy.ai, se conectou por lá)`, itemId);
    // no meio de uma atualização o saldo ainda é o velho: só conta como mudança quando terminar
    const nova = marcaItem(item), antes = marcas[itemId];
    if (st === 'UPDATING') atualizando = true;
    atuais[itemId] = st === 'UPDATING' && antes?.split('|')[0] === nova.split('|')[0] ? antes : nova;
  }
  return { atuais, atualizando, mudou: conf.itens.some(id => atuais[id] !== marcas[id]) };
}
// código do banco (COMPE) e pedaços de nome que aparecem nas contas; o Pluggy Passport chega com o conector "MeuPluggy" pra todos
const BANCOS = { 323: 'Mercado Pago', 542: 'InfinitePay', 237: 'Bradesco', 318: 'Banco BMG', 260: 'Nubank', 77: 'Inter', 341: 'Itaú', 33: 'Santander', 104: 'Caixa',
  336: 'C6 Bank', 380: 'PicPay', 290: 'PagBank', 212: 'Banco Original', 208: 'BTG Pactual', 102: 'XP', 655: 'Neon', 536: 'Neon', 748: 'Sicredi', 756: 'Sicoob',
  41: 'Banrisul', 422: 'Safra', 623: 'Banco Pan', 121: 'Agibank', 403: 'Cora', 197: 'Stone', 280: 'Will Bank', 461: 'Asaas', 85: 'Ailos', 136: 'Unicred', 133: 'Cresol', 70: 'BRB', 4: 'Banco do Nordeste' };
const NOMES = [['MERCADO PAGO', 'Mercado Pago'], ['MERCADOPAGO', 'Mercado Pago'], ['INFINITEPAY', 'InfinitePay'], ['CLOUDWALK', 'InfinitePay'], ['BRADESCO', 'Bradesco'], ['BMG', 'Banco BMG'],
  ['NUBANK', 'Nubank'], ['NU PAGAMENTOS', 'Nubank'], ['NUCONTA', 'Nubank'], ['BANCO INTER', 'Inter'], ['INTER&CO', 'Inter'], ['ITAU', 'Itaú'], ['PERSONNALITE', 'Itaú'], ['SANTANDER', 'Santander'],
  ['CAIXA', 'Caixa'], ['BANCO DO BRASIL', 'Banco do Brasil'], ['OUROCARD', 'Banco do Brasil'], ['C6', 'C6 Bank'], ['PICPAY', 'PicPay'], ['PAGBANK', 'PagBank'], ['PAGSEGURO', 'PagBank'],
  ['ORIGINAL', 'Banco Original'], ['BTG', 'BTG Pactual'], ['XP', 'XP'], ['ITAUCARD', 'Itaú'], ['NEON', 'Neon'], ['SICREDI', 'Sicredi'], ['SICOOB', 'Sicoob'], ['BANRISUL', 'Banrisul'], ['SAFRA', 'Safra'],
  ['BANCO PAN', 'Banco Pan'], ['AGIBANK', 'Agibank'], ['CORA', 'Cora'], ['WILL BANK', 'Will Bank'], ['NEXT', 'Next'], ['99PAY', '99Pay'], ['RECARGAPAY', 'RecargaPay'], ['IFOOD', 'iFood Pago']];
const GENERICO = /^(meu ?pluggy|pluggy( ?passport)?)$/i;

export class PluggyErro extends Error {}
export class PluggyReconectar extends PluggyErro {
  constructor(texto, item) { super(texto); this.item = item; }
}

// o que os Ajustes mostram embaixo de cada banco: pedindo reconexão, parado há mais de 2 dias ou com a autorização no fim
// com a leitura falhando não dá pra saber se o banco parou
export function situacaoDoBanco(id, { ultima, marcas = {}, vence = {} }, agora = new Date()) {
  if (ultima?.status === 'reconectar' && ultima.item === id) return { tipo: 'reconectar' };
  const lido = String(marcas[id] || '').split('|')[0];
  if (ultima?.status === 'ok' && lido && agora - new Date(lido) > 48 * 3600000) return { tipo: 'parado', desde: lido };
  return vence[id] >= agora.toISOString().slice(0, 10) ? { tipo: 'vence', ate: vence[id] } : null;
}

export function cliente(clientId, clientSecret, buscar = fetch, api = API) {
  let chave = null;
  async function http(metodo, caminho, corpo, comChave = true) {
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const cab = { accept: 'application/json', 'content-type': 'application/json' };
      if (comChave) cab['x-api-key'] = await apiKey();
      const r = await buscar(api + caminho, { method: metodo, headers: cab, body: corpo ? JSON.stringify(corpo) : undefined });
      if (r.ok) return r.json();
      if (r.status === 401 && comChave && tentativa === 0) { chave = null; continue; }
      if ([429, 500, 502, 503, 504].includes(r.status) && tentativa < 2) { await new Promise(ok => setTimeout(ok, 1500 * (tentativa + 1))); continue; }
      const texto = (await r.text().catch(() => '')).slice(0, 200);
      throw new PluggyErro(`Pluggy respondeu ${r.status} em ${caminho.split('?')[0]}: ${texto}`);
    }
    throw new PluggyErro(`Pluggy não respondeu em ${caminho}`);
  }
  async function apiKey() {
    if (!chave) chave = (await http('POST', '/auth', { clientId, clientSecret }, false)).apiKey;
    return chave;
  }
  return {
    item: id => http('GET', `/items/${id}`),
    contas: async id => (await http('GET', `/accounts?itemId=${encodeURIComponent(id)}`)).results || [],
    investimentos: async id => (await http('GET', `/investments?itemId=${encodeURIComponent(id)}`)).results || [],
    movsInvestimento: async id => (await http('GET', `/investments/${encodeURIComponent(id)}/transactions?pageSize=200`)).results || [],
    faturas: async id => (await http('GET', `/bills?accountId=${encodeURIComponent(id)}`)).results || [],
    async transacoes(contaId, desde, ate) {
      const q = new URLSearchParams({ accountId: contaId, dateFrom: `${desde}T00:00:00.000Z`, dateTo: `${ate}T23:59:59.999Z` });
      let caminho = `/v2/transactions?${q}`;
      const todas = [];
      for (let i = 0; i < 100; i++) {
        const r = await http('GET', caminho);
        todas.push(...(r.results || []));
        if (!r.next) break;
        caminho = `/v2/transactions${r.next.startsWith('?') ? r.next : `?${r.next}`}`;
      }
      return todas;
    },
  };
}

// a Pluggy manda a data em UTC; data "pura" (meia-noite ou 03:00Z) vale o dia escrito, com horário converte pra Brasília
export function dataLocal(texto) {
  const s = String(texto);
  if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(s.slice(10))) return s.slice(0, 10);
  const d = new Date(s);
  const h = d.getUTCHours(), m = d.getUTCMinutes(), sec = d.getUTCSeconds();
  if (sec === 0 && m === 0 && (h === 0 || h === 3)) return d.toISOString().slice(0, 10);
  return new Date(d.getTime() - 3 * 3600000).toISOString().slice(0, 10);
}

export const nomeGenerico = n => !n || GENERICO.test(n);

export function instituicao(conta, item, nomesConfig = {}) {
  if (nomesConfig[item.id] && !GENERICO.test(nomesConfig[item.id])) return nomesConfig[item.id];
  for (const t of [String(conta.number || ''), String((conta.bankData || {}).transferNumber || '')]) {
    // o primeiro pedaço é o código do banco, às vezes com zero na frente (0323/0001-5)
    const seg = t.trim().split('/')[0].split('-')[0].trim();
    if (/^\d{1,4}$/.test(seg) && BANCOS[Number(seg)]) return BANCOS[Number(seg)];
  }
  const junto = ` ${normalizar([conta.name, conta.marketingName, (item.connector || {}).name].map(x => x || '').join(' '))} `;
  // nome curto só vale como palavra inteira ("CORA" não pode achar "CORACAO")
  for (const [k, nome] of NOMES) if (k.length <= 4 ? junto.includes(` ${k} `) : junto.includes(k)) return nome;
  const con = (item.connector || {}).name;
  if (con && !GENERICO.test(con)) return con;
  // sem como saber o banco: usa o nome da conta, e o final do id separa duas conexões diferentes
  const nomeConta = conta.marketingName || conta.name || '';
  if (nomeConta && !/^(conta|corrente|poupan|pagamento|cart|credito|deposito|\s)+/i.test(normalizar(nomeConta).toLowerCase())) return nomeConta;
  return `Banco ${String(item.id || '').slice(0, 4)}`;
}

const KIND = { pix: 'transfer', ted: 'transfer', doc: 'transfer', transferencia_mesma_instituicao: 'transfer', cartao: 'payment', boleto: 'payment',
  convenio_arrecadacao: 'payment', folha_pagamento: 'fund', deposito: 'fund', portabilidade_salario: 'fund',
  rendimento_aplic_financeira: 'investment', resgate_aplic_financeira: 'investment' };
const PREFIXOS_MP = [['pix enviado', 'transfer', 'pix'], ['pix recebido', 'transfer', 'pix'], ['transferência pix', 'transfer', 'pix'],
  ['pagamento com qr pix', 'payment', 'qr_pix'], ['dinheiro reservado', 'saving', 'pot'], ['dinheiro retirado', 'release', 'pot']];

function tipoDe(detail, entrada) {
  if (detail === 'pix') return entrada ? 'Pix recebido' : 'Pix enviado';
  if (detail === 'cartao') return entrada ? 'Entrada de dinheiro' : 'Pagamento';
  if (detail === 'folha_pagamento') return 'Depósito de salário';
  if (detail === 'boleto') return 'Pagamento de boleto';
  return entrada ? 'Entrada de dinheiro' : 'Saída de dinheiro';
}

export function paraTransacao(t, inst) {
  const bruto = Number(t.amount || 0);
  const entrada = t.type ? String(t.type).toUpperCase() === 'CREDIT' : bruto > 0;
  const valor = Math.round((entrada ? Math.abs(bruto) : -Math.abs(bruto)) * 100) / 100;
  const pag = t.paymentData || {};
  const op = String(t.operationType || pag.paymentMethod || '').trim().toLowerCase();
  let detail = op, kind = KIND[op] || 'other';
  const outro = (entrada ? pag.payer : pag.receiver) || {};
  let titulo = String(t.description || '').trim();
  if (['pix', 'ted', 'doc', 'transferencia_mesma_instituicao'].includes(detail) && String(outro.name || '').trim()) titulo = outro.name.trim();
  else if (!titulo) titulo = String((t.merchant || {}).name || t.descriptionRaw || '').trim();
  let tipo = tipoDe(detail, entrada);
  // o Mercado Pago manda a descrição do app ("Pix enviado Fulano"): separa tipo e nome, igual ao extrato do site
  if (inst === 'Mercado Pago') {
    for (const [prefixo, kindMp, detailMp] of PREFIXOS_MP) {
      const resto = titulo.slice(prefixo.length).trim();
      if (titulo.toLowerCase().startsWith(`${prefixo} `) && resto && !resto.startsWith('-')) {
        tipo = titulo.slice(0, prefixo.length); titulo = resto;
        kind = kindMp || kind; detail = detailMp || detail;
        break;
      }
    }
  }
  return { id: `plg:${t.id}`, data: dataLocal(t.date), valor, titulo, tipo_mp: tipo, instituicao: inst, kind, detail, parcela: null };
}

export function cartaoParaTransacao(t, inst) {
  const tx = paraTransacao(t, inst);
  const m = t.creditCardMetadata || {};
  tx.kind = 'payment'; tx.detail = 'cartao_credito';
  const n = parseInt(m.totalInstallments || 1, 10);
  tx.parcela = n > 1 ? [parseInt(m.installmentNumber || 1, 10), n] : null;
  if (m.purchaseDate) { try { tx.data = dataLocal(m.purchaseDate); } catch { /* fica a data da fatura */ } }
  return tx;
}

// quando a autorização vence. O Passport não diz, mas ela vale um ano a partir da conexão
export function consentimento(item) {
  for (const k of ['consentExpiresAt', 'consentExpirationDate', 'expiresAt']) {
    const v = item[k] || (item.consent || {})[k];
    if (v) return String(v).slice(0, 10);
  }
  return item.createdAt ? `${Number(String(item.createdAt).slice(0, 4)) + 1}${String(item.createdAt).slice(4, 10)}` : null;
}

// lê todos os itens. Banco com status ruim derruba tudo (pra não lançar pela metade) e pede reconexão
// extras (investimentos e faturas) não precisam vir a cada leitura: o plano grátis da Cloudflare deixa só 50 chamadas por execução
export async function ler(cli, conf, hoje, dias, cartoes = {}, { extras = true } = {}) {
  const desde = new Date(new Date(`${hoje}T00:00:00Z`).getTime() - dias * 86400000).toISOString().slice(0, 10);
  const nomes = conf.nomes || {}, txs = [], detalhe = {}, avisos = [], info = {}, lidoEm = {}, vencendo = [], cofrinhos = {}, contasCartao = [], itens = new Map(), brutos = [];
  for (const itemId of conf.itens) {
    const item = await cli.item(itemId);
    itens.set(itemId, item);
    const st = String(item.status || '').toUpperCase();
    if (STATUS_RUINS.has(st)) throw new PluggyReconectar(`a conexão do ${nomes[itemId] || itemId.slice(0, 8)} no Pluggy Passport está com status ${st}; reconecte em passport.pluggy.ai (ou em dashboard.pluggy.ai, se conectou por lá)`, itemId);
    const todas = await cli.contas(itemId);
    const contas = todas.filter(c => String(c.type || 'BANK').toUpperCase() === 'BANK');
    const atualizado = item.lastUpdatedAt || item.updatedAt || null;
    contasCartao.push(...todas.filter(c => String(c.type || '').toUpperCase() === 'CREDIT').map(c => [item, c]));
    // conexão só de cartão de crédito é normal; erro é não vir conta nenhuma
    if (!todas.length) throw new PluggyErro(`a conexão ${nomes[itemId] || itemId.slice(0, 8)} não trouxe nenhuma conta. Confira se ela terminou de conectar no Pluggy Passport`);
    for (const conta of contas) {
      const inst = instituicao(conta, item, nomes);
      const brutas = await cli.transacoes(conta.id, desde, hoje);
      const postadas = brutas.filter(t => String(t.status || 'POSTED').toUpperCase() === 'POSTED').map(t => { brutos.push({ id: `plg:${t.id}`, inst, t, cartao: false }); return paraTransacao(t, inst); });
      txs.push(...postadas);
      if (conta.balance != null) {
        detalhe[inst] = Math.round(((detalhe[inst] || 0) + Number(conta.balance)) * 100) / 100;
        // banco com mais de uma conexão: vale a hora da mais antiga
        if (atualizado && (!lidoEm[inst] || new Date(atualizado) < new Date(lidoEm[inst]))) lidoEm[inst] = atualizado;
      }
      const cof = paraCofrinhos(conta, inst);
      if (cof) (cofrinhos[inst] ||= []).push(...cof);
      info[inst] = { item: itemId, atualizado, transacoes: postadas.length };
    }
    const exp = consentimento(item), faltam = exp ? (new Date(exp) - new Date(hoje)) / 86400000 : 99;
    if (faltam >= 0 && faltam <= 15) vencendo.push({ item: itemId, ate: exp, banco: nomes[itemId] || instituicao(todas[0], item, nomes) });
  }
  // compras no cartão viram lançamento: todos os cartões (a não ser que a config diga só alguns ou desligue),
  // inclusive as pendentes. O id é montado pela compra (cartão, dia, valor, descrição, parcela): quando o banco
  // confirma e troca o id, a mesma compra não entra de novo
  // as compras de cada cartão vêm uma vez só (~75 dias) e servem pros lançamentos e pra tela de cartões
  const desdeCartao = new Date(new Date(`${hoje}T00:00:00Z`).getTime() - Math.max(75, dias) * 86400000).toISOString().slice(0, 10);
  const cacheCartao = new Map();
  const txCartao = c => { if (!cacheCartao.has(c.id)) cacheCartao.set(c.id, cli.transacoes(c.id, desdeCartao, hoje)); return cacheCartao.get(c.id); };
  if (cartoes.lancar !== false) {
    const alvo = cartoes.so_estes?.length ? new Set(cartoes.so_estes.map(normalizar)) : null;
    try {
      for (const [item, c] of contasCartao) {
        const inst = instituicao(c, item, nomes);
        if (alvo && !alvo.has(normalizar(inst))) continue;
        for (const t of await txCartao(c)) {
          if (dataLocal((t.creditCardMetadata || {}).purchaseDate || t.date) < desde) continue;
          const tx = cartaoParaTransacao(t, inst);
          if (!(tx.valor < 0) || (cartoes.desde && tx.data < cartoes.desde)) continue;
          tx.id_antigo = tx.id;
          tx.id = `cc:${String(c.id).slice(0, 8)}:${tx.data}:${Math.round(Math.abs(tx.valor) * 100)}:${normalizar(tx.titulo).replace(/[^A-Z0-9]/g, '').slice(0, 14)}:${tx.parcela ? tx.parcela.join('-') : ''}`;
          txs.push(tx);
          brutos.push({ id: tx.id, inst, t, cartao: true });
        }
      }
    } catch (e) { avisos.push(`Não consegui ler o cartão de crédito pela Pluggy (${String(e.message).slice(0, 100)}); tento de novo na próxima`); }
  }
  const total = Math.round(Object.values(detalhe).reduce((s, v) => s + v, 0) * 100) / 100;
  // investimentos e cartões são extras: se falharem, a leitura do extrato continua valendo
  const investimentos = [], cartoesInfo = [];
  for (const itemId of extras ? conf.itens : []) {
    try {
      const item = itens.get(itemId);
      for (const iv of await cli.investimentos(itemId)) {
        if (String(iv.status || 'ACTIVE').toUpperCase() !== 'ACTIVE' && !(Number(iv.balance) > 0)) continue;
        let movs = [];
        try {
          const brutos = await cli.movsInvestimento(iv.id);
          const compras = brutos.filter(m => /buy|aplic/i.test(m.type || ''));
          movs = brutos.map(m => {
            // algumas aplicações vêm com valor zerado: usa preço x quantidade, ou o valor investido quando é a única aplicação
            let v = Math.abs(Number(m.amount) || 0);
            if (!v) v = Math.abs((Number(m.value) || 0) * (Number(m.quantity) || 0));
            if (!v && compras.length === 1 && compras[0] === m) v = Number(iv.amountOriginal) || 0;
            return { data: dataLocal(m.date), tipo: String(m.type || ''), valor: Math.round(v * 100) / 100, qtd: m.quantity ?? null };
          }).sort((a, b) => b.data.localeCompare(a.data));
        } catch { /* sem histórico */ }
        investimentos.push(paraInvestimento(iv, nomes[itemId] || instituicao({}, item, nomes), movs));
      }
    } catch (e) { avisos.push(`Não consegui ler os investimentos (${String(e.message).slice(0, 80)})`); }
  }
  // cada cartão: limite, faturas e as compras dos últimos ~75 dias (o que está dentro da fatura)
  const cartaoTx = [], faturas = [];
  for (const [item, c] of contasCartao) {
    cartoesInfo.push(paraCartao(c, instituicao(c, item, nomes)));
    if (extras) {
      try {
        for (const b of await cli.faturas(c.id)) faturas.push({ bill_id: String(b.id), cartao_id: String(c.id), vencimento: b.dueDate ? String(b.dueDate).slice(0, 10) : null, total: num(b.totalAmount) });
      } catch { /* banco sem faturas na Pluggy */ }
    }
    try {
      for (const t of await txCartao(c)) {
        const md = t.creditCardMetadata || {};
        const bruto = Number(t.amount) || 0;
        const gasto = String(t.type || '').toUpperCase() === 'DEBIT' ? Math.abs(bruto) : t.type ? -Math.abs(bruto) : -bruto;
        cartaoTx.push({
          tx_id: String(t.id), cartao_id: String(c.id), data: dataLocal(md.purchaseDate || t.date), descricao: String(t.description || '').slice(0, 160), valor: Math.round(gasto * 100) / 100,
          parcela_n: md.installmentNumber ? Number(md.installmentNumber) : null, parcela_total: md.totalInstallments ? Number(md.totalInstallments) : null,
          bill_id: md.billId ? String(md.billId) : null, status: String(t.status || 'POSTED').toUpperCase(),
        });
      }
    } catch (e) { avisos.push(`Não consegui ler as compras do cartão ${c.name || ''} (${String(e.message).slice(0, 80)})`); }
  }
  return { txs, total, detalhe, lidoEm, vencendo, avisos, info, cofrinhos, investimentos, cartoes: cartoesInfo, cartaoTx, faturas, brutos, marcas: Object.fromEntries([...itens].map(([id, it]) => [id, marcaItem(it)])) };
}

const num = v => (v == null || v === '' || isNaN(Number(v)) ? null : Math.round(Number(v) * 100) / 100);

export function paraInvestimento(iv, inst, movs = []) {
  return {
    ext_id: String(iv.id), instituicao: inst, nome: iv.name || iv.code || 'Investimento', tipo: iv.type || null, subtipo: iv.subtype || null, codigo: iv.code || null,
    saldo: num(iv.balance ?? iv.amount), investido: num(iv.amountOriginal != null ? iv.amountOriginal : iv.amountProfit != null ? Number(iv.balance) - Number(iv.amountProfit) : null),
    taxa: num(iv.rate ?? iv.fixedAnnualRate), indexador: iv.rateType || null, vencimento: iv.dueDate ? String(iv.dueDate).slice(0, 10) : null, movs,
  };
}

// cofrinhos que vêm dentro da conta: nome, valor e % do CDI. O saldo da conta não inclui esse dinheiro
export function paraCofrinhos(conta, inst) {
  const lista = conta.bankData?.reservedBalances;
  if (!Array.isArray(lista)) return null;
  return lista.map((r, i) => {
    const partes = (r.availableAmounts || []).filter(a => (a.currencyCode || 'BRL') === 'BRL');
    const rem = partes.find(a => a.remuneration)?.remuneration || {};
    const pos = Number(rem.postFixedIndexerPercentage) || 0, pre = Number(rem.preFixedRate) || 0;
    return {
      ext_id: `cof:${conta.id}:${i}`, instituicao: inst, nome: String(r.name || '').trim().slice(0, 80) || (pos || pre ? 'Cofrinho' : 'Dinheiro reservado'),
      // a taxa vem em fração: 1.1 é 110% do CDI
      saldo: num(partes.reduce((t, a) => t + (Number(a.amount) || 0), 0)), taxa: num((pos || pre) * 100) || null, indexador: pos ? rem.indexer || 'CDI' : null,
    };
  });
}

export function paraCartao(c, inst) {
  const cd = c.creditData || {};
  const limite = num(cd.creditLimit), disponivel = num(cd.availableCreditLimit);
  return {
    ext_id: String(c.id), instituicao: inst, nome: c.marketingName || c.name || 'Cartão', final: String(c.number || '').replace(/\D/g, '').slice(-4) || null, bandeira: cd.brand || null,
    limite, disponivel, fatura: num(Math.abs(Number(c.balance) || 0)),
    fechamento: cd.balanceCloseDate ? String(cd.balanceCloseDate).slice(0, 10) : null, vencimento: cd.balanceDueDate ? String(cd.balanceDueDate).slice(0, 10) : null, minimo: num(cd.minimumPayment),
  };
}
