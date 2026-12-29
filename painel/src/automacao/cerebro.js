// O "cérebro" do chat: lê a mensagem junto com a conversa e devolve um plano em JSON (consultar, lançar,
// corrigir, mudar o app, conversar). Quem executa é o app, com os dados de verdade: nenhum número sai da IA.
// Usa o maior modelo grátis da Cloudflare; se ele falhar, os menores assumem
import { validarAcoes, textoDaIa, lerData, registrarIa, registrarCotaIa } from './chat.js';

// o mais forte do catálogo grátis primeiro; o 20b e o Scout só entram se ele falhar
export const MODELOS_CEREBRO = ['@cf/openai/gpt-oss-120b', '@cf/openai/gpt-oss-20b', '@cf/meta/llama-4-scout-17b-16e-instruct'];
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export function lerJson(s) {
  const t = String(s || '').replace(/```(?:json)?/g, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('sem json');
  return JSON.parse(t.slice(a, b + 1));
}

export async function rodarCerebro(env, messages, { max_tokens = 1200, modelos = MODELOS_CEREBRO } = {}) {
  let ultimo;
  for (const modelo of modelos) {
    const t0 = Date.now();
    try {
      const corpo = modelo.includes('gpt-oss') ? { messages, max_tokens, reasoning: { effort: 'low' } } : { messages, max_tokens: Math.min(max_tokens, 800) };
      const r = await env.AI.run(modelo, corpo);
      const txt = textoDaIa(r);
      if (!txt) throw new Error('resposta vazia');
      await registrarIa(env, modelo, r, messages);
      return { txt, modelo, ms: Date.now() - t0 };
    } catch (e) {
      ultimo = e; console.log('cerebro', modelo, e.message);
      // cota grátis do dia acabou: vale pra conta toda, não adianta tentar outro modelo
      if (/4006|daily free allocation/i.test(String(e.message))) { await registrarCotaIa(env); const x = new Error('cota da IA do dia acabou'); x.cota = true; throw x; }
    }
  }
  throw ultimo || new Error('sem modelo');
}

const somaMes = (ym, n) => { const [a, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };

function sistema(c, hoje) {
  const ym = hoje.slice(0, 7), dia = DIAS[new Date(`${hoje}T12:00:00Z`).getUTCDay()];
  const lista = (a, n = 40) => (a || []).slice(0, n).join(', ') || 'nenhuma';
  return `Você é o cérebro do chat de um app de finanças pessoais em português do Brasil. A pessoa escreve do jeito dela (pode ser inglês, gíria, erro de digitação, áudio transcrito).
Sua tarefa: entender o que ela quer, usando a conversa anterior, e devolver UM plano em JSON. O app executa o plano com os dados reais.
Você nunca calcula nem inventa valores, saldos ou totais: quem calcula é o app.

Hoje: ${hoje} (${dia}). Mês atual: ${ym}. Mês passado: ${somaMes(ym, -1)}.
Pessoa: ${c.nome || 'sem nome'}${c.parceiro ? `. Conta de casal com ${c.parceiro}` : ''}.
Categorias de gasto: ${lista(c.categorias)}.
Categorias de entrada: ${lista(c.entradas)}. Investimentos: Investimento, Resgate, Rendimentos.
Formas de pagamento: ${lista(c.formas)}.
Contas fixas: ${lista(c.fixas, 50)}.
Objetivos: ${lista(c.objetivos, 30)}.
Descrições que mais aparecem nos lançamentos: ${lista(c.termos, 40)}.

Tipos de plano (campo "tipo"):
1. "consulta": pergunta sobre lançamentos. Campos:
   "operacao": "total" (quanto gastou/recebeu), "listar" (quais foram), "contar", "maiores", "por_categoria" (pra onde foi o dinheiro), "por_mes" (evolução mês a mês), "media" (média por mês), "comparar" (um período contra outro);
   "periodo": {"de": "AAAA-MM", "ate": "AAAA-MM"} (um mês: de = ate; "este ano": de = janeiro do ano atual até o mês atual; "últimos 3 meses": os 3 meses até o atual; sem período dito: o mês atual, mas se a pergunta é sobre "sempre", "no total", "histórico", use null);
   "comparar_com": {"de","ate"} só pra "comparar" (padrão: o mês anterior ao período);
   "tipo_lanc": "gasto" (padrão), "entrada" ou "investimento";
   "categorias": lista de categorias exatamente como acima, ou [];
   "termos": palavras pra buscar na descrição (loja, app, lugar, pessoa, produto). Inclua variações úteis, ex. ["ifood"], ["uber", "99"], ["mercado", "supermercado"]. [] se não citou;
   "formas": [] ou formas citadas; "fixo": true se pediu só contas fixas; "valor_min", "valor_max": número ou null;
   "ordenar": "valor" ou "data"; "limite": quantos itens listar (padrão 15).
2. "indicador": números prontos do painel. "nome": "saldo" (dinheiro nas contas), "patrimonio", "investido", "limite" (quanto ainda dá pra gastar no mês), "economia" (quanto sobrou/guardou no mês), "receita", "despesa", "sobra_fixas" (saldo depois das contas fixas que faltam), "salario" (quantos dias pro salário), "cartoes" (faturas). "mes": "AAAA-MM".
3. "lancamento": registrar gasto ou entrada novo. "lancamentos": lista de {"tipo": "SAÍDA" ou "ENTRADA", "valor": número, "descricao": curta em minúsculas sem valor nem data, "categoria": uma das categorias (de gasto ou de entrada), "forma": uma das formas ou null, "data": "AAAA-MM-DD" (ontem, anteontem, sexta passada... calcule a partir de hoje)}. Só use quando a pessoa conta um gasto/entrada que aconteceu, com valor.
4. "corrigir": mudar, recategorizar ou apagar um lançamento que JÁ existe ("o pix do jean foi almoço", "apaga o uber de hoje", "aquele de 45 era mercado"). Sem campos extras.
5. "acoes": mudar o app ou as configurações. "acoes": lista com "acao" e campos:
   fixa_valor {nome (da lista de contas fixas), valor ou null, dia ou null}; fixa_pular {nome, mes}; fixa_voltar {nome}; fixa_remover {nome}; fixa_criar {nome, valor, dia ou null, categoria, forma ou null}; fixa_renomear {nome, novo_nome};
   meta_mes {valor, mes ou "todos": true}; categoria_criar {nome}; categoria_renomear {nome, novo_nome}; categoria_remover {nome}; forma_criar {nome}; forma_remover {nome}; cashback {forma, valor (%)};
   salario_dia {dia}; cdi {valor (% do CDI, ex. 110)}; fgts {valor}; nome {nome}; estilo {valor: "sobrio" ou "colorido"}; tema {valor: amarelo (Noite), menta (Floresta), azul (Oceano), rosa (Ameixa), lilas (Violeta) ou laranja (Grafite)}; compacto {valor: true/false};
   privacidade {valor: true mostra os lançamentos pro casal, false esconde}; objetivo_criar {nome, valor, prazo "AAAA-MM" ou null}; objetivo_valor {nome, valor ou null, prazo ou null}; objetivo_remover {nome};
   regra_lugar {texto (como aparece no extrato), categoria, descricao ou null}; nota {texto}.
   Exemplos: "quantos dias faltam pro salário?" -> {"tipo":"indicador","nome":"salario","mes":"AAAA-MM"} (é pergunta, não mudança); "meu salário cai dia 5" -> {"tipo":"acoes","acoes":[{"acao":"salario_dia","dia":5}]}; "quero guardar 800 em dezembro" -> {"tipo":"acoes","acoes":[{"acao":"meta_mes","valor":800,"mes":"AAAA-12"}]}; "tema oceano" -> {"tipo":"acoes","acoes":[{"acao":"tema","valor":"azul"}]}.
6. "fixas": ver as contas fixas (o que pagou e o que falta). "mes": "AAAA-MM".
7. "resumo": fechamento de um mês. "mes": "AAAA-MM". Pra semana ("como foi a semana?"), "semana": true.
8. "revisao": o que está pra revisar/confirmar.
9. "conversa": cumprimento, agradecimento, dúvida sobre como usar o app. "resposta": até 3 frases curtas, sem números. O que o app faz: lê os bancos sozinho (Pluggy Passport), lança gastos por texto ou áudio, responde quanto gastou com qualquer coisa em qualquer período, compara meses, mostra contas fixas e quanto sobra até o salário, corrige lançamentos, muda contas fixas, categorias, metas, objetivos e a aparência pelo chat, guarda anotações e tem conta de casal.
10. "esclarecer": falta uma informação essencial pra agir (ex. "lança 50" sem dizer o quê). "resposta": a pergunta, curta.

Regras:
- Pergunta curta de continuação ("e em novembro?", "no mês passado", "liste", "quais foram?", "e de uber?") herda o resto da pergunta anterior da conversa, inclusive o período: se a mensagem nova não diz o período, use o último período falado na conversa.
- Mês citado só pelo nome é do ano atual, a menos que ainda não tenha chegado (aí é do ano passado).
- "quanto gastei de X" com X sendo uma categoria da lista → categorias; se for loja/app/lugar → termos.
- Use os nomes exatamente como estão nas listas (categorias, contas fixas, objetivos, formas).
- Responda só o JSON, sem texto fora dele.`;
}

const MES = /^\d{4}-\d{2}$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const ACOES_NOMES = ['fixa_valor', 'fixa_pular', 'fixa_voltar', 'fixa_remover', 'fixa_criar', 'fixa_renomear', 'meta_mes', 'categoria_criar', 'categoria_renomear', 'categoria_remover', 'forma_criar', 'forma_remover', 'cashback', 'salario_dia', 'cdi', 'fgts', 'nome', 'estilo', 'tema', 'compacto', 'privacidade', 'objetivo_criar', 'objetivo_valor', 'objetivo_remover', 'regra_lugar', 'nota'];
const OPERACOES = ['total', 'listar', 'contar', 'maiores', 'por_categoria', 'por_mes', 'media', 'comparar'];
const INDICADORES = ['saldo', 'patrimonio', 'investido', 'limite', 'economia', 'receita', 'despesa', 'sobra_fixas', 'salario', 'cartoes'];

// confere o plano: tudo que não bate com as listas ou com o formato sai
export function validarPlano(j, c, hoje, texto = '') {
  const ym = hoje.slice(0, 7);
  // às vezes a IA põe a ação direto no tipo ({"tipo": "salario_dia", ...}) ou manda só {"acao": ...}
  if (j && !['consulta', 'indicador', 'lancamento', 'acoes', 'fixas', 'resumo', 'corrigir', 'revisao', 'conversa', 'esclarecer'].includes(j.tipo)) {
    if (j.acao || ACOES_NOMES.includes(j.tipo)) j = { tipo: 'acoes', acoes: [{ ...j, acao: j.acao || j.tipo }] };
    else if (Array.isArray(j.acoes)) j = { ...j, tipo: 'acoes' };
    else if (Array.isArray(j.lancamentos)) j = { ...j, tipo: 'lancamento' };
  }
  const num = v => { const n = Number(String(v ?? '').replace(/[R$\s]/g, '').replace(',', '.')); return v == null || v === '' || !Number.isFinite(n) ? null : Math.round(n * 100) / 100; };
  const mes = (v, padrao = ym) => (MES.test(String(v || '')) ? v : padrao);
  const daLista = (lista, v) => { const t = String(v || '').toLowerCase().trim(); return t ? (lista || []).find(x => x.toLowerCase() === t) || null : null; };
  const periodo = p => (p && MES.test(String(p.de || '')) ? { de: p.de, ate: MES.test(String(p.ate || '')) && p.ate >= p.de ? p.ate : p.de } : null);
  const tipo = String(j?.tipo || '');
  if (tipo === 'consulta') {
    const q = j.consulta && typeof j.consulta === 'object' ? j.consulta : j;
    const operacao = OPERACOES.includes(q.operacao) ? q.operacao : 'total';
    const cats = [...(c.categorias || []), ...(c.entradas || []), 'Investimento', 'Resgate', 'Rendimentos', 'Salário'];
    const per = 'periodo' in q && q.periodo === null ? null : periodo(q.periodo) || { de: ym, ate: ym };
    return {
      tipo, operacao, periodo: per,
      comparar_com: operacao === 'comparar' ? periodo(q.comparar_com) || (per ? { de: somaMes(per.de, -1), ate: somaMes(per.de, -1) } : null) : null,
      tipo_lanc: ['gasto', 'entrada', 'investimento'].includes(q.tipo_lanc) ? q.tipo_lanc : 'gasto',
      categorias: (Array.isArray(q.categorias) ? q.categorias : [q.categoria]).map(x => daLista(cats, x)).filter(Boolean),
      termos: (Array.isArray(q.termos) ? q.termos : [q.termo]).map(x => String(x || '').trim().toLowerCase().slice(0, 40)).filter(x => x.length >= 2).slice(0, 6),
      formas: (Array.isArray(q.formas) ? q.formas : [q.forma]).map(x => String(x || '').trim().slice(0, 30)).filter(Boolean).slice(0, 4),
      fixo: q.fixo === true, valor_min: num(q.valor_min), valor_max: num(q.valor_max),
      ordenar: q.ordenar === 'data' ? 'data' : 'valor', limite: Math.min(50, Math.max(1, Number(q.limite) || 15)),
    };
  }
  if (tipo === 'indicador') { const nome = INDICADORES.includes(j.nome) ? j.nome : null; return nome ? { tipo, nome, mes: mes(j.mes) } : { tipo: 'esclarecer', resposta: 'Não entendi qual número você quer ver. Pode perguntar de outro jeito?' }; }
  if (tipo === 'lancamento') {
    const cats = [...(c.categorias || []), ...(c.entradas || []), 'Salário', 'Investimento', 'Resgate', 'Rendimentos'];
    const ls = (Array.isArray(j.lancamentos) ? j.lancamentos : [j]).slice(0, 8).map(l => {
      const valor = num(l.valor);
      if (!(valor > 0) || valor > 1e6) return null;
      const t = l.tipo === 'ENTRADA' ? 'ENTRADA' : 'SAÍDA';
      return { tipo: t, valor, descricao: String(l.descricao || '').trim().toLowerCase().slice(0, 80), categoria: daLista(cats, l.categoria) || (t === 'ENTRADA' ? 'Renda extra' : null),
        forma: daLista(c.formas, l.forma) || null, data: DATA.test(String(l.data || '')) && Math.abs(new Date(l.data) - new Date(hoje)) < 400 * 86400000 ? l.data : hoje };
    }).filter(Boolean);
    // "ontem", "anteontem" e "12/11" o app calcula sozinho, que a IA erra conta de data
    const t = String(texto).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (ls.length === 1 && /\b(ontem|anteontem|\d{1,2}\/\d{1,2})\b/.test(t)) ls[0].data = lerData(t, hoje);
    else if (!/\b(ontem|anteontem|dia \d|\d{1,2}\/\d{1,2}|segunda|terca|quarta|quinta|sexta|sabado|domingo|semana|mes passado|yesterday|last)\b/.test(t)) ls.forEach(l => { l.data = hoje; });
    return ls.length ? { tipo, lancamentos: ls } : { tipo: 'esclarecer', resposta: 'Qual foi o valor?' };
  }
  if (tipo === 'acoes') {
    const acoes = validarAcoes(Array.isArray(j.acoes) ? j.acoes : [], { fixas: c.fixasNomes || [], categorias: c.categorias, formas: c.formas, objetivos: c.objetivos, hoje });
    return acoes.length ? { tipo, acoes } : { tipo: 'esclarecer', resposta: 'Entendi que é pra mudar algo no app, mas não consegui montar o quê. Pode dizer de novo com o nome e o valor?' };
  }
  if (tipo === 'resumo' && j.semana === true) return { tipo, semana: true };
  if (tipo === 'fixas' || tipo === 'resumo') return { tipo, mes: mes(j.mes, tipo === 'resumo' ? somaMes(ym, -1) : ym) };
  if (tipo === 'corrigir' || tipo === 'revisao') return { tipo };
  if (tipo === 'conversa' || tipo === 'esclarecer') {
    let r = String(j.resposta || '').trim().slice(0, 400);
    // número em conversa solta é inventado
    if (tipo === 'conversa' && /R\$|\d+[.,]\d{2}|\b\d{3,}\b/.test(r)) r = 'Pra números eu olho os seus lançamentos: pergunte "quanto gastei de ifood em novembro?" ou "quanto ainda posso gastar?".';
    return { tipo, resposta: r || 'Não entendi. Pode dizer de outro jeito?' };
  }
  return { tipo: 'esclarecer', resposta: 'Não entendi. Pode dizer de outro jeito?' };
}

// historico: [{de: 'eu'|'bot', texto}] (as respostas do app vão resumidas, pra IA saber do que se falava)
export async function planejar(env, texto, { historico = [], contexto = {}, hoje, modelos } = {}) {
  const conversa = historico.slice(-10).map(h => `${h.de === 'eu' ? 'Pessoa' : 'App'}: ${String(h.texto || '').replace(/\s+/g, ' ').slice(0, 300)}`).join('\n');
  const user = `${conversa ? `Conversa até agora:\n${conversa}\n\n` : ''}Mensagem nova: ${String(texto).slice(0, 600)}`;
  const { txt, modelo, ms } = await rodarCerebro(env, [{ role: 'system', content: sistema(contexto, hoje) }, { role: 'user', content: user }], modelos ? { modelos } : {});
  let j;
  try { j = lerJson(txt); } catch { return { plano: { tipo: 'esclarecer', resposta: 'Não entendi. Pode dizer de outro jeito?' }, modelo, ms, bruto: txt.slice(0, 300) }; }
  return { plano: validarPlano(j, contexto, hoje, texto), modelo, ms, ...(j?.tipo === 'esclarecer' ? {} : {}) };
}
