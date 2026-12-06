// Tela Objetivos: plano de investimento mês a mês, objetivos que dividem o investido e simulador com o CDI de hoje
import { mostrarNotas } from './notas.js';
import * as C from './calc.js';
import { icone } from './icones.js';
import { m, oculto } from './novo.js';
import { lerDinheiro, formatarCampo, confirmar } from './campos.js';
import { soLeitura, temParceiro, nomeDoDono, nomeParceiro, nomeEu, conta } from './contas.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const cssv = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ym = (a, mes) => `${a}-${String(mes).padStart(2, '0')}`;
const nomeYm = s => `${C.MESES_CURTOS[Number(s.slice(5)) - 1]}/${s.slice(2, 4)}`;
const nomeLongo = s => `${C.MESES_LONGOS[Number(s.slice(5)) - 1]} de ${s.slice(0, 4)}`;
const somaYm = (s, n) => { let [a, mm] = s.split('-').map(Number); mm += n; while (mm > 12) { mm -= 12; a++; } while (mm < 1) { mm += 12; a--; } return ym(a, mm); };
const entre = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5)) - Number(a.slice(5));
const hojeYm = () => { const h = new Date(); return ym(h.getFullYear(), h.getMonth() + 1); };
const mi = v => (oculto() ? 'R$ ••••' : C.moedaInteira(v));
const curtoMil = v => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `${Math.round(v)}`);

export const ICONES_OBJ = ['pig-money', 'plane', 'home', 'car', 'gift', 'school', 'heart', 'beach', 'shopping-bag'];

let ctx = null;

// ---------- CDI de hoje (Banco Central, pelo servidor) e o percentual que o investimento rende ----------
let cdiPromessa = null;
export const cdiInfo = { cdi: null, data: null, fonte: null };
export function buscarCdi() {
  cdiPromessa ||= fetch('/api/cdi', { credentials: 'same-origin' }).then(r => (r.ok ? r.json() : {})).catch(() => ({}))
    .then(r => { Object.assign(cdiInfo, r); return cdiInfo; });
  return cdiPromessa;
}
// quanto do CDI o investimento rende, escolhido em Ajustes (115% se ninguém mexeu)
export const pctCdi = () => Number(ctx?.P().config.cdi_percentual) || 115;
export const taxaMes = (cdiAno, pct = pctCdi()) => (cdiAno ? (1 + (cdiAno / 100) * (pct / 100)) ** (1 / 12) - 1 : 0);

// imposto de renda da renda fixa (tabela regressiva), pelo tempo da aplicação
const aliquota = meses => (meses <= 6 ? 0.225 : meses <= 12 ? 0.2 : meses <= 24 ? 0.175 : 0.15);

function projetar(ini, aporte, i, meses, ir) {
  const pontos = [];
  let total = ini, posto = ini;
  for (let k = 1; k <= meses; k++) {
    total = total * (1 + i) + aporte;
    posto += aporte;
    const ganho = total - posto;
    pontos.push({ k, bruto: total, posto, liquido: ir && ganho > 0 ? total - ganho * aliquota(k) : total });
  }
  return pontos;
}
function mesesAte(ini, aporte, i, alvo, ir) {
  if (ini >= alvo) return 0;
  let total = ini, posto = ini;
  for (let k = 1; k <= 600; k++) {
    total = total * (1 + i) + aporte;
    posto += aporte;
    const ganho = total - posto;
    if ((ir && ganho > 0 ? total - ganho * aliquota(k) : total) >= alvo) return k;
  }
  return null;
}
// quanto guardar por mês pra fechar o alvo em n meses (bisseção em cima da projeção, com ou sem IR)
function aporteParaPrazo(ini, alvo, i, n, ir) {
  if (n <= 0) return Math.max(0, alvo - ini);
  const sem = mesesAte(ini, 0, i, alvo, ir);
  if (sem !== null && sem <= n) return 0;
  let lo = 0, hi = alvo / n + 1;
  for (let k = 0; k < 40; k++) {
    const meio = (lo + hi) / 2, t = mesesAte(ini, meio, i, alvo, ir);
    if (t !== null && t <= n) hi = meio; else lo = meio;
  }
  return Math.ceil(hi);
}

// ---------- dados ----------
// aplicado menos resgatado no mês (a mesma conta de "Investimentos por mês" do painel); null se o mês não tem lançamento
// aplicado menos resgatado num mês de uma conta (cada conta tem o próprio cache); null se o mês não tem lançamento
const caches = new WeakMap();
export function investiuDe(Pd, mesYm) {
  let c = caches.get(Pd);
  if (!c) caches.set(Pd, (c = new Map()));
  if (c.has(mesYm)) return c.get(mesYm);
  const ls = (Pd.linhas[Number(mesYm.slice(0, 4))] || []).filter(r => r.data?.startsWith(mesYm));
  const v = ls.length ? C.aportes(ls) : null;
  c.set(mesYm, v);
  return v;
}
// da conta aberta (no casal, das duas somadas)
export const investiuNo = mesYm => investiuDe(ctx.P(), mesYm);
export function metaPlano(ano, mes, Pd = ctx.P()) {
  const x = Pd.plano.find(p => Number(p.ano) === ano && Number(p.mes) === mes);
  return x ? Number(x.meta) : null;
}
export function metaPlanoMeses(lista) {
  let tot = 0, tem = false;
  for (const s of lista) { const v = metaPlano(Number(s.slice(0, 4)), Number(s.slice(5))); if (v != null) { tot += v; tem = true; } }
  return tem ? tot : null;
}

// quanto entra de investimento por mês daqui pra frente: a meta do plano (próximos 12 meses) ou, sem plano, a média dos últimos 6 meses
export function baseMensal(Pd = ctx.P()) {
  const metas = [];
  for (let k = 0; k < 12; k++) { const s = somaYm(hojeYm(), k); const v = metaPlano(Number(s.slice(0, 4)), Number(s.slice(5)), Pd); if (v != null) metas.push(v); }
  if (metas.length) return { valor: metas.reduce((a, b) => a + b, 0) / metas.length, origem: 'plano' };
  let tot = 0;
  for (let k = 1; k <= 6; k++) tot += investiuDe(Pd, somaYm(hojeYm(), -k)) ?? 0;
  return { valor: Math.max(0, tot / 6), origem: 'media' };
}

// quem está olhando: a conta aberta (no casal ninguém, é só leitura)
const euDono = () => (soLeitura() ? null : ctx.P().dono);
const membrosDe = o => (ctx.P().membros || []).filter(x => Number(x.objetivo_id) === Number(o.id));
// a parte de uma pessoa num objetivo: { pct, inicial, inicio } (do próprio objetivo se for dela, ou da linha de membro)
function parteDe(o, dono) {
  if (o.dono === dono || (!o.dono && dono === ctx.P().dono)) return { pct: Number(o.pct) || 0, inicial: Number(o.inicial) || 0, inicio: o.inicio, membro: false };
  const x = membrosDe(o).find(y => y.dono === dono);
  return x ? { pct: Number(x.pct) || 0, inicial: Number(x.inicial) || 0, inicio: x.inicio, membro: true } : null;
}
export const minhaPct = o => parteDe(o, euDono())?.pct || 0;
export const participa = o => !!parteDe(o, euDono());

