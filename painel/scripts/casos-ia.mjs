// casos de teste do cérebro do chat: o que a pessoa escreve, a conversa antes e o que o plano tem que ter
export const HOJE = '2026-12-05';
export const CONTEXTO = {
  nome: 'Ana', parceiro: 'Bia',
  categorias: ['Moradia', 'Transporte', 'Alimentação', 'Saúde / higiene', 'Lazer', 'Bem-estar / shopping', 'Educação', 'Outros'],
  entradas: ['Freela', 'Renda extra', 'Reembolso'],
  formas: ['Débito', 'Pix', 'Crédito', 'InfinitePay Crédito', 'Boleto', 'Dinheiro'],
  fixas: ['aluguel R$ 1.450 dia 5', 'condomínio R$ 380 dia 5', 'luz R$ 135 dia 10', 'internet R$ 99,90 dia 12', 'Plano Claro R$ 59,90 dia 15', 'Netflix R$ 44,90 dia 18', 'Spotify R$ 21,90 dia 20', 'academia Wellhub R$ 119,90 dia 8', 'faculdade R$ 690 dia 10'],
  fixasNomes: ['aluguel', 'condomínio', 'luz', 'internet', 'Plano Claro', 'Netflix', 'Spotify', 'academia Wellhub', 'faculdade'],
  objetivos: ['Reserva de emergência', 'Viagem pro Chile', 'Notebook novo'],
  termos: ['ifood', 'uber', 'mercado', 'padaria', 'farmácia', 'posto', 'amazon', 'mercado livre', 'shopee', 'cinema', 'bar', 'almoço', 'pix jean', 'pizza', 'sushi', 'drogasil', '99'],
};
const ate = (de, a) => p => p.periodo && p.periodo.de === de && p.periodo.ate === (a || de);
const tem = (lista, x) => (lista || []).some(v => v.toLowerCase().includes(x));
const a = n => p => p.tipo === 'acoes' && p.acoes.some(x => x.acao === n);
const eu = t => ({ de: 'eu', texto: t }), app = t => ({ de: 'bot', texto: t });

