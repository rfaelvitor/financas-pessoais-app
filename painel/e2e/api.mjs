// teste de ponta a ponta da API, rodando no wrangler dev (npx wrangler dev -c wrangler.local.toml).
// Cria duas contas novas de mentira, passa por todas as rotas e apaga as contas no fim.
// Uso: node e2e/api.mjs [http://127.0.0.1:8787]
const BASE = process.argv[2] || 'http://127.0.0.1:8787';
const sufixo = Date.now().toString(36);
const A = `teste-a-${sufixo}@exemplo.dev`, B = `teste-b-${sufixo}@exemplo.dev`;
let falhas = 0, passos = 0;
const ok = (cond, msg, extra = '') => { passos++; if (!cond) { falhas++; console.log(`  ✗ ${msg} ${extra}`); } };
async function api(quem, metodo, caminho, corpo, cab = {}) {
  const r = await fetch(BASE + caminho, { method: metodo, headers: { ...(quem ? { 'x-dev-email': quem } : {}), 'content-type': 'application/json', ...cab }, body: corpo == null ? undefined : JSON.stringify(corpo) });
  let j = null; const t = await r.text(); try { j = JSON.parse(t); } catch { j = t; }
  return { s: r.status, j, h: r.headers };
}
const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10), ym = hoje.slice(0, 7);
const secao = n => console.log(`\n${n}`);

secao('perfil e boas-vindas');
let r = await api(A, 'GET', '/api/perfil');
ok(r.s === 200 && r.j.dono, 'perfil novo', JSON.stringify(r.j).slice(0, 120));
const donoA = r.j.dono;
ok((await api(A, 'POST', '/api/perfil/termos', {})).s === 200, 'aceitar termos');
ok((await api(A, 'POST', '/api/perfil/boas-vindas', { nome: 'Ana', nome_completo: 'Ana Teste' })).s === 200, 'boas-vindas nome');
r = await api(A, 'GET', '/api/dados');
ok(r.s === 200 && r.j.base === 'app' && r.j.config.nome === 'Ana', 'dados da conta nova', JSON.stringify(r.j.config || {}).slice(0, 120));
r = await api(B, 'GET', '/api/perfil'); const donoB = r.j.dono;
ok(donoB && donoB !== donoA, 'segunda conta separada');

secao('lançamentos');
r = await api(A, 'POST', '/api/lancamentos', { data: hoje, valor: 45.9, tipo: 'SAÍDA', categoria: 'Alimentação', forma: 'Débito', descricao: 'mercado teste', cashback: 0 });
ok(r.s === 201 && r.j.lancamento?.id, 'criar lançamento', JSON.stringify(r.j).slice(0, 150));
const l1 = r.j.lancamento?.id;
ok((await api(A, 'POST', '/api/lancamentos', { data: hoje, valor: 'abc', tipo: 'SAÍDA', categoria: 'X', forma: 'Débito' })).s === 400, 'valor inválido recusado');
ok((await api(A, 'POST', '/api/lancamentos', { data: hoje, valor: 3, tipo: 'SAÍDA', forma: 'Débito' })).s === 400, 'sem categoria recusado');
ok((await api(A, 'POST', '/api/lancamentos', { data: '2026-13-40', valor: 3, tipo: 'SAÍDA', categoria: 'X', forma: 'Débito' })).s === 400, 'data inválida recusada');
r = await api(A, 'PUT', `/api/lancamentos/${l1}`, { valor: 50, descricao: 'mercado teste - fixo' });
ok(r.s === 200 && r.j.lancamento?.valor === 50, 'editar valor e marcar fixo', JSON.stringify(r.j).slice(0, 150));
r = await api(A, 'PUT', `/api/lancamentos/${l1}`, { data: '2026-11-28', seguinte: true });
ok(r.s === 200 && r.j.lancamento?.data?.endsWith('-01') && r.j.lancamento?.data_real === '2026-11-28', 'conta pro mês seguinte', JSON.stringify(r.j.lancamento || r.j).slice(0, 200));
r = await api(A, 'GET', '/api/lancamentos?base=app');
ok(r.s === 200 && r.j.lancamentos.length === 1, 'listar lançamentos', String(r.j.lancamentos?.length));
r = await api(B, 'PUT', `/api/lancamentos/${l1}`, { valor: 1 });
ok(r.s === 404 || r.s === 403, 'outra pessoa não mexe no lançamento', String(r.s));
r = await api(B, 'DELETE', `/api/lancamentos/${l1}`);
ok((await api(A, 'GET', '/api/lancamentos?base=app')).j.lancamentos.length === 1, 'outra pessoa não apaga o lançamento');
r = await api(A, 'POST', '/api/lancamentos', { data: hoje, valor: 3000, tipo: 'ENTRADA', categoria: 'Salário', forma: 'Pix', descricao: 'salário' });
ok(r.s === 201, 'criar entrada');
const l2 = r.j.lancamento?.id;

secao('importar e exportar');
r = await api(A, 'POST', '/api/importar', { linhas: [
  { data: '2026-10-05', categoria: 'Transporte', tipo: 'SAÍDA', forma: 'Crédito', descricao: 'uber', valor: 22.5 },
  { data: '2026-10-06', categoria: 'Lazer', tipo: 'SAÍDA', forma: 'Pix', descricao: 'cinema', valor: 30 },
  { data: 'ruim', categoria: 'Lazer', valor: 30 }] });