// cada objetivo é uma parte do investido de cada pessoa que participa: o que já tinha, mais a porcentagem dela em tudo que ela
// investiu desde o início (resgate desconta na mesma proporção), mais ajustes feitos à mão
export function progresso(o) {
  const P = ctx.P(), porDono = P.porDono || {};
  const donos = [o.dono || P.dono, ...membrosDe(o).map(x => x.dono)];
  const partes = donos.map(dono => {
    const pa = parteDe(o, dono), Pd = porDono[dono];
    const movs = (P.movs || []).filter(x => Number(x.objetivo_id) === Number(o.id) && (x.dono || o.dono || P.dono) === dono);
    const ajustes = movs.reduce((s, x) => s + Number(x.valor), 0);
    let automatico = 0;
    if (Pd && pa.pct) for (let s = pa.inicio; s <= hojeYm(); s = somaYm(s, 1)) automatico += (investiuDe(Pd, s) ?? 0) * pa.pct / 100;
    return { dono, nome: nomeDoDono(dono), ...pa, ajustes, automatico, movs, atual: pa.inicial + ajustes + automatico, ritmo: Pd ? baseMensal(Pd).valor * pa.pct / 100 : 0 };
  });
  const soma = k => partes.reduce((s, p) => s + p[k], 0);
  const minha = partes.find(p => p.dono === euDono());
  return { atual: soma('atual'), ritmo: soma('ritmo'), automatico: soma('automatico'), partes, minha, compartilhado: partes.length > 1,
    pct: minha?.pct || 0, movs: partes.flatMap(p => p.movs) };
}
// ao mudar a porcentagem de alguém, o que já entrou (até este mês) fica guardado no "já tem" e a porcentagem nova vale a partir do próximo mês
function congelar(parte, Pd, novaPct, inicialNovo) {
  const base = { pct: novaPct, inicial: inicialNovo ?? parte.inicial, inicio: parte.inicio };
  if (!parte || Number(parte.pct || 0) === Number(novaPct || 0) || !Number(parte.pct) || parte.inicio > hojeYm() || !Pd) return base;
  let antes = 0;
  for (let s = parte.inicio; s <= hojeYm(); s = somaYm(s, 1)) antes += (investiuDe(Pd, s) ?? 0) * parte.pct / 100;
  return { pct: novaPct, inicial: Math.round(((inicialNovo ?? parte.inicial) + antes) * 100) / 100, inicio: somaYm(hojeYm(), 1) };
}
const somaPct = (ignorar = null) => ctx.P().objetivos.filter(o => !o.concluido_em && Number(o.id) !== ignorar).reduce((s, o) => s + minhaPct(o), 0);
// cor fixa por pessoa: quem está logado em amarelo, a outra pessoa em azul (igual aos avatares)
const corDe = dono => (dono === conta.info?.eu?.dono ? 'eu' : 'par');
const pctTxt = v => `${formatarCampo(Math.round(v * 10) / 10)}%`;

// ---------- tela ----------
export function iniciarObjetivos(c) {
  ctx = c;
  ctx.ui.sim = { modo: 'aporte', ini: null, aporte: null, pct: null, alvo: 100000, prazo: 5, un: 'a', ir: true, cdi: null, ate: null, ...(ctx.ui.sim || {}) };
  // a simulação principal agora é "quanto investir por mês"; quem nunca trocou de aba começa nela
  if (!ctx.ui.sim.escolheu) ctx.ui.sim.modo = 'aporte';
  const tela = $('#tela-objetivos');
  tela.addEventListener('click', e => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.plVis) { ctx.ui.plVis = t.dataset.plVis; ctx.guardar(); desenharPlano(); }
    else if (t.dataset.objAno) { ctx.ui.objAno = Number(t.dataset.objAno); ctx.guardar(); mostrarObjetivos(); }
    else if (t.dataset.planoMes) abrirPlano(Number(t.dataset.planoMes));
    else if (t.matches('[data-plano-todos]')) aplicarTodos();
    else if (t.matches('[data-novo-obj]')) abrirObjetivo(null);
    else if (t.dataset.editarObj) abrirObjetivo(Number(t.dataset.editarObj));
    else if (t.dataset.guardarObj) abrirGuardar(Number(t.dataset.guardarObj));
    else if (t.dataset.concluirObj) concluir(Number(t.dataset.concluirObj));
    else if (t.dataset.simModo) { ctx.ui.sim.modo = t.dataset.simModo; ctx.ui.sim.escolheu = true; ctx.guardar(); simular(); }
    else if (t.dataset.simarObj) simularObjetivo(Number(t.dataset.simarObj));
    else if (t.matches('[data-abrir-divisao]')) $('#dlg-divisao').showModal();
    else if (t.matches('[data-sim-salvar]')) salvarCenario();
    else if (t.dataset.simAbrir) abrirCenario(Number(t.dataset.simAbrir));
    else if (t.dataset.simApagar) apagarCenario(Number(t.dataset.simApagar));
  });
  $('[data-obj-info]').addEventListener('click', () => $('#dlg-obj-info').showModal());
  $('[data-fechar-obj-info]').addEventListener('click', () => $('#dlg-obj-info').close());
  $('#simulador').addEventListener('input', lerSimulador);
  $('#simulador').addEventListener('change', lerSimulador);
  $('#dlg-divisao').addEventListener('click', e => {
    if (e.target.closest('[data-dividir]')) { $('#dlg-divisao').close(); dividirPeloQuePrecisa(); }
    else if (e.target.closest('[data-fechar-divisao]')) $('#dlg-divisao').close();
  });
  $('#form-obj').addEventListener('submit', e => { e.preventDefault(); salvarObjetivo(); });
  $('#obj-excluir').onclick = excluirObjetivo;
  $('#obj-cancelar').onclick = () => $('#dlg-obj').close();
  $('#form-plano').addEventListener('submit', e => { e.preventDefault(); salvarPlano(); });
  $('#plano-cancelar').onclick = () => $('#dlg-plano').close();
  $('#form-guardar').addEventListener('submit', e => { e.preventDefault(); salvarGuardar(); });
  $('#guardar-cancelar').onclick = () => $('#dlg-guardar').close();
  $('#guardar-lista').addEventListener('click', e => { const b = e.target.closest('[data-apagar-mov]'); if (b) apagarMov(Number(b.dataset.apagarMov)); });
  $('#obj-icones').addEventListener('click', e => {
    const b = e.target.closest('[data-icone-obj]');
    if (b) for (const x of $$('[data-icone-obj]')) x.classList.toggle('ativo', x === b);
  });
  // prazo: mês/ano ou "daqui a N meses/anos", um preenche o outro
  const f = $('#form-obj');
  f.prazo_mes.onchange = f.prazo_ano.onchange = () => prazoDeData();
  f.prazo_n.oninput = f.prazo_un.onchange = () => prazoDeDistancia();
  for (const d of $$('#dlg-obj, #dlg-plano, #dlg-guardar')) d.addEventListener('input', () => erroDlg(d, ''));
  buscarCdi().then(() => { if (!$('#tela-objetivos').hidden) mostrarObjetivos(); });
}

export function mostrarObjetivos() {
  $('#tela-objetivos').classList.toggle('censurado', oculto());
  desenharPlano();
  desenharLista();
  desenharSimulador();
  mostrarNotas();
}

function erroDlg(d, texto) {
  const el = $('.erro-dlg', d);
  if (el) { el.textContent = texto; el.hidden = !texto; }
}

// ---------- plano de investimento ----------
function anoPlano() {
  const P = ctx.P();
  return [P.ano, P.ano + 1].includes(ctx.ui.objAno) ? ctx.ui.objAno : P.ano;
}

