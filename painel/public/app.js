import * as C from './calc.js';
import { entrar, contarAte, arrastarComMouse, vibrar } from './movimento.js';
import { iniciarNotas } from './notas.js';
import { iniciarInstalar } from './instalar.js';
import { iniciarLista, mostrarLista, redesenharLista, pedirRevisar } from './lancamentos.js';
import { iniciarNovo, desenharPainelNovo, desenharCompararNovo, abrirFolha, oculto, temPassport } from './novo.js';
import { iniciarChat, mostrarChat, abrirChat } from './chat.js';
import { semHistorico } from './voltar.js';
import { iniciarWidgets, aplicar as aplicarWidgets, fecharMenu as fecharMenuWidget } from './widgets.js';
import { iniciarGestos, entrarDoLado } from './gestos.js';
import { iniciarObjetivos, mostrarObjetivos } from './objetivos.js';
import { ligarMascaras, confirmar, ligarDialogos } from './campos.js';
import { conta, instalarFetch, carregarContas, iniciarContas, desenharContas, montarCasal, soLeitura, fecharMenu as fecharMenuContas } from './contas.js';
import { icone } from './icones.js';
import { demoLigado, ligarDemo } from './demo.js';
import { mostrarApresentacao } from './apresentacao.js';
import { estadoAvisos, ligarAvisos, conferirInscricao } from './avisos.js';
import { iniciarPerfil, abrirBoasVindas, montarBancos, montarAdmin, desenharFaixaSetup } from './perfil.js';
import { instalarOcupado } from './ocupado.js';
import { iniciarSuporte, montarLista as montarSuporte, verChamado } from './suporte.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const CELULAR = '(max-width: 760px), (max-height: 430px) and (max-width: 950px)';
const FONTE = '"Segoe UI", system-ui, sans-serif';
const COR = { amarelo: '#fff1b1', rosa: '#efb5b9', vermelho: '#D64550', verde: '#0DFF00', azul: '#70BBFF', cinza: '#b3b3b3', laranja: '#E66C37', fundo: '#0a1450' };

const guardado = (() => { try { return JSON.parse(localStorage.getItem('painel') || '{}'); } catch { return {}; } })();
// aparência, animações e widgets também ficam na conta: seguem a pessoa em outro aparelho ou endereço
const PREFS = ['estilo', 'destaque', 'compacto', 'abertura', 'aberturas', 'reduzirAnimacoes', 'telaInicial', 'olhoInicio', 'widgets'];
const prefsDe = u => JSON.stringify(Object.fromEntries(PREFS.filter(k => u[k] !== undefined).map(k => [k, u[k]])));
let prefsEnviadas = null, prefsDepois = null, prefsProntas = false;
function guardar() {
  if (prefsProntas && prefsEnviadas !== null && prefsDe(ui) !== prefsEnviadas) { ui.prefsEm = Date.now(); enviarPrefs(); }
  try { localStorage.setItem('painel', JSON.stringify({ meta: filtros.meta, ui })); } catch { /* modo privado */ }
}
function enviarPrefs() {
  clearTimeout(prefsDepois);
  prefsDepois = setTimeout(() => {
    if (demoLigado()) return;
    const atual = prefsDe(ui);
    fetch('/api/preferencias', { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ui: JSON.parse(atual), em: ui.prefsEm || Date.now() }) })
      .then(r => { if (r.ok) prefsEnviadas = atual; }).catch(() => {});
  }, 1500);
}
// na abertura: a versão mais nova entre a deste aparelho e a da conta vale
function sincronizarPrefs() {
  if (demoLigado() || conta.visao !== 'eu') return;
  let s = null;
  try { s = api?.config?.ui_prefs ? JSON.parse(api.config.ui_prefs) : null; } catch { s = null; }
  prefsProntas = true;
  if (s?.ui && Number(s.em) > (Number(ui.prefsEm) || 0)) {
    for (const k of PREFS) if (k in s.ui) ui[k] = s.ui[k];
    ui.prefsEm = Number(s.em);
    prefsEnviadas = prefsDe(ui);
    try { localStorage.setItem('painel', JSON.stringify({ meta: filtros.meta, ui })); } catch { /* modo privado */ }
    aplicarCor();
  } else {
    prefsEnviadas = s?.ui ? JSON.stringify(s.ui) : '';
    if (prefsDe(ui) !== prefsEnviadas) { ui.prefsEm ||= Date.now(); enviarPrefs(); }
  }
}

let P = null;                 // dados preparados
let api = null;
let filtros = C.filtrosVazios();
filtros.meta = Number(guardado.meta) || 0;
// estados dos indicadores (bookmarks) do Power BI
const ui = Object.assign({ tela: 'painel', modo: 'novo', distrib: 'grafico', combo: 'colunas', aportes: false, olho: true, olhoInicio: false, cofre: 'economia', distribNovo: 'cats', fluxo: 'mensal', aportesVis: 'mensal' }, guardado.ui || {});
// quem nunca escolheu animação de abertura fica no "Sortear todas"
if (!ui.abertura && !(Array.isArray(ui.aberturas) && ui.aberturas.length)) ui.abertura = 'sortear';
if (ui.tela === 'chat') ui.tela = 'painel';
// quem pediu pra abrir com os valores escondidos começa com o olho fechado
if (ui.olhoInicio) ui.olho = false;
// versões antigas guardavam a página do Power BI em ui.pagina
if (ui.pagina) { ui.tela = { pag2: 'comparar', pag3: 'lancamentos' }[ui.pagina] || 'painel'; delete ui.pagina; }
const TELAS = ['painel', 'comparar', 'objetivos', 'lancamentos', 'ajustes'];
ui.aportes = false;
let anoTimeline = null;
const graficos = {};

// ---------- carga ----------
// com conta de casal, vem também a conta da outra pessoa (e na visão do casal, as duas somadas)
async function carregar(base) {
  ({ api, P } = await carregarContas(base));
  carregadoEm = Date.now();
  anoTimeline ??= P.ano;
  if (!filtros.periodo) filtros.periodo = periodoPadrao();
}

// depois de salvar um lançamento: atualiza o painel sem mexer nos filtros
async function recarregarQuieto() {
  try { await carregar(api.base); } catch { /* fica com o que tinha */ }
}