ok(r.s === 200 && r.j.importados === 2 && r.j.ignorados === 1, 'importar planilha', JSON.stringify(r.j));
r = await api(A, 'POST', '/api/importar', { linhas: [{ data: '2026-10-05', categoria: 'Transporte', tipo: 'SAÍDA', forma: 'Crédito', descricao: 'uber', valor: 22.5 }] });
ok(r.j.repetidos === 1 && r.j.importados === 0, 'importar de novo não duplica', JSON.stringify(r.j));
r = await api(A, 'GET', '/api/conta/exportar');
ok(r.s === 200 && Array.isArray(r.j.lancamentos) && r.j.lancamentos.length === 4 && !JSON.stringify(r.j).includes(donoB), 'exportar só os próprios dados', String(r.j.lancamentos?.length));

secao('configurações');
ok((await api(A, 'PUT', '/api/config', { chave: 'fgts', valor: '1234.5' })).s === 200, 'salvar FGTS');
ok((await api(A, 'PUT', '/api/config', { chave: 'cdi_percentual', valor: '500' })).s === 400, 'CDI absurdo recusado');
ok((await api(A, 'PUT', '/api/config', { chave: 'automacao', valor: '{}' })).s === 400, 'chave interna não editável');
ok((await api(A, 'PUT', '/api/config', { chave: 'salario_dia', valor: '{"tipo":"dia","dia":5}' })).s === 200, 'dia do salário');
ok((await api(A, 'PUT', '/api/motivo', { ano: 2026, mes: 10, motivo: 'viagem' })).s === 200, 'motivo do mês');
ok((await api(A, 'PUT', '/api/ajuste', { valor: 10, saldo_real: 1000 })).s === 200, 'ajuste de saldo');
ok((await api(A, 'PUT', '/api/preferencias', { ui: { estilo: 'atual', aberturas: ['moeda', 'nota'] }, em: 123 })).s === 200, 'guardar aparência e animações');
ok(JSON.parse((await api(A, 'GET', '/api/dados')).j.config.ui_prefs || '{}').ui?.aberturas?.length === 2, 'aparência volta nos dados');
ok(!(await api(B, 'GET', '/api/dados')).j.config.ui_prefs, 'aparência é de cada pessoa');
r = await api(A, 'GET', '/api/dados');
ok(r.j.config.fgts === '1234.5' && r.j.motivos.some(m => m.motivo === 'viagem') && r.j.ajuste?.length === 1, 'configurações voltam nos dados', JSON.stringify({ f: r.j.config.fgts, m: r.j.motivos, a: r.j.ajuste }));

secao('categorias e formas');
r = await api(A, 'PUT', '/api/listas', { despesas: ['Moradia', 'Mobilidade', 'Alimentação', 'Lazer', 'Pets', 'Outros'], entradas: ['Freela'], formas: ['Débito', 'Pix', 'Crédito'], cashback: { Crédito: 1 }, renomear: { categoria: { Transporte: 'Mobilidade' }, forma: {} } });
ok(r.s === 200, 'salvar listas', JSON.stringify(r.j).slice(0, 120));
r = await api(A, 'GET', '/api/lancamentos?base=app');
ok(r.j.lancamentos.some(l => l.descricao === 'uber' && l.categoria === 'Mobilidade'), 'renomear categoria muda os lançamentos');
r = await api(A, 'GET', '/api/dados');
ok(JSON.stringify(r.j.config.lista_despesas).includes('Pets') && JSON.stringify(r.j.config.cashback_formas).includes('Crédito'), 'listas e cashback nos dados', JSON.stringify([r.j.config.lista_despesas, r.j.config.cashback_formas]));
ok((await api(A, 'PUT', '/api/listas', { despesas: [], formas: [] })).s === 400, 'lista vazia recusada');