function desenharPlano() {
  const P = ctx.P(), ano = anoPlano();
  $('#pl-anos').innerHTML = [P.ano, P.ano + 1].map(a => `<button class="${a === ano ? 'ativo' : ''}" data-obj-ano="${a}">${a}</button>`).join('');
  const atual = hojeYm();
  const meses = [];
  let planejado = 0, realFechado = 0, metaFechada = 0, bateu = 0, comMeta = 0, investidoAno = 0;
  for (let mm = 1; mm <= 12; mm++) {
    const s = ym(ano, mm), meta = metaPlano(ano, mm), real = s <= atual ? investiuNo(s) : null;
    const fechado = s < atual && real != null;
    if (meta != null) planejado += meta;
    if (real != null) investidoAno += real;
    if (fechado && meta != null) { realFechado += real; metaFechada += meta; comMeta++; if (real >= meta) bateu++; }
    meses.push({ mm, s, meta, real, fechado, corrente: s === atual });
  }
  const saldo = realFechado - metaFechada;
  $('#pl-resumo').innerHTML = `
    <div><small>Planejado em ${ano}</small><b>${planejado ? m(planejado) : '—'}</b></div>
    <div><small>Investido em ${ano}</small><b class="${investidoAno < 0 ? 'neg' : ''}">${m(investidoAno)}</b></div>
    <div><small>Bateu a meta</small><b>${comMeta ? `${bateu} de ${comMeta} meses` : '—'}</b></div>
    <div><small>Contra o plano</small><b class="${saldo >= 0 ? 'pos' : 'neg'}">${comMeta ? `${saldo >= 0 ? '+' : '−'}${m(Math.abs(saldo))}` : '—'}</b></div>`;
  $('#pl-meses').innerHTML = meses.map(x => {
    const estado = x.corrente ? 'corrente' : x.meta == null ? 'sem-meta' : !x.fechado ? 'futuro' : x.real >= x.meta ? 'bateu' : 'faltou';
    const pctv = x.meta > 0 && x.real != null ? Math.max(0, Math.min(1, x.real / x.meta)) : 0;
    const linhaReal = x.real == null ? '<span class="pm-real vazio">—</span>' : `<span class="pm-real ${x.real < 0 ? 'neg' : ''}">${mi(x.real)}</span>`;
    const selo = estado === 'bateu' ? `<em>${icone('check', 13)}bateu</em>` : estado === 'faltou' ? `<em>−${oculto() ? '••' : C.moedaInteira(x.meta - x.real).replace('R$', '').trim()}</em>` : estado === 'corrente' ? '<em>agora</em>' : '';
    return `<button class="pm ${estado}" data-plano-mes="${x.mm}" title="Mudar a meta de ${C.MESES_LONGOS[x.mm - 1]}">
      <span class="pm-topo"><span>${C.MESES_CURTOS[x.mm - 1]}</span>${selo}</span>
      ${linhaReal}
      <span class="pm-meta">${x.meta != null ? `meta ${mi(x.meta)}` : '<span class="definir">definir meta</span>'}</span>
      <span class="pm-barra"><i style="width:${pctv * 100}%"></i></span>
    </button>`;
  }).join('');
  const faltam = meses.filter(x => x.s >= atual).length;
  $('#pl-todos').hidden = !faltam;
  $('#pl-todos-rot').textContent = faltam === 12 ? 'Mesma meta pros 12 meses' : `Mesma meta pros ${faltam} meses que faltam`;

  const g = ctx.grafico('pl-grafico');
  if (!g) return;
  const COR = { pos: '#57d68d', neg: '#ff8577', meta: '#7fb6ff', texto: cssv('--n-texto2') };
  const vis = ctx.ui.plVis === 'saldo' ? 'saldo' : 'mes';
  for (const b of $$('#pl-vis button')) b.classList.toggle('ativo', b.dataset.plVis === vis);
  $('#pl-vis-dica').textContent = vis === 'saldo' ? 'Linha cheia: o que você tem. Tracejada: aonde chega cumprindo as metas' : '';
  if (vis === 'saldo') { graficoSaldo(g, meses, ano, atual, COR); return; }
  g.setOption({
    textStyle: { fontFamily: '-apple-system, "Segoe UI", Roboto, system-ui, sans-serif', color: COR.texto }, animationDuration: 300,
    grid: { left: 6, right: 10, top: 34, bottom: 22, containLabel: true },
    legend: { top: 0, left: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, textStyle: { color: COR.texto, fontSize: 12 }, data: ['Investiu', 'Meta'] },
    tooltip: oculto() ? { show: false } : { trigger: 'axis', backgroundColor: cssv('--n-sup3'), borderColor: 'rgba(255,255,255,.12)', textStyle: { color: cssv('--n-texto') }, valueFormatter: v => (v == null ? '—' : C.moeda(v)) },
    labelLayout: { hideOverlap: true },
    xAxis: { type: 'category', data: C.MESES_CURTOS, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: COR.texto } },
    yAxis: { type: 'value', show: false },
    series: [
      { name: 'Investiu', type: 'bar', barMaxWidth: 30, data: meses.map(x => (x.real == null ? null : {
        value: x.real,
        itemStyle: { color: (x.meta != null ? x.real < x.meta : x.real < 0) ? COR.neg : COR.pos, opacity: x.corrente ? 0.55 : 1, borderRadius: x.real >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4] },
        label: { show: !oculto() && x.real !== 0, position: x.real >= 0 ? 'top' : 'bottom', color: x.real >= 0 ? '#a6efc4' : '#ffb7ad', fontSize: 11, fontWeight: 600, formatter: () => `${x.real < 0 ? '−' : ''}${curtoMil(Math.abs(x.real))}` },
      })) },
      { name: 'Meta', type: 'line', step: 'middle', symbol: 'none', data: meses.map(x => x.meta), lineStyle: { color: COR.meta, width: 2, type: 'dashed' }, itemStyle: { color: COR.meta } },
    ],
  }, true);
}

// saldo investido no fim de cada mês: o de hoje, voltando pelo que entrou em cada mês e, pra frente, somando as metas
function graficoSaldo(g, meses, ano, atual, COR) {
  const P = ctx.P();
  const hoje = C.saldos(P).investimento;
  const anoAtual = Number(atual.slice(0, 4)), mesAtual = Number(atual.slice(5, 7));
  const metaDe = (a, mm) => Number(metaPlano(a, mm)) || 0;
  const real = [], proj = [];
  if (ano === anoAtual) {
    // pra trás: tira o que foi investido nos meses seguintes
    let s = hoje;
    for (let mm = mesAtual; mm >= 1; mm--) { real[mm - 1] = Math.round(s * 100) / 100; s -= investiuNo(ym(ano, mm)) || 0; }
    let p = hoje;
    proj[mesAtual - 1] = real[mesAtual - 1];
    for (let mm = mesAtual + 1; mm <= 12; mm++) { p += metaDe(ano, mm); proj[mm - 1] = Math.round(p * 100) / 100; }
  } else if (ano > anoAtual) {
    let p = hoje;
    for (let mm = mesAtual + 1; mm <= 12; mm++) p += metaDe(anoAtual, mm);
    for (let mm = 1; mm <= 12; mm++) { p += metaDe(ano, mm); proj[mm - 1] = Math.round(p * 100) / 100; }
  } else {
    let s = hoje;
    for (let mm = mesAtual; mm >= 1; mm--) s -= investiuNo(ym(anoAtual, mm)) || 0;
    for (let mm = 12; mm >= 1; mm--) { real[mm - 1] = Math.round(s * 100) / 100; s -= investiuNo(ym(ano, mm)) || 0; }
  }
  const ultProj = proj.filter(v => v != null).at(-1);
  g.setOption({
    textStyle: { fontFamily: '-apple-system, "Segoe UI", Roboto, system-ui, sans-serif', color: COR.texto }, animationDuration: 300,
    grid: { left: 18, right: 34, top: 34, bottom: 22, containLabel: true },
    legend: { top: 0, left: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, textStyle: { color: COR.texto, fontSize: 12 }, data: ['Saldo investido', 'Projeção pelas metas'] },
    tooltip: oculto() ? { show: false } : { trigger: 'axis', backgroundColor: cssv('--n-sup3'), borderColor: 'rgba(255,255,255,.12)', textStyle: { color: cssv('--n-texto') }, valueFormatter: v => (v == null ? '—' : C.moeda(v)) },
    xAxis: { type: 'category', data: C.MESES_CURTOS, boundaryGap: false, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: COR.texto } },
    yAxis: { type: 'value', show: false, scale: true },
    series: [
      { name: 'Saldo investido', type: 'line', smooth: 0.3, symbol: 'circle', symbolSize: 6, data: meses.map((_, i) => real[i] ?? null), lineStyle: { color: COR.pos, width: 2.5 }, itemStyle: { color: COR.pos }, areaStyle: { color: 'rgba(87,214,141,.10)' },
        label: { show: !oculto(), position: 'top', color: '#a6efc4', fontSize: 10, fontWeight: 600, formatter: p => (p.dataIndex === mesAtual - 1 || p.dataIndex === 0 ? curtoMil(p.value) : '') } },
      { name: 'Projeção pelas metas', type: 'line', smooth: 0.3, symbol: 'circle', symbolSize: 5, data: meses.map((_, i) => proj[i] ?? null), lineStyle: { color: COR.meta, width: 2, type: 'dashed' }, itemStyle: { color: COR.meta },
        label: { show: !oculto(), position: 'top', color: '#b9d5ff', fontSize: 10, fontWeight: 600, formatter: p => (p.value === ultProj && p.dataIndex === proj.lastIndexOf(ultProj) ? curtoMil(p.value) : '') } },
    ],
  }, true);
}

