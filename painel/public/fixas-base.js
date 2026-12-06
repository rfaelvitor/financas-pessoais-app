// Regras das contas fixas que o servidor e a demonstração usam igual: montar a lista e aplicar uma mudança.
// Sem DOM e sem banco: recebe os fatos e devolve o resultado

export const chaveFixa = d => String(d || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\(.*?\)/g, '').replace(/[-–]?\s*fixo\b/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

export function lerAjustesFixas(v) {
  let a = {};
  try { a = typeof v === 'string' ? JSON.parse(v || '{}') : (v || {}); } catch { a = {}; }
  return { pular: a.pular && typeof a.pular === 'object' ? a.pular : {}, ignorar: Array.isArray(a.ignorar) ? a.ignorar : [], valores: a.valores && typeof a.valores === 'object' ? a.valores : {}, novas: Array.isArray(a.novas) ? a.novas : [],
    dispensadas: Array.isArray(a.dispensadas) ? a.dispensadas : [], mantidas: a.mantidas && typeof a.mantidas === 'object' ? a.mantidas : {},
    variaveis: Array.isArray(a.variaveis) ? a.variaveis : [] };
}

const centavos = v => Math.round(Number(v) * 100) / 100;

// uma conta fixa nova vira regra dos hábitos: aparece em Ajustes → Seus hábitos, é lançada no dia 1 e a cobrança do banco é reconhecida
export function regraFixa({ nome, valor, categoria, forma, dia }) {
  const v = centavos(valor);
  return { nome, contem: [nome.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '')], valor: v, tolerancia: Math.max(1, centavos(v * 0.05)), lancar: true, quiz: true,
    ...(dia ? { dia } : {}), lancamento: { categoria: categoria || 'Outros', forma: forma || 'Débito', descricao: `${nome.toLowerCase()} - fixo`, valor: v } };
}