secao('hábitos e contas fixas');
r = await api(A, 'PUT', '/api/habitos', { lugares: [{ texto: 'DROGASIL', categoria: 'Outros', descricao: 'farmácia' }], pessoas: [], fixos: [{ nome: 'aluguel', valor: '1450', texto: 'ALUGUEL', categoria: 'Moradia', forma: 'Boleto' }], titular: [], salario: null });
ok(r.s === 200, 'salvar hábitos', JSON.stringify(r.j).slice(0, 150));
r = await api(A, 'GET', '/api/fixas');
ok(r.s === 200 && r.j.itens.some(x => x.nome === 'aluguel' && x.regra) && r.j.itens.some(x => /mercado teste/.test(x.nome)), 'fixas: regra e lançamento fixo', JSON.stringify(r.j.itens?.map(x => x.nome)));
for (const [c, desc] of [[{ acao: 'criar', nome: 'academia', valor: 99.9, dia: 28, categoria: 'Lazer' }, 'criar'], [{ acao: 'valor', nome: 'academia', valor: 120 }, 'valor'], [{ acao: 'pular', nome: 'academia', mes: ym }, 'pular'],
  [{ acao: 'despular', nome: 'academia', mes: ym }, 'despular'], [{ acao: 'parar', nome: 'mercado teste' }, 'parar'], [{ acao: 'voltar', nome: 'mercado teste' }, 'voltar'], [{ acao: 'renomear', nome: 'academia', novo_nome: 'academia nova' }, 'renomear']]) {
  r = await api(A, 'PUT', '/api/fixas', c); ok(r.s === 200, `fixa: ${desc}`, JSON.stringify(r.j));
}
r = await api(A, 'GET', '/api/fixas');
const ac = r.j.itens.find(x => x.nome === 'academia nova');
ok(ac && ac.regra && ac.valor === 120 && !Object.values(r.j.pular).flat().length, 'fixa nova com valor e sem pulo', JSON.stringify(ac));
ok((await api(A, 'GET', '/api/habitos')).j.fixos.some(f => f.nome === 'academia nova'), 'fixa nova aparece nos hábitos');
ok((await api(A, 'PUT', '/api/fixas', { acao: 'criar', nome: 'academia nova', valor: 5 })).s === 400, 'fixa repetida recusada');
ok((await api(A, 'PUT', '/api/fixas', { acao: 'xyz', nome: 'a' })).s === 400, 'ação desconhecida recusada');
ok((await api(A, 'PUT', '/api/fixas', { acao: 'dispensar', nome: 'Spotify' })).s === 200 && (await api(A, 'GET', '/api/fixas')).j.dispensadas?.includes('spotify'), 'dispensar sugestão de conta fixa');
ok((await api(A, 'PUT', '/api/fixas', { acao: 'manter', nome: 'aluguel' })).s === 200 && (await api(A, 'GET', '/api/fixas')).j.mantidas?.aluguel, 'manter conta fixa que sumiu');
ok((await api(A, 'PUT', '/api/fixas', { acao: 'remover', nome: 'academia nova' })).s === 200, 'fixa: remover');
ok(!(await api(A, 'GET', '/api/fixas')).j.itens.some(x => x.nome === 'academia nova'), 'fixa removida some');

secao('objetivos, plano e simulador');
r = await api(A, 'POST', '/api/objetivos', { nome: 'Viagem', alvo: 5000, prazo: '2027-12', icone: 'plane', fonte: 'manual', pct: 30, inicial: 100, inicio: ym });
ok(r.s === 201 && r.j.id, 'criar objetivo', JSON.stringify(r.j));
const ob = r.j.id;
ok((await api(A, 'POST', '/api/objetivos', { nome: '', alvo: 5 })).s === 400, 'objetivo sem nome recusado');
r = await api(A, 'PUT', `/api/objetivos/${ob}`, { nome: 'Viagem', alvo: 6000, prazo: '2027-12', icone: 'plane', fonte: 'manual', pct: 30, inicial: 100, inicio: ym });
ok(r.s === 200, 'editar objetivo');
r = await api(A, 'POST', `/api/objetivos/${ob}/movs`, { mes: ym, valor: 200, nota: 'sobrou' });
ok(r.s === 201, 'guardar no objetivo'); const mv = r.j.id;
ok((await api(A, 'PUT', '/api/objetivos/divisao', { itens: [{ id: ob, pct: 50 }] })).s === 200, 'divisão do investimento');
ok((await api(A, 'PUT', '/api/objetivos/divisao', { itens: [{ id: ob, pct: 150 }] })).s === 200 && (await api(A, 'GET', '/api/dados')).j.objetivos.find(o => o.id === ob)?.pct === 100, 'divisão acima de 100% vira 100%');
ok((await api(A, 'PUT', '/api/plano', { ano: 2026, meses: [11, 12], meta: 800 })).s === 200, 'meta mensal');
r = await api(A, 'GET', '/api/dados');
ok(r.j.objetivos.find(o => o.id === ob)?.alvo === 6000 && r.j.movs.some(m => m.id === mv) && r.j.plano.filter(p => p.meta === 800).length === 2, 'objetivo, guardado e meta nos dados');
ok((await api(B, 'PUT', `/api/objetivos/${ob}`, { nome: 'hack', alvo: 1, inicio: ym })).s >= 400, 'outra pessoa não edita o objetivo');
r = await api(A, 'POST', '/api/simulacoes', { nome: 'Carro', params: { modo: 'alvo', alvo: 50000 } });
ok(r.s === 201, 'salvar simulação'); const si = r.j.id;
ok((await api(A, 'DELETE', `/api/simulacoes/${si}`)).s === 200, 'apagar simulação');
ok((await api(A, 'DELETE', `/api/objetivos/movs/${mv}`)).s === 200, 'apagar guardado');

