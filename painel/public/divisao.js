// De qual gasto era a parte de quem mandou o Pix. As sugestões saem no aparelho; quem divide é o servidor
export const VALIDADE = 90;
const JANELA = 10, LONGE = 45;
// chance de um gasto ter sido dividido por igual entre 2, 3, 4, 5 ou 6 pessoas
const PESSOAS = [[2, 0.5], [3, 0.1], [4, 0.05], [5, 0.02], [6, 0.015]];
const VIAGEM = /airbnb|booking|hotel|pousada|hostel|ingresso|passagem/;
const PESO_CAT = { 'Alimentação': 0, Lazer: 0, Transporte: -0.8, Outros: -1.3 };

const cent = v => Math.round(Number(v) * 100) / 100;
export const brl = v => `R$ ${Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
const deBrl = s => Number(s.replace(/\./g, '').replace(',', '.'));
const limpo = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
const diaDe = d => Date.parse(d) / 864e5;
// texto e dia de cada gasto, guardados porque as contas passam muitas vezes pelo mesmo
const prontos = new WeakMap();
const de = l => prontos.get(l) || (prontos.set(l, { desc: limpo(l.descricao), dia: diaDe(l.data) }), prontos.get(l));
const dias = (pix, l) => pix.dia - de(l).dia;

// quem já devolveu a parte num gasto fica escrito na nota dele
const DEVOLVEU = /\. ([^.]+?) devolveu R\$ ([\d.]+,\d\d) por Pix/g;
const devolucoes = l => [...String(l.nota || '').matchAll(DEVOLVEU)].map(m => ({ nome: m[1], valor: deBrl(m[2]) }));
export function valorOriginal(l) {
  const m = /^Divisão: o gasto original foi R\$ ([\d.]+,\d\d)\./.exec(l.nota || '');
  return m ? deBrl(m[1]) : Number(l.valor);
}

// valor redondo bate com muita conta por acaso: 50 é 1/4 de 200, mas também é só um 50
const passo = v => [10, 5, 1, 0.5].find(p => cent(v) % p === 0) || 0.04;

// quanto o valor do Pix combina com o total: metade, um terço... com centavo exato, arredondado ou por perto
function combina(v, total) {
  const redondo = passo(v);
  let soma = 0.35 / total, melhor = null;
  for (const [n, chance] of PESSOAS) {
    const dif = Math.abs(v - total / n), perto = Math.max(0.5, v * 0.01);
    const p = chance * ((dif <= 0.02 ? 0.6 / redondo : 0) + (dif <= perto ? 0.25 / Math.max(2 * perto, redondo) : 0) + (dif <= v * 0.05 ? 0.15 / (v * 0.1) : 0));
    soma += p;
    if (dif <= perto && dif <= v * 0.02 && (!melhor || p > melhor.p)) melhor = { n, p };
  }
  return { soma, n: melhor?.n || null };
}

function contexto(g, pix, pessoa) {
  const d = Math.min(...g.map(l => dias(pix, l)).map(x => (x < 0 ? 100 - x : x)));
  let p = d > 100 ? (d - 100 <= 3 ? -0.7 : -2) : d <= 1 ? 0 : d <= 3 ? -0.4 : d <= 7 ? -1 : d <= JANELA ? -1.6 : -3;
  p += Math.max(...g.map(l => (VIAGEM.test(de(l).desc) ? 0 : PESO_CAT[l.categoria] ?? -2)));
  if (g.some(l => pix.descs.includes(de(l).desc))) p += 1.2;
  if (g.some(l => (pessoa.categorias || []).includes(l.categoria))) p += 0.4;
  const antes = g.flatMap(devolucoes);
  if (antes.some(x => limpo(x.nome).split(' ')[0] === pix.quem)) p -= 3;
  else if (antes.some(x => Math.abs(x.valor - pix.valor) < 0.005)) p += 3;
  return p;
}

function quando(g, pix) {
  const d = Math.min(...g.map(l => dias(pix, l)));
  return d === 0 ? 'no mesmo dia' : d === 1 ? 'um dia antes' : d > 1 ? `${d} dias antes` : d === -1 ? 'um dia depois do Pix' : `${-d} dias depois do Pix`;
}

// até 3 gastos (ou somas de gastos do mesmo lugar ou do mesmo dia), do mais provável pro menos, com o motivo.
// "nenhum destes" também disputa: sem nada que combine, as chances ficam baixas e a tela avisa
export function sugestoes(lancs, recebido, pessoa = {}) {
  const v = Number(recebido.valor), quem = limpo(recebido.nome).split(' ')[0];
  const pix = { ...recebido, quem, dia: diaDe(recebido.data), descs: (pessoa.descricoes || []).map(limpo) };
  const perto = lancs.filter(l => {
    const d = dias(pix, l);
    return l.tipo === 'SAÍDA' && l.valor > 0 && d <= LONGE && d >= -JANELA && l.categoria !== 'Moradia' && !/\bfixo\b/.test(de(l).desc) && !(quem && de(l).desc.startsWith(`pix para ${quem}`));
  });
  const grupos = perto.filter(l => dias(pix, l) <= JANELA).map(l => [l]);
  for (const l of perto) if (dias(pix, l) > JANELA) grupos.push([l]);
  const juntar = chave => {
    const m = new Map();
    for (const l of perto) m.set(chave(l), [...(m.get(chave(l)) || []), l]);
    for (const g of m.values()) {
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) if (Math.abs(de(g[i]).dia - de(g[j]).dia) <= JANELA) grupos.push([g[i], g[j]]);
      if (g.length > 2 && g.length <= 5) grupos.push(g);
    }
  };
  juntar(l => de(l).desc); juntar(l => l.data);

  const vistos = new Set(), avaliados = [];
  for (const g of grupos) {
    const chave = g.map(l => l.id).sort().join();
    if (vistos.has(chave) || g.reduce((t, l) => t + Number(l.valor), 0) < v - 0.005) continue;
    vistos.add(chave);
    const total = cent(g.reduce((t, l) => t + valorOriginal(l), 0)), { soma, n } = combina(v, total);
    // gasto antigo e soma de gastos só valem com a conta batendo
    if (!n && (g.length > 1 || dias(pix, g[0]) > JANELA)) continue;
    const mesmoLugar = new Set(g.map(l => de(l).desc)).size === 1;
    avaliados.push({ g, total, n, base: Math.exp(contexto(g, pix, pessoa) - (g.length === 1 ? 0 : mesmoLugar ? 0.5 : 1.5)), soma });
  }
  const bases = avaliados.reduce((t, a) => t + a.base, 0) || 1;
  const pesos = avaliados.map(a => 0.7 * a.base / bases * a.soma), tudo = pesos.reduce((t, p) => t + p, 0) + 0.3 / (5 * v);
  return avaliados.map((a, i) => ({ ...a, chance: pesos[i] / tudo })).filter(a => a.chance >= 0.08).sort((a, b) => b.chance - a.chance).slice(0, 3).map(a => ({
    id: a.g[0].id, ids: a.g.map(l => l.id), data: a.g[0].data, categoria: a.g[0].categoria, valor: a.total,
    descricao: [...new Set(a.g.map(l => l.descricao))].join(' + '),
    motivo: a.n ? `${a.n === 2 ? 'metade' : `1/${a.n}`} de ${brl(a.total)}${a.g.length > 1 ? `, somando ${a.g.length} gastos` : ''}` : quando(a.g, pix),
    provavel: !!a.n && a.chance >= 0.5,
  }));
}

// tira o Pix dos gastos escolhidos, começando pelo maior, e conta na nota de cada um
export function dividir(gastos, pix) {
  let falta = cent(pix.valor);
  const out = [];
  for (const g of [...gastos].sort((a, b) => b.valor - a.valor)) {
    const tira = Math.min(falta, Number(g.valor));
    if (!(tira > 0)) continue;
    falta = cent(falta - tira);
    const valor = cent(g.valor - tira), jaTem = /^Divisão: /.test(g.nota || '');
    const comeco = jaTem ? g.nota.replace(/ Valor ajustado para .*$/, '') : `Divisão: o gasto original foi ${brl(g.valor)}.`;
    out.push({ id: g.id, valor, nota: `${comeco} ${pix.nome} devolveu ${brl(tira)} por Pix em ${pix.data.split('-').reverse().join('/')}. Valor ajustado para ${brl(valor)}.` });
  }
  return falta > 0.005 ? null : out;
}
