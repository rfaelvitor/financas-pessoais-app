// Amostras de cada banco: a forma de cada tipo de transação que o Meu Pluggy manda, sem dado pessoal.
// Servem pra três coisas: ver no Admin quando aparece um formato novo, mostrar o que o app decidiu com ele
// e virar teste (test/bancos), pra que mexer na regra de um banco não quebre outro sem ninguém ver
import { normalizar, transacao } from './texto.js';
import { REGRAS_GERAIS, processar } from './regras.js';
import { paraTransacao, cartaoParaTransacao } from './pluggy.js';

// palavras de extrato que dizem o tipo da operação; o resto da descrição (lojas, pessoas, números) vira X
const VOCABULARIO = new Set(`PIX ENVIADO ENVIADA RECEBIDO RECEBIDA TRANSFERENCIA TRANSF TED DOC QR PAGAMENTO PAGTO PAGT PGT PAG PAGO
  ELETRON ELETRONICO COBRANCA BOLETO FATURA CARTAO CREDITO DEBITO COMPRA ESTORNO DEVOLUCAO CASHBACK IOF TARIFA JUROS MULTA ANUIDADE
  SAQUE DEPOSITO SALARIO C/SAL FOLHA PROVENTOS RENDIMENTO RENDIMENTOS REND RENTAB APLIC APLICACAO RESG RESGATE RES PARC INVESTIMENTO
  POUPANCA CDB LCI LCA TESOURO COFRINHO CAIXINHA RESERVADO RETIRADO DINHEIRO GUARDADO RESERVA SEGURO RECARGA CELULAR CONTA LUZ AGUA
  ENVIO RECEB REMESSA MESMA TITULARIDADE PROPRIA PARA DE DO DA EM COM CONTA CORRENTE INTERNACIONAL PARCELA PARCELADO LIMITE CHEQUE
  ESPECIAL EMPRESTIMO FINANCIAMENTO CONVENIO ARRECADACAO DAS GPS DARF IPVA IPTU ENCARGOS AJUSTE CREDITADO DEBITADO AGENDADO
  BANCO BANK NU NUBANK INTER BRADESCO SANTANDER ITAU CAIXA BMG INFINITEPAY CLOUDWALK MERCADO MERCADOPAGO PICPAY PAGBANK C6 NEON
  SICREDI SICOOB BTG XP RECARGAPAY`.split(/\s+/).filter(Boolean));
for (const r of REGRAS_GERAIS) for (const t of r.contem) for (const p of normalizar(t).split(/[^A-Z0-9]+/)) if (p.length >= 2) VOCABULARIO.add(p);