function periodoPadrao() {
  // mês atual (ou o último com lançamento, se o ano já virou)
  const hoje = new Date().toISOString().slice(0, 10);
  const ref = hoje.slice(0, 4) == P.ano && hoje <= P.cal.fim ? hoje : P.cal.fim;
  return mesInteiro(ref.slice(0, 7));
}
function mesInteiro(ym, ateYm = ym) {
  const [a, m] = ateYm.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { de: `${ym}-01`, ate: `${ateYm}-${String(ultimo).padStart(2, '0')}` };
}

// ---------- celular ou computador ----------
let escalaAtual = 1;
const celular = () => document.body.classList.contains('celular');
function ajustarEscala() {
  const cel = matchMedia(CELULAR).matches;
  const mudou = cel !== celular();
  document.body.classList.toggle('celular', cel);
  if (mudou) { for (const k of Object.keys(graficos)) { graficos[k].dispose(); delete graficos[k]; } }
  desenhar();
}

function grafico(id, aoClicar) {
  const el = document.getElementById(id);
  if (!el || el.offsetParent === null) return null;
  if (!graficos[id]) {
    const g = echarts.init(el, null, { devicePixelRatio: Math.max(1, (window.devicePixelRatio || 1) * escalaAtual) });
    if (aoClicar) g.getZr().on('click', e => aoClicar(g, e));
    graficos[id] = g;
  }
  return graficos[id];
}

// ---------- desenho ----------
// dia do salário: muda a contagem do topo do painel ("X dias pro próximo salário")
function montarSalario() {
  const r = C.lerRegraSalario(P.config.salario_dia) || {};
  const tipo = $('#sal-tipo');
  if (document.activeElement !== tipo) tipo.value = r.tipo || '';
  $('#sal-n').value = r.n || ''; $('#sal-dia').value = r.dia || ''; $('#sal-base').value = r.base || '';
  const mostrar = () => {
    const t = tipo.value;
    $('#sal-n-rot').hidden = t !== 'util'; $('#sal-dia-rot').hidden = t !== 'dia'; $('#sal-base-rot').hidden = t !== 'cada14';
    const prox = C.proximoSalario(regraAtual());
    $('#sal-prox').textContent = prox ? `Próximo: ${prox.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}` : '';
  };
  const regraAtual = () => {
    const t = tipo.value;
    if (!t) return null;
    return { tipo: t, ...(t === 'util' ? { n: Number($('#sal-n').value) || 5 } : {}), ...(t === 'dia' ? { dia: Number($('#sal-dia').value) || 10 } : {}), ...(t === 'cada14' ? { base: $('#sal-base').value || C.hojeIso() } : {}) };
  };
  const salvarRegra = () => {
    mostrar();
    const r2 = regraAtual();
    const valor = r2 ? JSON.stringify(r2) : '';
    salvar('/api/config', { chave: 'salario_dia', valor }, () => { P.config.salario_dia = valor; });
  };
  tipo.onchange = salvarRegra;
  for (const id of ['#sal-n', '#sal-dia', '#sal-base']) $(id).onchange = salvarRegra;
  mostrar();
}

// a pessoa diz quanto tem investido hoje (com rendimentos): o app acha o "anterior" que faz a conta bater,
// e daqui pra frente só somam os rendimentos que a leitura dos bancos trouxer depois de hoje
async function salvarInvestidoHoje(v) {
  const semAnterior = C.saldos({ ...P, config: { ...P.config, saldo_inv_anterior: 0 } }).pelosLanc;
  const anterior = Math.round((v - semAnterior) * 100) / 100;
  const hoje = C.hojeIso();
  await salvar('/api/config', { chave: 'investido_em', valor: hoje }, () => {});
  await salvar('/api/config', { chave: 'saldo_inv_anterior', valor: String(anterior) }, () => { P.config.saldo_inv_anterior = String(anterior); P.config.investido_em = hoje; });
  await recarregarQuieto();
}

function desenhar() {
  if (!P) return;
  desenharContas();
  desenharFaixaSetup();
  $$('[data-ano]').forEach(e => (e.textContent = P.ano));
  $$('[data-anos]').forEach(e => (e.textContent = `${P.anoAnt} x ${P.ano}`));
  if (!TELAS.includes(ui.tela)) ui.tela = 'painel';
  const alvo = { painel: 'tela-painel', comparar: 'tela-comparar', objetivos: 'tela-objetivos', lancamentos: 'pag3', ajustes: 'tela-ajustes' }[ui.tela];
  for (const id of ['tela-painel', 'tela-comparar', 'tela-objetivos', 'pag3', 'tela-ajustes']) $(`#${id}`).hidden = id !== alvo;
  for (const a of $$('.nav-item')) a.classList.toggle('ativo', a.dataset.tela === (ui.tela === 'comparar' ? 'painel' : ui.tela));
  if (alvo === 'tela-painel') desenharPainelNovo();
  else if (alvo === 'tela-comparar') desenharCompararNovo();
  else if (alvo === 'pag3') redesenharLista();
  else if (alvo === 'tela-objetivos') mostrarObjetivos();
  pintarOlhos();
  for (const [id, g] of Object.entries(graficos)) if (document.getElementById(id)?.offsetParent) g.resize();
}

// troca de tela com transição (View Transitions onde o navegador tem), como app.
// Vindo do gesto de deslizar, a tela nova entra pelo lado (deslize = 1 veio da direita, -1 da esquerda)
let deslize = 0;
// menus soltos e dicas de gráfico não podem ficar parados na tela quando a pessoa rola, troca de tela ou sai do app
function esconderDicas() {
  for (const g of Object.values(graficos)) { try { g.dispatchAction({ type: 'hideTip' }); } catch { /* gráfico sumiu */ } }
}
function fecharFlutuantes() {
  fecharMenuWidget(); fecharMenuContas(); esconderDicas();
}
const DENTRO_DE_FLUTUANTE = '#menu-widget, #menu-contas, .folha-fundo, dialog, .chat-pop, #chat-historico';
addEventListener('scroll', e => {
  const t = e.target;
  if (t instanceof Element && t.closest(DENTRO_DE_FLUTUANTE)) return;
  fecharFlutuantes();
}, { capture: true, passive: true });
let larguraAntes = innerWidth;
addEventListener('resize', () => { if (innerWidth !== larguraAntes) { larguraAntes = innerWidth; fecharMenuWidget(); fecharMenuContas(); } });
addEventListener('hashchange', () => semHistorico(fecharFlutuantes));
addEventListener('esconder-dicas', esconderDicas);
document.addEventListener('visibilitychange', () => { if (document.hidden) fecharFlutuantes(); });

