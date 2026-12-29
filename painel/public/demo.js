// Modo demonstração: dados inventados no mesmo formato da API, pra mostrar o app sem expor os números reais.
// Funciona como um servidor de mentira dentro do navegador: dá pra lançar, corrigir, apagar, anotar e conversar,
// e tudo volta ao original quando a demonstração é desligada. A IA e o áudio usam o servidor de verdade,
// mas sem tocar nos dados da conta (cabeçalho x-demo)

import { chaveFixa, lerAjustesFixas, montarFixas, aplicarMudanca, regraFixa, ehDaFixa } from './fixas-base.js';
import { soTotais } from './privacidade.js';
import { dividir } from './divisao.js';
import { ANO_BASE, SUGERIDA } from './calc.js';

const CHAVE = 'painel-demo';
const lerValor = v => { const n = Number(String(v ?? '').replace(/[R$\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0; };

export function demoLigado() {
  try { return localStorage.getItem(CHAVE) === '1'; } catch { return false; }
}
export function ligarDemo(sim) {
  try { sim ? localStorage.setItem(CHAVE, '1') : localStorage.removeItem(CHAVE); } catch { /* modo privado */ }
  // entrar ou sair sempre volta a demonstração ao original: o que mexeu na sessão não fica pra próxima.
  // A visão de conta (Alex, Sam ou os dois) também volta pra própria
  limparDemo();
  try { sessionStorage.removeItem('conta'); } catch { /* sem storage */ }
}

// gerador com semente, pra demo ficar igual toda vez que abrir
function sorteio(semente) {
  let s = semente >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const cent = v => Math.round(v * 100) / 100;

// [descrição, categoria, forma, valor base, variação, vezes por mês]
const VARIAVEIS = [
  ['padaria', 'Alimentação', 'Crédito', 14, 8, 9], ['mercado Angeloni', 'Alimentação', 'Débito', 180, 90, 3], ['ifood - hambúrguer', 'Alimentação', 'Crédito', 52, 20, 2],
  ['café da faculdade', 'Alimentação', 'Pix', 9, 4, 6], ['uber', 'Transporte', 'Crédito', 21, 12, 5], ['posto Shell', 'Transporte', 'Débito', 120, 40, 2],
  ['farmácia Drogasil', 'Saúde / higiene', 'Crédito', 45, 30, 1], ['cinema', 'Lazer', 'Pix', 38, 15, 1], ['bar com amigos', 'Lazer', 'Crédito', 85, 40, 1],
  ['roupas Renner', 'Bem-estar / shopping', 'Crédito', 140, 80, 0.4], ['Shopee', 'Bem-estar / shopping', 'Pix', 60, 40, 0.6], ['livros', 'Educação', 'Crédito', 70, 30, 0.3],
  ['presente aniversário', 'Outros', 'Pix', 90, 60, 0.3],
];
const FIXAS = [
  ['aluguel - fixo', 'Moradia', 'Boleto', 1450, 5], ['condomínio - fixo', 'Moradia', 'Boleto', 380, 5], ['luz - fixo', 'Moradia', 'Débito', 135, 10],
  ['internet - fixo', 'Moradia', 'Débito', 99.9, 12], ['Plano Claro - fixo', 'Moradia', 'Débito', 59.9, 15], ['academia Wellhub - fixo', 'Bem-estar / shopping', 'Crédito', 119.9, 8],
  ['Spotify - fixo', 'Lazer', 'Crédito', 21.9, 20], ['Netflix - fixo', 'Lazer', 'Crédito', 44.9, 18], ['faculdade - fixo', 'Educação', 'Boleto', 690, 10],
];

function lancamentos(hoje, semente = 2027, escala = 1, salario = 5200) {
  const r = sorteio(semente);
  const fim = iso(hoje);
  const anos = {};
  const add = (d, cat, tipo, forma, desc, valor, cb = 0) => {
    const s = iso(d);
    if (s > fim) return;
    (anos[d.getFullYear()] ||= []).push([s, cat, tipo, forma, desc, cent(valor), cent(cb)]);
  };
  for (let ano = hoje.getFullYear() - 1; ano <= hoje.getFullYear(); ano++) {
    for (let mes = 0; mes < 12; mes++) {
      const dia = n => new Date(ano, mes, Math.min(n, 28));
      add(dia(5), 'Salário', 'ENTRADA', 'Pix', 'SALÁRIO', salario + (ano - hoje.getFullYear() + 1) * 350);
      if (r() < 0.35) add(dia(18), 'Freela', 'ENTRADA', 'Pix', 'freela site', 400 + r() * 900);
      for (const [desc, cat, forma, base, d] of FIXAS) add(dia(d), cat, 'SAÍDA', forma, desc, base * escala);
      for (const [desc, cat, forma, base, vari, vezes] of VARIAVEIS) {
        let n = Math.floor(vezes) + (r() < vezes % 1 ? 1 : 0);
        while (n-- > 0) {
          const v = (base + (r() - 0.4) * vari) * escala, credito = /cr[eé]dito/i.test(forma);
          add(dia(1 + Math.floor(r() * 28)), cat, 'SAÍDA', forma, desc, Math.max(4, v), credito ? v * 0.015 : 0);
        }
      }
      // investe todo mês; às vezes resgata pra uma compra maior
      add(dia(6), 'Investimento', 'INVESTIMENTO', '-', 'CDB liquidez diária 110% CDI', 600 + Math.round(r() * 6) * 100);
      add(dia(28), 'Rendimentos', 'INVESTIMENTO', '-', 'rendimentos do mês', 90 + r() * 60);
      if (mes === 6 && ano < hoje.getFullYear()) add(dia(10), 'Resgate', 'INVESTIMENTO', '-', 'resgate pra viagem', 2500);
      if (mes === 6 && ano < hoje.getFullYear()) add(dia(12), 'Lazer', 'SAÍDA', 'Crédito', 'viagem Florianópolis', 2300, 34.5);
    }
  }
  for (const ls of Object.values(anos)) ls.sort((a, b) => a[0].localeCompare(b[0]));
  return anos;
}

function bancos(hoje, semente = 77, nomes = ['Nubank', 'Inter'], ini = [2100, 640]) {
  const r = sorteio(semente), lista = [];
  let [a, b] = ini;
  for (let i = 70; i >= 0; i--) {
    const d = new Date(hoje); d.setDate(d.getDate() - i);
    a = Math.max(200, a + (r() - 0.5) * 260); b = Math.max(50, b + (r() - 0.5) * 90);
    lista.push({ dia: iso(d), banco: nomes[0], valor: cent(a), lido_em: new Date(`${iso(d)}T00:20:00`).toISOString() }, { dia: iso(d), banco: nomes[1], valor: cent(b), lido_em: new Date(d.getTime() - 864e5).toISOString() });
  }
  return lista;
}

const MES_PLANILHA = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const brl = v => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0);
const EU = 'demo', PAR = 'demo-sam';
const ESTADO = 'painel-demo-estado';
const agoraIso = () => new Date().toISOString();
const diasAtras = (hoje, n) => { const d = new Date(hoje); d.setDate(d.getDate() - n); return iso(d); };

// lançamentos no formato da API, com alguns vindos "do banco" esperando revisão pra mostrar essa parte
function listaInicial(hoje, dono) {
  const anos = dono === EU ? lancamentos(hoje) : lancamentos(hoje, 4242, 0.55, 4100);
  const lista = [];
  for (const [ano, ls] of Object.entries(anos)) {
    ls.forEach((l, i) => lista.push({ ano: Number(ano), linha: i + 1, data: l[0], mes: MES_PLANILHA[Number(l[0].slice(5, 7)) - 1], categoria: l[1], tipo: l[2], forma: l[3], descricao: l[4], valor: l[5], cashback: l[6], origem: 'manual', ext_id: null, revisar: null, sugerido: 0, opcoes: null, chave: null, nota: null, criado_em: null, alterado_em: null }));
  }
  if (dono === EU) {
    const extra = [
      [diasAtras(hoje, 1), 'Alimentação', 'Crédito', 'RESTAURANTE MADERO', 128.6, SUGERIDA, 1, ['Alimentação', 'Lazer']],
      [diasAtras(hoje, 2), 'Outros', 'Pix', 'PIX ENVIADO JOAO P SILVA', 60, 'Pix pra uma pessoa: não deu pra saber a categoria', 0, ['Lazer', 'Presentes', 'Outros']],
      [diasAtras(hoje, 3), 'Transporte', 'Crédito', 'PG *99 TECNOLOGIA', 23.4, SUGERIDA, 1, ['Transporte']],
    ];
    for (const [data, categoria, forma, descricao, valor, revisar, sugerido, opcoes] of extra) {
      lista.push({ ano: Number(data.slice(0, 4)), linha: 9000 + lista.length, data, mes: MES_PLANILHA[Number(data.slice(5, 7)) - 1], categoria, tipo: 'SAÍDA', forma, descricao, valor, cashback: 0, origem: 'pluggy', ext_id: null, revisar, sugerido, opcoes: JSON.stringify(opcoes), chave: descricao.toLowerCase(), nota: null, criado_em: agoraIso(), alterado_em: null });
    }
    // uma assinatura que nunca foi marcada como fixa (vira sugestão) e uma fixa que parou de aparecer
    for (let k = 1; k <= 3; k++) {
      const dt = new Date(hoje.getFullYear(), hoje.getMonth() - k, 22), dd = iso(dt);
      lista.push({ ano: dt.getFullYear(), linha: 9500 + k, data: dd, mes: MES_PLANILHA[dt.getMonth()], categoria: 'Lazer', tipo: 'SAÍDA', forma: 'Crédito', descricao: 'YouTube Premium', valor: 24.9, cashback: 0, origem: 'pluggy', ext_id: null, revisar: null, sugerido: 0, opcoes: null, chave: null, nota: null, criado_em: null, alterado_em: null });
    }
    for (let k = 3; k <= 4; k++) {
      const dt = new Date(hoje.getFullYear(), hoje.getMonth() - k, 3), dd = iso(dt);
      lista.push({ ano: dt.getFullYear(), linha: 9600 + k, data: dd, mes: MES_PLANILHA[dt.getMonth()], categoria: 'Educação', tipo: 'SAÍDA', forma: 'Débito', descricao: 'curso de inglês - fixo', valor: 189, cashback: 0, origem: 'manual', ext_id: null, revisar: null, sugerido: 0, opcoes: null, chave: null, nota: null, criado_em: null, alterado_em: null });
    }
    // gasto que o Pix do Jean vai dividir
    const d = diasAtras(hoje, 2);
    lista.push({ ano: Number(d.slice(0, 4)), linha: 9900, data: d, mes: MES_PLANILHA[Number(d.slice(5, 7)) - 1], categoria: 'Alimentação', tipo: 'SAÍDA', forma: 'Crédito', descricao: 'pizzaria Bella Napoli', valor: 142, cashback: 2.13, origem: 'pluggy', ext_id: null, revisar: null, sugerido: 0, opcoes: null, chave: null, nota: null, criado_em: agoraIso(), alterado_em: null });
  }
  return lista;
}

function ajusteDe(lista, bancosLista, hoje) {
  const fim = iso(hoje);
  const ultimo = bancosLista.slice(-2).reduce((s, x) => s + x.valor, 0);
  let efeito = 0;
  for (const l of lista) {
    if (l.ano < ANO_BASE || l.data > fim || l.forma === 'Dinheiro') continue;
    const v = l.valor;
    if (l.tipo === 'ENTRADA') efeito += v; else if (l.tipo === 'SAÍDA') efeito -= v;
    if (l.categoria === 'Investimento') efeito -= v; else if (l.categoria === 'Resgate' || l.categoria === 'Rendimentos') efeito += v;
  }
  return [{ valor: cent(ultimo - efeito), saldo_real: cent(ultimo) }];
}

function contaInicial(hoje, dono) {
  const eu = dono === EU, ano = hoje.getFullYear();
  const bancosLista = eu ? bancos(hoje) : bancos(hoje, 91, ['Itaú', 'C6'], [1300, 420]);
  const lancs = listaInicial(hoje, dono);
  const plano = [];
  for (let m = 1; m <= 12; m++) plano.push({ ano, mes: m, meta: eu ? 900 : 500 }, { ano: ano + 1, mes: m, meta: eu ? 1000 : 600 });
  const ontem = new Date(hoje); ontem.setDate(ontem.getDate() - 1);
  return {
    lancs, bancos: bancosLista, plano, ajuste: ajusteDe(lancs, bancosLista, hoje),
    config: {
      nome: eu ? 'Alex' : 'Sam', fgts: eu ? '4380.15' : '2150.40', saldo_inv_anterior: eu ? '18500' : '9200', cdi_percentual: '110',
      lista_formas: ['Débito', 'Pix', 'Crédito', 'Boleto', 'Dinheiro', '-'],
      ultima_execucao: JSON.stringify({ quando: `${iso(hoje)}T07:30`, status: 'ok' }),
    },
    motivos: eu ? [{ ano: ano - 1, mes: 7, motivo: 'Viagem pra Floripa' }] : [],
    simulacoes: eu ? [{ id: 9101, nome: 'Apartamento em 8 anos', params: { modo: 'alvo', ini: 20000, aporte: 1500, pct: 110, alvo: 250000, prazo: 8, un: 'a', ir: true }, criado_em: null }] : [],
    notas: eu ? [
      { id: 9201, texto: 'Combinado: delivery no máximo 2x por semana', fixada: 1, rotulo: 'casal', criada_em: `${diasAtras(hoje, 20)}T10:00:00Z`, alterada_em: null },
      { id: 9202, texto: 'Pesquisar seguro do carro antes de março', fixada: 0, rotulo: EU, criada_em: `${diasAtras(hoje, 6)}T21:00:00Z`, alterada_em: null },
    ] : [],
    conversas: [],
    rateios: eu ? [{ id: 9301, data: diasAtras(hoje, 1), valor: 71, nome: 'Jean Souza', chave: 'jean souza', status: 'nova' }] : [],
    avisos: eu ? [
      { id: 9401, tipo: 'revisar', titulo: '3 compras pra revisar', texto: 'A leitura das 07:30 trouxe compras que a IA não teve certeza.', url: '/#lancamentos', criado_em: `${iso(hoje)}T10:30:00Z`, lido: 0 },
      { id: 9402, tipo: 'limite', titulo: '80% do limite do mês', texto: 'Já foram 80% do que dá pra gastar este mês.', url: '/#painel', criado_em: `${iso(ontem)}T22:00:00Z`, lido: 1 },
    ] : [],
    lido: false,
  };
}

function inicial() {
  const hoje = new Date(), ano = hoje.getFullYear(), ym = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
  const contas = { [EU]: contaInicial(hoje, EU), [PAR]: contaInicial(hoje, PAR) };
  let id = 1;
  for (const c of Object.values(contas)) for (const l of c.lancs) l.id = id++;
  return {
    dia: iso(hoje), prox: 100000, contas,
    objetivos: [
      { id: 9001, dono: EU, nome: 'Reserva de emergência', alvo: 30000, prazo: ym(ano + 1, 12), inicio: ym(ano, 1), inicial: 12000, fonte: 'manual', icone: 'pig-money', pct: 45, concluido_em: null },
      { id: 9002, dono: EU, nome: 'Viagem pro Chile', alvo: 12000, prazo: ym(ano + 1, 7), inicio: ym(ano, 3), inicial: 1500, fonte: 'manual', icone: 'plane', pct: 30, concluido_em: null },
      { id: 9003, dono: EU, nome: 'Notebook novo', alvo: 7000, prazo: null, inicio: ym(ano, 6), inicial: 0, fonte: 'manual', icone: 'target', pct: 15, concluido_em: null },
      { id: 9004, dono: PAR, nome: 'Curso de inglês', alvo: 3600, prazo: ym(ano + 1, 6), inicio: ym(ano, 8), inicial: 400, fonte: 'manual', icone: 'school', pct: 40, concluido_em: null },
    ],
    movs: [{ id: 9501, objetivo_id: 9002, dono: EU, mes: ym(ano, 9), valor: 300, nota: 'sobrou do mês' }],
    membros: [{ objetivo_id: 9002, dono: PAR, pct: 25, inicial: 500, inicio: ym(ano, 3) }],
  };
}

// o estado fica na aba (sessionStorage): recarregar mantém, desligar a demonstração apaga
let E = null;
function estado() {
  if (E && E.dia === iso(new Date())) return E;
  try { const g = JSON.parse(sessionStorage.getItem(ESTADO) || 'null'); if (g && g.dia === iso(new Date())) return (E = g); } catch { /* sem storage */ }
  E = inicial(); guardarEstado();
  return E;
}
function guardarEstado() { try { sessionStorage.setItem(ESTADO, JSON.stringify(E)); } catch { /* cheio ou sem storage: fica só na memória */ } }
export function limparDemo() { E = null; try { sessionStorage.removeItem(ESTADO); } catch { /* sem storage */ } }

function dadosDe(dono) {
  const e = estado(), c = e.contas[dono];
  const anos = {};
  const ord = [...c.lancs].sort((a, b) => a.ano - b.ano || a.linha - b.linha);
  for (const l of ord) (anos[l.ano] ||= []).push([l.data, l.categoria, l.tipo, l.forma, l.descricao, l.valor, l.cashback]);
  const meus = new Set(e.membros.filter(m => m.dono === dono).map(m => m.objetivo_id));
  const objetivos = e.objetivos.filter(o => o.dono === dono || meus.has(o.id));
  const ids = new Set(objetivos.map(o => o.id));
  const eu = e.contas[EU].config.nome, par = e.contas[PAR].config.nome;
  return {
    email: 'demo@exemplo.com',
    contas: dono === EU
      ? { eu: { dono: EU, email: 'alex@exemplo.com', nome: eu }, parceiro: { dono: PAR, email: 'sam@exemplo.com', nome: par }, convite: null, conviteEnviado: null }
      : { eu: { dono: EU, email: 'alex@exemplo.com', nome: eu }, parceiro: { dono: PAR, email: 'sam@exemplo.com', nome: par }, convite: null, conviteEnviado: null },
    dono, base: 'app', bases: { app: c.lancs.length }, anos, ajuste: c.ajuste, config: c.config, motivos: c.motivos,
    objetivos, movs: e.movs.filter(m => ids.has(m.objetivo_id)), plano: c.plano, membros: e.membros.filter(m => ids.has(m.objetivo_id)),
    simulacoes: c.simulacoes, bancos: c.bancos, ...carteiraDemo(dono),
    revisar: c.lancs.filter(l => l.revisar).length + c.rateios.filter(r => r.status === 'nova').length,
  };
}

// investimentos, cartões e rendimentos de exemplo, no formato da leitura da Pluggy
function carteiraDemo(dono) {
  const hoje = new Date(), d = n => diasAtras(hoje, n), eu = dono === EU;
  const investimentos = eu ? [
    { ext_id: 'd1', instituicao: 'Banco Inter', nome: 'CDB Inter Liquidez Diária', tipo: 'FIXED_INCOME', subtipo: 'CDB', codigo: 'CDB24A1', saldo: 9840.55, investido: 9000, taxa: 105, indexador: 'CDI', vencimento: null, atualizado_em: `${iso(hoje)}T10:30:00Z`,
      movs: [{ data: d(40), tipo: 'BUY', valor: 1500 }, { data: d(95), tipo: 'SELL', valor: 600 }, { data: d(160), tipo: 'BUY', valor: 2000 }] },
    { ext_id: 'd2', instituicao: 'Banco Inter', nome: 'LCI Inter 2028', tipo: 'FIXED_INCOME', subtipo: 'LCI', codigo: 'LCI28B7', saldo: 5312.4, investido: 5000, taxa: 92, indexador: 'CDI', vencimento: `${hoje.getFullYear() + 2}-03-15`, atualizado_em: `${iso(hoje)}T10:30:00Z`,
      movs: [{ data: d(210), tipo: 'BUY', valor: 5000 }] },
    { ext_id: 'd3', instituicao: 'Nubank', nome: 'Tesouro Selic 2029', tipo: 'FIXED_INCOME', subtipo: 'TREASURY', codigo: 'LFT2029', saldo: 4120.8, investido: 3800, taxa: 100, indexador: 'SELIC', vencimento: '2029-03-01', atualizado_em: `${iso(hoje)}T10:30:00Z`, movs: [] },
    { ext_id: 'cof:1', instituicao: 'Mercado Pago', nome: 'Viagem', subtipo: 'Cofrinho', saldo: 3860.3, investido: null, taxa: 115, indexador: 'CDI', atualizado_em: `${iso(hoje)}T10:30:00Z`, movs: [] },
    { ext_id: 'cof:2', instituicao: 'Mercado Pago', nome: 'Emergência', subtipo: 'Cofrinho', saldo: 7980.75, investido: null, taxa: 105, indexador: 'CDI', atualizado_em: `${iso(hoje)}T10:30:00Z`, movs: [] },
  ] : [
    { ext_id: 'd4', instituicao: 'C6', nome: 'CDB C6 Bank', tipo: 'FIXED_INCOME', subtipo: 'CDB', codigo: 'CDBC6X', saldo: 3360.1, investido: 3100, taxa: 110, indexador: 'CDI', vencimento: `${hoje.getFullYear() + 1}-09-10`, atualizado_em: `${iso(hoje)}T10:30:00Z`, movs: [] },
  ];
  const investHist = [];
  for (let n = 60; n >= 0; n -= 2) for (const iv of investimentos.filter(x => x.investido != null)) { const f = 1 - n * 0.0006; investHist.push({ dia: d(n), instituicao: iv.instituicao, valor: Math.round(iv.saldo * f * 100) / 100, ganho: Math.round(((iv.saldo - iv.investido) - iv.investido * n * 0.0003) * 100) / 100 }); }
  const cartoes = eu ? [
    { ext_id: 'c1', instituicao: 'Nubank', nome: 'Nubank Ultravioleta', final: '4417', bandeira: 'MASTERCARD', limite: 9000, disponivel: 7751.9, fatura: 1248.6, fechamento: d(-6), vencimento: d(-13), minimo: 267.69 },
    { ext_id: 'c2', instituicao: 'Banco Inter', nome: 'Inter Gold', final: '0921', bandeira: 'MASTERCARD', limite: 3500, disponivel: 3413.8, fatura: 86.2, fechamento: d(-15), vencimento: d(-22), minimo: 61.8 },
  ] : [
    { ext_id: 'c3', instituicao: 'C6', nome: 'C6 Carbon', final: '3380', bandeira: 'MASTERCARD', limite: 4200, disponivel: 3610, fatura: 590, fechamento: d(-9), vencimento: d(-16), minimo: 88.5 },
  ];
  // compras dentro das faturas: a que vence (fechada) e a aberta, com parcelas
  const cx = (id, cartao, n, desc, valor, bill, pn = null, pt = null) => ({ tx_id: id, cartao_id: cartao, data: d(n), descricao: desc, valor, parcela_n: pn, parcela_total: pt, bill_id: bill, status: 'POSTED' });
  const cartaoTx = eu ? [
    cx('t1', 'c1', 20, 'Mercado Angeloni', 286.4, 'b1'), cx('t2', 'c1', 18, 'Netflix', 39.9, 'b1'), cx('t3', 'c1', 15, 'Magazine Luiza', 189.9, 'b1', 2, 6),
    cx('t4', 'c1', 12, 'Posto Shell', 210, 'b1'), cx('t5', 'c1', 10, 'iFood', 74.5, 'b1'), cx('t6', 'c1', 4, 'Uber', 31.2, null), cx('t7', 'c1', 2, 'Amazon', 412.7, null, 1, 3),
    cx('t8', 'c2', 8, 'Spotify', 21.9, 'b2'), cx('t9', 'c2', 3, 'Farmácia São João', 64.3, null),
  ] : [cx('t10', 'c3', 6, 'Renner', 159.9, 'b3', 1, 4)];
  const faturas = eu ? [{ bill_id: 'b1', cartao_id: 'c1', vencimento: d(-13), total: 800.7 }, { bill_id: 'b2', cartao_id: 'c2', vencimento: d(-22), total: 21.9 }]
    : [{ bill_id: 'b3', cartao_id: 'c3', vencimento: d(-16), total: 159.9 }];
  return { investimentos, investHist, cartoes, rendFora: eu ? [{ instituicao: 'Mercado Pago', valor: 12.4, total: 31.05, coberto: 1 }] : [], cartaoTx, faturas };
}

function extratoDemo(dono, tipo) {
  const hoje = new Date();
  if (dono !== EU) return [];
  const feitos = new Set(estado().extratoLancados || []);
  if (tipo === 'rendimentos') {
    return Array.from({ length: 20 }, (_, n) => ({ id: `r${n}`, data: diasAtras(hoje, n), descricao: 'Rendimentos', valor: Math.round((1.9 + (n % 3) * 0.07) * 100) / 100, instituicao: 'Banco Inter', status: 'ignorada', motivo: 'rendimento automático da conta' }));
  }
  return [
    { id: 'i1', data: diasAtras(hoje, 1), descricao: 'Transferência para conta própria Nubank', valor: -500, instituicao: 'Inter', status: 'nao_lancada', motivo: 'transferência própria' },
    { id: 'i2', data: diasAtras(hoje, 4), descricao: 'Pagamento de fatura', valor: -1320.4, instituicao: 'Nubank', status: 'ignorada', motivo: 'pagamento da fatura (as compras já foram lançadas)' },
    { id: 'i3', data: diasAtras(hoje, 9), descricao: 'Pix recebido Maria Lima', valor: 45, instituicao: 'Nubank', status: 'nao_lancada', motivo: 'entrada de terceiro (reembolso, divisão de conta...)' },
  ].filter(x => !feitos.has(x.id));
}

// compatível com quem ainda chama (gráficos de exemplo, testes)
export function demoDados() { return dadosDe(EU); }
export function demoLancamentos() { return listaOrdenada(EU); }
const listaOrdenada = dono => [...estado().contas[dono].lancs].sort((a, b) => b.data.localeCompare(a.data) || b.linha - a.linha);

function validar(c) {
  const data = String(c.data || '').slice(0, 10);
  const d = new Date(data + 'T12:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || isNaN(d)) return { erro: 'data inválida' };
  const valor = Number(String(c.valor ?? '').replace(',', '.'));
  if (!Number.isFinite(valor)) return { erro: 'valor inválido' };
  if (!c.categoria) return { erro: 'categoria obrigatória' };
  if (!c.tipo) return { erro: 'tipo obrigatório' };
  // "conta pro mês seguinte", igual ao servidor: a data vira o dia 1 do mês seguinte e o dia em que caiu fica em data_real
  let comp = data, dataReal = null;
  if (c.seguinte === true) { comp = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10); dataReal = data; }
  else if (c.seguinte == null && /^\d{4}-\d{2}-\d{2}$/.test(c.data_real || '')) dataReal = c.data_real;
  const dc = new Date(comp + 'T12:00:00Z');
  return { l: { data: comp, data_real: dataReal, ano: dc.getUTCFullYear(), mes: MES_PLANILHA[dc.getUTCMonth()], categoria: String(c.categoria), tipo: String(c.tipo).toUpperCase(), forma: String(c.forma || ''), descricao: String(c.descricao || ''), valor: Math.round(valor * 1e4) / 1e4, cashback: Number(String(c.cashback ?? 0).replace(',', '.')) || 0 } };
}

function resumoMes(dono, ym) {
  const c = estado().contas[dono];
  const [a, m] = ym.split('-').map(Number);
  const ant = m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
  const doMes = x => c.lancs.filter(l => l.data.slice(0, 7) === x);
  const tot = ls => ({
    receita: cent(ls.filter(l => l.tipo === 'ENTRADA').reduce((s, l) => s + l.valor, 0)),
    despesa: cent(ls.filter(l => l.tipo === 'SAÍDA').reduce((s, l) => s + l.valor, 0)),
    investido: cent(ls.filter(l => l.categoria === 'Investimento').reduce((s, l) => s + l.valor, 0) - ls.filter(l => ['Resgate', 'Rendimentos'].includes(l.categoria)).reduce((s, l) => s + l.valor, 0)),
  });
  const ls = doMes(ym);
  if (!ls.length) return { mensagens: [{ de: 'bot', tipo: 'texto', texto: 'Ainda não tem lançamentos nesse mês pra resumir.' }] };
  const t = tot(ls), tA = tot(doMes(ant)), nome = MESES[m - 1], nomeAnt = MESES[Number(ant.slice(5)) - 1];
  const economia = cent(t.receita - t.despesa), pct = t.receita ? Math.round(economia / t.receita * 100) : null;
  const v = tA.despesa ? Math.round((t.despesa / tA.despesa - 1) * 100) : null;
  const msgs = [{ de: 'bot', tipo: 'texto', texto: `Fechamento de ${nome}: entrou ${brl(t.receita)} e saiu ${brl(t.despesa)}${v == null ? '' : ` (${v > 0 ? `${v}% a mais` : v < 0 ? `${-v}% a menos` : 'igual'} que em ${nomeAnt})`}. ${economia >= 0 ? `Sobrou ${brl(economia)}${pct != null ? `, ${pct}% do que entrou` : ''}.` : `Faltou ${brl(-economia)} pra fechar no zero.`}` }];
  const meta = c.plano.find(p => p.ano === a && p.mes === m)?.meta;
  if (meta != null || t.investido) msgs.push({ de: 'bot', tipo: 'texto', texto: `Investimento: ${brl(t.investido)} líquido${meta != null ? ` de uma meta de ${brl(meta)} (${t.investido >= meta ? 'bateu a meta' : `faltaram ${brl(meta - t.investido)}`})` : ''}.` });
  const cats = {};
  for (const l of ls) if (l.tipo === 'SAÍDA') cats[l.categoria] = (cats[l.categoria] || 0) + l.valor;
  const topo = Object.entries(cats).sort((x, y) => y[1] - x[1]).slice(0, 5);
  if (topo.length) msgs.push({ de: 'bot', tipo: 'lista', texto: 'Pra onde foi o dinheiro:', itens: topo.map(([k, x]) => [k, brl(x)]) });
  const maiores = ls.filter(l => l.tipo === 'SAÍDA').sort((x, y) => y.valor - x.valor).slice(0, 5);
  if (maiores.length) msgs.push({ de: 'bot', tipo: 'lista', texto: 'Maiores gastos:', itens: maiores.map(g => [`${g.data.slice(8)}/${g.data.slice(5, 7)} · ${g.descricao}`, brl(g.valor)]) });
  const notas = [...c.notas].sort((x, y) => y.fixada - x.fixada).slice(0, 5);
  if (notas.length) msgs.push({ de: 'bot', tipo: 'lista', texto: 'Suas anotações, pra lembrar do combinado:', itens: notas.map(n => [`${n.fixada ? '📌 ' : ''}${n.texto}`, '']) });
  msgs.push({ de: 'bot', tipo: 'texto', texto: 'Quer olhar algo? Dá pra perguntar "quanto gastei de ifood mês passado?" ou anotar uma ideia nova com "anota: …".' });
  return { titulo: `Resumo de ${nome} de ${a}`, mensagens: msgs };
}

// a leitura dos bancos de mentira: na primeira vez traz duas compras novas, depois avisa que acabou de ler
function sincronizarDemo(dono) {
  const e = estado(), c = e.contas[dono];
  if (c.lido) return { ok: true, recente: true, lido_em: c.lido, libera_em: new Date(new Date(c.lido).getTime() + 10 * 60000).toISOString() };
  const hoje = iso(new Date()), mes = MES_PLANILHA[Number(hoje.slice(5, 7)) - 1], ano = Number(hoje.slice(0, 4));
  const novos = [
    { categoria: 'Alimentação', forma: 'Crédito', descricao: 'PADARIA PAO DOURADO', valor: 18.9, revisar: null, sugerido: 1, opcoes: null },
    { categoria: 'Lazer', forma: 'Crédito', descricao: 'INGRESSO.COM', valor: 64, revisar: SUGERIDA, sugerido: 1, opcoes: JSON.stringify(['Lazer', 'Outros']) },
  ];
  for (const n of novos) c.lancs.push({ id: e.prox++, ano, linha: e.prox, data: hoje, mes, tipo: 'SAÍDA', cashback: 0, origem: 'pluggy', ext_id: null, chave: n.descricao.toLowerCase(), nota: null, criado_em: agoraIso(), alterado_em: null, ...n });
  c.lido = agoraIso();
  guardarEstado();
  return { ok: true, novos: 2, revisar: 1 };
}

// responde no lugar da API enquanto a demo estiver ligada. Devolve null quando a chamada deve ir pro servidor
// (IA, áudio e avisos do aparelho), que recebe x-demo pra não usar nada da conta de verdade
export function respostaDemo(url, metodo, init = {}) {
  const json = (corpo, status = 200) => Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } }));
  const u = new URL(url, location.origin), p = u.pathname;
  if (/^\/api\/(chat(\/(ajuste|audio|ia|acao))?|push\/.*|avisos\/novos)$/.test(p) && p !== '/api/chat/resumo') return null;
  const e = estado();
  const cab = new Headers(init.headers || {});
  const dono = cab.get('x-conta') === PAR ? PAR : EU;
  const c = e.contas[dono];
  let corpo = {};
  try { corpo = init.body ? JSON.parse(init.body) : {}; } catch { /* sem corpo */ }
  const feito = (r = { ok: true }, st = 200) => { guardarEstado(); return json(r, st); };

  // a conta de exemplo da outra pessoa deixa os lançamentos borrados: igual ao servidor, só o total do mês sai
  if (p === '/api/dados') return json(dono === PAR ? soTotais(dadosDe(dono), c.config.nome, iso(new Date())) : dadosDe(dono));
  if (p === '/api/lancamentos' && metodo === 'GET') return json(dono === PAR ? { base: 'app', lancamentos: [], borrado: true } : { base: 'app', lancamentos: listaOrdenada(dono) });
  if (p === '/api/lancamentos' && metodo === 'POST') {
    const { l, erro } = validar(corpo);
    if (erro) return json({ erro }, 400);
    const novo = { id: e.prox++, linha: e.prox, origem: corpo.origem === 'chat' ? 'chat' : 'manual', ext_id: null, revisar: null, sugerido: 0, opcoes: null, chave: corpo.chave || null, nota: null, criado_em: agoraIso(), alterado_em: agoraIso(), ...l };
    c.lancs.push(novo);
    return feito({ lancamento: novo }, 201);
  }
  if (p === '/api/lancamentos/confirmar') {
    const ls = c.lancs.filter(l => l.revisar === SUGERIDA && l.categoria !== 'Outros');
    for (const l of ls) Object.assign(l, { revisar: null, sugerido: 0 });
    return feito({ ok: true, confirmados: ls.length });
  }
  const ml = p.match(/^\/api\/lancamentos\/(\d+)$/);
  if (ml) {
    const i = c.lancs.findIndex(l => l.id === Number(ml[1]));
    if (i < 0) return json({ erro: 'lançamento não encontrado' }, 404);
    if (metodo === 'DELETE') { c.lancs.splice(i, 1); return feito(); }
    const { l, erro } = validar({ ...c.lancs[i], ...corpo });
    if (erro) return json({ erro }, 400);
    c.lancs[i] = { ...c.lancs[i], ...l, ...(corpo.nota !== undefined ? { nota: corpo.nota } : {}), ...(corpo.privado != null ? { privado: corpo.privado ? 1 : 0 } : {}), revisar: null, sugerido: 0, alterado_em: agoraIso() };
    return feito({ lancamento: c.lancs[i] });
  }

  if (p === '/api/notas' && metodo === 'GET') return json({ eu: EU, parceiro: PAR, notas: [...c.notas].sort((a, b) => b.fixada - a.fixada || String(b.criada_em).localeCompare(String(a.criada_em))) });
  if (p === '/api/notas' && metodo === 'POST') {
    const t = String(corpo.texto || '').trim().slice(0, 2000);
    if (!t) return json({ erro: 'escreva alguma coisa' }, 400);
    const n = { id: e.prox++, texto: t, fixada: corpo.fixada ? 1 : 0, rotulo: corpo.rotulo || 'casal', criada_em: agoraIso(), alterada_em: agoraIso() };
    c.notas.push(n);
    return feito({ nota: n });
  }
  const mn = p.match(/^\/api\/notas\/(\d+)$/);
  if (mn) {
    const n = c.notas.find(x => x.id === Number(mn[1]));
    if (!n) return json({ erro: 'anotação não encontrada' }, 404);
    if (metodo === 'DELETE') { c.notas = c.notas.filter(x => x !== n); return feito(); }
    if (corpo.texto) n.texto = String(corpo.texto).slice(0, 2000);
    if (corpo.fixada != null) n.fixada = corpo.fixada ? 1 : 0;
    if (corpo.rotulo) n.rotulo = corpo.rotulo;
    n.alterada_em = agoraIso();
    return feito({ nota: n });
  }

  // resumo da semana da demonstração: a mesma conta do servidor, nos lançamentos de mentira
  if (p === '/api/chat/semana') {
    const fim = iso(new Date()), ini = diasAtras(new Date(), 6), INV = new Set(['Investimento', 'Resgate', 'Rendimentos']);
    const gs = c.lancs.filter(l => l.tipo === 'SAÍDA' && !INV.has(l.categoria) && l.data >= ini && l.data <= fim);
    if (!gs.length) return json({ mensagens: [{ de: 'bot', tipo: 'texto', texto: 'Nenhum gasto nos últimos 7 dias.' }] });
    const tot = cent(gs.reduce((s, l) => s + l.valor, 0)), cats = {};
    for (const l of gs) cats[l.categoria] = (cats[l.categoria] || 0) + l.valor;
    const top = Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${brl(v)}`).join(', ');
    const g = [...gs].sort((a, b) => b.valor - a.valor)[0];
    return json({ mensagens: [{ de: 'bot', tipo: 'texto', texto: `Na semana (${ini.slice(8)}/${ini.slice(5, 7)} a ${fim.slice(8)}/${fim.slice(5, 7)}) saíram ${brl(tot)} em ${gs.length} gastos. Mais em ${top}; o maior foi ${g.descricao} (${brl(g.valor)}).` }] });
  }
  if (p === '/api/chat/resumo') {
    const ym = /^\d{4}-\d{2}$/.test(String(corpo.mes || '')) ? corpo.mes : (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return iso(d).slice(0, 7); })();
    return json(resumoMes(dono, ym));
  }
  if (p === '/api/chat/conversas' && metodo === 'GET') return json({ conversas: [...e.contas[EU].conversas].sort((a, b) => b.atualizada_em.localeCompare(a.atualizada_em)).map(({ id, titulo, criada_em, atualizada_em }) => ({ id, titulo, criada_em, atualizada_em })) });
  if (p === '/api/chat/conversas' && metodo === 'POST') {
    const cv = { id: e.prox++, titulo: String(corpo.titulo || 'Nova conversa').slice(0, 80), mensagens: corpo.mensagens || [], criada_em: agoraIso(), atualizada_em: agoraIso() };
    e.contas[EU].conversas.push(cv);
    return feito({ id: cv.id });
  }
  const mc = p.match(/^\/api\/chat\/conversas\/(\d+)$/);
  if (mc) {
    const eu = e.contas[EU];
    const cv = eu.conversas.find(x => x.id === Number(mc[1]));
    if (!cv) return json({ erro: 'conversa não encontrada' }, 404);
    if (metodo === 'GET') return json(cv);
    if (metodo === 'DELETE') { eu.conversas = eu.conversas.filter(x => x !== cv); return feito(); }
    if (corpo.titulo) cv.titulo = String(corpo.titulo).slice(0, 80);
    if (Array.isArray(corpo.mensagens)) cv.mensagens = corpo.mensagens.slice(-200);
    cv.atualizada_em = agoraIso();
    return feito();
  }

  // contas fixas da demonstração: mesma montagem do servidor (fixas-base.js), com as regras e os ajustes guardados na aba
  if (p === '/api/fixas' && metodo === 'GET') {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 4);
    const desde = iso(d);
    const lancamentos = c.lancs.filter(x => x.tipo === 'SAÍDA' && x.data >= desde && /fixo/i.test(x.descricao || ''));
    const aj = lerAjustesFixas(c.fixasAj);
    const itens = montarFixas({ auto: c.auto || {}, aj, lancamentos, daNova: (nome, k) => c.lancs.filter(x => x.tipo === 'SAÍDA' && x.data >= desde && chaveFixa(x.descricao).includes(k)) });
    return json({ hoje: iso(new Date()), itens, pular: aj.pular, dispensadas: aj.dispensadas, mantidas: aj.mantidas });
  }
  if (p === '/api/fixas' && metodo === 'PUT') {
    const aj = lerAjustesFixas(c.fixasAj), auto = c.auto || { fixos: [] };
    const r = aplicarMudanca(auto, aj, corpo, iso(new Date()).slice(0, 7));
    if (r.erro) return json({ erro: r.erro }, 400);
    c.fixasAj = aj; c.auto = auto;
    if (r.renomearLanc) for (const l of c.lancs) if (ehDaFixa(l.descricao, r.renomearLanc.de)) l.descricao = `${r.renomearLanc.para} - fixo`;
    return feito();
  }
  // categorias, formas e cashback: renomear muda os lançamentos junto, igual ao servidor
  if (p === '/api/listas' && metodo === 'PUT') {
    const limpa = a => [...new Set((Array.isArray(a) ? a : []).map(x => String(x || '').trim().slice(0, 50)).filter(Boolean))];
    const despesas = limpa(corpo.despesas), formas = limpa(corpo.formas);
    if (!despesas.length) return json({ erro: 'deixe pelo menos uma categoria de gasto' }, 400);
    c.config.lista_despesas = despesas; c.config.lista_entradas = limpa(corpo.entradas).filter(x => !despesas.includes(x)); c.config.lista_formas = formas;
    c.config.cashback_formas = Object.fromEntries(Object.entries(corpo.cashback || {}).filter(([f, v]) => formas.includes(f) && Number(v) > 0).map(([f, v]) => [f, Number(v)]));
    for (const campo of ['categoria', 'forma']) for (const [de, para] of Object.entries(corpo.renomear?.[campo] || {})) for (const l of c.lancs) if (l[campo] === de) l[campo] = para;
    return feito({ ok: true });
  }
  // hábitos: na demonstração guardam só as contas fixas, os lugares e as pessoas, sem reconhecer extrato
  if (p === '/api/habitos' && metodo === 'GET') {
    const h = c.habitos || { lugares: [], pessoas: [], salario: null, titular: [] };
    // o que a demonstração "aprendeu": o salário dos últimos meses
    const sal = c.lancs.filter(l => l.categoria === 'Salário' && l.tipo === 'ENTRADA').sort((a, b) => (a.data < b.data ? 1 : -1));
    const aprendido = { salario: !h.salario && sal.length ? { valor: sal[0].valor, descricao: String(sal[0].descricao || 'salário').toLowerCase(), meses: new Set(sal.slice(0, 6).map(l => l.data.slice(0, 7))).size } : null, correcoes: { n: 0, exemplos: [] } };
    return json({ ...h, aprendido, respondido: true, fixos: (c.auto?.fixos || []).map((f, i) => ({ i, nome: f.nome, texto: (f.contem || []).join(', '), valor: f.valor, parte: f.lancamento?.valor ?? null, categoria: f.lancamento?.categoria || '', forma: f.lancamento?.forma || '', sem_lancar: !f.lancamento })) });
  }
  if (p === '/api/habitos' && metodo === 'PUT') {
    const velhas = c.auto?.fixos || [];
    const fixos = (corpo.fixos || []).map(x => {
      const orig = velhas[x.i] || {}, valor = lerValor(x.valor);
      if (!x.nome || !(valor > 0)) return null;
      const f = { ...orig, ...regraFixa({ nome: String(x.nome).slice(0, 40), valor, categoria: x.categoria || orig.lancamento?.categoria, forma: x.forma || orig.lancamento?.forma, dia: orig.dia }) };
      if (x.texto) f.contem = String(x.texto).split(/\s*[,;]\s*/).map(t => t.trim().toUpperCase()).filter(t => t.length >= 2);
      if (x.parte !== '' && x.parte != null) f.lancamento.valor = lerValor(x.parte);
      if (x.sem_lancar) delete f.lancamento;
      return f;
    }).filter(Boolean);
    c.auto = { ...(c.auto || {}), fixos };
    c.habitos = { lugares: corpo.lugares || [], pessoas: corpo.pessoas || [], salario: corpo.salario || null, titular: corpo.titular || [] };
    return feito({ ok: true, resolvidos: 0 });
  }
  if (p === '/api/sincronizar') return json(dono === EU ? sincronizarDemo(dono) : { ok: true });
  const mx = p.match(/^\/api\/extrato\/(.+)\/lancar$/);
  if (mx) { (e.extratoLancados ||= []).push(decodeURIComponent(mx[1])); return feito(); }
  if (p === '/api/extrato') return json({ itens: extratoDemo(dono, u.searchParams.get('tipo')) });

  if (p === '/api/rateios' && metodo === 'GET') {
    const abertos = c.rateios.filter(r => r.status === 'nova');
    return json({ rateios: abertos.map(r => ({ id: r.id, data: r.data, valor: r.valor, nome: r.nome, chave: r.chave })) });
  }
  const mr = p.match(/^\/api\/rateios\/(\d+)$/);
  if (mr) {
    const r = c.rateios.find(x => x.id === Number(mr[1]) && x.status === 'nova');
    if (!r) return json({ erro: 'esse Pix já foi resolvido' }, 409);
    if (corpo.acao === 'dividir') {
      const ids = (corpo.lancamento_ids || [corpo.lancamento_id]).map(Number), gastos = c.lancs.filter(l => ids.includes(l.id));
      if (!gastos.length) return json({ erro: 'gasto não encontrado' }, 404);
      const mudam = dividir(gastos, r);
      if (!mudam) return json({ erro: 'esse Pix é maior que o gasto. Marque mais de um' }, 400);
      for (const x of mudam) Object.assign(c.lancs.find(l => l.id === x.id), { valor: x.valor, nota: x.nota });
      r.status = 'feito';
      return feito({ ok: true, novo: mudam[0].valor });
    }
    if (corpo.acao === 'nao') { r.status = 'nao'; return feito(); }
    if (corpo.acao === 'entrada') {
      c.lancs.push({ id: e.prox++, ano: Number(r.data.slice(0, 4)), linha: e.prox, data: r.data, mes: MES_PLANILHA[Number(r.data.slice(5, 7)) - 1], categoria: 'Renda extra', tipo: 'ENTRADA', forma: 'Pix', descricao: `Pix de ${r.nome}`, valor: r.valor, cashback: 0, origem: 'pluggy', ext_id: null, revisar: null, sugerido: 0, opcoes: null, chave: null, nota: null, criado_em: agoraIso(), alterado_em: null });
      r.status = 'entrada';
      return feito();
    }
    return json({ erro: 'ação inválida' }, 400);
  }

  if (p === '/api/avisos' && metodo === 'GET') return json({ avisos: [...e.contas[EU].avisos].sort((a, b) => b.id - a.id) });
  if (p === '/api/avisos/lidos') { for (const a of e.contas[EU].avisos) a.lido = 1; return feito(); }

  if (p === '/api/plano' && metodo === 'PUT') {
    const ano = Number(corpo.ano), meses = Array.isArray(corpo.meses) ? corpo.meses.map(Number) : [Number(corpo.mes)];
    const vazio = corpo.meta === '' || corpo.meta == null;
    for (const m of meses) {
      c.plano = c.plano.filter(x => !(x.ano === ano && x.mes === m));
      if (!vazio) c.plano.push({ ano, mes: m, meta: Number(String(corpo.meta).replace(',', '.')) || 0 });
    }
    return feito();
  }
  if (p === '/api/objetivos/divisao' && metodo === 'PUT') {
    for (const x of corpo.itens || []) {
      const o = e.objetivos.find(y => y.id === Number(x.id));
      if (o && o.dono === dono) o.pct = Number(x.pct) || 0;
      const mb = e.membros.find(y => y.objetivo_id === Number(x.id) && y.dono === dono);
      if (mb) mb.pct = Number(x.pct) || 0;
    }
    return feito();
  }
  const mm = p.match(/^\/api\/objetivos\/movs\/(\d+)$/);
  if (mm && metodo === 'DELETE') { e.movs = e.movs.filter(x => x.id !== Number(mm[1])); return feito(); }
  const mo = p.match(/^\/api\/objetivos(?:\/(\d+))?(\/movs|\/membro|\/compartilhar)?$/);
  if (mo) {
    const id = mo[1] ? Number(mo[1]) : null;
    const campos = x => ({ nome: String(x.nome || '').slice(0, 60), alvo: Number(x.alvo) || 0, prazo: x.prazo || null, inicio: x.inicio, inicial: Number(x.inicial) || 0, fonte: x.fonte || 'manual', icone: x.icone || 'pig-money', pct: Number(x.pct) || 0, concluido_em: x.concluido_em || null });
    if (!id && metodo === 'POST') {
      if (!corpo.nome) return json({ erro: 'dê um nome ao objetivo' }, 400);
      const o = { id: e.prox++, dono, ...campos(corpo) };
      e.objetivos.push(o);
      return feito({ id: o.id }, 201);
    }
    const o = e.objetivos.find(x => x.id === id);
    if (!o) return json({ erro: 'objetivo não encontrado' }, 404);
    if (mo[2] === '/movs' && metodo === 'POST') {
      const mv = { id: e.prox++, objetivo_id: id, dono, mes: corpo.mes, valor: Number(corpo.valor) || 0, nota: String(corpo.nota || '').slice(0, 120) };
      e.movs.push(mv);
      return feito({ id: mv.id }, 201);
    }
    if (mo[2] === '/membro') {
      const mb = e.membros.find(x => x.objetivo_id === id && x.dono === dono);
      if (mb) Object.assign(mb, { pct: Number(corpo.pct) || 0, inicial: Number(corpo.inicial) || 0, inicio: corpo.inicio || mb.inicio });
      return feito();
    }
    if (mo[2] === '/compartilhar') {
      const outro = dono === EU ? PAR : EU;
      e.membros = e.membros.filter(x => !(x.objetivo_id === id && x.dono === outro));
      if (corpo.ativo) e.membros.push({ objetivo_id: id, dono: outro, pct: 0, inicial: 0, inicio: iso(new Date()).slice(0, 7) });
      return feito();
    }
    if (metodo === 'PUT') { Object.assign(o, campos({ ...o, ...corpo })); return feito(); }
    if (metodo === 'DELETE') {
      e.objetivos = e.objetivos.filter(x => x !== o); e.movs = e.movs.filter(x => x.objetivo_id !== id); e.membros = e.membros.filter(x => x.objetivo_id !== id);
      return feito();
    }
  }

  if (p === '/api/simulacoes' && metodo === 'POST') {
    if (!corpo.nome) return json({ erro: 'dê um nome ao cenário' }, 400);
    const s = { id: e.prox++, nome: String(corpo.nome).slice(0, 60), params: corpo.params || {}, criado_em: agoraIso() };
    c.simulacoes.push(s);
    return feito({ id: s.id }, 201);
  }
  const ms = p.match(/^\/api\/simulacoes\/(\d+)$/);
  if (ms && metodo === 'DELETE') { c.simulacoes = c.simulacoes.filter(x => x.id !== Number(ms[1])); return feito(); }

  if (p === '/api/config' && metodo === 'PUT') { c.config[corpo.chave] = corpo.valor == null ? '' : String(corpo.valor).slice(0, 200); return feito(); }
  if (p === '/api/motivo' && metodo === 'PUT') {
    c.motivos = c.motivos.filter(x => !(x.ano === Number(corpo.ano) && x.mes === Number(corpo.mes)));
    if (corpo.motivo) c.motivos.push({ ano: Number(corpo.ano), mes: Number(corpo.mes), motivo: String(corpo.motivo).slice(0, 200) });
    return feito();
  }
  if (p === '/api/ajuste' && metodo === 'PUT') { c.ajuste = [{ valor: Number(corpo.valor) || 0, saldo_real: Number(corpo.saldo_real) || 0 }]; return feito(); }
  if (p === '/api/casal/privacidade') { c.config.mostrar_ao_parceiro = corpo.mostrar ? '1' : '0'; return feito({ ok: true, mostrar: !!corpo.mostrar }); }
  if (p.startsWith('/api/casal')) return json({ erro: 'na demonstração a conta de casal já vem ligada (Alex e Sam)' }, 400);
  if (metodo === 'GET') return json({});
  return feito();
}