function abrirPlano(mes) {
  const ano = anoPlano();
  const d = $('#dlg-plano');
  d.dataset.mes = mes;
  $('#plano-titulo').textContent = `Meta de investimento · ${C.MESES_LONGOS[mes - 1]} de ${ano}`;
  $('#plano-valor').value = formatarCampo(metaPlano(ano, mes));
  $('#plano-seguintes').checked = false;
  $('#plano-seguintes-rot').hidden = mes === 12;
  const real = investiuNo(ym(ano, mes));
  $('#plano-dica').textContent = real != null ? `Nesse mês você investiu ${m(real)} (aplicado menos resgatado).` : 'Deixe vazio para tirar a meta desse mês.';
  erroDlg(d, '');
  d.showModal();
  $('#plano-valor').focus();
}
async function salvarPlano() {
  const d = $('#dlg-plano'), mes = Number(d.dataset.mes), ano = anoPlano();
  const bruto = $('#plano-valor').value.trim();
  const valor = bruto === '' ? '' : lerDinheiro(bruto);
  if (valor === null || (valor !== '' && valor < 0)) { erroDlg(d, 'Valor inválido'); return; }
  const meses = $('#plano-seguintes').checked ? Array.from({ length: 13 - mes }, (_, i) => mes + i) : [mes];
  if (await enviar('PUT', '/api/plano', { ano, meses, meta: valor }, d)) d.close();
}
async function aplicarTodos() {
  const v = lerDinheiro($('#pl-todos-valor').value);
  if (!(v >= 0)) { ctx.avisar('Digite quanto quer investir por mês'); $('#pl-todos-valor').focus(); return; }
  const ano = anoPlano(), atual = hojeYm();
  const meses = Array.from({ length: 12 }, (_, i) => i + 1).filter(mm => ym(ano, mm) >= atual);
  if (await enviar('PUT', '/api/plano', { ano, meses, meta: v })) $('#pl-todos-valor').value = '';
}

// ---------- objetivos ----------
function desenharLista() {
  const P = ctx.P();
  const i = taxaMes(cdiUsado(), pctSim());
  const lista = P.objetivos;
  const investido = C.saldos(P).investimento;
  const abertos = lista.filter(o => !o.concluido_em);
  const meus = abertos.filter(participa);
  const separado = abertos.reduce((s, o) => s + progresso(o).atual, 0);
  const livre = investido - separado;
  const usado = somaPct(), base = baseMensal();
  const casal = soLeitura();
  const quem = conta.visao === 'parceiro' ? `de ${esc(nomeParceiro())}` : 'seu';
  const barraDiv = `<div class="div-barra">${meus.map((o, k) => `<i style="width:${minhaPct(o)}%" class="c${k % 5}" title="${esc(o.nome)}"></i>`).join('')}</div>`;
  const resumoHoje = `Investido ${m(investido)} · nos objetivos ${m(separado)} · livre <b class="${livre < 0 ? 'neg' : ''}">${m(livre)}</b>`;
  $('#obj-divisao').innerHTML = !lista.length ? '' : casal
    ? `<div class="div-mini"><span class="div-mini-txt">${resumoHoje}</span></div>`
    : `<div class="div-mini">${barraDiv}
        <span class="div-mini-txt"><b>${pctTxt(Math.min(100, usado))}</b> de cada investimento vai pros objetivos · <b>${pctTxt(Math.max(0, 100 - usado))}</b> livre</span>
        <button class="botao claro peq" data-abrir-divisao>${icone('adjustments-horizontal', 16)}Divisão</button></div>`;
  // conteúdo do modal de divisão (detalhe + botão de dividir automático)
  $('#divisao-corpo').innerHTML = `<p class="dica">Como cada investimento ${quem} é dividido entre os objetivos. Mudou a porcentagem? O que já entrou fica guardado e a nova vale a partir do próximo mês.</p>
    ${barraDiv}
    <ul class="div-lista">${meus.map((o, k) => `<li><i class="c${k % 5}"></i><span>${esc(o.nome)}</span><b>${pctTxt(minhaPct(o))}</b><small>${base.valor > 0 ? `~${m(base.valor * minhaPct(o) / 100)}/mês` : ''}</small></li>`).join('')}
      <li class="livre"><i></i><span>Livre</span><b>${pctTxt(Math.max(0, 100 - usado))}</b><small>${base.valor > 0 ? `~${m(base.valor * Math.max(0, 100 - usado) / 100)}/mês` : ''}</small></li></ul>
    <p class="div-rodape">${base.valor > 0 ? `Base: ${m(base.valor)} por mês (${base.origem === 'plano' ? 'pelo plano' : 'média dos últimos 6 meses'}).` : 'Defina a meta no plano de investimento pra ver quanto cada parte recebe por mês.'} ${resumoHoje}.</p>`;
  $('#obj-divisao').hidden = !lista.length;
  if (!lista.length) {
    $('#obj-lista').innerHTML = `<div class="obj-vazio"><span class="obj-ic grande">${icone('pig-money', 28)}</span>
      <p><b>Nenhum objetivo criado.</b></p>
      <button class="botao" data-novo-obj>${icone('plus', 18)}Criar o primeiro</button></div>`;
    return;
  }
  $('#obj-lista').innerHTML = abertos.concat(lista.filter(o => o.concluido_em)).map((o, k) => {
    const pr = progresso(o), alvo = Number(o.alvo);
    const pctv = Math.max(0, Math.min(1, pr.atual / alvo));
    const falta = Math.max(0, alvo - pr.atual);
    const feito = pr.atual >= alvo;
    // meses com aporte até o prazo, contando este e o do prazo
    const prazoN = o.prazo ? entre(hojeYm(), o.prazo) + 1 : null;
    const faltamM = o.prazo ? entre(hojeYm(), o.prazo) : null;
    const baseEu = baseMensal().valor;
    // cada informação num tópico curto, pra bater o olho
    const dados = [['Falta', m(falta)]];
    let aviso = '';
    if (!feito && o.prazo) {
      if (prazoN > 0) {
        const precisa = aporteParaPrazo(pr.atual, alvo, i, prazoN, ctx.ui.sim.ir);
        const outros = pr.partes.filter(p => p !== pr.minha).reduce((s, p) => s + p.ritmo, 0);
        const meuPrecisa = Math.max(0, precisa - outros);
        dados.push([pr.compartilhado ? 'Precisa/mês (juntos)' : 'Precisa/mês', m(precisa),
          pr.minha && baseEu > 0 ? `${pr.compartilhado ? `sua parte ${m(meuPrecisa)} · ` : ''}${pctTxt(Math.min(999, meuPrecisa / baseEu * 100))} do investido` : '']);
      } else aviso = `<p class="obj-aviso neg">${icone('alert-triangle', 15)}O prazo (${nomeYm(o.prazo)}) já passou</p>`;
    }
    if (!feito && pr.ritmo > 0) {
      // o primeiro aporte é o deste mês, por isso n - 1
      const n = mesesAte(pr.atual, pr.ritmo, i, alvo, ctx.ui.sim.ir);
      const chega = n == null ? null : somaYm(hojeYm(), Math.max(0, n - 1));
      dados.push([pr.compartilhado ? 'Entra/mês (juntos)' : 'Recebe', pr.compartilhado ? `~${m(pr.ritmo)}` : pctTxt(pr.pct), pr.compartilhado ? '' : `~${m(pr.ritmo)}/mês`]);
      dados.push(['Chega em', chega == null ? 'não chega' : nomeYm(chega),
        chega != null && o.prazo ? (chega > o.prazo ? '<span class="selo ruim">depois do prazo</span>' : '<span class="selo bom">no prazo</span>') : '']);
    } else if (!feito) aviso += `<p class="obj-aviso">${icone('info-circle', 15)}${pr.compartilhado ? 'Ninguém colocou porcentagem ainda: cada um edita e diz a sua parte.' : 'Sem porcentagem ainda: edite e diga quanto de cada investimento vai pra ele.'}</p>`;
    const topicos = `<dl class="obj-dados">${dados.map(([r, v, sub]) => `<div><dt>${r}</dt><dd>${v}${sub ? `<small>${sub}</small>` : ''}</dd></div>`).join('')}</dl>`;
    const concluido = !!o.concluido_em;
    const outro = pr.partes.find(p => p !== pr.minha);
    const selo = pr.compartilhado ? `<span class="selo-compart">${icone('heart', 13)}${soLeitura() ? 'de vocês dois' : `com ${esc(outro?.nome || '')}`}</span>` : '';
    const barra = pr.compartilhado
      ? pr.partes.map(p => `<i class="${corDe(p.dono)}" style="width:${Math.max(0, Math.min(1, p.atual / alvo)) * 100}%"></i>`).join('')
      : `<i style="width:${pctv * 100}%"></i>`;
    const linhaPartes = pr.compartilhado ? `<ul class="obj-partes">${pr.partes.map(p => `<li><i class="${corDe(p.dono)}"></i><span>${esc(p.nome)}${p === pr.minha ? ' (você)' : ''}</span><b>${m(p.atual)}</b><small>${p.pct ? `${pctTxt(p.pct)} · ~${m(p.ritmo)}/mês` : 'sem porcentagem'}</small></li>`).join('')}</ul>` : '';
    return `<article class="cartao obj${feito ? ' feito' : ''}${concluido ? ' concluido' : ''}${pr.compartilhado ? ' compart' : ''}">
      <header class="obj-topo">
        <span class="obj-ic c${k % 5}">${icone(o.icone || 'pig-money', 20)}</span>
        <div class="obj-tit"><h3>${esc(o.nome)}</h3><small>${concluido ? 'concluído' : o.prazo ? `até ${nomeLongo(o.prazo)}${faltamM > 0 ? ` · faltam ${faltamM} ${faltamM === 1 ? 'mês' : 'meses'}` : faltamM === 0 ? ' · é este mês' : ''}` : 'sem prazo'}</small>${selo}</div>
        <button class="ic-btn peq" data-editar-obj="${o.id}" aria-label="Editar ${esc(o.nome)}">${icone('pencil', 18)}</button>
      </header>
      <div class="obj-valores"><b>${m(pr.atual)}</b><span>de ${m(alvo)}</span><em>${C.pct(pctv)}</em></div>
      <div class="obj-barra${pr.compartilhado ? ' dupla' : ''}">${barra}</div>
      ${linhaPartes}
      ${feito
        ? `<p class="obj-linha festa">${icone('confetti', 18)}Chegou lá!${concluido ? '' : ` <button class="link" data-concluir-obj="${o.id}">Marcar como concluído</button>`}</p>`
        : `${topicos}${aviso}`}
      <footer class="obj-acoes">
        ${!concluido && pr.minha ? `<button class="botao claro peq" data-guardar-obj="${o.id}" title="Somar ou tirar um valor à mão">${icone('pencil', 16)}Ajustar valor</button>` : ''}
        ${!feito ? `<button class="botao claro peq" data-simar-obj="${o.id}">${icone('calculator', 16)}Simular</button>` : ''}
      </footer>
    </article>`;
  }).join('') + `<button class="obj-novo" data-novo-obj>${icone('plus', 22)}<span>Novo objetivo</span></button>`;
}