export const CASOS = [
  // consultas
  { t: 'quanto gastei de ifood em novembro', ok: p => p.tipo === 'consulta' && tem(p.termos, 'ifood') && ate('2026-11')(p) },
  { t: 'e esse mês?', h: [eu('quanto gastei de ifood em novembro'), app('Gastos com "ifood" em novembro: R$ 210,40 em 6 lançamentos.')], ok: p => p.tipo === 'consulta' && tem(p.termos, 'ifood') && ate('2026-12')(p) },
  { t: 'no mês novembro', h: [eu('quanto gastei de ifood'), app('Não achei gastos com "ifood" em dezembro.')], ok: p => p.tipo === 'consulta' && tem(p.termos, 'ifood') && ate('2026-11')(p) },
  { t: 'quais foram os gastos de ifood? liste-os', h: [eu('quanto gastei de ifood em novembro'), app('Gastos com "ifood" em novembro: R$ 210,40 em 6 lançamentos.')], ok: p => p.tipo === 'consulta' && p.operacao === 'listar' && tem(p.termos, 'ifood') && ate('2026-11')(p) },
  { t: 'quais foram? liste-os', h: [eu('quanto gastei de ifood em novembro'), app('Gastos com "ifood" em novembro: R$ 172,30.'), eu('no mês outubro'), app('Gastos com "ifood" em outubro: R$ 147,62 em 2 lançamentos.')], ok: p => p.tipo === 'consulta' && tem(p.termos, 'ifood') && ate('2026-10')(p) },
  { t: 'e de uber?', h: [eu('quanto gastei de ifood em novembro'), app('Gastos com "ifood" em novembro: R$ 210,40.')], ok: p => p.tipo === 'consulta' && tem(p.termos, 'uber') && ate('2026-11')(p) },
  { t: 'quanto gastei com alimentação mês passado?', ok: p => p.tipo === 'consulta' && p.categorias.includes('Alimentação') && ate('2026-11')(p) },
  { t: 'quanto gastei esse ano com transporte', ok: p => p.tipo === 'consulta' && p.categorias.includes('Transporte') && ate('2026-01', '2026-12')(p) },
  { t: 'pra onde foi meu dinheiro em outubro?', ok: p => p.tipo === 'consulta' && p.operacao === 'por_categoria' && ate('2026-10')(p) },
  { t: 'quais foram meus 5 maiores gastos do mês', ok: p => p.tipo === 'consulta' && ['maiores', 'listar'].includes(p.operacao) && p.limite === 5 && ate('2026-12')(p) },
  { t: 'compara meus gastos de novembro com outubro', ok: p => p.tipo === 'consulta' && p.operacao === 'comparar' && ate('2026-11')(p) && p.comparar_com?.de === '2026-10' },
  { t: 'quanto recebi de freela esse ano', ok: p => p.tipo === 'consulta' && p.tipo_lanc === 'entrada' && (p.categorias.includes('Freela') || tem(p.termos, 'freela')) && p.periodo?.de === '2026-01' },
  { t: 'gastos no pix acima de 100 reais em novembro', ok: p => p.tipo === 'consulta' && p.formas.some(f => /pix/i.test(f)) && p.valor_min === 100 && ate('2026-11')(p) },
  { t: 'how much did I spend on uber last month?', ok: p => p.tipo === 'consulta' && tem(p.termos, 'uber') && ate('2026-11')(p) },
  { t: 'média de gastos com mercado nos últimos 3 meses', ok: p => p.tipo === 'consulta' && (tem(p.termos, 'mercado') || p.categorias.includes('Alimentação')) && ['2026-09', '2026-10'].includes(p.periodo?.de) },
  { t: 'quanto já gastei de farmacia na vida', ok: p => p.tipo === 'consulta' && (tem(p.termos, 'farm') || tem(p.termos, 'drogasil')) && p.periodo === null },
  { t: 'quanto foi o pix do jean?', ok: p => p.tipo === 'consulta' && tem(p.termos, 'jean') },
  { t: 'gastei mais em setembro ou em outubro?', ok: p => p.tipo === 'consulta' && p.operacao === 'comparar' },
  // indicadores
  { t: 'quanto ainda posso gastar esse mês?', ok: p => p.tipo === 'indicador' && p.nome === 'limite' },
  { t: 'qual meu saldo?', ok: p => p.tipo === 'indicador' && ['saldo', 'patrimonio'].includes(p.nome) },
  { t: 'quantos dias faltam pro salário', ok: p => p.tipo === 'indicador' && p.nome === 'salario' },
  { t: 'quanto sobra depois das contas fixas', ok: p => p.tipo === 'indicador' && p.nome === 'sobra_fixas' },
  { t: 'quanto tenho investido', ok: p => p.tipo === 'indicador' && ['investido', 'patrimonio'].includes(p.nome) },
  // lançamentos
  { t: 'gastei 45,90 no mercado no débito', ok: p => p.tipo === 'lancamento' && p.lancamentos[0].valor === 45.9 && p.lancamentos[0].categoria === 'Alimentação' },
  { t: 'uber 23 ontem', ok: p => p.tipo === 'lancamento' && p.lancamentos[0].valor === 23 && p.lancamentos[0].data === '2026-12-04' && p.lancamentos[0].categoria === 'Transporte' },
  { t: 'recebi 300 de freela', ok: p => p.tipo === 'lancamento' && p.lancamentos[0].tipo === 'ENTRADA' && p.lancamentos[0].categoria === 'Freela' },
  { t: 'paguei 30 no cinema e 18 de pipoca no pix', ok: p => p.tipo === 'lancamento' && p.lancamentos.length === 2 },
  { t: 'farmácia 32,50 anteontem no crédito', ok: p => p.tipo === 'lancamento' && p.lancamentos[0].data === '2026-12-03' && p.lancamentos[0].categoria === 'Saúde / higiene' },
  { t: 'lança 50', ok: p => p.tipo === 'esclarecer' || (p.tipo === 'lancamento' && p.lancamentos[0].valor === 50) },
  // correções
  { t: 'o pix do jean foi almoço com a bia', ok: p => p.tipo === 'corrigir' },
  { t: 'apaga o uber de hoje', ok: p => p.tipo === 'corrigir' },
  { t: 'aquele de 45 era farmácia, não mercado', ok: p => p.tipo === 'corrigir' },
  // mudanças no app
  { t: 'Internet now is 80. Update', ok: p => a('fixa_valor')(p) && p.acoes[0].nome === 'internet' && p.acoes[0].valor === 80 },
  { t: 'esse mês não vai ter netflix', ok: p => a('fixa_pular')(p) && p.acoes[0].mes === '2026-12' },
  { t: 'cancelei o spotify', ok: a('fixa_remover') },
  { t: 'nova conta fixa: seguro do carro 120 todo dia 28', ok: p => a('fixa_criar')(p) && p.acoes[0].valor === 120 && p.acoes[0].dia === 28 },
  { t: 'a academia mudou pro dia 15', ok: p => a('fixa_valor')(p) && p.acoes[0].dia === 15 },
  { t: 'cria a categoria Pets', ok: a('categoria_criar') },
  { t: 'meu salário cai dia 5', ok: a('salario_dia') },
  { t: 'muda pro colorido com o tema oceano', ok: p => a('estilo')(p) || a('tema')(p) },
  { t: 'cria um objetivo carro de 40 mil até 2028', ok: p => a('objetivo_criar')(p) && p.acoes[0].valor === 40000 },
  { t: 'sempre que aparecer DROGASIL é saúde', ok: a('regra_lugar') },
  { t: 'anota que vamos rever o plano do celular em janeiro', ok: a('nota') },
  { t: 'quero guardar 800 em dezembro', ok: a('meta_mes') },
  // outras telas
  { t: 'quais contas fixas faltam pagar?', ok: p => p.tipo === 'fixas' && p.mes === '2026-12' },
  { t: 'e mês que vem?', h: [eu('quais contas fixas faltam pagar?'), app('Contas fixas de dezembro: faltam 6.')], ok: p => p.tipo === 'fixas' && p.mes === '2027-01' },
  { t: 'resumo de outubro', ok: p => p.tipo === 'resumo' && p.mes === '2026-10' },
  { t: 'o que tá pra revisar', ok: p => p.tipo === 'revisao' },
  { t: 'oi, tudo bem?', ok: p => p.tipo === 'conversa' },
  { t: 'valeu!', ok: p => p.tipo === 'conversa' },
  { t: 'o que você consegue fazer?', ok: p => p.tipo === 'conversa' },
];