function irPara(tela, { semTransicao = false } = {}) {
  if (!TELAS.includes(tela)) tela = 'painel';
  semHistorico(fecharFlutuantes);
  const mudar = () => {
    ui.tela = tela;
    guardar(); abrirFolha(false);
    desenhar();
    scrollTo(0, 0);
    if (tela === 'lancamentos') mostrarLista();
    if (tela === 'ajustes') montarAjustes();
  };
  if (deslize) { const d = deslize; deslize = 0; mudar(); entrarDoLado(d); return; }
  const surgir = () => {
    const el = $('main .tela:not([hidden])');
    if (!el) return;
    el.classList.add('surgindo');
    setTimeout(() => el.classList.remove('surgindo'), 450);
  };
  if (!semTransicao && document.startViewTransition && !document.documentElement.classList.contains('calmo')) document.startViewTransition(() => { mudar(); surgir(); }).ready.catch(() => {});
  else { mudar(); surgir(); }
}

const OCULTO = '* * * * *';     // [saldo oculto]

// Ano que a página 1 mostra: o do período escolhido na linha do tempo (ou no menu "Data").
// O Power BI só tem a tabela de 2026 nessa página e fica em branco em 2025; aqui o ano anterior
// aparece com os lançamentos dele. Saldos continuam sendo o de hoje
let V = null;
function anoFoco() {
  if (filtros.periodo) return Number(filtros.periodo.de.slice(0, 4));
  if (filtros.meses && filtros.meses.size) return Number([...filtros.meses].sort().at(-1).slice(0, 4));
  return anoTimeline || P.ano;
}
function visaoDoAno(ano) {
  if (ano === P.ano || !(P.linhas[ano] || []).length) return P;
  return { ...P, ano, atual: P.linhas[ano], ultimoMes: 12 };
}

const textoMotivo = mes => `Motivo principal • ${C.anoMes(V.ano, mes)}<br>${esc(C.motivo(P, V.ano, mes))}`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// clique num mês do gráfico vira filtro cruzado; clique fora das barras/pontos limpa
function cliqueMes(origem, meses) {
  return (g, e) => {
    const pt = [e.offsetX, e.offsetY];
    if (!g.containPixel({ gridIndex: 0 }, pt)) { if (filtros.xmes?.origem === origem) { filtros.xmes = null; desenhar(); } return; }
    const i = Math.round(g.convertFromPixel({ gridIndex: 0 }, pt)[0]);
    const m = meses()[i];
    if (m == null) return;
    const ym = `${V.ano}-${String(m).padStart(2, '0')}`;
    // no Power BI só um visual filtra os outros por vez: clicar aqui solta a seleção anterior
    filtros.xmes = filtros.xmes?.ym === ym && filtros.xmes.origem === origem ? null : { ym, origem };
    filtros.xcat = null;
    desenhar();
  };
}
const mesSel = origem => (filtros.xmes?.origem === origem ? Number(filtros.xmes.ym.slice(5)) : null);


// ---------- ajustes ----------
function montarAjustes() {
  $('#conta-email').textContent = api.email || '';
  montarCasal(avisar, async () => { await carregar(); desenhar(); montarAjustes(); });
  if (ui.ajAba === 'conta') montarBancos();
  else if (ui.ajAba === 'admin') montarAdmin();
  else if (ui.ajAba === 'ajuda') montarSuporte();
  $('#aviso-ajustes-casal').hidden = !soLeitura();
  // ajuste da conta na base do app: o valor que faz o saldo calculado bater com o do banco
  const real = $('#saldo-real');
  $('#lbl-saldo-real').hidden = conta.visao === 'parceiro';
  const atual = api.ajuste?.[0]?.saldo_real;
  real.value = atual != null ? String(atual).replace('.', ',') : '';
  real.onchange = () => {
    const v = Number(real.value.trim().replace(/\./g, '').replace(',', '.'));
    if (!Number.isFinite(v)) { avisar('Saldo inválido'); return; }
    const calculado = C.saldos({ ...P, ajuste: 0 }).contas;
    salvar('/api/ajuste', { valor: Math.round((v - calculado) * 1e4) / 1e4, saldo_real: v }, () => {}).then(recarregarQuieto).then(desenhar);
  };
  // o painel calcula investido = saldo de anos anteriores + aplicações − resgates da planilha;
  // aqui a pessoa diz quanto tem hoje e o app acha o "anterior" que faz a conta bater
  // com a carteira lida pela Pluggy o investido é automático: some o campo manual e a nota.
  // Só com cofrinhos o campo fica: a pessoa pode ter dinheiro guardado em outro lugar
  const auto = P.investimentos.some(x => !C.ehCofrinho(x));
  $('#aj-investido-manual').hidden = auto;
  const inv = $('#investido-hoje');
  const semAnterior = C.saldos({ ...P, config: { ...P.config, saldo_inv_anterior: 0 } }).pelosLanc;
  const agora = C.saldos(P).investimento;
  inv.value = agora ? C.moeda(agora).replace('R$', '').trim() : '';
  const antesDe = C.moeda(Number(P.config.saldo_inv_anterior) || 0);
  $('#investido-info').textContent = semAnterior >= 0
    ? `Pela planilha, de ${C.ANO_BASE} pra cá você aplicou ${C.moeda(semAnterior)} a mais do que resgatou. O resto (${antesDe}) conta como o que já tinha antes.`
    : `Pela planilha, de ${C.ANO_BASE} pra cá você resgatou ${C.moeda(-semAnterior)} a mais do que aplicou. Por isso o que tinha antes fica em ${antesDe}.`;
  inv.onchange = () => {
    const v = Number(inv.value.replace(/[R$\s]/g, '').replace(/\./g, '').replace(',', '.'));
    if (!Number.isFinite(v) || v < 0) { avisar('Valor inválido'); return; }
    salvarInvestidoHoje(v).then(() => { desenhar(); montarAjustes(); });
  };
  const olhoIni = $('#olho-inicio');
  montarAberturas();
  mostrarAbaAjustes();
  montarCores();
  const ini = $('#aj-tela-inicial');
  ini.value = ui.telaInicial || 'painel';
  ini.onchange = () => { ui.telaInicial = ini.value; guardar(); avisar(ini.value === 'ultima' ? 'O app abre na última tela usada' : `O app vai abrir em ${ini.options[ini.selectedIndex].text}`); };
  const comp = $('#aj-compacto');
  comp.checked = !!ui.compacto;
  comp.onchange = () => { ui.compacto = comp.checked; guardar(); document.documentElement.classList.toggle('compacto', comp.checked); };
  const calmo = $('#reduzir-animacoes');
  calmo.checked = !!ui.reduzirAnimacoes;
  calmo.onchange = () => { ui.reduzirAnimacoes = calmo.checked; guardar(); document.documentElement.classList.toggle('calmo', calmo.checked); };
  olhoIni.checked = !!ui.olhoInicio;
  olhoIni.onchange = () => { ui.olhoInicio = olhoIni.checked; guardar(); avisar(olhoIni.checked ? 'O app vai abrir com os valores escondidos' : 'O app vai abrir mostrando os valores'); };
  for (const i of $$('[data-cfg]')) {
    i.value = P.config[i.dataset.cfg] ?? '';
    i.onchange = () => salvar('/api/config', { chave: i.dataset.cfg, valor: i.value.trim().replace(',', '.') }, () => { P.config[i.dataset.cfg] = i.value.trim().replace(',', '.'); });
  }
  montarSalario();
  for (const k of ['nome']) $(`[data-cfg="${k}"]`).onchange = function () {
    salvar('/api/config', { chave: k, valor: this.value.trim() }, () => { P.config[k] = this.value.trim(); if (k === 'nome') recarregarQuieto().then(desenhar); });
  };
  $('#motivos').innerHTML = C.MESES_LONGOS.map((m, i) => `<label>${m}<input data-mes="${i + 1}" value="${(P.motivos.find(x => Number(x.ano) === P.ano && Number(x.mes) === i + 1) || {}).motivo || ''}"></label>`).join('');
  for (const i of $$('#motivos input')) {
    i.onchange = () => salvar('/api/motivo', { ano: P.ano, mes: Number(i.dataset.mes), motivo: i.value.trim() }, () => {
      const m = Number(i.dataset.mes);
      P.motivos = P.motivos.filter(x => !(Number(x.ano) === P.ano && Number(x.mes) === m)).concat([{ ano: P.ano, mes: m, motivo: i.value.trim() }]);
    });
  }
}