secao('anotações e chat');
r = await api(A, 'POST', '/api/notas', { texto: 'combinado de teste' });
ok(r.s === 200 && r.j.nota?.id, 'criar anotação', JSON.stringify(r.j)); const nt = r.j.nota?.id;
ok((await api(A, 'PUT', `/api/notas/${nt}`, { fixada: true })).s === 200, 'fixar anotação');
ok((await api(B, 'DELETE', `/api/notas/${nt}`)).s >= 400 || (await api(A, 'GET', '/api/notas')).j.notas.some(n => n.id === nt), 'outra pessoa não apaga anotação');
r = await api(A, 'POST', '/api/chat/conversas', { titulo: 'teste', mensagens: [{ de: 'eu', tipo: 'texto', texto: 'oi' }] });
ok(r.s === 200 && r.j.id, 'criar conversa'); const cv = r.j.id;
ok((await api(A, 'PUT', `/api/chat/conversas/${cv}`, { mensagens: [{ de: 'eu', tipo: 'texto', texto: 'oi' }, { de: 'bot', tipo: 'texto', texto: 'olá' }] })).s === 200, 'salvar conversa');
ok((await api(A, 'GET', `/api/chat/conversas/${cv}`)).j.mensagens?.length === 2, 'abrir conversa');
ok((await api(B, 'GET', `/api/chat/conversas/${cv}`)).s === 404, 'outra pessoa não abre a conversa');
ok((await api(A, 'DELETE', `/api/chat/conversas/${cv}`)).s === 200, 'apagar conversa');
r = await api(A, 'POST', '/api/chat/resumo', { mes: '2026-10' });
ok(r.s === 200 && Array.isArray(r.j.mensagens) && r.j.mensagens.length >= 1, 'resumo do mês', JSON.stringify(r.j).slice(0, 120));
await api(A, 'POST', '/api/lancamentos', { data: hoje, valor: 33.3, tipo: 'SAÍDA', categoria: 'Lazer', forma: 'Pix', descricao: 'cinema da semana' });
r = await api(A, 'POST', '/api/chat/semana', {});
ok(r.s === 200 && /Na semana/.test(r.j.mensagens?.[0]?.texto || '') && !/normal/.test(r.j.mensagens[0].texto), 'resumo da semana', JSON.stringify(r.j).slice(0, 200));
r = await api(A, 'POST', '/api/chat', { texto: 'padaria 12 no pix' });
ok(r.s === 200 && (r.j.lancamento?.valor === 12 || r.j.plano?.lancamentos?.[0]?.valor === 12), 'chat entende gasto (sem IA local cai nas regras)', JSON.stringify(r.j).slice(0, 150));

secao('outras rotas');
for (const c of ['/api/rateios', '/api/extrato', '/api/avisos', '/api/push/chave', '/api/suporte', '/api/habitos', '/api/push/aparelhos']) {
  r = await api(A, 'GET', c); ok(r.s === 200, `GET ${c}`, `${r.s} ${JSON.stringify(r.j).slice(0, 100)}`);
}
ok((await api(A, 'POST', '/api/avisos/lidos', {})).s === 200, 'marcar avisos lidos');
r = await api(A, 'POST', '/api/suporte', { tipo: 'bug', titulo: 'teste', texto: 'isso é um chamado de teste automático' });
ok(r.s === 200 || r.s === 201, 'abrir chamado de suporte', `${r.s} ${JSON.stringify(r.j).slice(0, 120)}`);
const chA = r.j.id;
r = await api(A, 'GET', '/api/habitos');
ok(r.s === 200 && r.j.aprendido && 'correcoes' in r.j.aprendido, 'hábitos trazem o que o app aprendeu', JSON.stringify(r.j.aprendido || {}).slice(0, 100));
// o fluxo do suporte dos dois lados (a conta do DEV_EMAIL é a do admin no ambiente local)
r = await api(null, 'GET', '/api/admin/chamados');
if (r.s === 200) {
  ok(r.j.chamados.find(c => c.id === chA)?.sua_vez === true, 'chamado novo é a vez do admin');
  ok((await api(null, 'POST', `/api/admin/chamados/${chA}/msg`, { texto: 'corrigi, confere?', status: 'resolvido' })).s === 200, 'admin responde e marca resolvido');
  r = await api(A, 'GET', '/api/suporte');
  let ch = r.j.chamados.find(c => c.id === chA);
  ok(ch?.status === 'resolvido' && ch?.resposta?.includes('corrigi'), 'pessoa vê a resposta na lista', JSON.stringify(ch || {}).slice(0, 160));
  ok((await api(A, 'POST', `/api/suporte/${chA}/resolveu`, { sim: false, texto: 'ainda aparece' })).s === 200, 'ainda não resolveu');
  ch = (await api(A, 'GET', `/api/suporte/${chA}`)).j;
  ok(ch.status === 'aberto' && ch.msgs.some(m => m.texto === 'ainda aparece'), 'volta pra fila com a mensagem', JSON.stringify(ch.msgs || []).slice(-160));
  ok((await api(null, 'GET', '/api/admin/chamados')).j.chamados.find(c => c.id === chA)?.sua_vez === true, 'volta a ser a vez do admin');
  await api(null, 'POST', `/api/admin/chamados/${chA}/status`, { status: 'resolvido' });
  ok((await api(A, 'POST', `/api/suporte/${chA}/resolveu`, { sim: true })).s === 200, 'confirma que resolveu');
  ok((await api(A, 'GET', `/api/suporte/${chA}`)).j.status === 'fechado', 'confirmado vira encerrado');
  ok((await api(A, 'POST', `/api/suporte/${chA}/resolveu`, { sim: true })).s === 409, 'não confirma duas vezes');
  ok((await api(A, 'POST', `/api/suporte/${chA}/reabrir`, {})).s === 200 && (await api(A, 'GET', `/api/suporte/${chA}`)).j.status === 'aberto', 'reabrir chamado encerrado');
  ok((await api(B, 'POST', `/api/suporte/${chA}/reabrir`, {})).s === 404, 'outra conta não mexe no chamado');
  r = await api(null, 'GET', '/api/admin/formatos');
  ok(r.s === 200 && Array.isArray(r.j.formatos) && 'novos' in r.j, 'admin vê os formatos dos bancos', JSON.stringify(r.j).slice(0, 120));
  r = await api(null, 'GET', '/api/admin/usuarios');
  ok(r.s === 200 && r.j.usuarios.every(u => 'saude' in u), 'cada conta vem com a linha de saúde');
} else console.log('  (sem admin no ambiente local: fluxo do admin pulado)');
ok((await api(A, 'GET', '/api/admin/formatos')).s === 403, 'formatos só pro admin');
r = await api(A, 'GET', '/api/admin/usuarios');
ok(r.s === 403, 'admin fechado pra quem não é admin', String(r.s));
r = await api(A, 'POST', '/api/sincronizar', {});
ok(r.s === 200 && (r.j.configurar || r.j.ok === false || r.j.motivo), 'atualizar sem bancos explica o que fazer', JSON.stringify(r.j).slice(0, 150));

