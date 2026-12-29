// Resumo do mês: no dia 1 o app abre uma conversa pronta no chat com o fechamento do mês anterior.
// Conta feita aqui com SQL, sem IA, e as anotações da pessoa no fim pra lembrar do que tinha combinado
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const brl = v => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0).replace(/ /g, ' ');
const r2 = v => Math.round((v || 0) * 100) / 100;

export function mesAnterior(ym) {
  let [a, m] = ym.split('-').map(Number);
  m--; if (!m) { m = 12; a--; }
  return `${a}-${String(m).padStart(2, '0')}`;
}

async function totais(env, dono, ym, sp = '') {
  const r = await env.DB.prepare(`SELECT
      COALESCE(SUM(CASE WHEN tipo = 'ENTRADA' THEN valor END), 0) AS receita,
      COALESCE(SUM(CASE WHEN tipo = 'SAÍDA' THEN valor END), 0) AS despesa,
      COALESCE(SUM(CASE WHEN categoria = 'Investimento' THEN valor END), 0) - COALESCE(SUM(CASE WHEN categoria IN ('Resgate', 'Rendimentos') THEN valor END), 0) AS investido,
      COUNT(*) AS n
    FROM lancamentos WHERE ${sp}dono = ? AND base = 'app' AND substr(data, 1, 7) = ?`).bind(dono, ym).first();
  return { receita: r2(r.receita), despesa: r2(r.despesa), investido: r2(r.investido), n: r.n };
}

// semPrivados: quem pede é a outra pessoa do casal, então os lançamentos "esconder de" ficam de fora
export async function montarResumo(env, dono, ym, semPrivados = false) {
  const sp = semPrivados ? 'privado = 0 AND ' : '';
  const [a, m] = ym.split('-').map(Number);
  const nome = MESES[m - 1], ant = mesAnterior(ym), nomeAnt = MESES[Number(ant.slice(5)) - 1];
  const [t, tAnt] = await Promise.all([totais(env, dono, ym, sp), totais(env, dono, ant, sp)]);
  if (!t.n) return null;
  const [cats, maiores, meta, notas] = await env.DB.batch([
    env.DB.prepare(`SELECT categoria, SUM(valor) AS v FROM lancamentos WHERE ${sp}dono = ? AND base = 'app' AND tipo = 'SAÍDA' AND substr(data, 1, 7) = ? GROUP BY categoria ORDER BY v DESC LIMIT 5`).bind(dono, ym),
    env.DB.prepare(`SELECT data, descricao, valor FROM lancamentos WHERE ${sp}dono = ? AND base = 'app' AND tipo = 'SAÍDA' AND substr(data, 1, 7) = ? ORDER BY valor DESC LIMIT 5`).bind(dono, ym),
    env.DB.prepare('SELECT meta FROM plano_economia WHERE dono = ? AND ano = ? AND mes = ?').bind(dono, a, m),
    env.DB.prepare('SELECT texto, fixada FROM notas WHERE dono = ? ORDER BY fixada DESC, criada_em DESC LIMIT 5').bind(dono),
  ]);
  const economia = r2(t.receita - t.despesa);
  const pct = t.receita ? Math.round((economia / t.receita) * 100) : null;
  const var_ = tAnt.despesa ? Math.round((t.despesa / tAnt.despesa - 1) * 100) : null;
  const msgs = [{ de: 'bot', tipo: 'texto', texto: `Fechamento de ${nome}: entrou ${brl(t.receita)} e saiu ${brl(t.despesa)}${var_ == null ? '' : ` (${var_ > 0 ? `${var_}% a mais` : var_ < 0 ? `${-var_}% a menos` : 'igual'} que em ${nomeAnt})`}. ${economia >= 0 ? `Sobrou ${brl(economia)}${pct != null ? `, ${pct}% do que entrou` : ''}.` : `Faltou ${brl(-economia)} pra fechar no zero.`}` }];
  const m0 = meta.results[0]?.meta;
  if (m0 != null || t.investido) msgs.push({ de: 'bot', tipo: 'texto', texto: `Investimento: ${brl(t.investido)} líquido${m0 != null ? ` de uma meta de ${brl(m0)} (${t.investido >= m0 ? 'bateu a meta' : `faltaram ${brl(m0 - t.investido)}`})` : ''}.` });
  if (cats.results.length) msgs.push({ de: 'bot', tipo: 'lista', texto: 'Pra onde foi o dinheiro:', itens: cats.results.map(c => [c.categoria, brl(c.v)]) });
  if (maiores.results.length) msgs.push({ de: 'bot', tipo: 'lista', texto: 'Maiores gastos:', itens: maiores.results.map(g => [`${g.data.slice(8)}/${g.data.slice(5, 7)} · ${g.descricao}`, brl(g.valor)]) });
  if (notas.results.length) msgs.push({ de: 'bot', tipo: 'lista', texto: 'Suas anotações, pra lembrar do combinado:', itens: notas.results.map(n => [`${n.fixada ? '📌 ' : ''}${n.texto}`, '']) });
  msgs.push({ de: 'bot', tipo: 'texto', texto: 'Quer olhar algo? Dá pra perguntar "quanto gastei de ifood mês passado?" ou anotar uma ideia nova com "anota: …".' });
  return { titulo: `Resumo de ${nome} de ${a}`, mensagens: msgs, resumo: { ...t, economia } };
}