// descrição só com o vocabulário: "Pix enviado Fulano de Tal 123" -> "Pix enviado X de X 0".
// As palavras que ficam mantêm a grafia original (o Mercado Pago é reconhecido pelo começo da frase, com acento);
// o nome do próprio titular vira TITULAR, pra regra de transferência entre contas continuar valendo no teste
export function mascarar(texto, titulares = []) {
  const doTitular = new Set(titulares.flatMap(t => normalizar(t).split(/\s+/)).filter(p => p.length >= 3));
  const partes = String(texto || '').trim().split(/\s+/).filter(Boolean).map(p => {
    const n = normalizar(p);
    if (VOCABULARIO.has(n)) return p;
    if (doTitular.has(n)) return 'TITULAR';
    return /^[\d.,/*-]+$/.test(p) ? '0' : 'X';
  });
  return partes.join(' ').replace(/\b(X|TITULAR|0)( \1\b)+/g, '$1').slice(0, 120);
}

const ehDoTitular = (nome, titulares) => {
  const n = normalizar(nome);
  return !!n && titulares.some(t => { const tn = normalizar(t); return tn && (n.includes(tn) || tn.includes(n)); });
};
const pessoa = (p, titulares) => (p?.name ? { name: ehDoTitular(p.name, titulares) ? 'TITULAR' : 'PESSOA' } : undefined);

// a transação crua com o mínimo que as regras olham. Valor fixo (o sinal e o tipo é que importam aqui)
export function anonimizar(t, titulares = []) {
  const pag = t.paymentData || {};
  const cc = t.creditCardMetadata || null;
  const valor = Number(t.amount || 0);
  const dia = String(dataDe(t)).slice(8, 10) || '15';
  return {
    id: 'amostra', date: `2026-03-${dia}T12:00:00.000Z`, amount: (valor < 0 ? -1 : 1) * (Math.abs(valor) < 1 ? 0.5 : 50),
    ...(t.type ? { type: String(t.type) } : {}),
    ...(t.operationType ? { operationType: String(t.operationType) } : {}),
    ...(t.category ? { category: String(t.category) } : {}),
    description: mascarar(t.description || '', titulares),
    ...(t.merchant?.name ? { merchant: { name: 'LOJA' } } : {}),
    ...(pag.paymentMethod || pag.payer || pag.receiver ? { paymentData: {
      ...(pag.paymentMethod ? { paymentMethod: String(pag.paymentMethod) } : {}),
      ...(pessoa(pag.payer, titulares) ? { payer: pessoa(pag.payer, titulares) } : {}),
      ...(pessoa(pag.receiver, titulares) ? { receiver: pessoa(pag.receiver, titulares) } : {}),
    } } : {}),
    ...(cc ? { creditCardMetadata: { ...(cc.totalInstallments ? { installmentNumber: 1, totalInstallments: Math.min(Number(cc.totalInstallments) || 1, 12) } : {}), purchaseDate: `2026-03-${dia}T12:00:00.000Z` } } : {}),
  };
}
const dataDe = t => (t.creditCardMetadata?.purchaseDate || t.date || '');

// o que define um "formato": banco, tipo, operação, sinal, quem está do outro lado e a descrição mascarada
export function assinatura(inst, a, cartao = false) {
  const outro = a.paymentData?.payer?.name || a.paymentData?.receiver?.name || (a.merchant ? 'LOJA' : '-');
  const parc = a.creditCardMetadata?.totalInstallments > 1 ? 'parcelado' : '';
  return [inst, cartao ? 'cartao' : 'conta', a.type || '', a.operationType || a.paymentData?.paymentMethod || '', a.amount < 0 ? 'saida' : 'entrada', outro, parc, a.description].join('|').slice(0, 300);
}

// a decisão do app pra cada transação, em texto curto: "lançada: Alimentação · Pix", "ignorada: transferência entre contas suas"
// o motivo sem nada da pessoa (nome de conta fixa, banco do outro lado, quem mandou)
export const motivoGeral = m => {
  const t = String(m || '');
  if (/^gasto fixo/i.test(t)) return 'gasto fixo';
  if (/^parcela/i.test(t)) return 'parcela já lançada junto com a 1ª';
  if (/ida e volta|volta/i.test(t)) return 'ida e volta';
  if (/^já estava na base/i.test(t)) return 'já estava na base';
  return t.replace(/\s*\(.*$/, '').replace(/[:,].*$/, '').slice(0, 60);
};

export function decisoes(res) {
  const d = new Map();
  for (const lc of res.lancamentos) for (const id of lc.origem || []) d.set(id, `lançada: ${lc.categoria} · ${lc.forma}${lc.revisar || lc.sugerido ? ' (pra revisar)' : ''}`);
  for (const [t, m] of res.ignoradas) d.set(t.id, `ignorada: ${motivoGeral(m)}`);
  for (const [t, m] of res.nao_lancadas) d.set(t.id, `não lançada: ${motivoGeral(m)}`);
  for (const [lc] of res.duplicadas) for (const id of lc.origem || []) d.set(id, 'duplicada: já estava na base');
  for (const t of res.adiadas || []) d.set(t.id, 'adiada: parcela futura');
  return d;
}

// guarda uma amostra por formato (a primeira que apareceu) e quantas contas já mandaram esse formato
// previas: o que já tinha sido decidido em leituras anteriores ({ tx_id: [status, motivo] } de nuvem_vistos)
const STATUS = { lancada: 'lançada', ignorada: 'ignorada', nao_lancada: 'não lançada', duplicada: 'duplicada' };
export function gravarAmostras(env, dono, brutos, res, titulares, agora, previas = new Map()) {
  const dec = decisoes(res), vistos = new Map();
  for (const b of brutos) {
    const p = previas.get(b.id);
    const decisao = dec.get(b.id) || (p ? (p[0] === 'lancada' ? 'lançada' : `${STATUS[p[0]] || p[0]}${p[0] === 'duplicada' ? '' : `: ${motivoGeral(p[1])}`}`) : null);
    if (!decisao) continue;
    const a = anonimizar(b.t, titulares);
    const k = assinatura(b.inst, a, b.cartao);
    if (!vistos.has(k)) vistos.set(k, { inst: b.inst, a, decisao, cartao: b.cartao, n: 0 });
    vistos.get(k).n++;
  }
  const ops = [];
  for (const [k, v] of vistos) {
    ops.push(env.DB.prepare(`INSERT INTO amostras_banco (assinatura, instituicao, cartao, exemplo, decisao, vezes, primeira, ultima) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (assinatura) DO UPDATE SET vezes = vezes + excluded.vezes, ultima = excluded.ultima`).bind(k, v.inst, v.cartao ? 1 : 0, JSON.stringify(v.a), v.decisao.slice(0, 200), v.n, agora, agora));
    ops.push(env.DB.prepare('INSERT INTO amostras_contas (assinatura, dono, quando) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(k, dono, agora));
  }
  return ops;
}

// o que o app decide com uma amostra numa conta "em branco": só as regras gerais, sem o que alguém ensinou.
// É o que os testes de banco comparam: mudou a decisão de um formato, o teste mostra qual e de que banco
export const CFG_GERAL = { data_inicial: '2000-01-01', fixos: [], regras: [], titular: ['TITULAR'], excecoes_propria: [], valor_minimo: 0.5, cartoes: { lancar: true }, cdi: 100 };
export function decidirAmostra(exemplo, inst, cartao = false) {
  const tx = transacao(cartao ? cartaoParaTransacao(exemplo, inst) : paraTransacao(exemplo, inst));
  const res = processar({ ...CFG_GERAL }, [tx], new Set(), {}, '2026-03-28');
  return decisoes(res).get(tx.id) || 'nenhuma decisão';
}