// porcentagem proporcional ao que cada objetivo precisa por mês pra fechar no prazo (nos compartilhados, descontando a parte da outra pessoa)
async function dividirPeloQuePrecisa() {
  const P = ctx.P();
  const meus = P.objetivos.filter(o => !o.concluido_em && participa(o));
  const base = baseMensal().valor;
  if (!meus.length) return;
  if (!(base > 0)) { ctx.avisar('Defina a meta no plano de investimento primeiro'); return; }
  const i = taxaMes(cdiUsado(), pctSim());
  const precisa = meus.map(o => {
    const pr = progresso(o), alvo = Number(o.alvo);
    if (pr.atual >= alvo) return 0;
    if (!o.prazo) return null;
    const n = entre(hojeYm(), o.prazo) + 1;
    const total = n > 0 ? aporteParaPrazo(pr.atual, alvo, i, n, ctx.ui.sim.ir) : alvo - pr.atual;
    return Math.max(0, total - pr.partes.filter(p => p !== pr.minha).reduce((s, p) => s + p.ritmo, 0));
  });
  let pcts = precisa.map(v => (v == null ? null : (v / base) * 100));
  const comPrazo = pcts.filter(v => v != null).reduce((a, b) => a + b, 0);
  const semPrazo = pcts.filter(v => v == null).length;
  if (comPrazo > 100) pcts = pcts.map(v => (v == null ? 0 : (v / comPrazo) * 100));
  else { const resto = (100 - comPrazo) / Math.max(1, semPrazo); pcts = pcts.map(v => (v == null ? resto * 0.5 : v)); }
  const cima = pcts.map(v => Math.ceil(v * 10) / 10);
  pcts = cima.reduce((a, b) => a + b, 0) <= 100 ? cima : pcts.map(v => Math.floor(v * 10) / 10);
  const livre = Math.max(0, 100 - pcts.reduce((a, b) => a + b, 0));
  const linhas = meus.map((o, k) => `<tr><td>${esc(o.nome)}</td><td class="num">${pctTxt(minhaPct(o))}</td><td class="num"><b>${pctTxt(pcts[k])}</b></td><td class="num">${m(base * pcts[k] / 100)}/mês</td></tr>`).join('');
  const ok = await confirmar({
    titulo: 'Dividir pelo que cada um precisa?',
    corpo: `<table class="tab-div"><thead><tr><th>Objetivo</th><th class="num">Hoje</th><th class="num">Fica</th><th class="num">Por mês</th></tr></thead><tbody>${linhas}
      <tr class="livre"><td>Livre</td><td></td><td class="num"><b>${pctTxt(livre)}</b></td><td class="num">${m(base * livre / 100)}/mês</td></tr></tbody></table>
      <p class="dica">Base: ${m(base)} por mês de investimento. Objetivos sem prazo dividem o que sobra. A nova divisão vale a partir do próximo mês; o que já entrou fica guardado.</p>
      ${comPrazo > 100 ? `<p class="erro-dlg">Pra fechar todos os prazos seria preciso ${pctTxt(comPrazo)} do que você investe. Dividi proporcionalmente; algum prazo vai atrasar.</p>` : ''}`,
    ok: 'Aplicar divisão',
  });
  if (!ok) return;
  // quem muda de porcentagem guarda antes o que já tinha recebido
  const eu = ctx.P().dono, Pd = ctx.P().porDono?.[eu];
  for (const [k, o] of meus.entries()) {
    const pa = parteDe(o, eu), c = congelar(pa, Pd, pcts[k]);
    if (c.inicio === pa.inicio) continue;
    const url = pa.membro ? `/api/objetivos/${o.id}/membro` : `/api/objetivos/${o.id}`;
    await fetch(url, { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ inicial: c.inicial, inicio: c.inicio, pct: 0 }) });
  }
  await enviar('PUT', '/api/objetivos/divisao', { itens: meus.map((o, k) => ({ id: o.id, pct: pcts[k] })) });
}

