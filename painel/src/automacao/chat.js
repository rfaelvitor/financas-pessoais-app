// Chat do app: entende "gastei 45,90 no mercado no débito" e devolve um lançamento pronto pra conferir.
// A conta e as regras são do app; a IA só entra pra sugerir categoria quando nenhuma regra conhece o lugar
import { normalizar, chave as chaveDe } from './texto.js';

const CATEGORIAS = ['Moradia', 'Transporte', 'Alimentação', 'Saúde / higiene', 'Lazer', 'Bem-estar / shopping', 'Educação', 'Outros'];
const ENTRADAS = ['Salário', 'Freela', 'Renda extra', 'Reembolso'];
const FORMAS = [[/\bpix\b/, 'Pix'], [/\bdebito\b/, 'Débito'], [/\b(credito|cartao)\b/, 'Crédito'], [/\bboleto\b/, 'Boleto'], [/\b(dinheiro|especie)\b/, 'Dinheiro']];
const LIXO = new Set(['gastei', 'paguei', 'comprei', 'recebi', 'ganhei', 'foi', 'deu', 'reais', 'real', 'r', 'no', 'na', 'em', 'de', 'do', 'da', 'com', 'pelo', 'pela', 'um', 'uma', 'o', 'a', 'os', 'as', 'hoje', 'ontem', 'anteontem',
  'pix', 'debito', 'credito', 'cartao', 'boleto', 'dinheiro', 'especie', 'via', 'pra', 'para', 'por', 'e', 'que', 'meu', 'minha', 'lancar', 'lanca', 'lance', 'registrar', 'registra', 'anota', 'anotar', 'dia', 'mais', 'tipo', 'numa', 'num', 'nuns', 'chamada', 'chamado', 'aqui', 'ai', 'la']);

// modelos em ordem de preferência: se um sair do catálogo da Cloudflare, o próximo assume
const MODELOS = ['@cf/meta/llama-3.1-8b-instruct-fp8', '@cf/meta/llama-3.2-3b-instruct', '@cf/meta/llama-3.3-70b-instruct-fp8-fast'];
// pra entender pergunta e achar lançamento: os maiores do catálogo grátis primeiro (se um sair, o próximo assume)
const FORTES = ['@cf/openai/gpt-oss-120b', '@cf/meta/llama-4-scout-17b-16e-instruct', '@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/mistralai/mistral-small-3.1-24b-instruct'];
// quanto da cota grátis de IA cada chamada gasta (neurons por milhão de tokens, da tabela de preços da Cloudflare).
// É estimativa: o número oficial fica no painel da Cloudflare. A cota é de 10.000 neurons por dia pra conta toda
const NEURONS = { 'gpt-oss-120b': [31818, 68182], 'gpt-oss-20b': [18182, 27273], 'llama-4-scout': [24545, 77273], 'llama-3.3-70b': [26668, 204805],
  'llama-3.1-8b': [4119, 34868], 'llama-3.2-3b': [4625, 30475], 'mistral-small': [31876, 50488] };
export async function registrarIa(env, modelo, r, mensagens = [], extra = 0) {
  if (!env.DB) return;
  try {
    const chave = Object.keys(NEURONS).find(k => modelo.includes(k));
    const ent = Number(r?.usage?.prompt_tokens) || Math.ceil(JSON.stringify(mensagens).length / 3.5);
    const sai = Number(r?.usage?.completion_tokens) || Math.ceil(textoDaIa(r).length / 3.5);
    const [pi, po] = NEURONS[chave] || [30000, 70000];
    const neurons = Math.round((ent * pi + sai * po) / 1e6 * 100) + Math.round(extra * 100);   // em centésimos de neuron
    // a cota da Cloudflare vira à meia-noite UTC (21h de Brasília), então o dia aqui é o de UTC
    const dia = new Date().toISOString().slice(0, 10);
    const up = (tipo, n) => env.DB.prepare('INSERT INTO uso (dono, dia, tipo, n) VALUES (?, ?, ?, ?) ON CONFLICT (dono, dia, tipo) DO UPDATE SET n = n + excluded.n').bind('_ia', dia, tipo, n);
    await env.DB.batch([up('neurons_c', neurons), up(`chamadas:${modelo.split('/').pop()}`, 1)]);
  } catch (e) { console.log('registrar ia', e.message); }
}
export async function registrarCotaIa(env) {
  if (!env.DB) return;
  const dia = new Date().toISOString().slice(0, 10);
  try { await env.DB.prepare("INSERT INTO uso (dono, dia, tipo, n) VALUES ('_ia', ?, 'cota', 1) ON CONFLICT (dono, dia, tipo) DO UPDATE SET n = n + 1").bind(dia).run(); } catch { /* sem tabela */ }
}