// botões de olho fora do painel (comparar, lançamentos) mostram o mesmo estado
function pintarOlhos() {
  for (const b of $$('[data-olho]')) {
    if (b.closest('#c-saldo')) continue;
    b.innerHTML = icone(oculto() ? 'eye-off' : 'eye');
    b.classList.toggle('ligado', oculto());
    b.title = oculto() ? 'Mostrar valores' : 'Esconder valores';
  }
}

let tempoAviso;
export function avisar(texto, ms) {
  const st = $('#ajustes-status');
  st.textContent = texto;
  st.classList.add('mostra');
  clearTimeout(tempoAviso);
  // texto longo fica mais tempo na tela
  tempoAviso = setTimeout(() => st.classList.remove('mostra'), ms || Math.max(2200, String(texto).length * 60));
}

async function salvar(url, corpo, depois) {
  avisar('Salvando…');
  try {
    const r = await fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || r.status);
    depois(); avisar('Salvo'); desenhar();
  } catch (e) { avisar(`Não salvou: ${e.message}`); }
}

// ---------- eventos ----------
function ligar() {
  document.addEventListener('click', e => {
    const t = e.target.closest('button, [data-ir]');
    if (!t) {
      // clique fora de gráficos e botões tira a seleção cruzada, como clicar no fundo do relatório
      if (!e.target.closest('.graf, a, dialog, .folha, .distrib-lista, input, select, label') && (filtros.xcat || filtros.xmes)) { filtros.xcat = null; filtros.xmes = null; desenhar(); }
      return;
    }
    if (t.matches('[data-ir-revisar]')) { irParaRevisar(); return; }
    if (t.dataset.distrib) { ui.distrib = t.dataset.distrib; guardar(); desenhar(); }
    else if (t.dataset.combo) { ui.combo = t.dataset.combo; if (filtros.xmes?.origem === 'combo') filtros.xmes = null; guardar(); desenhar(); }
    else if (t.matches('[data-olho]')) { ui.olho = !ui.olho; guardar(); desenhar(); }
    else if (t.matches('[data-atualizar]')) atualizarAgora(t);
    else if (t.matches('[data-ver-aberturas]')) abrirAberturas();
    else if (t.dataset.ajAba) { mostrarAbaAjustes(t.dataset.ajAba); guardar(); }
    else if (t.matches('[data-abrir-motivos]')) $('#dlg-motivos').showModal();
    else if (t.matches('[data-fechar-motivos]')) $('#dlg-motivos').close();
  });
  addEventListener('hashchange', () => {
    // #chat abre a janela do assistente por cima da tela atual
    if (location.hash === '#chat') { history.replaceState(null, '', `#${ui.tela}`); abrirChat({ recente: true }); return; }
    if (location.hash === '#lancamentos-revisar') { irParaRevisar(); return; }
    const sup = location.hash.match(/^#(suporte-(\d+)|admin-suporte)$/);
    if (sup) { ui.ajAba = sup[2] ? 'ajuda' : 'admin'; location.hash = 'ajustes'; if (sup[2]) setTimeout(() => verChamado(Number(sup[2])), 300); return; }
    irPara(location.hash.slice(1));
  });
  let t;
  addEventListener('resize', () => { clearTimeout(t); t = setTimeout(ajustarEscala, 120); });
}

// quem lê o banco é o Passport e o app já confere ele sozinho, então o botão leva direto pra lá.
// Na demonstração e em conta sem banco só recarrega
async function atualizarAgora(botao) {
  if (!demoLigado() && temPassport()) {
    try { localStorage.setItem(FOI_PASSPORT, Date.now()); } catch { /* sem storage */ }
    open('https://passport.pluggy.ai/connections', '_blank', 'noopener');
    return;
  }
  botao.classList.add('girando');
  try {
    const r = await fetch('/api/sincronizar', { method: 'POST', credentials: 'same-origin' }).then(x => x.json()).catch(() => ({}));
    await carregar();
    desenhar();
    if (ui.tela === 'lancamentos') mostrarLista(true);
    if (conta.visao !== 'eu') avisar('Dados recarregados');
    else if (r.ok && r.novos) avisar(`${r.novos} ${r.novos === 1 ? 'lançamento novo' : 'lançamentos novos'}${r.revisar ? `, ${r.revisar} pra revisar` : ''}`);
    else if (r.ok && r.recente) {
      const h = iso => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      avisar(r.libera_em ? `Dá pra ler de novo a partir das ${h(r.libera_em)}` : 'Os bancos acabaram de ser lidos', 4000);
    }
    else if (r.ok) avisar('Nada novo nos bancos desde a última leitura');
    else if (r.reconectar) avisar('Um banco precisa ser reconectado no Pluggy Passport (passport.pluggy.ai)');
    else avisar(r.motivo || (r.erro ? `Não leu os bancos: ${r.erro}` : 'Dados recarregados'));
  } catch (e) { avisar(`Não atualizou: ${e.message}`); }
  botao.classList.remove('girando');
}

// abriu o app ou voltou pra ele: pergunta sem alarde se algum banco mudou, em vez de esperar a leitura automática
let olhouEm = 0, carregadoEm = 0;
// a lista de bancos aberta nos Ajustes acompanha a leitura, menos com um nome sendo digitado
const refazerBancos = () => { const l = $('.bancos-lista'); if (l?.offsetParent && !l.querySelector('input')) montarBancos(); };
async function olharBancos() {
  if (demoLigado() || Date.now() - olhouEm < 5 * 60000) return;
  olhouEm = Date.now();
  const r = await fetch('/api/sincronizar?volta=1', { method: 'POST', credentials: 'same-origin' }).then(x => x.json()).catch(() => ({}));
  if (!r.ok || conta.visao !== 'eu' || (r.sem_novidade && !(Date.parse(r.lido_em) > carregadoEm))) return;
  await recarregarQuieto(); desenhar();
  if (ui.tela === 'lancamentos') mostrarLista(true);
  refazerBancos();
  if (r.novos) avisar(`Bancos lidos: ${r.novos} ${r.novos === 1 ? 'lançamento novo' : 'lançamentos novos'}`);
}

// a pessoa foi no Pluggy Passport tocar em "Atualizar": na volta, procura o saldo novo sem esperar os 10 minutos.
// O banco demora um pouco pra responder, então pergunta de novo por cerca de um minuto
const FOI_PASSPORT = 'foi-passport';
let voltando = false;
async function voltaDoPassport() {
  if (voltando || !P || conta.visao !== 'eu' || document.hidden || !navigator.onLine) return;
  let foi = 0;
  try { foi = Number(localStorage.getItem(FOI_PASSPORT)); } catch { /* sem storage */ }
  if (!foi) return olharBancos();
  localStorage.removeItem(FOI_PASSPORT);
  olhouEm = Date.now();
  if (Date.now() - foi > 30 * 60000) return;
  voltando = true;
  const botao = $('[data-atualizar]');
  botao.classList.add('girando');
  let r, leu = false, novos = 0;
  for (let i = 0; i < 4; i++) {
    if (i) await new Promise(ok => setTimeout(ok, 20000));
    if (conta.visao !== 'eu') break;
    r = await fetch('/api/sincronizar?volta=1', { method: 'POST', credentials: 'same-origin' }).then(x => x.json()).catch(() => ({}));
    // a leitura automática pode ter chegado antes: aí não vem novidade, mas o saldo novo já está no app
    if (r.ok && (!r.sem_novidade || (!leu && Date.parse(r.lido_em) > foi))) {
      leu = true; novos += r.novos || 0;
      await recarregarQuieto(); desenhar();
      if (ui.tela === 'lancamentos') mostrarLista(true);
    }
    if ((leu || !r.sem_novidade) && !r.atualizando && !r.rodando) break;
  }
  botao.classList.remove('girando');
  voltando = false;
  if (conta.visao !== 'eu') return;
  refazerBancos();
  if (leu) avisar(novos ? `Bancos lidos: ${novos} ${novos === 1 ? 'lançamento novo' : 'lançamentos novos'}` : 'Saldo dos bancos atualizado');
  else if (r.ok || r.rodando) avisar('O banco ainda não mandou nada novo. O app olha de novo sozinho', 5000);
  else avisar(r.reconectar ? 'Um banco precisa ser reconectado no Pluggy Passport' : r.motivo || 'Não deu pra ler os bancos agora');
}
document.addEventListener('visibilitychange', voltaDoPassport);
addEventListener('focus', voltaDoPassport);
setInterval(voltaDoPassport, 6 * 60000);

// atalho do painel e da notificação: Lançamentos, já no "Pra revisar"
function irParaRevisar() {
  pedirRevisar();
  if (location.hash === '#lancamentos') mostrarLista(true); else location.hash = 'lancamentos';
}

function ligarDemoEGuia() {
  const demo = demoLigado();
  document.body.dataset.demo = demo ? '1' : '';
  $('#faixa-demo').hidden = !demo;
  const trocar = sim => { ligarDemo(sim); location.reload(); };
  $('#modo-demo').checked = demo;
  $('#modo-demo').onchange = e => trocar(e.target.checked);
  document.addEventListener('click', async e => {
    if (e.target.closest('[data-sair-demo]')) trocar(false);
  });
  // primeira vez na conta (ou sem ter terminado): boas-vindas guiadas
  if (!demo && api.perfil && (!api.perfil.termos_em || !api.perfil.boas_vindas_em)) abrirBoasVindas();
}

async function semLogin() {
  const r = await fetch('/api/perfil', { redirect: 'manual', credentials: 'same-origin' }).catch(() => null);
  return !!r && (r.type === 'opaqueredirect' || r.status === 401 || r.status === 302);
}
function mostrarBemVindoPublico() {
  window.__semLogin = true;
  document.querySelector('.modal-erro, #dlg-confirmar')?.close?.();
  mostrarApresentacao();
}

async function iniciar() {
  instalarFetch();
  instalarOcupado();
  aplicarCor();
  try {
    await carregar();
  } catch (e) {
    $('#carregando').hidden = true;
    // ainda não entrou: mostra a apresentação do app em vez de erro (o botão leva pro login)
    if (navigator.onLine && await semLogin()) { mostrarBemVindoPublico(); return; }
    const erro = $('#erro');
    erro.hidden = false;
    erro.textContent = navigator.onLine ? `Não consegui abrir o painel: ${e.message}` : 'Sem internet, e este aparelho ainda não tem uma cópia dos dados. Abra o app uma vez com internet que da próxima vez ele abre offline.';
    return;
  }
  sincronizarPrefs();
  $('#app').hidden = false;
  mostrarOffline();
  setTimeout(pedirAvisos, 1500);
  for (const el of $$('[data-icone]')) el.innerHTML = icone(el.dataset.icone);
  ligar();
  ligarMascaras();
  ligarDialogos(icone('x', 20));
  // altura do título dos Ajustes, pra barra de abas grudar logo abaixo dele (muda com o tamanho da fonte do celular)
  const barraAj = document.querySelector('#tela-ajustes .barra');
  if (barraAj && 'ResizeObserver' in window) new ResizeObserver(() => { if (barraAj.offsetHeight) document.documentElement.style.setProperty('--barra-aj', `${barraAj.offsetHeight}px`); }).observe(barraAj);
  iniciarPerfil({ api: () => api, avisar, recarregar: async () => { await recarregarQuieto(); desenhar(); }, categorias: () => P.listas.despesas, contas: () => C.saldos(P), moeda: C.moeda, investidoHoje: salvarInvestidoHoje });
  iniciarSuporte({ avisar, admin: !!api.perfil?.admin });
  ligarDemoEGuia();
  iniciarWidgets({ ui, guardar, desenhar, avisar, esconderDicas,
    alternarOlho: () => { ui.olho = !ui.olho; guardar(); desenhar(); },
    redimensionar: () => { for (const [id, g] of Object.entries(graficos)) if (document.getElementById(id)?.offsetParent) g.resize(); },
    instancia: id => graficos[id] });
  iniciarGestos({ telas: () => ['painel', 'objetivos', 'lancamentos', 'ajustes'], atual: () => ui.tela, ir: (tela, dir) => { deslize = dir || 0; location.hash = tela; } });
  if (location.hash === '#chat') abrirChat({ recente: true });
  if (location.hash === '#lancamentos-revisar') irParaRevisar();
  // aviso de suporte: abre o chamado (ou a lista do admin) nos Ajustes
  const sup = location.hash.match(/^#(suporte-(\d+)|admin-suporte)$/);
  if (sup) { ui.ajAba = sup[2] ? 'ajuda' : 'admin'; history.replaceState(null, '', '#ajustes'); if (sup[2]) setTimeout(() => verChamado(Number(sup[2])), 400); }
  iniciarContas({ trocou: async () => {
    document.body.classList.add('trocando');
    try { await carregar(); } catch (e) { avisar(`Não abriu: ${e.message}`); return; } finally { document.body.classList.remove('trocando'); }
    desenhar();
    if (ui.tela === 'lancamentos') mostrarLista(true);
    if (ui.tela === 'ajustes') montarAjustes();
  } });
  iniciarChat({ P: () => P, ui, guardar, irPara, filtros: () => filtros, avisar, recarregar: () => recarregarQuieto().then(desenhar) });
  iniciarNotas({ avisar });
  iniciarInstalar();
  // contas fixas mudaram (janela ou chat): painel e lista refazem a previsão
  // o chat também muda a aparência ("muda pro colorido", "tema oceano")
  addEventListener('aparencia', e => {
    const a = e.detail || {};
    if (a.estilo) ui.estilo = a.estilo;
    if (a.tema) ui.destaque = a.tema;
    if (a.compacto != null) ui.compacto = a.compacto;
    guardar(); aplicarCor(); montarCores();
    const comp = document.getElementById('aj-compacto'); if (comp) comp.checked = !!ui.compacto;
    try { desenhar(); } catch { /* sem dados */ }
  });
  addEventListener('fixas-mudaram', () => { try { desenhar(); } catch { /* sem dados */ } if (ui.tela === 'lancamentos') redesenharLista?.(); });
  iniciarObjetivos({ P: () => P, ui, guardar, grafico, avisar, filtros: () => filtros, recarregar: recarregarQuieto });
  iniciarLista({ P: () => P, aoMudar: recarregarQuieto, avisar });
  iniciarNovo({
    P: () => P, V: () => V, api: () => api, filtros: () => filtros, ui, guardar, desenhar, grafico, cliqueMes, mesSel, textoMotivo, mesInteiro,
    prepararV: () => (V = visaoDoAno(anoFoco())), visaoDoAno,
    nomeConta: () => (conta.visao === 'casal' ? `${conta.info?.eu?.nome || ''} e ${conta.info?.parceiro?.nome || ''}` : conta.visao === 'parceiro' ? conta.info?.parceiro?.nome : (P.config.nome || conta.info?.eu?.nome)),
    anoTimeline: () => anoTimeline, setAnoTimeline: a => (anoTimeline = a),
    setMeta: v => { filtros.meta = Math.max(0, Math.min(1e6, Number(v) || 0)); guardar(); desenhar(); },
    limparFiltros: () => { filtros = { ...C.filtrosVazios(), meta: 0 }; guardar(); },
    avisar,
  });
  const inicial = location.hash.slice(1);
  if (TELAS.includes(inicial)) ui.tela = inicial;
  else {
    // sem escolha, abre no painel
    const ini = ui.telaInicial || 'painel';
    if (ini !== 'ultima' && TELAS.includes(ini)) ui.tela = ini;
    history.replaceState(null, '', `#${ui.tela}`);
  }
  ajustarEscala();
  if (ui.tela === 'lancamentos') mostrarLista();
  if (ui.tela === 'ajustes') montarAjustes();
  voltaDoPassport();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  arrastarComMouse('.chat-sugestoes, .chips');
  entrar({ desenhado: () => contarAte($$('#tela-painel [data-n="contas"], #tela-painel [data-n="investimento"], #tela-painel [data-n="saldoTotal"], #tela-painel [data-n="receita"], #tela-painel [data-n="despesas"], #tela-painel [data-n="economia"], #tela-painel [data-n="fgts"]'), 1250, 650) });
}

// ajustes divididos em abas; a escolhida fica guardada
function mostrarAbaAjustes(aba = ui.ajAba || 'aparencia') {
  if (document.querySelector(`[data-aj-aba="${aba}"]`)?.hidden) aba = 'aparencia';
  ui.ajAba = aba;
  for (const b of $$('[data-aj-aba]')) { const on = b.dataset.ajAba === aba; b.classList.toggle('ativo', on); b.setAttribute('aria-selected', on); }
  for (const p of $$('[data-aj-painel]')) p.hidden = p.dataset.ajPainel !== aba;
}

// tema: troca fundo, cartões, textos e destaque do app inteiro
// o estilo padrão é o Sóbrio; o Colorido (com os temas) é escolha de quem quiser
const ehSobrio = () => ui.estilo !== 'atual';
function aplicarCor() {
  const sobrio = ehSobrio(), h = document.documentElement;
  window.aplicarTema?.(sobrio ? 'laranja' : ui.destaque);
  h.classList.toggle('compacto', !!ui.compacto);
  if (sobrio) h.dataset.estilo = 'sobrio'; else delete h.dataset.estilo;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', sobrio ? '#121212' : (window.TEMAS?.[ui.destaque]?.bg || '#0b1033'));
  for (const b of document.querySelectorAll('#aj-estilo [data-estilo]')) b.classList.toggle('ativo', b.dataset.estilo === (sobrio ? 'sobrio' : 'atual'));
  const tl = document.getElementById('aj-tema-linha');
  if (tl) tl.hidden = sobrio;
}
function montarCores() {
  const atual = window.TEMAS?.[ui.destaque] ? ui.destaque : 'amarelo';
  $('#aj-cores').innerHTML = Object.entries(window.TEMAS || {}).map(([k, t]) => `<button type="button" role="radio" aria-checked="${k === atual}" class="tema${k === atual ? ' ativo' : ''}" style="--tb:${t.bg};--ts:${t.sup3};--ta:${t.ac};--tt:${t.t2}" data-cor="${k}"><span class="tema-amostra"><i></i><b></b>${k === atual ? icone('check', 14) : ''}</span><span class="tema-nome">${t.nome}</span></button>`).join('');
  $('#aj-estilo').onclick = e => { const b = e.target.closest('[data-estilo]'); if (!b) return; ui.estilo = b.dataset.estilo; guardar(); aplicarCor(); try { desenhar(); } catch { /* sem dados ainda */ } };
  aplicarCor();
  $('#aj-cores').onclick = e => {
    const b = e.target.closest('[data-cor]');
    if (!b) return;
    ui.destaque = b.dataset.cor; guardar(); aplicarCor(); montarCores();
    // os gráficos leem as cores na hora de desenhar
    try { desenhar(); } catch { /* sem dados ainda */ }
  };
}

// escolha da animação de abertura: abre numa janela; tocar escolhe, o olho mostra em tela cheia
function montarAberturas() { /* em Ajustes fica só o botão */ }
function abrirAberturas() {
  const cenas = window.CENAS_ABERTURA || {};
  // marcadas: as que se revezam quando o sorteio está desligado (pelo menos uma)
  const marcadas = () => {
    const m = (Array.isArray(ui.aberturas) && ui.aberturas.length ? ui.aberturas : [ui.abertura && ui.abertura !== 'sortear' ? ui.abertura : window.ABERTURA_PADRAO]).filter(k => cenas[k]);
    return m.length ? m : [window.ABERTURA_PADRAO];
  };
  const cartao = (k, c, ligada) => `<div class="ab-op${ligada ? ' ativo' : ''}" role="checkbox" aria-checked="${ligada}" tabindex="0" data-abertura="${k}">
      ${k === 'sortear' ? `<span class="sortear-ic">${icone('repeat', 34)}</span>` : window.svgAbertura(k)}
      <b>${c.nome}</b><small>${c.frase}</small>${c.autor ? `<small class="ab-autor">por ${c.autor} · LottieFiles</small>` : ''}
      ${k === 'sortear' ? '' : `<button type="button" class="ab-ver" data-ver-abertura="${k}" aria-label="Ver ${c.nome} em tela cheia" title="Ver em tela cheia">${icone('eye', 18)}</button>`}
      ${ligada ? `<span class="ab-check">${icone('check', 14)}</span>` : ''}</div>`;
  // só aparece pra avisar que pelo menos uma precisa ficar marcada
  let tAviso;
  const resumo = (txt = '') => {
    clearTimeout(tAviso);
    $('#aberturas-resumo').textContent = txt;
    if (txt) tAviso = setTimeout(() => { $('#aberturas-resumo').textContent = ''; }, 2500);
  };
  const desenhar = () => {
    const sorteio = ui.abertura === 'sortear', m = marcadas();
    const minhas = Object.entries(cenas).filter(([, c]) => !c.lottie), prontas = Object.entries(cenas).filter(([, c]) => c.lottie);
    const ligada = k => !sorteio && m.includes(k);
    $('#aberturas-grade').innerHTML = `<p class="ab-sec">Surpresa</p>${cartao('sortear', { nome: 'Sortear todas', frase: 'Todas passam antes de alguma repetir' }, sorteio)}`
      + `<p class="ab-sec">Desenhadas pro app</p>${minhas.map(([k, c]) => cartao(k, c, ligada(k))).join('')}`
      + `<p class="ab-sec">Da LottieFiles</p>${prontas.map(([k, c]) => cartao(k, c, ligada(k))).join('')}`;
    $('#aberturas-grade').classList.toggle('sorteio', sorteio);
    for (const el of $$('#aberturas-grade [data-lottie]')) window.tocarLottie(el.dataset.lottie, el);
    resumo();
  };
  const marcarVisual = () => {
    const sorteio = ui.abertura === 'sortear', m = marcadas();
    for (const x of $$('#aberturas-grade .ab-op')) {
      const k = x.dataset.abertura, on = k === 'sortear' ? sorteio : !sorteio && m.includes(k);
      x.classList.toggle('ativo', on); x.setAttribute('aria-checked', on);
      x.querySelector('.ab-check')?.remove();
      if (on) x.insertAdjacentHTML('beforeend', `<span class="ab-check">${icone('check', 14)}</span>`);
    }
    $('#aberturas-grade').classList.toggle('sorteio', sorteio);
    resumo();
  };
  desenhar();
  const dlg = $('#dlg-aberturas');
  const alternar = b => {
    const k = b.dataset.abertura;
    if (k === 'sortear') {
      // desligar o sorteio volta pras que estavam marcadas
      ui.abertura = ui.abertura === 'sortear' ? marcadas()[0] : 'sortear';
    } else if (ui.abertura === 'sortear') {
      // sair do sorteio tocando numa: começa só com ela
      ui.aberturas = [k]; ui.abertura = k;
    } else {
      const m = marcadas();
      if (m.includes(k)) {
        if (m.length === 1) { b.classList.remove('treme'); void b.offsetWidth; b.classList.add('treme'); vibrar(15); resumo('Pelo menos uma precisa ficar marcada.'); return; }
        ui.aberturas = m.filter(x => x !== k);
      } else ui.aberturas = [...m, k];
      ui.abertura = ui.aberturas[0];
    }
    guardar(); marcarVisual();
  };
  $('#aberturas-grade').onclick = e => {
    const ver = e.target.closest('[data-ver-abertura]');
    if (ver) {
      // prévia em tela cheia; tocar fecha
      const previa = Object.assign(document.createElement('div'), { className: 'abertura-previa' });
      window.mostrarAbertura(ver.dataset.verAbertura, previa);
      previa.insertAdjacentHTML('beforeend', '<small class="previa-dica">toque pra voltar</small>');
      // dentro da janela: ela fica na camada de cima e cobriria a prévia
      $('#dlg-aberturas').append(previa);
      previa.onclick = () => previa.remove();
      return;
    }
    const b = e.target.closest('[data-abertura]');
    if (b) alternar(b);
  };
  $('#aberturas-grade').onkeydown = e => {
    const b = e.target.closest('[data-abertura]');
    if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); alternar(b); }
  };
  dlg.querySelector('[data-fechar-aberturas]').onclick = () => dlg.close();
  dlg.showModal();
}