function preencherPrazo(prazo) {
  const f = $('#form-obj'), ano0 = new Date().getFullYear();
  f.prazo_mes.innerHTML = C.MESES_LONGOS.map((n, k) => `<option value="${k + 1}">${n}</option>`).join('');
  f.prazo_ano.innerHTML = '<option value="">sem prazo</option>' + Array.from({ length: 31 }, (_, k) => `<option>${ano0 + k}</option>`).join('');
  if (prazo) { f.prazo_mes.value = Number(prazo.slice(5)); f.prazo_ano.value = prazo.slice(0, 4); } else { f.prazo_ano.value = ''; f.prazo_mes.value = 12; }
  prazoDeData();
}
function prazoLido() {
  const f = $('#form-obj');
  return f.prazo_ano.value ? ym(Number(f.prazo_ano.value), Number(f.prazo_mes.value)) : null;
}
function prazoDeData() {
  const f = $('#form-obj'), p = prazoLido();
  f.prazo_mes.disabled = !p;
  if (!p) { f.prazo_n.value = ''; return; }
  const n = entre(hojeYm(), p);
  if (n > 0 && n % 12 === 0) { f.prazo_n.value = n / 12; f.prazo_un.value = 'a'; } else { f.prazo_n.value = Math.max(0, n); f.prazo_un.value = 'm'; }
}
function prazoDeDistancia() {
  const f = $('#form-obj'), n = Number(f.prazo_n.value);
  if (!(n > 0)) { f.prazo_ano.value = ''; f.prazo_mes.disabled = true; return; }
  const p = somaYm(hojeYm(), f.prazo_un.value === 'a' ? n * 12 : n);
  if (Number(p.slice(0, 4)) > new Date().getFullYear() + 30) return;
  f.prazo_ano.value = p.slice(0, 4); f.prazo_mes.value = Number(p.slice(5)); f.prazo_mes.disabled = false;
}

function abrirObjetivo(id) {
  const P = ctx.P();
  const o = id ? P.objetivos.find(x => Number(x.id) === id) : null;
  const f = $('#form-obj'), d = $('#dlg-obj');
  const eu = P.dono;
  const pr = o ? progresso(o) : null;
  const minha = o ? parteDe(o, eu) : null;
  const dono = !o || o.dono === eu;
  f.dataset.id = id || '';
  $('#obj-titulo').textContent = o ? 'Editar objetivo' : 'Novo objetivo';
  f.nome.value = o?.nome || '';
  f.alvo.value = formatarCampo(o?.alvo);
  f.inicial.value = formatarCampo(minha?.inicial || null);
  const livre = Math.max(0, 100 - somaPct(o ? Number(o.id) : null));
  f.pct.value = minha ? formatarCampo(minha.pct) : formatarCampo(Math.min(livre, 20));
  const base = baseMensal().valor;
  const dicaPct = () => { const v = lerDinheiro(f.pct.value) || 0; $('#obj-pct-dica').textContent = `Livre pra dividir: ${pctTxt(livre)}.${base > 0 ? ` ${pctTxt(v)} de ${m(base)}/mês = ${m(base * v / 100)} por mês.` : ''}${minha && minha.pct && v !== minha.pct ? ' A nova porcentagem vale a partir do próximo mês; o que já entrou fica guardado.' : ''}`; };
  f.pct.oninput = dicaPct; dicaPct();
  $('#obj-pct-rot').firstChild.textContent = pr?.compartilhado ? 'A sua parte: quanto de cada investimento seu vai pra ele ' : 'Quanto de cada investimento vai pra ele ';
  // compartilhar: só quem criou e com a conta de casal vinculada
  const podeCompartilhar = dono && temParceiro();
  $('#obj-compart-rot').hidden = !podeCompartilhar;
  f.compartilhar.checked = !!pr?.compartilhado;
  $('#obj-compart-nome').textContent = nomeParceiro();
  const outro = pr?.partes.find(p => p.dono !== eu);
  $('#obj-outro').hidden = !outro;
  if (outro) $('#obj-outro').innerHTML = `<b>${esc(outro.nome)}</b> coloca ${outro.pct ? `${pctTxt(outro.pct)} do que investe (~${m(outro.ritmo)}/mês)` : 'nada por enquanto (define na própria conta)'} e já tem ${m(outro.atual)} nele.`;
  preencherPrazo(o?.prazo || null);
  const ic = ICONES_OBJ.includes(o?.icone) ? o.icone : 'pig-money';
  $('#obj-icones').innerHTML = ICONES_OBJ.map(n => `<button type="button" class="${n === ic ? 'ativo' : ''}" data-icone-obj="${n}" aria-label="${n}">${icone(n, 20)}</button>`).join('');
  $('#obj-excluir').hidden = !o || !dono;
  erroDlg(d, '');
  d.showModal();
  f.nome.focus();
}
async function salvarObjetivo() {
  const f = $('#form-obj'), id = f.dataset.id, d = $('#dlg-obj');
  const P = ctx.P(), eu = P.dono;
  const o = id ? P.objetivos.find(x => String(x.id) === id) : null;
  const dono = !o || o.dono === eu;
  const minha = o ? parteDe(o, eu) : null;
  const pct = lerDinheiro(f.pct.value) || 0, inicial = lerDinheiro(f.inicial.value) ?? 0;
  const comum = { nome: f.nome.value.trim(), alvo: lerDinheiro(f.alvo.value), prazo: prazoLido(), icone: $('#obj-icones .ativo')?.dataset.iconeObj || 'pig-money', fonte: 'manual' };
  if (!comum.nome) { erroDlg(d, 'Dê um nome ao objetivo'); f.nome.focus(); return; }
  if (!(comum.alvo > 0)) { erroDlg(d, 'Quanto vocês querem juntar?'); f.alvo.focus(); return; }
  if (comum.prazo && comum.prazo < hojeYm()) { erroDlg(d, 'O prazo não pode ser um mês que já passou'); return; }
  const livre = 100 - somaPct(o ? Number(o.id) : null);
  if (pct > livre + 0.05) { erroDlg(d, `Só sobram ${pctTxt(Math.max(0, livre))} livres. Diminua a de outro objetivo ou use "Dividir pelo que cada um precisa".`); f.pct.focus(); return; }
  const parte = minha ? congelar(minha, P.porDono?.[eu], pct, inicial) : { pct, inicial, inicio: hojeYm() };
  let ok;
  if (!o) {
    ok = await enviar('POST', '/api/objetivos', { ...comum, ...parte }, d, false);
    if (ok && f.compartilhar.checked && temParceiro()) await enviar('PUT', `/api/objetivos/${ok.id}/compartilhar`, { ativo: true }, d);
    else if (ok) await enviar(null);
  } else if (dono) {
    ok = await enviar('PUT', `/api/objetivos/${id}`, { ...comum, ...parte }, d, false);
    const estava = progresso(o).compartilhado;
    if (ok && temParceiro() && f.compartilhar.checked !== estava) {
      if (estava && !(await confirmar({ titulo: 'Parar de compartilhar?', corpo: `A parte de ${esc(nomeParceiro())} sai desse objetivo.`, ok: 'Parar', perigo: true }))) { await enviar(null); d.close(); return; }
      await enviar('PUT', `/api/objetivos/${id}/compartilhar`, { ativo: f.compartilhar.checked }, d);
    } else if (ok) await enviar(null);
  } else {
    // objetivo da outra pessoa: aqui muda o comum e a minha parte
    ok = await enviar('PUT', `/api/objetivos/${id}`, comum, d, false);
    if (ok) ok = await enviar('PUT', `/api/objetivos/${id}/membro`, parte, d);
  }
  if (ok) d.close();
}
async function excluirObjetivo() {
  const id = $('#form-obj').dataset.id;
  const o = ctx.P().objetivos.find(x => String(x.id) === id);
  if (!id || !(await confirmar({ titulo: 'Excluir esse objetivo?', corpo: `"${esc(o?.nome || '')}" e os ajustes feitos nele somem${progresso(o).compartilhado ? `, pros dois (${esc(nomeEu())} e ${esc(nomeParceiro())})` : ''}.`, ok: 'Excluir', perigo: true }))) return;
  if (await enviar('DELETE', `/api/objetivos/${id}`, null, $('#dlg-obj'))) $('#dlg-obj').close();
}
async function concluir(id) {
  await enviar('PUT', `/api/objetivos/${id}`, { concluido_em: new Date().toISOString() });
}