secao('casal');
ok((await api(A, 'POST', '/api/casal/convite', { email: 'nao-e-email' })).s === 400, 'convite com e-mail inválido recusado');
ok((await api(A, 'POST', '/api/casal/convite', { email: B })).s === 200, 'convidar');
r = await api(B, 'GET', '/api/dados');
ok(r.j.contas?.convite, 'convite aparece pra outra pessoa', JSON.stringify(r.j.contas).slice(0, 150));
ok((await api(B, 'POST', '/api/casal/aceitar', {})).s === 200, 'aceitar convite');
await api(B, 'POST', '/api/lancamentos', { data: hoje, valor: 77, tipo: 'SAÍDA', categoria: 'Lazer', forma: 'Pix', descricao: 'segredo da outra pessoa' });
r = await api(A, 'GET', '/api/lancamentos?base=app', null, { 'x-conta': donoB });
ok(r.s === 200 && r.j.borrado === true && r.j.lancamentos.length === 0 && !JSON.stringify(r.j).includes('segredo'), 'com tudo borrado nenhum lançamento do outro sai', JSON.stringify(r.j).slice(0, 200));
const lB = (await api(B, 'GET', '/api/lancamentos?base=app')).j.lancamentos?.[0]?.id;
ok((await api(A, 'PUT', `/api/lancamentos/${lB}`, { valor: 1 }, { 'x-conta': donoB })).s === 403, 'não edita lançamento borrado do outro');
r = await api(A, 'GET', '/api/dados', null, { 'x-conta': donoB });
{
  const ls = Object.values(r.j.anos || {}).flat();
  ok(ls.length && ls.every(l => String(l[4]).startsWith('[total do mês]') && /^Gastos de |^Entradas de /.test(l[1]) && l[3] !== 'Pix') && !JSON.stringify(r.j).includes('segredo') && !r.j.cartaoTx?.length,
    'com tudo borrado o painel recebe só o total do mês, sem categoria nem forma', JSON.stringify(ls).slice(0, 200));
}
await api(B, 'POST', '/api/push/teste', {});
r = await api(A, 'GET', '/api/avisos', null, { 'x-conta': donoB });
ok(r.s === 200 && JSON.stringify(r.j) === JSON.stringify((await api(A, 'GET', '/api/avisos')).j) && !r.j.avisos.some(a => a.tipo === 'teste'), 'com a conta do outro aberta, os avisos são os próprios', JSON.stringify(r.j).slice(0, 150));
await api(A, 'POST', '/api/avisos/lidos', {}, { 'x-conta': donoB });
r = await api(B, 'GET', '/api/avisos');
ok(r.j.avisos?.length === 1 && !r.j.avisos[0].lido, 'nem são marcados como lidos por ele', JSON.stringify(r.j).slice(0, 150));
r = await api(A, 'GET', '/api/fixas', null, { 'x-conta': donoB });
ok(r.s === 200, 'fixas do outro');
ok((await api(A, 'PUT', '/api/fixas', { acao: 'criar', nome: 'x', valor: 1 }, { 'x-conta': donoB })).s === 403, 'não muda fixas do outro');
ok((await api(B, 'PUT', '/api/casal/privacidade', { mostrar: true })).s === 200, 'outra pessoa mostra os lançamentos');
r = await api(A, 'GET', '/api/lancamentos?base=app', null, { 'x-conta': donoB });
ok(JSON.stringify(r.j).includes('segredo'), 'com permissão, aparecem');
// com os lançamentos à mostra, o marcado como privado continua borrado pra outra pessoa
r = await api(B, 'POST', '/api/lancamentos', { data: hoje, valor: 120, tipo: 'SAÍDA', categoria: 'Lazer', forma: 'Pix', descricao: 'presente surpresa', privado: true });
ok(r.j.lancamento?.privado === 1, 'marcar lançamento como privado');
r = await api(A, 'GET', '/api/lancamentos?base=app', null, { 'x-conta': donoB });
ok(JSON.stringify(r.j).includes('segredo') && !JSON.stringify(r.j).includes('presente surpresa'), 'privado fica borrado mesmo à mostra');
ok(!r.j.lancamentos?.some(l => l.valor === 120), 'privado nem aparece na lista da outra pessoa (nem o valor)');
r = await api(A, 'GET', '/api/dados', null, { 'x-conta': donoB });
ok(!JSON.stringify(r.j.anos || {}).includes('presente surpresa') && !Object.values(r.j.anos || {}).flat().some(l => l[5] === 120) && !('privados' in r.j), 'privado some do painel da outra pessoa (sem linha pra ranquear)');
ok(!r.j.ajuste?.length, 'sem ajuste de saldo, o valor do privado não sai sozinho', JSON.stringify(r.j.ajuste));
ok(r.j.saldosOcultos?.ate >= hoje && !r.j.bancos?.length && !r.j.cartoes?.length && !r.j.faturas?.length, 'com privado recente, saldos e cartões borrados pra outra pessoa', JSON.stringify(r.j.saldosOcultos));
r = await api(B, 'GET', '/api/dados');
ok(!r.j.saldosOcultos && Object.values(r.j.anos || {}).flat().some(l => l[5] === 120), 'quem lançou vê tudo no próprio painel');
r = await api(B, 'GET', '/api/lancamentos?base=app');
ok(JSON.stringify(r.j).includes('presente surpresa'), 'quem lançou vê o privado normalmente');
const lp = r.j.lancamentos?.find(l => l.descricao === 'presente surpresa')?.id;
ok((await api(A, 'PUT', `/api/lancamentos/${lp}`, { privado: false }, { 'x-conta': donoB })).s === 403, 'a outra pessoa não tira o privado');
// o nome do gasto escondido também não sai nos hábitos, nas contas fixas nem nas categorias
await api(B, 'PUT', '/api/habitos', { lugares: [{ texto: 'ANEL', categoria: 'Lazer', descricao: 'joia' }, { texto: 'PADARIA', categoria: 'Alimentação', descricao: 'pão' }], pessoas: [], fixos: [{ nome: 'yoga', valor: '88', texto: 'YOGA', categoria: 'Lazer', forma: 'Pix' }, { nome: 'aluguel', valor: '900', texto: 'ALUGUEL', categoria: 'Moradia', forma: 'Pix' }], titular: [], salario: null });
await api(B, 'POST', '/api/lancamentos', { data: hoje, valor: 88, tipo: 'SAÍDA', categoria: 'Bem Secreto', forma: 'Pix', descricao: 'yoga - fixo', privado: true });
await api(B, 'POST', '/api/lancamentos', { data: hoje, valor: 230, tipo: 'SAÍDA', categoria: 'Lazer', forma: 'Pix', descricao: 'anel surpresa', privado: true, origem: 'chat', chave: 'joalheria' });
r = await api(A, 'GET', '/api/habitos', null, { 'x-conta': donoB });
ok(r.j.lugares.map(l => l.descricao).join() === 'pão', 'nem a regra que só serviu pra ele', JSON.stringify(r.j.lugares));
ok(r.s === 200 && r.j.aprendido.correcoes.n > 0 && r.j.fixos.map(f => f.nome).join() === 'aluguel' && !/anel|joalheria|yoga/.test(JSON.stringify(r.j)), 'hábitos do outro sem o gasto escondido', JSON.stringify(r.j).slice(0, 300));
await api(A, 'PUT', '/api/habitos', { ...r.j, fixos: r.j.fixos.map(f => ({ ...f, valor: '950' })) }, { 'x-conta': donoB });
r = await api(B, 'GET', '/api/habitos');
ok(r.j.lugares.map(l => l.descricao).sort().join() === 'joia,pão', 'salvar também não apaga a regra escondida', JSON.stringify(r.j.lugares));
ok(r.j.fixos.map(f => `${f.nome} ${f.valor}`).sort().join() === 'aluguel 950,yoga 88' && r.j.aprendido.correcoes.exemplos.some(x => x.descricao === 'anel surpresa'), 'salvar os hábitos do outro não apaga a conta fixa escondida', JSON.stringify(r.j.fixos));
r = await api(A, 'GET', '/api/fixas', null, { 'x-conta': donoB });
ok(r.j.itens.some(i => i.nome === 'aluguel') && !/yoga/.test(JSON.stringify(r.j)) && !('dispensadas' in r.j) && !('mantidas' in r.j), 'contas fixas do outro sem a escondida', JSON.stringify(r.j).slice(0, 300));
ok((await api(A, 'PUT', '/api/ajuste', { valor: 1, saldo_real: 1 }, { 'x-conta': donoB })).s === 403, 'só a própria pessoa informa o saldo dela');
ok((await api(B, 'GET', '/api/fixas')).j.itens.some(i => i.nome === 'yoga'), 'quem escondeu continua vendo a conta fixa');
r = await api(A, 'GET', '/api/dados', null, { 'x-conta': donoB });
ok(r.j.config.lista_despesas.length && !r.j.config.lista_despesas.includes('Bem Secreto') && (await api(B, 'GET', '/api/dados')).j.config.lista_despesas.includes('Bem Secreto'), 'categoria usada só no gasto escondido não sai', JSON.stringify(r.j.config.lista_despesas));
// a categoria pode estar na lista que a pessoa salvou em Ajustes
await api(B, 'POST', '/api/lancamentos', { data: '2025-03-10', valor: 60, tipo: 'SAÍDA', categoria: 'Joia Secreta', forma: 'Cartão Secreto', descricao: 'colar', privado: true });
await api(B, 'PUT', '/api/listas', { despesas: [...r.j.config.lista_despesas, 'Bem Secreto', 'Joia Secreta', 'Viagem'], entradas: [], formas: [...r.j.config.lista_formas, 'Vale', 'Cartão Secreto'], cashback: { 'Cartão Secreto': 2 } });
r = await api(A, 'GET', '/api/dados', null, { 'x-conta': donoB });
ok(!/Secret/.test(JSON.stringify(r.j.config)) && r.j.config.lista_despesas.includes('Viagem') && r.j.config.lista_formas.includes('Vale'), 'nem quando ela está na lista salva', JSON.stringify(r.j.config));
r = await api(A, 'PUT', '/api/listas', { despesas: [...r.j.config.lista_despesas, 'Cinema'], entradas: [], formas: r.j.config.lista_formas, cashback: { Vale: 1 } }, { 'x-conta': donoB });
ok(r.s === 200 && r.j.despesas.includes('Cinema') && !/Secret/.test(JSON.stringify(r.j)), 'salvar as listas do outro não mostra a escondida', JSON.stringify(r.j));
const cb = (await api(B, 'GET', '/api/dados')).j.config;
ok(cb.lista_despesas.includes('Joia Secreta') && cb.lista_despesas.includes('Cinema') && cb.lista_formas.includes('Cartão Secreto') && cb.cashback_formas['Cartão Secreto'] === 2 && cb.cashback_formas.Vale === 1, 'nem apaga a categoria, a forma e o cashback dela', JSON.stringify([cb.lista_despesas, cb.lista_formas, cb.cashback_formas]));
await api(B, 'PUT', '/api/casal/privacidade', { mostrar: false });
r = await api(A, 'GET', '/api/dados', null, { 'x-conta': donoB });
ok(!('lista_despesas' in r.j.config) && !('lista_formas' in r.j.config), 'com tudo borrado, nem os nomes das categorias', JSON.stringify(r.j.config).slice(0, 200));
r = await api(A, 'GET', '/api/fixas', null, { 'x-conta': donoB });
ok(r.j.itens.length === (await api(B, 'GET', '/api/fixas')).j.itens.length && r.j.itens.every(i => /^Conta fixa \d+$/.test(i.nome) && !i.categoria && !i.forma) && !/yoga|aluguel|Bem Secreto/i.test(JSON.stringify(r.j)) && !('dispensadas' in r.j),
  'com tudo borrado, as contas fixas vêm todas e sem nome, categoria ou forma', JSON.stringify(r.j).slice(0, 400));