// ---------- offline ----------
// sem internet o app abre com a última cópia dos dados; a faixa diz de quando ela é
let offlineDesde = null;
// no celular, se os avisos não estão ligados, pede uma vez (o navegador só deixa pedir depois de um toque)
const ADIAR_AVISOS = 'avisos-adiado-em';
async function pedirAvisos() {
  const celular = matchMedia('(display-mode: standalone)').matches || navigator.standalone || matchMedia('(pointer: coarse)').matches;
  if (!celular || demoLigado() || document.querySelector('.faixa-avisos')) return;
  if (api.perfil && !api.perfil.boas_vindas_em) return;
  const est = await estadoAvisos().catch(() => 'sem-suporte');
  // ligado: só confere se o app ainda tem este aparelho na lista (inscrição vencida some de lá)
  if (est === 'ligado') { conferirInscricao(); return; }
  if (est === 'sem-suporte') return;
  let adiado = 0;
  try { adiado = Number(localStorage.getItem(ADIAR_AVISOS)) || 0; } catch { /* sem armazenamento */ }
  if (Date.now() - adiado < 4 * 864e5) return;
  const f = document.createElement('div');
  f.className = 'faixa-avisos';
  const bloqueado = est === 'bloqueado';
  f.innerHTML = `${icone('bell', 18)}<span>${bloqueado
    ? 'As notificações do app estão bloqueadas neste celular, então avisos de compra pra revisar e banco a reconectar não chegam. Abra as configurações do celular, em Apps, Finanças, Notificações, e permita.'
    : 'Ligue as notificações neste celular pra saber quando tiver compra pra revisar, banco pra reconectar ou o limite do mês perto do fim.'}</span>
    <span class="faixa-botoes">${bloqueado ? '' : '<button type="button" class="botao peq" data-av-ligar>Ligar</button>'}<button type="button" class="link" data-av-depois>${bloqueado ? 'Entendi' : 'Agora não'}</button></span>`;
  f.addEventListener('click', async e => {
    if (e.target.closest('[data-av-depois]')) {
      try { localStorage.setItem(ADIAR_AVISOS, String(Date.now())); } catch { /* tanto faz */ }
      f.remove();
    } else if (e.target.closest('[data-av-ligar]')) {
      try { await ligarAvisos(); f.remove(); avisar('Notificações ligadas neste celular'); }
      catch (err) { avisar(err.message, 9000); if ((await estadoAvisos()) === 'bloqueado') { f.remove(); pedirAvisos(); } }
    }
  });
  document.querySelector('main.conteudo')?.prepend(f);
}
// quem vai nas configurações do celular e volta: confere de novo
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  const f = document.querySelector('.faixa-avisos');
  if (f && (await estadoAvisos().catch(() => '')) !== 'bloqueado') { f.remove(); pedirAvisos(); }
});

function mostrarOffline(quando) {
  if (quando !== undefined) offlineDesde = quando;
  const off = !navigator.onLine || offlineDesde != null;
  const faixa = $('#faixa-offline');
  if (!faixa) return;
  faixa.hidden = !off;
  document.body.classList.toggle('offline', off);
  if (off) {
    const d = offlineDesde ? new Date(offlineDesde) : null;
    $('[data-offline-quando]').textContent = d && !isNaN(d) ? `Dados de ${d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}. Atualiza sozinho quando a conexão voltar.` : 'Mostrando os últimos dados guardados.';
  }
}
addEventListener('dados-offline', e => mostrarOffline(e.detail || ''));
addEventListener('offline', () => mostrarOffline());
addEventListener('online', async () => {
  offlineDesde = null;
  mostrarOffline();
  if (P) { await recarregarQuieto(); desenhar(); if (ui.tela === 'lancamentos') mostrarLista(true); }
});
document.addEventListener('click', e => {
  if (e.target.closest('[data-sair-conta]')) navigator.serviceWorker?.controller?.postMessage('limpar-dados');
});

iniciar();