function abrirGuardar(id) {
  const o = ctx.P().objetivos.find(x => Number(x.id) === id);
  const d = $('#dlg-guardar');
  d.dataset.id = id;
  $('#guardar-titulo').textContent = `Ajustar ${o.nome}`;
  const f = $('#form-guardar');
  f.valor.value = ''; f.mes.value = hojeYm(); f.nota.value = '';
  const movs = ctx.P().movs.filter(x => Number(x.objetivo_id) === id).slice().reverse();
  $('#guardar-lista').innerHTML = movs.length
    ? movs.map(x => `<li><span>${nomeYm(x.mes)}${x.nota ? ` · ${esc(x.nota)}` : ''}</span><b class="${x.valor < 0 ? 'neg' : ''}">${m(x.valor)}</b><button type="button" class="ic-btn peq" data-apagar-mov="${x.id}" aria-label="Apagar">${icone('trash', 16)}</button></li>`).join('')
    : '<li class="vazio">Nenhum ajuste. Use pra somar um valor extra (ex.: 13º) ou tirar (valor negativo).</li>';
  erroDlg(d, '');
  d.showModal();
  f.valor.focus();
}
async function salvarGuardar() {
  const d = $('#dlg-guardar'), f = $('#form-guardar');
  const valor = lerDinheiro(f.valor.value);
  if (!valor) { erroDlg(d, 'Qual o valor do ajuste?'); return; }
  if (await enviar('POST', `/api/objetivos/${d.dataset.id}/movs`, { valor, mes: f.mes.value || hojeYm(), nota: f.nota.value.trim() }, d)) d.close();
}
async function apagarMov(id) {
  if (await enviar('DELETE', `/api/objetivos/movs/${id}`, null, $('#dlg-guardar'))) abrirGuardar(Number($('#dlg-guardar').dataset.id));
}

// manda pro servidor; o erro aparece dentro do diálogo aberto, não só no aviso de rodapé
// manda pro servidor; o erro aparece dentro do diálogo aberto, não só no aviso de rodapé
// recarregar=false deixa pra recarregar depois (quando vêm várias chamadas seguidas); metodo null só recarrega
async function enviar(metodo, url, corpo, dlg, recarregar = true) {
  try {
    let c = { ok: true };
    if (metodo) {
      ctx.avisar('Salvando…');
      const r = await fetch(url, { method: metodo, credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined });
      c = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(c.erro || `erro ${r.status}`);
    }
    if (recarregar) {
      await ctx.recarregar();
      ctx.avisar('Salvo');
      mostrarObjetivos();
    }
    return c || true;
  } catch (e) {
    if (dlg?.open) erroDlg(dlg, `Não salvou: ${e.message}`);
    ctx.avisar(`Não salvou: ${e.message}`);
    return false;
  }
}

// ---------- simulador ----------
const cdiUsado = () => (ctx.ui.sim.cdi > 0 ? ctx.ui.sim.cdi : cdiInfo.cdi);
const pctSim = () => (ctx.ui.sim.pct > 0 ? ctx.ui.sim.pct : pctCdi());