await api(B, 'PUT', '/api/casal/privacidade', { mostrar: true });
r = await api(A, 'POST', '/api/notas', { texto: 'nota do casal', casal: true });
r = await api(B, 'GET', '/api/notas');
ok(r.j.notas?.some(n => n.texto === 'nota do casal'), 'nota do casal aparece pra outra pessoa', JSON.stringify(r.j).slice(0, 150));
const nc = r.j.notas?.find(n => n.texto === 'nota do casal');
ok(nc?.rotulo === 'casal', 'anotação nova vai pro casal', nc?.rotulo);
r = await api(B, 'PUT', `/api/notas/${nc?.id}`, { rotulo: donoB });
ok(r.s === 200 && r.j.nota?.rotulo === donoB, 'outra pessoa muda o rótulo', JSON.stringify(r.j).slice(0, 120));
r = await api(A, 'POST', '/api/notas', { texto: 'só da outra', rotulo: donoB });
ok(r.j.nota?.rotulo === donoB, 'criar já com o rótulo da outra pessoa');
r = await api(A, 'POST', '/api/simulacoes', { nome: 'cenário do casal', params: { modo: 'alvo', ini: 1, aporte: 1 } });
const sc = r.j.id;
r = await api(B, 'GET', '/api/dados');
ok(r.j.simulacoes?.some(x => x.id === sc && x.dono === donoA), 'cenário aparece pra outra pessoa, com quem criou', JSON.stringify(r.j.simulacoes || []).slice(0, 150));
await api(B, 'DELETE', `/api/simulacoes/${sc}`);
ok(!(await api(A, 'GET', '/api/dados')).j.simulacoes?.some(x => x.id === sc), 'a outra pessoa do casal também apaga o cenário');
// com os lançamentos à mostra, o histórico do chat continua sendo só da própria pessoa
const cB = (await api(B, 'POST', '/api/chat/conversas', { titulo: 'resumo da outra pessoa', mensagens: [{ de: 'bot', tipo: 'texto', texto: 'o maior foi presente surpresa' }] })).j.id;
r = await api(A, 'GET', '/api/chat/conversas', null, { 'x-conta': donoB });
ok(r.s === 200 && !JSON.stringify(r.j).includes('resumo da outra pessoa'), 'histórico do chat do outro não aparece', JSON.stringify(r.j).slice(0, 150));
ok((await api(A, 'GET', `/api/chat/conversas/${cB}`, null, { 'x-conta': donoB })).s === 404, 'nem abre a conversa dele');
await api(A, 'DELETE', `/api/chat/conversas/${cB}`, null, { 'x-conta': donoB });
ok((await api(B, 'GET', `/api/chat/conversas/${cB}`)).s === 200, 'nem apaga');
r = await api(A, 'POST', '/api/sincronizar', {}, { 'x-conta': donoB });
ok(r.s === 200 && Object.keys(r.j).join() === 'ok', 'atualizar a conta do outro só diz se deu certo', JSON.stringify(r.j).slice(0, 150));
await api(B, 'PUT', '/api/fixas', { acao: 'dispensar', nome: 'terapia' });
r = await api(A, 'GET', '/api/dados', null, { 'x-conta': donoB });
ok(r.s === 200 && !JSON.stringify(r.j.config).includes('terapia'), 'conta fixa do outro não sai nos dados do painel');
ok(!('bases' in r.j) && (await api(B, 'GET', '/api/dados')).j.bases.app > 0, 'nem quantos lançamentos ele tem');
r = await api(A, 'GET', '/api/dados', null, { 'x-conta': `u${'0'.repeat(10)}` });
ok(r.s === 403 || r.s === 404 || r.j.dono === donoA, 'conta de estranho bloqueada', `${r.s} ${r.j?.dono}`);
ok((await api(A, 'DELETE', '/api/casal')).s === 200, 'desfazer casal');
r = await api(A, 'GET', '/api/lancamentos?base=app', null, { 'x-conta': donoB });
ok(r.s === 403 || !JSON.stringify(r.j).includes('segredo'), 'sem casal, sem acesso', `${r.s}`);