// auto: config "automacao"; aj: lerAjustesFixas; pagamentos: cobranças do banco reconhecidas como fixo (motivo "gasto fixo NOME");
// lancamentos: os que têm "fixo" na descrição; daNova(nome, chave): lançamentos das contas criadas antes de existir a regra
export function montarFixas({ auto = {}, aj, pagamentos = [], lancamentos = [], daNova = () => [] }) {
  const itens = [], porChave = new Map();
  for (const f of auto.fixos || []) {
    const lc = f.lancamento || null;
    const it = { nome: f.nome, valor: Number(lc?.valor ?? f.valor) || 0, cobranca: Number(f.valor) || 0, categoria: lc?.categoria || '', forma: lc?.forma || '',
      descricao: lc?.descricao || f.nome, sem_lancar: !lc, regra: true, pagamentos: [], lancamentos: [], ...(f.dia ? { dia: f.dia } : {}), ...(f.inicio ? { inicio: f.inicio } : {}) };
    itens.push(it);
    porChave.set(chaveFixa(it.descricao), it);
    porChave.set(chaveFixa(f.nome), it);
  }
  for (const p of pagamentos) {
    const nome = String(p.motivo).replace(/^gasto fixo /, '').replace(/\s*\(.*$/, '');
    const it = itens.find(x => x.nome === nome);
    if (it) it.pagamentos.push({ data: p.data, valor: Math.abs(Number(p.valor) || 0) });
  }
  for (const l of lancamentos) {
    const k = chaveFixa(l.descricao);
    let it = porChave.get(k);
    if (!it) {
      it = { nome: l.descricao.replace(/\s*[-–]\s*fixo\b/i, '').trim(), valor: 0, cobranca: 0, categoria: l.categoria, forma: l.forma, descricao: l.descricao, regra: false, pagamentos: [], lancamentos: [] };
      itens.push(it); porChave.set(k, it);
    }
    it.lancamentos.push({ id: l.id, data: l.data, data_real: l.data_real || null, valor: l.valor });
    if (!it.regra) { it.valor = l.valor; it.categoria = l.categoria; it.forma = l.forma; }
  }
  for (const n of aj.novas) {
    const k = chaveFixa(n.nome);
    let it = porChave.get(k);
    if (!it) { it = { nome: n.nome, valor: n.valor, cobranca: n.valor, categoria: n.categoria || '', forma: n.forma || '', descricao: n.nome, regra: false, pagamentos: [], lancamentos: [] }; itens.push(it); porChave.set(k, it); }
    it.nova = true; it.dia = n.dia || it.dia || null;
    for (const l of daNova(n.nome, k)) if (!it.lancamentos.some(x => x.id === l.id)) it.lancamentos.push(l);
  }
  for (const it of itens) {
    const v = aj.valores[it.nome];
    // valor e dia combinados valem a partir do mês em que mudaram (o app usa "desde" pra não reescrever o passado)
    if (v) { if (v.valor > 0) { it.valor = v.valor; it.valorNovo = v.valor; if (!it.regra) it.cobranca = v.valor; } if (v.dia) it.dia = v.dia; it.desde = v.desde; }
    it.parada = aj.ignorar.includes(it.nome);
    // valor que muda todo mês (gasolina, luz): a previsão usa a média dos últimos meses
    it.variavel = (aj.variaveis || []).includes(it.nome);
  }
  return itens;
}

// pular um mês, parar de prever, voltar, mudar valor ou dia, criar e tirar. Muda auto e aj no lugar.
// Devolve { erro } ou { mudouAuto, valorAntigo }
export function aplicarMudanca(auto, aj, c, mesAtual) {
  const nome = String(c.nome || '').trim().slice(0, 60), acao = String(c.acao || '');
  if (!nome) return { erro: 'qual conta fixa?' };
  const regra = auto?.fixos?.find(f => f.nome === nome) || null;
  const mes = /^\d{4}-\d{2}$/.test(String(c.mes || '')) ? c.mes : mesAtual;
  const valor = centavos(String(c.valor ?? '').replace(',', '.'));
  const dia = Number(c.dia) >= 1 && Number(c.dia) <= 31 ? Math.round(Number(c.dia)) : null;
  let mudouAuto = false, valorAntigo = null, renomearLanc = null;
  if (acao === 'pular') aj.pular[mes] = [...new Set([...(aj.pular[mes] || []), nome])];
  else if (acao === 'despular') aj.pular[mes] = (aj.pular[mes] || []).filter(n => n !== nome);
  else if (acao === 'parar') aj.ignorar = [...new Set([...aj.ignorar, nome])];
  else if (acao === 'voltar') { aj.ignorar = aj.ignorar.filter(n => n !== nome); for (const k of Object.keys(aj.pular)) aj.pular[k] = aj.pular[k].filter(n => n !== nome); }
  else if (acao === 'valor') {
    if (!(valor > 0) && !dia) return { erro: 'diga o valor novo ou o dia' };
    if (regra && valor > 0) {
      const velho = Number(regra.valor);
      valorAntigo = Number(regra.lancamento?.valor ?? velho);
      if (velho && velho !== valor) regra.valores_anteriores = [...new Set([...(regra.valores_anteriores || []), velho])].slice(-4);
      if (regra.lancamento && Number(regra.lancamento.valor ?? velho) === velho) regra.lancamento.valor = valor;
      regra.valor = valor; regra.tolerancia = Math.max(Number(regra.tolerancia) || 1, centavos(valor * 0.05));
    }
    if (regra && dia) regra.dia = dia;
    if (regra) mudouAuto = true;
    aj.valores[nome] = { ...(aj.valores[nome] || {}), ...(valor > 0 ? { valor } : {}), ...(dia ? { dia } : {}), desde: mes };
  } else if (acao === 'criar') {
    if (!(valor > 0)) return { erro: 'diga o valor da conta' };
    if (regra || aj.novas.some(n => n.nome.toLowerCase() === nome.toLowerCase())) return { erro: `já existe uma conta fixa ${nome}` };
    // sem dia, vale o de hoje; se o dia deste mês já passou, começa no mês que vem (não lança nem cobra o que já foi)
    const hoje = new Date(Date.now() - 3 * 3600_000), diaHoje = hoje.getUTCDate();
    const d = dia || diaHoje, prox = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1, 1)).toISOString().slice(0, 7);
    const inicio = d < diaHoje && mes === mesAtual ? prox : mes;
    auto.fixos = [...(auto.fixos || []), { ...regraFixa({ nome, valor, categoria: String(c.categoria || '').slice(0, 50), forma: String(c.forma || '').slice(0, 50), dia: d }), inicio }];
    aj.ignorar = aj.ignorar.filter(n => n !== nome);
    mudouAuto = true;
  } else if (acao === 'remover') {
    if (aj.novas.some(n => n.nome === nome)) aj.novas = aj.novas.filter(n => n.nome !== nome);
    else if (!regra) aj.ignorar = [...new Set([...aj.ignorar, nome])];
    if (regra) { auto.fixos = auto.fixos.filter(f => f !== regra); aj.ignorar = aj.ignorar.filter(n => n !== nome); delete aj.valores[nome]; mudouAuto = true; }
    aj.variaveis = (aj.variaveis || []).filter(n => n !== nome);
  } else if (acao === 'renomear') {
    const novo = String(c.novo_nome || '').trim().slice(0, 60);
    if (!novo) return { erro: 'qual o nome novo?' };
    if (regra) { regra.nome = novo; mudouAuto = true; }
    // conta fixa que vem só dos lançamentos ("academia - fixo"): o nome está na descrição deles, então eles mudam junto
    else renomearLanc = { de: nome, para: novo };
    const n = aj.novas.find(x => x.nome === nome); if (n) n.nome = novo;
    if (aj.valores[nome]) { aj.valores[novo] = aj.valores[nome]; delete aj.valores[nome]; }
    aj.ignorar = aj.ignorar.map(x => (x === nome ? novo : x));
    aj.variaveis = (aj.variaveis || []).map(x => (x === nome ? novo : x));
    for (const k of Object.keys(aj.pular)) aj.pular[k] = aj.pular[k].map(x => (x === nome ? novo : x));
  } else if (acao === 'variavel') {
    // ligar: previsão pela média dos últimos 3 meses; desligar: volta ao valor da última cobrança
    aj.variaveis = c.ligar === false ? (aj.variaveis || []).filter(n => n !== nome) : [...new Set([...(aj.variaveis || []), nome])];
  } else if (acao === 'dispensar') {
    // "não é conta fixa": a sugestão daquele gasto não volta
    aj.dispensadas = [...new Set([...aj.dispensadas, chaveFixa(nome)])].slice(-200);
  } else if (acao === 'manter') {
    // "ainda pago": não pergunta de novo por uns 2 meses
    aj.mantidas[nome] = mesAtual;
  } else return { erro: 'ação desconhecida' };
  return { mudouAuto, valorAntigo, regra, renomearLanc };
}