// cada modelo devolve num formato: o gpt-oss no padrão da OpenAI, os Llama em "response"
export function textoDaIa(r) {
  if (typeof r === 'string') return r;
  if (typeof r?.response === 'string') return r.response;
  if (r?.response && typeof r.response === 'object') return JSON.stringify(r.response);
  const c = r?.choices?.[0]?.message?.content;
  if (typeof c === 'string') return c;
  if (Array.isArray(r?.output)) {
    const msg = r.output.filter(o => o.type === 'message').flatMap(o => o.content || []).map(x => x.text || '').join('');
    if (msg) return msg;
  }
  return typeof r?.output_text === 'string' ? r.output_text : '';
}

export async function rodarIa(env, messages, max_tokens, { forte = false } = {}) {
  let ultimo;
  // tarefas que pedem mais raciocínio (achar qual lançamento a pessoa quis dizer) começam pelo modelo maior
  const ordem = forte ? [...FORTES, MODELOS[0], MODELOS[1]] : MODELOS;
  for (const modelo of [env.IA_MODELO, ...ordem].filter(Boolean)) {
    try {
      const r = await env.AI.run(modelo, modelo.includes('gpt-oss') ? { messages, max_tokens: Math.max(max_tokens, 600), reasoning: { effort: 'low' } } : { messages, max_tokens });
      const txt = textoDaIa(r);
      if (!txt) throw new Error('resposta vazia');
      await registrarIa(env, modelo, r, messages);
      return txt;
    } catch (e) { ultimo = e; if (/4006|daily free allocation/i.test(String(e.message))) { await registrarCotaIa(env); break; } if (!/deprecat|not found|no such model|5028|5007|5018|3040|capacity|vazia|timeout|5\d\d/i.test(String(e.message))) break; }
  }
  throw ultimo || new Error('sem modelo');
}

const isoBr = (agora = new Date()) => new Date(agora.getTime() - 3 * 3600000).toISOString().slice(0, 10);
const menosDias = (iso, n) => new Date(new Date(`${iso}T00:00:00Z`).getTime() - n * 86400000).toISOString().slice(0, 10);

export function lerValor(t) {
  // "45,90", "1.234,56", "45.90", "R$ 180", "180 reais"
  const m = t.match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?:\s*(?:reais|real|conto|pila))?/i);
  if (!m) return null;
  let s = m[1];
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(',', '.');
  const v = Number(s);
  return Number.isFinite(v) && v > 0 ? { valor: Math.round(v * 100) / 100, trecho: m[0] } : null;
}