// roda no agendamento: só no dia 1 e só uma vez por mês
export async function resumoDoMes(env, dono, hoje, avisar) {
  if (hoje.slice(8) !== '01') return null;
  const ym = mesAnterior(hoje.slice(0, 7));
  const chave = 'resumo_mes';
  const ja = await env.DB.prepare('SELECT valor FROM config WHERE dono = ? AND chave = ?').bind(dono, chave).first();
  if (ja?.valor === ym) return null;
  const r = await montarResumo(env, dono, ym);
  if (!r) return null;
  const agora = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO chat_conversas (dono, titulo, mensagens, criada_em, atualizada_em) VALUES (?, ?, ?, ?, ?)').bind(dono, r.titulo, JSON.stringify(r.mensagens), agora, agora),
    env.DB.prepare('INSERT INTO config (dono, chave, valor) VALUES (?, ?, ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor').bind(dono, chave, ym),
  ]);
  await avisar?.(env, dono, { tipo: 'resumo', chave: `resumo|${ym}`, titulo: r.titulo, texto: r.mensagens[0].texto.slice(0, 160), url: '/#chat' }).catch(() => {});
  return r;
}

// ---------- resumo da semana: domingo à tarde, curto ----------
const menos = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) - n * 864e5).toISOString().slice(0, 10);
const dm = iso => `${iso.slice(8)}/${iso.slice(5, 7)}`;
// itensFixas: as contas fixas montadas (fixasDe); situacao: a função que diz o que falta em cada mês
export async function montarResumoSemana(env, dono, hoje, { itensFixas = [], situacao = null, semPrivados = false } = {}) {
  const sp = semPrivados ? 'privado = 0 AND ' : '';
  const ini = menos(hoje, 6), iniMedia = menos(hoje, 6 + 56);
  const [sem, media, cats, maior, rev] = await env.DB.batch([
    env.DB.prepare(`SELECT COALESCE(SUM(valor), 0) AS v, COUNT(*) AS n FROM lancamentos WHERE ${sp}dono = ? AND base = 'app' AND tipo = 'SAÍDA'
      AND categoria NOT IN ('Investimento', 'Resgate', 'Rendimentos') AND data BETWEEN ? AND ?`).bind(dono, ini, hoje),
    env.DB.prepare(`SELECT COALESCE(SUM(valor), 0) AS v, COUNT(*) AS n, MIN(data) AS desde FROM lancamentos WHERE ${sp}dono = ? AND base = 'app' AND tipo = 'SAÍDA'
      AND categoria NOT IN ('Investimento', 'Resgate', 'Rendimentos') AND data >= ? AND data < ?`).bind(dono, iniMedia, ini),
    env.DB.prepare(`SELECT categoria, SUM(valor) AS v FROM lancamentos WHERE ${sp}dono = ? AND base = 'app' AND tipo = 'SAÍDA'
      AND categoria NOT IN ('Investimento', 'Resgate', 'Rendimentos') AND data BETWEEN ? AND ? GROUP BY categoria ORDER BY v DESC LIMIT 3`).bind(dono, ini, hoje),
    env.DB.prepare(`SELECT data, descricao, valor FROM lancamentos WHERE ${sp}dono = ? AND base = 'app' AND tipo = 'SAÍDA'
      AND categoria NOT IN ('Investimento', 'Resgate', 'Rendimentos') AND data BETWEEN ? AND ? ORDER BY valor DESC LIMIT 1`).bind(dono, ini, hoje),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM lancamentos WHERE ${sp}dono = ? AND base = 'app' AND revisar IS NOT NULL`).bind(dono),
  ]);
  const gasto = r2(sem.results[0].v), n = sem.results[0].n;
  if (!n) return null;
  // só compara com a "semana normal" se tem as 8 semanas de histórico e movimento de verdade nelas
  const md = media.results[0], mediaSem = md.desde && md.desde <= menos(ini, 49) && md.n >= 16 ? r2(md.v / 8) : 0;
  const dif = mediaSem ? Math.round((gasto / mediaSem - 1) * 100) : null;
  const comp = dif == null ? '' : Math.abs(dif) < 10 ? ', perto do normal' : dif > 0 ? `, ${dif}% acima da sua semana normal` : `, ${-dif}% abaixo da sua semana normal`;
  const top = cats.results.map(c => `${c.categoria} ${brl(c.v)}`).join(', ');
  const g = maior.results[0];
  const msgs = [{ de: 'bot', tipo: 'texto', texto: `Na semana (${dm(ini)} a ${dm(hoje)}) saíram ${brl(gasto)} em ${n} ${n === 1 ? 'gasto' : 'gastos'}${comp}. Mais em ${top}${g ? `; o maior foi ${g.descricao} (${brl(g.valor)})` : ''}.` }];
  // contas fixas dos próximos 7 dias que ainda não saíram
  if (situacao && itensFixas.length) {
    const fim = menos(hoje, -7);
    const meses = [...new Set([hoje.slice(0, 7), fim.slice(0, 7)])];
    const vem = meses.flatMap(m => situacao(itensFixas, m, hoje)).filter(x => (x.status === 'falta' || x.status === 'lancado') && x.previsto > hoje && x.previsto <= fim && !x.oculto);
    if (vem.length) msgs.push({ de: 'bot', tipo: 'lista', texto: `Contas fixas da semana que vem (${brl(vem.reduce((t, x) => t + x.valor, 0))}):`, itens: vem.sort((a, b) => a.previsto.localeCompare(b.previsto)).map(x => [`${dm(x.previsto)} · ${x.nome}`, brl(x.valor)]) });
  }
  const nr = rev.results[0].n;
  if (nr) msgs.push({ de: 'bot', tipo: 'texto', texto: `${nr === 1 ? 'Tem 1 lançamento' : `Tem ${nr} lançamentos`} esperando revisão. É só perguntar "o que está pra revisar?".` });
  return { titulo: `Semana de ${dm(ini)} a ${dm(hoje)}`, mensagens: msgs };
}

// roda no agendamento: domingo a partir das 18h (Brasília), uma vez por semana
export async function resumoDaSemana(env, dono, agora, avisar, extras) {
  const br = new Date(agora.getTime() - 3 * 3600e3);
  if (br.getUTCDay() !== 0 || br.getUTCHours() < 18) return null;
  const hoje = br.toISOString().slice(0, 10), chave = 'resumo_semana';
  const ja = await env.DB.prepare('SELECT valor FROM config WHERE dono = ? AND chave = ?').bind(dono, chave).first();
  if (ja?.valor === hoje) return null;
  const r = await montarResumoSemana(env, dono, hoje, await extras?.(dono) || {});
  await env.DB.prepare('INSERT INTO config (dono, chave, valor) VALUES (?, ?, ?) ON CONFLICT (dono, chave) DO UPDATE SET valor = excluded.valor').bind(dono, chave, hoje).run();
  if (!r) return null;
  const ts = new Date().toISOString();
  await env.DB.prepare('INSERT INTO chat_conversas (dono, titulo, mensagens, criada_em, atualizada_em) VALUES (?, ?, ?, ?, ?)').bind(dono, r.titulo, JSON.stringify(r.mensagens), ts, ts).run();
  await avisar?.(env, dono, { tipo: 'resumo', chave: `semana|${hoje}`, titulo: 'Resumo da semana', texto: r.mensagens[0].texto.slice(0, 160), url: '/#chat' }).catch(() => {});
  return r;
}