// lançamento que pertence à conta fixa de nome `nome` (é por ele que a conta aparece)
export const ehDaFixa = (descricao, nome) => /fixo/i.test(descricao || '') && chaveFixa(descricao) === chaveFixa(nome);

// o que a leitura dos bancos não deve lançar no dia 1: as paradas e as puladas do mês
export function naoLancarNoMes(aj, ym) {
  return new Set([...(aj.ignorar || []), ...((aj.pular || {})[ym] || [])]);
}

// gastos que se repetem todo mês com valor e dia parecidos e ainda não são conta fixa (assinaturas, planos),
// e contas fixas que sumiram do banco. linhas: os lançamentos ({data, tipo, categoria, forma, descricao, valor}).
// Só olha meses fechados: o mês atual ainda não terminou
const somaMesIso = (ym, n) => { const [a, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const PARCELA = /\b\d{1,2}\s*\/\s*\d{1,2}\b|parcela/i;
const NAO_FIXO = new Set(['Investimento', 'Resgate', 'Rendimentos']);
export function sugerirFixas(linhas, itens, aj, hoje) {
  const ym = hoje.slice(0, 7), meses = [somaMesIso(ym, -3), somaMesIso(ym, -2), somaMesIso(ym, -1)];
  const conhecidas = itens.map(x => chaveFixa(x.descricao || x.nome)).concat(itens.map(x => chaveFixa(x.nome))).filter(Boolean);
  const grupos = new Map();
  for (const l of linhas) {
    if (l.tipo !== 'SAÍDA' || NAO_FIXO.has(l.categoria) || /fixo/i.test(l.descricao || '') || PARCELA.test(l.descricao || '')) continue;
    const mes = String(l.data || '').slice(0, 7);
    if (!meses.includes(mes) && mes !== ym) continue;
    const k = chaveFixa(l.descricao).replace(/\d+/g, ' ').replace(/\s+/g, ' ').trim();
    if (k.length < 3) continue;
    const g = grupos.get(k) || { k, ls: [] };
    g.ls.push(l); grupos.set(k, g);
  }
  const novas = [];
  for (const g of grupos.values()) {
    if (aj.dispensadas.includes(g.k) || conhecidas.some(c => c && (c === g.k || c.includes(g.k) || g.k.includes(c)))) continue;
    const porMes = meses.map(m => g.ls.filter(l => l.data.startsWith(m)));
    // um por mês nos 3 meses fechados: mais que isso é hábito (uber, mercado), não conta fixa
    if (porMes.some(x => x.length !== 1)) continue;
    const vals = porMes.map(x => Number(x[0].valor)), dias = porMes.map(x => Number(x[0].data.slice(8, 10)));
    const min = Math.min(...vals), max = Math.max(...vals);
    if (!(min > 0) || max / min > 1.15 && max - min > 3) continue;
    if (Math.max(...dias) - Math.min(...dias) > 7) continue;
    const ult = porMes[2][0];
    novas.push({ chave: g.k, nome: ult.descricao, valor: Math.round(ult.valor * 100) / 100, dia: [...dias].sort((a, b) => a - b)[1], categoria: ult.categoria, forma: ult.forma, meses: 3 });
  }
  // conta fixa que não aparece há 2 meses fechados: talvez tenha acabado
  const sumidas = [];
  for (const it of itens) {
    if (it.parada || it.oculto || it.nova || (it.inicio && it.inicio >= meses[1])) continue;
    const eventos = it.regra ? it.pagamentos.map(p => p.data) : it.lancamentos.map(l => l.data_real || l.data);
    if (it.regra && !it.pagamentos.length) continue;   // sem cobrança reconhecida não dá pra saber
    if (!eventos.length) continue;
    const ultimo = eventos.sort().at(-1);
    // dois meses fechados sem nenhuma cobrança já dizem bastante
    if (ultimo.slice(0, 7) >= meses[1]) continue;
    if (aj.mantidas[it.nome] && aj.mantidas[it.nome] >= somaMesIso(ym, -1)) continue;
    sumidas.push({ nome: it.nome, desde: ultimo, valor: it.valor });
  }
  return { novas: novas.sort((a, b) => b.valor - a.valor).slice(0, 8), sumidas };
}

const ymDe = iso => iso.slice(0, 7);
const diasNoMes = ym => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
const noDia = (ym, dia) => `${ym}-${String(Math.min(dia, diasNoMes(ym))).padStart(2, '0')}`;

// situação de cada conta fixa num mês. Com cobrança do banco conhecida, "pago" é a cobrança; sem ela, é o lançamento
export function situacaoDoMes(itens, ym, hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10)) {
  const ini = `${ym}-01`, limite = somaMesIso(ym, -3);
  const lista = [];
  for (const it of itens) {
    if (it.parada || (it.inicio && ym < it.inicio)) continue;
    const doBanco = it.regra && it.pagamentos.length > 0;
    const eventos = doBanco ? it.pagamentos.map(p => ({ data: p.data, valor: p.valor }))
      : it.lancamentos.map(l => ({ data: l.data_real || l.data, valor: l.valor, comp: l.data }));
    const doMes = doBanco ? eventos.filter(e => ymDe(e.data) === ym) : eventos.filter(e => ymDe(e.comp) === ym);
    const antes = eventos.filter(e => e.data < ini);
    // fixo que não aparece há 3 meses deixou de ser fixo
    if (!doMes.length && !antes.some(e => ymDe(e.data) >= limite) && !(it.regra && !it.pagamentos.length) && !it.nova) continue;
    const ultimo = [...antes, ...doMes].sort((a, b) => a.data.localeCompare(b.data)).at(-1);
    // dia combinado (mudado pelo chat ou na janela) vale a partir do mês em que mudou
    const dia = it.dia && (!it.desde || ym >= it.desde) ? it.dia : ultimo ? Number(ultimo.data.slice(8, 10)) : 1;
    // valor combinado (mudado no chat ou na janela) vale do mês em que mudou em diante; antes disso, o que foi cobrado
    const combinado = it.valorNovo && (!it.desde || ym >= it.desde) ? it.valorNovo : null;
    const valor = doMes.length ? doMes.reduce((t, e) => t + e.valor, 0) : combinado ?? (doBanco ? it.cobranca || it.valor : ultimo?.valor ?? it.valor);
    const previsto = noDia(ym, dia);
    if (it.variavel) {
      // média por mês dos últimos 3 meses (só dos meses desde que a conta começou); o que falta é a média menos o que já foi
      const mesDe = e => ymDe(e.comp || e.data), primeiro = eventos.map(mesDe).sort()[0];
      const meses = [somaMesIso(ym, -3), somaMesIso(ym, -2), somaMesIso(ym, -1)].filter(x => primeiro && x >= primeiro);
      const media = meses.length ? meses.reduce((t, x) => t + eventos.filter(e => mesDe(e) === x).reduce((u, e) => u + e.valor, 0), 0) / meses.length : (ultimo?.valor ?? it.valor);
      const gasto = doMes.reduce((t, e) => t + e.valor, 0);
      const pago = gasto >= media && gasto > 0;
      const r2 = v => Math.round(v * 100) / 100;
      lista.push({ nome: it.nome, quem: it.quem, regra: it.regra, nova: it.nova, oculto: it.oculto, categoria: it.categoria, forma: it.forma, variavel: true,
        media: r2(media), gasto: r2(gasto), valor: r2(pago ? gasto : media - gasto), status: (it.pulos || []).includes(ym) && !gasto ? 'pulada' : pago ? 'pago' : 'falta',
        quando: pago ? doMes.at(-1)?.data || null : null, previsto: ym === ymDe(hoje) ? hoje : `${ym}-01`, atrasado: false, semBanco: !doBanco });
      continue;
    }
    let status = doMes.length ? 'pago' : 'falta';
    if (status === 'falta' && it.regra && !it.pagamentos.length && it.lancamentos.some(l => ymDe(l.data) === ym)) status = 'lancado';
    if (status !== 'pago' && (it.pulos || []).includes(ym)) status = 'pulada';
    lista.push({ nome: it.nome, quem: it.quem, regra: it.regra, nova: it.nova, oculto: it.oculto, categoria: it.categoria, forma: it.forma, valor: Math.round(valor * 100) / 100,
      status, quando: doMes[0]?.data || null, previsto, atrasado: status === 'falta' && previsto < hoje && ym <= ymDe(hoje), semBanco: !doBanco });
  }
  return lista.sort((a, b) => (a.status === 'pulada') - (b.status === 'pulada') || (a.status === 'pago') - (b.status === 'pago') || (a.quando || a.previsto).localeCompare(b.quando || b.previsto));
}