export function lerData(t, hoje) {
  if (/\banteontem\b/.test(t)) return menosDias(hoje, 2);
  if (/\bontem\b/.test(t)) return menosDias(hoje, 1);
  const m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (m) {
    let ano = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : Number(hoje.slice(0, 4));
    const d = `${ano}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
    if (!m[3] && d > hoje) { ano--; return `${ano}${d.slice(4)}`; }
    return d;
  }
  return hoje;
}

// a mesma ideia das regras da automação: primeira regra cujo trecho aparece no texto
function porRegra(cfg, textoNorm) {
  for (const r of cfg?.regras || []) {
    if ((r.contem || []).some(c => textoNorm.includes(normalizar(c)))) return { categoria: r.categoria, descricao: r.descricao.includes('{nome}') ? null : r.descricao };
  }
  return null;
}

// texto livre -> rascunho de lançamento, ou null se não parece um lançamento
export function entenderLancamento(texto, { cfg = null, aprendizado = {}, hoje = isoBr() } = {}) {
  const t = String(texto || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const v = lerValor(t);
  if (!v || /^\s*(quanto|qual|quais|como|onde|quando|por que|porque)\b/.test(t)) return null;
  const entrada = /\b(recebi|ganhei|caiu|entrou)\b/.test(t);
  const forma = FORMAS.find(([re]) => re.test(t))?.[1] || (entrada ? 'Pix' : 'Débito');
  const data = lerData(t, hoje);
  // descrição com os acentos de quem escreveu: tira valor, data e palavras de ligação
  const original = String(texto).toLowerCase().replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ').replace(/r\$\s*[\d.,]+|[\d.,]+\s*(reais|real|conto|pila)?/g, ' ');
  const sem = p => p.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const resto = original.split(/[^\p{L}\p{N}]+/u).filter(p => p && !LIXO.has(sem(p)) && !/^\d+$/.test(p));
  const descricao = resto.join(' ').trim();
  const l = { data, valor: v.valor, forma, descricao, tipo: entrada ? 'ENTRADA' : 'SAÍDA', categoria: null, sugerido: false, chave: descricao ? chaveDe(descricao) : null };
  if (entrada) {
    l.categoria = /salario/.test(t) ? 'Salário' : /freela/.test(t) ? 'Freela' : /reembols|devolv/.test(t) ? 'Reembolso' : 'Renda extra';
    if (!l.descricao) l.descricao = l.categoria.toLowerCase();
    return l;
  }
  const ap = l.chave ? aprendizado[l.chave] : null;
  const regra = porRegra(cfg, normalizar(descricao));
  if (ap) { l.categoria = ap.categoria; l.descricao = ap.descricao || l.descricao; }
  else if (regra) { l.categoria = regra.categoria; if (regra.descricao) l.descricao = regra.descricao; }
  return l;
}

// pergunta livre que o app não reconheceu -> um dos assuntos que ele sabe responder
export async function entenderPergunta(env, texto) {
  if (!env.AI) return null;
  const sistema = 'Você mapeia perguntas sobre finanças pessoais para um assunto. Assuntos: gasto_mes, gasto_categoria, gasto_termo, limite, maiores_gastos, investido, saldo, comparar_mes. '
    + 'Use gasto_termo quando a pergunta cita um lugar, loja, app ou coisa específica (ifood, uber, mercado, padaria, netflix), e coloque essa palavra em "termo". '
    + 'Use gasto_categoria só quando a pergunta cita uma das categorias pelo nome. '
    + `Categorias: ${CATEGORIAS.join(', ')}. Responda só JSON: {"assunto": "...", "categoria": "..." ou null, "termo": "..." ou null, "mes": "atual" ou "passado"}. Se não for nenhum, {"assunto": null}.`;
  try {
    const s = await rodarIa(env, [{ role: 'system', content: sistema }, { role: 'user', content: String(texto).slice(0, 300) }], 120);
    const j = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
    const ok = ['gasto_mes', 'gasto_categoria', 'gasto_termo', 'limite', 'maiores_gastos', 'investido', 'saldo', 'comparar_mes'];
    if (!ok.includes(j.assunto)) return null;
    const termo = typeof j.termo === 'string' ? j.termo.trim().slice(0, 40) : null;
    return { assunto: j.assunto === 'gasto_termo' && !termo ? 'gasto_mes' : j.assunto, categoria: CATEGORIAS.includes(j.categoria) ? j.categoria : null, termo, mes: j.mes === 'passado' ? 'passado' : 'atual' };
  } catch (e) { console.log('ia pergunta', e.message); return null; }
}

// pergunta sobre os dados -> uma consulta que o próprio app executa nos lançamentos. A IA só monta o filtro:
// nenhum número sai dela, então ela não tem como inventar valor
export async function entenderConsulta(env, texto, { historico = [], categorias = CATEGORIAS, hoje = isoBr() } = {}) {
  if (!env.AI) return null;
  const conversa = historico.slice(-4).map(h => `${h.de === 'eu' ? 'Pessoa' : 'App'}: ${String(h.texto || '').slice(0, 200)}`).join('\n');
  const sistema = `Você traduz perguntas sobre as finanças de uma pessoa em um filtro JSON que o app executa. Hoje é ${hoje}. Nunca responda com números.
Tipos:
- "fixas": contas fixas (aluguel, planos, assinaturas, "despesas fixas", "contas do mês", o que já pagou e o que falta). Campo "mes": "atual" ou "proximo".
- "consulta": listar, somar ou contar lançamentos. Campos: "acao" ("listar", "somar" ou "contar"), "mes" ("atual", "passado", "AAAA-MM", "ano" ou null pra todos), "categoria" (uma destas ou null: ${categorias.join(', ')}), "termo" (lugar, loja, app ou pessoa citada, ou null), "fixo" (true se pediu só gastos fixos), "entrada" (true se pediu receitas/entradas), "forma" ("Pix", "Crédito", "Débito", "Dinheiro" ou null), "ordenar" ("valor" ou "data"), "limite" (número, padrão 15).
- "assunto": perguntas prontas. Campo "assunto": "limite" (quanto ainda pode gastar), "saldo" (patrimônio, quanto tem), "investido" (quanto investiu), "comparar_mes", "gasto_mes" (só o total gasto no mês), "maiores_gastos". Campo "mes": "atual" ou "passado".
- "conversa": não é pergunta sobre dados.
Use a conversa anterior pra entender pedidos como "descreva elas", "quais são?", "e no mês passado?".
Responda só o JSON.`;
  const user = `${conversa ? `Conversa até agora:\n${conversa}\n\n` : ''}Mensagem: ${String(texto).slice(0, 400)}`;
  try {
    const s = await rodarIa(env, [{ role: 'system', content: sistema }, { role: 'user', content: user }], 200, { forte: true });
    const j = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
    const mesOk = v => (['atual', 'passado', 'proximo', 'ano'].includes(v) || /^\d{4}-\d{2}$/.test(String(v || '')) ? v : null);
    if (j.tipo === 'fixas') return { tipo: 'fixas', mes: j.mes === 'proximo' ? 'proximo' : 'atual' };
    if (j.tipo === 'assunto' && ['limite', 'saldo', 'investido', 'comparar_mes', 'gasto_mes', 'maiores_gastos'].includes(j.assunto)) return { tipo: 'assunto', assunto: j.assunto, mes: j.mes === 'passado' ? 'passado' : 'atual' };
    if (j.tipo === 'consulta') {
      return { tipo: 'consulta', acao: ['listar', 'somar', 'contar'].includes(j.acao) ? j.acao : 'listar', mes: mesOk(j.mes),
        categoria: categorias.includes(j.categoria) ? j.categoria : null, termo: typeof j.termo === 'string' && j.termo.trim() ? j.termo.trim().slice(0, 40) : null,
        fixo: j.fixo === true, entrada: j.entrada === true, forma: typeof j.forma === 'string' ? j.forma.slice(0, 30) : null,
        ordenar: j.ordenar === 'data' ? 'data' : 'valor', limite: Math.min(40, Math.max(1, Number(j.limite) || 15)) };
    }
    return { tipo: 'conversa' };
  } catch (e) { console.log('ia consulta', e.message); return null; }
}

const ACOES = ['fixa_valor', 'fixa_pular', 'fixa_voltar', 'fixa_remover', 'fixa_criar', 'fixa_renomear', 'meta_mes', 'categoria_criar', 'categoria_renomear', 'categoria_remover',
  'forma_criar', 'forma_remover', 'cashback', 'salario_dia', 'cdi', 'fgts', 'nome', 'estilo', 'tema', 'compacto', 'privacidade', 'objetivo_criar', 'objetivo_valor', 'objetivo_remover', 'regra_lugar', 'nota'];
const TEMAS = { amarelo: 'Noite', menta: 'Floresta', azul: 'Oceano', rosa: 'Ameixa', lilas: 'Violeta', laranja: 'Grafite' };

// pedido pra mudar o app ("a internet agora é 80", "cria a categoria pets", "muda pro colorido") vira uma lista de ações.
// A IA só monta; o app confere cada campo aqui, mostra e só grava no Confirmar
export async function entenderAcao(env, texto, { fixas = [], categorias = CATEGORIAS, formas = [], objetivos = [], hoje = isoBr() } = {}) {
  if (!env.AI) return null;
  const sistema = `Você transforma pedidos de mudança no app de finanças em ações JSON. A pessoa pode escrever em português ou inglês. Hoje é ${hoje}. Não invente: só use valores que a pessoa disse.
Contas fixas que existem: ${fixas.slice(0, 60).join(', ') || 'nenhuma'}.
Categorias: ${categorias.join(', ')}. Formas de pagamento: ${formas.join(', ') || 'Pix, Débito, Crédito'}. Objetivos: ${objetivos.slice(0, 30).join(', ') || 'nenhum'}.
Ações (campo "acao"):
- "fixa_valor": conta fixa mudou de valor ou de dia ("a internet agora é 80", "internet now is 80", "o aluguel passa a vencer dia 10"). Campos: "nome" (exatamente um da lista), "valor" (número ou null), "dia" (1-31 ou null).
- "fixa_pular": num mês essa conta fixa não vai acontecer. Campos: "nome", "mes" ("AAAA-MM", padrão o mês atual).
- "fixa_voltar": voltar a prever uma conta que foi pulada ou parada. Campos: "nome".
- "fixa_remover": cancelou ou não paga mais. Campos: "nome".
- "fixa_criar": conta fixa nova. Campos: "nome" (curto), "valor", "dia" (ou null), "categoria" (da lista), "forma" (da lista ou null).
- "fixa_renomear": Campos: "nome" (da lista), "novo_nome".
- "meta_mes": meta de investimento/economia do mês. Campos: "valor", "mes" ("AAAA-MM") ou "todos": true pros meses que faltam no ano.
- "categoria_criar", "categoria_remover": Campos: "nome". "categoria_renomear": Campos: "nome" (atual, da lista), "novo_nome".
- "forma_criar", "forma_remover": forma de pagamento. Campos: "nome".
- "cashback": Campos: "forma" (da lista), "valor" (porcentagem).
- "salario_dia": dia do mês em que recebe o salário. Campos: "dia".
- "cdi": quantos % do CDI o investimento rende. Campos: "valor".
- "fgts": saldo do FGTS. Campos: "valor".
- "nome": como a pessoa quer ser chamada. Campos: "nome".
- "estilo": visual do app. Campos: "valor" ("sobrio" ou "colorido").
- "tema": cor do estilo colorido. Campos: "valor" (um destes: ${Object.entries(TEMAS).map(([k, v]) => `${k} = ${v}`).join(', ')}).
- "compacto": letras e espaços menores. Campos: "valor" (true ou false).
- "privacidade": mostrar ou esconder os próprios lançamentos pra pessoa do casal. Campos: "valor" (true pra mostrar, false pra esconder).
- "objetivo_criar": Campos: "nome", "valor" (quanto quer juntar), "prazo" ("AAAA-MM" ou null).
- "objetivo_valor": Campos: "nome" (da lista), "valor" (novo total) ou "prazo".
- "objetivo_remover": Campos: "nome" (da lista).
- "regra_lugar": ensinar a categoria de um lugar que aparece no extrato ("sempre que aparecer UBER é Transporte"). Campos: "texto" (como aparece), "categoria" (da lista), "descricao" (curta, minúsculas, ou null).
- "nota": anotar uma ideia ou combinado. Campos: "texto".
Exemplos:
"troca a categoria Lazer por Diversão" -> {"acoes":[{"acao":"categoria_renomear","nome":"Lazer","novo_nome":"Diversão"}]}
"tira a forma Boleto" -> {"acoes":[{"acao":"forma_remover","nome":"Boleto"}]}
"recebo dia 7" -> {"acoes":[{"acao":"salario_dia","dia":7}]}
"rende 105% do CDI" -> {"acoes":[{"acao":"cdi","valor":105}]}
"meu fgts tá em 3000" -> {"acoes":[{"acao":"fgts","valor":3000}]}
"me chama de Ju" -> {"acoes":[{"acao":"nome","nome":"Ju"}]}
"muda pro colorido com o tema floresta" -> {"acoes":[{"acao":"estilo","valor":"colorido"},{"acao":"tema","valor":"menta"}]}
"deixa o app sóbrio" -> {"acoes":[{"acao":"estilo","valor":"sobrio"}]}
"desliga o modo compacto" -> {"acoes":[{"acao":"compacto","valor":false}]}
"esconde meus gastos do meu namorado" -> {"acoes":[{"acao":"privacidade","valor":false}]}
"gastei 30 na farmácia" -> {"acoes":[]}
Se a mensagem não pede nenhuma dessas mudanças (é um gasto pra lançar, uma pergunta, uma correção de lançamento já feito), responda {"acoes": []}.
Pode haver mais de uma ação. Responda só JSON: {"acoes": [ ... ]}.`;
  try {
    const s = await rodarIa(env, [{ role: 'system', content: sistema }, { role: 'user', content: String(texto).slice(0, 500) }], 400, { forte: true });
    const j = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
    return validarAcoes(Array.isArray(j.acoes) ? j.acoes : j.acao ? [j] : [], { fixas, categorias, formas, objetivos, hoje });
  } catch (e) { console.log('ia acao', e.message); return null; }
}

// confere cada ação (da IA ou de qualquer lugar): nome que existe, número no intervalo, mês válido. O que não passa sai
export function validarAcoes(lista, { fixas = [], categorias = CATEGORIAS, formas = [], objetivos = [], hoje = isoBr() } = {}) {
  const num = v => { const n = Number(String(v ?? '').replace(/[R$\s]/g, '').replace(',', '.')); return v == null || v === '' || !Number.isFinite(n) ? null : Math.round(n * 100) / 100; };
  const mes = v => (/^\d{4}-\d{2}$/.test(String(v || '')) ? v : hoje.slice(0, 7));
  const diaOk = v => (Number(v) >= 1 && Number(v) <= 31 ? Math.round(Number(v)) : null);
  const curto = (v, n = 40) => String(v ?? '').trim().slice(0, n);
  const acha = (lista, n) => { const t = String(n || '').toLowerCase().trim(); return t ? lista.find(f => f.toLowerCase() === t) || (t.length >= 3 ? lista.find(f => f.toLowerCase().includes(t) || t.includes(f.toLowerCase())) : null) || null : null; };
  const sim = v => v === true || /^(true|sim|1|on|mostrar)$/i.test(String(v));
  const out = [];
  for (const a of lista.slice(0, 8)) {
    if (!a || !ACOES.includes(a.acao)) continue;
    const x = { acao: a.acao };
    if (a.acao.startsWith('fixa_') && a.acao !== 'fixa_criar') { x.nome = acha(fixas, a.nome); if (!x.nome) continue; }
    if (a.acao === 'fixa_valor') { x.valor = num(a.valor); x.dia = diaOk(a.dia); if (!(x.valor > 0)) x.valor = null; if (!x.valor && !x.dia) continue; }
    if (a.acao === 'fixa_pular') x.mes = mes(a.mes);
    if (a.acao === 'fixa_renomear') { x.novo_nome = curto(a.novo_nome); if (!x.novo_nome) continue; }
    if (a.acao === 'fixa_criar') {
      x.nome = curto(a.nome); x.valor = num(a.valor); x.dia = diaOk(a.dia);
      x.categoria = acha(categorias, a.categoria) || 'Outros'; x.forma = acha(formas, a.forma);
      if (!x.nome || !(x.valor > 0) || acha(fixas, x.nome)?.toLowerCase() === x.nome.toLowerCase()) continue;
    }
    if (a.acao === 'meta_mes') { x.valor = num(a.valor); x.todos = a.todos === true; x.mes = mes(a.mes); if (!(x.valor >= 0)) continue; }
    if (a.acao === 'categoria_criar' || a.acao === 'forma_criar') { x.nome = curto(a.nome); if (!x.nome) continue; }
    if (a.acao === 'categoria_remover') { x.nome = acha(categorias, a.nome); if (!x.nome) continue; }
    if (a.acao === 'forma_remover') { x.nome = acha(formas, a.nome); if (!x.nome) continue; }
    if (a.acao === 'categoria_renomear') { x.nome = acha(categorias, a.nome); x.novo_nome = curto(a.novo_nome); if (!x.nome || !x.novo_nome) continue; }
    if (a.acao === 'cashback') { x.forma = acha(formas, a.forma); x.valor = num(a.valor); if (!x.forma || !(x.valor >= 0 && x.valor <= 20)) continue; }
    if (a.acao === 'salario_dia') { x.dia = diaOk(a.dia ?? a.valor); if (!x.dia) continue; }
    // "110%" às vezes volta como 1.1
    if (a.acao === 'cdi') { x.valor = num(a.valor); if (x.valor > 0 && x.valor <= 3) x.valor = Math.round(x.valor * 1000) / 10; if (!(x.valor > 0 && x.valor <= 300)) continue; }
    if (a.acao === 'fgts') { x.valor = num(a.valor); if (!(x.valor >= 0)) continue; }
    if (a.acao === 'nome') { x.nome = curto(a.nome ?? a.valor); if (!x.nome) continue; }
    if (a.acao === 'estilo') { const v = String(a.valor || '').toLowerCase(); x.valor = /colori|color|atual/.test(v) ? 'colorido' : /sobri|sober|neutr/.test(v) ? 'sobrio' : null; if (!x.valor) continue; }
    if (a.acao === 'tema') { const v = String(a.valor || '').toLowerCase(); x.valor = TEMAS[v] ? v : Object.keys(TEMAS).find(k => TEMAS[k].toLowerCase() === v) || null; if (!x.valor) continue; }
    if (a.acao === 'compacto' || a.acao === 'privacidade') x.valor = sim(a.valor);
    if (a.acao === 'objetivo_criar') { x.nome = curto(a.nome, 60); x.valor = num(a.valor); x.prazo = /^\d{4}-\d{2}$/.test(String(a.prazo || '')) ? a.prazo : null; if (!x.nome || !(x.valor > 0)) continue; }
    if (a.acao === 'objetivo_valor') { x.nome = acha(objetivos, a.nome); x.valor = num(a.valor); x.prazo = /^\d{4}-\d{2}$/.test(String(a.prazo || '')) ? a.prazo : null; if (!x.nome || (!(x.valor > 0) && !x.prazo)) continue; if (!(x.valor > 0)) x.valor = null; }
    if (a.acao === 'objetivo_remover') { x.nome = acha(objetivos, a.nome); if (!x.nome) continue; }
    if (a.acao === 'regra_lugar') { x.texto = curto(a.texto).toUpperCase(); x.categoria = acha(categorias, a.categoria); x.descricao = /^(null|none|undefined)$/i.test(String(a.descricao)) ? null : curto(a.descricao, 60).toLowerCase() || null; if (x.texto.length < 2 || !x.categoria) continue; }
    if (a.acao === 'nota') { x.texto = curto(a.texto, 500); if (!x.texto) continue; }
    out.push(x);
  }
  return out;
}

// "o pix do jean foi almoço do trabalho": acha quais lançamentos a pessoa quis dizer e o que mudar em cada um.
// Um áudio pode corrigir vários de uma vez. A IA só escolhe e reescreve; o app mostra antes e depois e só grava no Confirmar
export async function entenderAjuste(env, texto, { candidatos = [], categorias = CATEGORIAS, exemplos = [], hoje = isoBr() } = {}) {
  if (!env.AI || !candidatos.length) return [];
  const lista = candidatos.slice(0, 60).map((c, i) => `${i + 1}) ${c.data} · ${c.descricao} · R$ ${Number(c.valor).toFixed(2)} · ${c.categoria} · ${c.forma}${c.revisar ? ' · PRA REVISAR' : ''}`).join('\n');
  const sistema = `Você ajuda a corrigir lançamentos de gastos pessoais. Hoje é ${hoje}. A pessoa conta do jeito dela o que um ou vários lançamentos eram de verdade, ou pede pra mudar ou apagar.
Lançamentos (número) data · descrição · valor · categoria · forma:
${lista}
Para cada lançamento que a pessoa mencionou, ache o número (use valor, data e lugar pra achar; os PRA REVISAR são os mais prováveis). Não inclua os que ela não mencionou.
Reescreva a descrição curta, em minúsculas, no estilo destes exemplos: ${exemplos.slice(0, 15).map(e => `"${e}"`).join(', ')}. Sem valor nem data na descrição.
Categoria tem que ser exatamente uma destas: ${categorias.join(', ')}.
Responda só JSON: {"itens": [{"n": número, "descricao": "..." ou null, "categoria": "..." ou null, "valor": número ou null, "data": "AAAA-MM-DD" ou null, "apagar": true ou false}]}. Use null no que não muda. valor e data só se a pessoa disse que mudam.`;
  try {
    const s = await rodarIa(env, [{ role: 'system', content: sistema }, { role: 'user', content: String(texto).slice(0, 1500) }], 900, { forte: true });
    const j = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
    const itens = Array.isArray(j.itens) ? j.itens : [j];
    const vistos = new Set(), out = [];
    for (const x of itens.slice(0, 12)) {
      const alvo = candidatos[Number(x.n) - 1];
      if (!alvo || vistos.has(alvo.id)) continue;
      vistos.add(alvo.id);
      const o = { id: alvo.id };
      if (typeof x.descricao === 'string' && x.descricao.trim()) o.descricao = x.descricao.trim().toLowerCase().slice(0, 80);
      if (categorias.includes(x.categoria)) o.categoria = x.categoria;
      const v = Number(x.valor);
      if (x.valor != null && Number.isFinite(v) && v > 0 && v < 1e6) o.valor = Math.round(v * 100) / 100;
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(x.data || '')) && Math.abs(new Date(x.data) - new Date(hoje)) < 120 * 86400000) o.data = x.data;
      if (x.apagar === true) o.apagar = true;
      if (Object.keys(o).length > 1) out.push(o);
    }
    return out;
  } catch (e) { console.log('ia ajuste', e.message); return []; }
}

// conversa solta ("oi", "valeu", "o que você faz?"): a IA responde curto e nunca inventa número
export async function conversar(env, texto, historico = []) {
  if (!env.AI) return null;
  const sistema = `Você é o assistente do app de finanças pessoais do usuário, dentro do próprio app. Fale português do Brasil, tom leve e direto, no máximo 2 frases curtas.
Nunca invente valores, saldos ou números: as contas são feitas pelo app. Se a pessoa quiser números, sugira perguntar do jeito que o app entende, como "quanto gastei este mês?", "quanto gastei de ifood?", "quanto ainda posso gastar?" ou "o que está pra revisar?".
O app também lança gastos ("padaria 12 no pix"), corrige lançamentos com as palavras da pessoa ("o pix do Jean foi almoço") e guarda anotações nos Objetivos.`;
  const msgs = [{ role: 'system', content: sistema }, ...historico.slice(-6).map(h => ({ role: h.de === 'eu' ? 'user' : 'assistant', content: String(h.texto || '').slice(0, 300) })), { role: 'user', content: String(texto).slice(0, 300) }];
  try {
    const r = (await rodarIa(env, msgs, 120)).trim().replace(/^"|"$/g, '').slice(0, 500) || null;
    // qualquer valor que a conversa solta trouxer é inventado: troca pela sugestão de como perguntar
    if (r && /R\$|\d+[.,]\d{2}|\b\d{3,}\b/.test(r)) return 'Pra números eu olho os seus lançamentos: pergunte, por exemplo, "quais são minhas contas fixas?", "liste os gastos de ifood deste mês" ou "quanto ainda posso gastar?".';
    return r;
  } catch (e) { console.log('ia conversa', e.message); return null; }
}

// diagnóstico rápido da IA (Ajustes > ver se a IA responde)
export async function testarIa(env) {
  if (!env.AI) return { ok: false, erro: 'sem a IA ligada neste Worker' };
  try {
    return { ok: true, resposta: await rodarIa(env, [{ role: 'user', content: 'Responda só: ok' }], 5) };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
}

// categoria pela IA quando nem regra nem aprendizado conhecem (só vai a descrição e o valor)
export async function categoriaPelaIa(env, descricao, valor) {
  if (!env.AI || !descricao) return null;
  try {
    const s = (await rodarIa(env, [
      { role: 'system', content: `Classifique o gasto em uma categoria: ${CATEGORIAS.join(', ')}. Responda só o nome da categoria.` },
      { role: 'user', content: `${String(descricao).slice(0, 80)} (R$ ${valor})` }], 12)).trim();
    return CATEGORIAS.find(c => s.toLowerCase().includes(c.toLowerCase().split(' ')[0])) || null;
  } catch (e) { console.log('ia categoria', e.message); return null; }
}

// áudio -> texto (Whisper da Cloudflare). O app já manda em base64, pra não gastar CPU convertendo aqui
export async function transcrever(env, b64) {
  if (!env.AI) throw new Error('transcrição indisponível');
  try {
    const r = await env.AI.run('@cf/openai/whisper-large-v3-turbo', { audio: b64, language: 'pt' });
    await registrarIa(env, 'whisper', { usage: { prompt_tokens: 0, completion_tokens: 0 } }, [], (b64.length * 0.75 / 4000 / 60) * 46.63);
    if (r?.text) return String(r.text).trim();
  } catch (e) { console.log('whisper turbo falhou', e.message); }
  const bin = atob(b64), bytes = new Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const r = await env.AI.run('@cf/openai/whisper', { audio: bytes });
  return String(r?.text || '').trim();
}

export { ENTRADAS, CATEGORIAS };