function desenharSimulador() {
  const s = ctx.ui.sim, P = ctx.P();
  const f = $('#simulador');
  const pode = el => el !== document.activeElement;
  if (pode(f.ini)) f.ini.value = formatarCampo(s.ini ?? Math.round(C.saldos(P).investimento));
  if (pode(f.aporte)) f.aporte.value = formatarCampo(s.aporte ?? sugestaoAporte());
  if (pode(f.pct)) f.pct.value = formatarCampo(pctSim());
  if (pode(f.alvo)) f.alvo.value = formatarCampo(s.alvo);
  if (pode(f.prazo)) f.prazo.value = s.prazo;
  if (pode(f.ate)) f.ate.value = s.ate || somaYm(hojeYm(), 24);
  f.ate.min = somaYm(hojeYm(), 1);
  f.un.value = s.un;
  if (pode(f.cdi)) f.cdi.value = s.cdi ? formatarCampo(s.cdi) : '';
  f.cdi.placeholder = cdiInfo.cdi ? formatarCampo(cdiInfo.cdi) : 'ex.: 14,9';
  f.ir.checked = !!s.ir;
  $('#sim-cdi-info').innerHTML = cdiInfo.cdi
    ? `CDI hoje <b>${formatarCampo(cdiInfo.cdi)}% ao ano</b> · ${esc(cdiInfo.fonte || 'Banco Central')}${cdiInfo.data ? `, ${esc(cdiInfo.data)}` : ''}${cdiInfo.antigo ? ' (último que consegui buscar)' : ''} · atualiza sozinho`
    : 'Não consegui buscar o CDI agora. Digite a taxa no campo "CDI ao ano".';
  simular();
  desenharSalvas();
}
function sugestaoAporte() {
  const P = ctx.P(), metas = P.plano.filter(p => Number(p.ano) === P.ano).map(p => Number(p.meta));
  if (metas.length) return Math.round(metas.reduce((a, b) => a + b, 0) / metas.length);
  return 500;
}
function lerSimulador() {
  const f = $('#simulador'), s = ctx.ui.sim;
  s.ini = lerDinheiro(f.ini.value) ?? 0;
  s.aporte = lerDinheiro(f.aporte.value) ?? 0;
  const pct = lerDinheiro(f.pct.value);
  s.pct = pct && pct !== pctCdi() ? pct : null;
  s.alvo = lerDinheiro(f.alvo.value) || 0;
  s.prazo = Math.max(1, Math.min(600, Number(f.prazo.value) || 1));
  s.un = f.un.value;
  s.ate = /^\d{4}-\d{2}$/.test(f.ate.value) ? f.ate.value : s.ate;
  s.cdi = lerDinheiro(f.cdi.value) || null;
  s.ir = f.ir.checked;
  ctx.guardar();
  simular();
}
function simularObjetivo(id) {
  const o = ctx.P().objetivos.find(x => Number(x.id) === id);
  const pr = progresso(o), s = ctx.ui.sim;
  s.modo = 'alvo'; s.alvo = Number(o.alvo); s.ini = Math.round(pr.atual * 100) / 100;
  if (o.prazo) { const n = entre(hojeYm(), o.prazo) + 1; if (n > 0) s.aporte = aporteParaPrazo(pr.atual, Number(o.alvo), taxaMes(cdiUsado(), pctSim()), n, s.ir); }
  ctx.guardar();
  desenharSimulador();
  $('#sim-cartao').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function simular() {
  const s = ctx.ui.sim;
  for (const b of $$('[data-sim-modo]')) b.classList.toggle('ativo', b.dataset.simModo === s.modo);
  $('#sim-alvo-rot').hidden = s.modo === 'tempo';
  $('#sim-prazo-rot').hidden = s.modo !== 'tempo';
  $('#sim-ate-rot').hidden = s.modo !== 'aporte';
  $('#sim-aporte-rot').hidden = s.modo === 'aporte';
  const cdi = cdiUsado(), pct = pctSim();
  const i = taxaMes(cdi, pct);
  const ini = s.ini ?? Math.round(C.saldos(ctx.P()).investimento);
  let aporte = s.aporte ?? sugestaoAporte();
  const base = hojeYm();
  let n, texto;
  if (s.modo === 'aporte') {
    // quanto pôr por mês pra ter o valor no mês escolhido (contando o mês atual até o mês do objetivo)
    const ate = s.ate || somaYm(base, 24);
    n = Math.max(1, entre(base, ate));
    aporte = Math.ceil(aporteParaPrazo(ini, s.alvo, i, n, s.ir));
    texto = !s.alvo ? 'Diga quanto quer ter e até quando.'
      : aporte <= 0 ? `Só com o que já tem, rendendo, você chega em <b>${m(s.alvo)}</b> até <b>${nomeLongo(ate)}</b>. Não precisa pôr mais nada.`
        : `Pra ter <b>${m(s.alvo)}</b> em <b>${nomeLongo(ate)}</b>, invista <b>${m(aporte)} por mês</b> durante ${duracao(n)}.`;
  } else if (s.modo === 'alvo') {
    n = mesesAte(ini, aporte, i, s.alvo, s.ir);
    if (n == null) texto = `Com ${m(aporte)} por mês não chega em ${m(s.alvo)} nos próximos 50 anos.`;
    else if (n === 0) texto = `Você já tem ${m(s.alvo)}.`;
    else texto = `Chega em <b>${m(s.alvo)}</b> em <b>${duracao(n)}</b>, lá por <b>${nomeLongo(somaYm(base, n))}</b>.`;
  } else {
    n = s.un === 'a' ? s.prazo * 12 : s.prazo;
  }
  const meses = Math.max(1, Math.min(n || 120, 600));
  const pts = projetar(ini, aporte, i, meses, s.ir);
  const fim = pts.at(-1);
  if (s.modo === 'tempo') texto = `Em <b>${duracao(n)}</b> (${nomeLongo(somaYm(base, n))}) você teria <b>${m(fim.liquido)}</b>${s.ir ? ' já sem o IR' : ''}.`;
  const juros = fim.liquido - fim.posto;
  $('#sim-resultado').innerHTML = `<p class="sim-frase">${texto}</p>
    <div class="sim-partes">
      <span><i class="ponto" style="background:#7fb6ff"></i>Você coloca <b>${m(fim.posto)}</b></span>
      <span><i class="ponto" style="background:#57d68d"></i>O rendimento põe <b>${m(Math.max(0, juros))}</b>${fim.liquido > 0 ? ` (${C.pct(Math.max(0, juros) / fim.liquido)} do total)` : ''}</span>
      ${cdi ? `<span class="suave">${formatarCampo(pct)}% do CDI = ${formatarCampo(Math.round(((1 + i) ** 12 - 1) * 10000) / 100)}% ao ano${s.ir ? ', IR pela tabela da renda fixa (aproximado)' : ', sem IR'}</span>` : '<span class="neg">Sem a taxa do CDI a conta fica sem rendimento</span>'}
    </div>`;
  const g = ctx.grafico('sim-grafico');
  if (!g) return;
  const passo = Math.max(1, Math.ceil(pts.length / 60));
  const amostra = pts.filter((p, k) => k % passo === 0 || k === pts.length - 1);
  g.setOption({
    textStyle: { fontFamily: '-apple-system, "Segoe UI", Roboto, system-ui, sans-serif', color: cssv('--n-texto2') }, animationDuration: 300,
    grid: { left: 6, right: 26, top: 16, bottom: 4, containLabel: true },
    tooltip: oculto() ? { show: false } : { trigger: 'axis', backgroundColor: cssv('--n-sup3'), borderColor: 'rgba(255,255,255,.12)', textStyle: { color: cssv('--n-texto') }, valueFormatter: v => C.moeda(v) },
    xAxis: { type: 'category', boundaryGap: false, data: amostra.map(p => nomeYm(somaYm(base, p.k))), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: cssv('--n-texto2') } },
    yAxis: { type: 'value', splitNumber: 3, axisLabel: { color: cssv('--n-texto2'), formatter: v => (v >= 1e6 ? `${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : v >= 1000 ? `${Math.round(v / 1000)} mil` : v) }, splitLine: { lineStyle: { color: 'rgba(255,255,255,.07)' } } },
    series: [
      { name: 'Total', type: 'line', smooth: true, symbol: 'none', data: amostra.map(p => Math.round(p.liquido)), lineStyle: { color: '#57d68d', width: 2.5 }, areaStyle: { color: 'rgba(87,214,141,.14)' },
        markLine: s.modo !== 'tempo' && s.alvo ? { silent: true, symbol: 'none', lineStyle: { color: '#ffd966', type: 'dashed' }, label: { color: '#ffd966', formatter: 'objetivo', position: 'insideEndTop' }, data: [{ yAxis: s.alvo }] } : undefined },
      { name: 'Você colocou', type: 'line', smooth: true, symbol: 'none', data: amostra.map(p => Math.round(p.posto)), lineStyle: { color: '#7fb6ff', width: 2 }, areaStyle: { color: 'rgba(127,182,255,.10)' } },
    ],
  }, true);
}
// ---------- cenários salvos ----------
function resultadoDe(p) {
  const i = taxaMes(p.cdi > 0 ? p.cdi : cdiInfo.cdi, p.pct > 0 ? p.pct : pctCdi());
  const ini = p.ini ?? 0, aporte = p.aporte ?? 0;
  if (p.modo === 'aporte') {
    const ate = p.ate || somaYm(hojeYm(), 24), n = Math.max(1, entre(hojeYm(), ate));
    return `${m(Math.max(0, Math.ceil(aporteParaPrazo(ini, p.alvo, i, n, p.ir))))}/mês pra ${m(p.alvo)} em ${nomeLongo(ate)}`;
  }
  if (p.modo === 'tempo') {
    const n = p.un === 'a' ? p.prazo * 12 : p.prazo;
    return `${m(projetar(ini, aporte, i, Math.max(1, Math.min(600, n)), p.ir).at(-1).liquido)} em ${duracao(n)}`;
  }
  const n = mesesAte(ini, aporte, i, p.alvo, p.ir);
  return n == null ? `não chega em ${m(p.alvo)}` : n === 0 ? `já tem ${m(p.alvo)}` : `${m(p.alvo)} em ${nomeLongo(somaYm(hojeYm(), n))}`;
}
function desenharSalvas() {
  const l = ctx.P().simulacoes || [];
  $('#sim-salvas').hidden = !l.length;
  // os do casal aparecem juntos, com quem criou; só quem criou apaga
  const eu = conta.info?.eu?.dono, casal = temParceiro();
  $('#sim-salvas').innerHTML = l.length ? `<h3>Cenários salvos</h3><ul>${l.map(x => `<li>
      <button class="sim-cen" data-sim-abrir="${x.id}"><b>${esc(x.nome)}${casal && x.dono ? ` <span class="etq quem">${esc(x.dono === eu ? nomeEu() : nomeDoDono(x.dono))}</span>` : ''}</b>
        <small>${m(x.params.ini ?? 0)} + ${m(x.params.aporte ?? 0)}/mês · ${formatarCampo(x.params.pct > 0 ? x.params.pct : pctCdi())}% do CDI</small>
        <span>${resultadoDe(x.params)}</span></button>
      <button class="ic-btn peq" data-sim-apagar="${x.id}" aria-label="Apagar cenário">${icone('trash', 16)}</button></li>`).join('')}</ul>` : '';
}
async function salvarCenario() {
  const nome = await confirmar({ titulo: 'Salvar cenário', corpo: '<p class="dica">Fica guardado aqui pra comparar com outros e abrir de novo depois.</p>', ok: 'Salvar', campo: { rotulo: 'Nome do cenário', placeholder: 'Ex.: casa investindo R$ 3 mil por mês' } });
  if (!nome) return;
  const s = ctx.ui.sim;
  const params = { ...s, ini: s.ini ?? Math.round(C.saldos(ctx.P()).investimento), aporte: s.aporte ?? sugestaoAporte(), pct: pctSim() };
  await enviar('POST', '/api/simulacoes', { nome, params });
}
function abrirCenario(id) {
  const x = (ctx.P().simulacoes || []).find(y => Number(y.id) === id);
  if (!x) return;
  ctx.ui.sim = { ...ctx.ui.sim, ...x.params };
  ctx.guardar();
  desenharSimulador();
  $('#sim-cartao').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function apagarCenario(id) {
  const x = (ctx.P().simulacoes || []).find(y => Number(y.id) === id);
  if (!(await confirmar({ titulo: 'Apagar cenário?', corpo: esc(x?.nome || ''), ok: 'Apagar', perigo: true }))) return;
  await enviar('DELETE', `/api/simulacoes/${id}`);
}

function duracao(n) {
  const a = Math.floor(n / 12), r = n % 12;
  const pa = a ? `${a} ${a === 1 ? 'ano' : 'anos'}` : '';
  const pm = r ? `${r} ${r === 1 ? 'mês' : 'meses'}` : '';
  return [pa, pm].filter(Boolean).join(' e ') || 'menos de um mês';
}