secao('categorias e formas em dia');
const C = `teste-c-${sufixo}@exemplo.dev`;
await api(C, 'GET', '/api/perfil');
await api(C, 'POST', '/api/lancamentos', { data: hoje, valor: 300, tipo: 'ENTRADA', categoria: 'Bônus', forma: 'Pix', descricao: 'bônus', cashback: 0 });
await api(C, 'POST', '/api/lancamentos', { data: hoje, valor: 1000, tipo: 'ENTRADA', categoria: 'Salário', forma: '-', descricao: 'salário', cashback: 0 });
for (const v of [100, 50, 20]) await api(C, 'POST', '/api/lancamentos', { data: hoje, valor: v, tipo: 'SAÍDA', categoria: 'Pets', forma: 'Cartão Teste', descricao: 'ração', cashback: v * 0.02 });
r = await api(C, 'GET', '/api/dados');
const cf = r.j.config || {};
ok(cf.lista_entradas?.includes('Bônus') && !cf.lista_entradas.includes('Freela') && !cf.lista_entradas.includes('Salário'), 'entradas vêm do uso, sem as de exemplo', JSON.stringify(cf.lista_entradas));
ok(cf.lista_despesas?.includes('Pets') && cf.lista_despesas.includes('Moradia'), 'categoria nova usada entra na lista', JSON.stringify(cf.lista_despesas));
ok(cf.lista_formas?.includes('Cartão Teste') && !cf.lista_formas.includes('-'), 'forma usada entra e o "-" não', JSON.stringify(cf.lista_formas));
ok(cf.cashback_formas?.['Cartão Teste'] === 2, 'cashback descoberto pelas compras', JSON.stringify(cf.cashback_formas));
ok((await api(C, 'PUT', '/api/listas', { despesas: cf.lista_despesas, entradas: cf.lista_entradas, formas: cf.lista_formas, cashback: { ...cf.cashback_formas, 'Cartão Teste': 3 } })).s === 200, 'salvar listas');
ok((await api(C, 'GET', '/api/dados')).j.config.cashback_formas['Cartão Teste'] === 3, 'o que a pessoa salva vale mais que o descoberto');
ok((await api(C, 'DELETE', '/api/conta', { confirmar: C })).s === 200, 'excluir conta C');

secao('excluir conta');
ok((await api(A, 'DELETE', '/api/conta', { confirmar: 'errado' })).s === 400, 'excluir pede o e-mail certo');
ok((await api(A, 'DELETE', '/api/conta', { confirmar: A })).s === 200, 'excluir conta A');
ok((await api(B, 'DELETE', '/api/conta', { confirmar: B })).s === 200, 'excluir conta B');
r = await api(A, 'GET', '/api/perfil');
ok(r.j.dono !== donoA, 'conta excluída volta vazia', `${r.j.dono} ${donoA}`);
r = await api(A, 'GET', '/api/lancamentos?base=app');
ok(r.j.lancamentos?.length === 0, 'nada sobra da conta excluída');
await api(A, 'DELETE', '/api/conta', { confirmar: A });

console.log(`\n${passos - falhas}/${passos} passos ok`);
process.exit(falhas ? 1 : 0);
