// Cards do painel como widgets: segurar (ou botão direito) abre o menu; no modo "Editar widgets"
// dá pra arrastar pra mudar de lugar, trocar o tamanho, remover e trazer de volta. Gráficos abrem em tela cheia
import { icone } from './icones.js';
import { abrirCamada, fecharCamada } from './voltar.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export const WIDGETS = {
  patrimonio: { nome: 'Saldos e patrimônio', tam: 'g' },
  receita: { nome: 'Receitas', tam: 'p' },
  despesa: { nome: 'Despesas', tam: 'p' },
  economia: { nome: 'Economia', tam: 'p', tamCelular: 'g' },
  cartoes: { nome: 'Cartões de crédito', tam: 'g' },
  limite: { nome: 'Limite de gastos', tam: 'm' },
  distrib: { nome: 'Para onde foi o dinheiro', tam: 'm' },
  evolucao: { nome: 'Despesas mês a mês', tam: 'm', grafico: 'ng-evolucao' },
  fluxo: { nome: 'Receita, despesa e economia', tam: 'g', grafico: 'ng-fluxo' },
  aportes: { nome: 'Investimentos', tam: 'g', grafico: 'ng-aportes' },
};
const TAMANHOS = [['p', 'Pequeno'], ['m', 'Médio'], ['g', 'Grande']];
const celular = () => matchMedia('(max-width:760px), (max-height:430px) and (max-width:950px)').matches;
// no celular tudo que não é gráfico só tem dois tamanhos que mudam algo: meia largura ou largura toda.
// Nos gráficos o tamanho vira a altura
function tamanhosDe(k) {
  if (!celular()) return TAMANHOS;
  return WIDGETS[k].grafico ? [['p', 'Baixo'], ['m', 'Médio'], ['g', 'Alto']] : [['p', 'Meia largura'], ['g', 'Largura toda']];
}

let ctx = null;
const estado = () => {
  const w = (ctx.ui.widgets ||= {});
  w.ordem = (w.ordem || []).filter(k => WIDGETS[k]);
  for (const k of Object.keys(WIDGETS)) if (!w.ordem.includes(k)) w.ordem.push(k);
  // uma vez só: o card de cartões vai pra logo depois da Economia, em largura toda
  if (!w.cartoesNoLugar) {
    w.ordem = w.ordem.filter(k => k !== 'cartoes');
    w.ordem.splice(w.ordem.indexOf('economia') + 1, 0, 'cartoes');
    if (w.tam) delete w.tam.cartoes;
    w.cartoesNoLugar = true;
  }
  w.tam ||= {};
  w.ocultos = (w.ocultos || []).filter(k => WIDGETS[k]);
  return w;
};
const tamDe = k => {
  // no celular a Economia fica sozinha na linha (Receitas e Despesas dividem a de cima), então começa inteira
  const t = estado().tam[k] || (celular() && WIDGETS[k].tamCelular) || WIDGETS[k].tam;
  return tamanhosDe(k).some(x => x[0] === t) ? t : 'g';
};

export function iniciarWidgets(c) {
  ctx = c;
  const grade = $('.grade-painel');
  aplicar();

  // segurar o dedo / botão direito abre o menu do widget
  let timer = null, inicio = null, alvo = null, disparou = false;
  grade.addEventListener('pointerdown', e => {
    const w = e.target.closest('[data-widget]');
    if (!w || editando() || e.button !== 0 || e.pointerType === 'mouse') return;
    inicio = [e.clientX, e.clientY]; alvo = w; disparou = false;
    timer = setTimeout(() => { timer = null; disparou = true; navigator.vibrate?.(15); getSelection()?.removeAllRanges(); abrirMenu(alvo, ...inicio); }, 520);
  });
  const cancelar = () => { clearTimeout(timer); timer = null; };
  grade.addEventListener('pointermove', e => { if (timer && Math.hypot(e.clientX - inicio[0], e.clientY - inicio[1]) > 8) cancelar(); });
  // o gráfico mostra a dica dele ao soltar o dedo; depois de segurar, só o menu fica
  grade.addEventListener('pointerup', () => { cancelar(); if (disparou) { disparou = false; setTimeout(() => ctx.esconderDicas?.(), 60); } });
  grade.addEventListener('pointercancel', cancelar);
  grade.addEventListener('contextmenu', e => {
    const w = e.target.closest('[data-widget]');
    if (!w) return;
    e.preventDefault();
    if (!editando()) abrirMenu(w, e.clientX, e.clientY);
  });

  document.addEventListener('click', e => {
    const m = $('#menu-widget');
    const acao = e.target.closest('[data-w-acao]');
    if (acao) {
      const k = m.dataset.widget, a = acao.dataset.wAcao;
      fecharMenu();
      if (a === 'cheia') telaCheia(k);
      else if (a === 'editar') entrarEdicao();
      else if (a === 'remover') remover(k);
      else if (a === 'olho') ctx.alternarOlho();
      else if (a.startsWith('tam-')) mudarTam(k, a.slice(4));
      return;
    }
    // o clique que vem logo depois de soltar o dedo não pode fechar o menu
    if (!m.hidden && !e.target.closest('#menu-widget') && Date.now() - abertoEm > 450) fecharMenu();
    const rem = e.target.closest('[data-w-remover]');
    if (rem) { remover(rem.dataset.wRemover); return; }
    const tam = e.target.closest('[data-w-tam]');
    if (tam) { const k = tam.dataset.wTam, ts = tamanhosDe(k), i = ts.findIndex(t => t[0] === tamDe(k)); mudarTam(k, ts[(i + 1) % ts.length][0]); return; }
    if (e.target.closest('[data-w-pronto]')) sairEdicao();
    if (e.target.closest('[data-w-padrao]')) { ctx.ui.widgets = {}; ctx.guardar(); aplicar(); ctx.desenhar(); }
    const vol = e.target.closest('[data-w-voltar]');
    if (vol) { const w = estado(); w.ocultos = w.ocultos.filter(x => x !== vol.dataset.wVoltar); ctx.guardar(); aplicar(); ctx.desenhar(); }
    if (e.target.closest('[data-fechar-cheia]')) fecharCheia();
  });
  addEventListener('keydown', e => { if (e.key === 'Escape') { fecharMenu(); fecharCheia(); if (editando()) sairEdicao(); } });
  arrastar(grade);
}

const editando = () => document.body.classList.contains('editando-widgets');

// ordem, tamanho e quem está escondido
export function aplicar() {
  const w = estado();
  for (const el of $$('.grade-painel > [data-widget]')) {
    const k = el.dataset.widget;
    el.style.order = w.ordem.indexOf(k);
    el.classList.remove('w-p', 'w-m', 'w-g');
    el.classList.add(`w-${tamDe(k)}`);
    el.classList.toggle('w-graf', !!WIDGETS[k].grafico);
    // o admin pode esconder um cartão só pra uma conta (flags.esconder)
    el.hidden = w.ocultos.includes(k) || (window.FLAGS?.esconder || []).includes(k);
    if (!$('.w-ctrl', el)) el.insertAdjacentHTML('afterbegin', `<button class="w-ctrl w-rem" data-w-remover="${k}" aria-label="Remover ${WIDGETS[k].nome}">${icone('minus', 16)}</button><button class="w-ctrl w-tam" data-w-tam="${k}" aria-label="Mudar o tamanho">${icone('arrows-diagonal', 16)}</button>`);
  }
  const barra = $('#barra-widgets');
  if (barra) {
    $('#w-ocultos').innerHTML = w.ocultos.length
      ? `<span>Escondidos:</span>${w.ocultos.map(k => `<button class="chip" data-w-voltar="${k}">${icone('plus', 14)}${WIDGETS[k].nome}</button>`).join('')}`
      : '<span>Segure e arraste pra mudar de lugar. O canto muda o tamanho.</span>';
  }
}

let abertoEm = 0;
function abrirMenu(el, x, y) {
  abertoEm = Date.now();
  document.body.classList.add('menu-aberto');
  ctx.esconderDicas?.();
  abrirCamada('menu-widget', fecharMenu);
  const k = el.dataset.widget, m = $('#menu-widget');
  m.dataset.widget = k;
  const t = tamDe(k);
  m.innerHTML = `${WIDGETS[k].grafico ? `<button data-w-acao="cheia">${icone('arrows-maximize', 18)}Tela cheia</button>` : ''}
    <button data-w-acao="olho">${icone(ctx.ui.olho ? 'eye-off' : 'eye', 18)}${ctx.ui.olho ? 'Esconder valores' : 'Mostrar valores'}</button>
    <button data-w-acao="editar">${icone('pencil', 18)}Editar widgets</button>
    <button data-w-acao="remover" class="perigo">${icone('trash', 18)}Remover</button>
    <div class="mw-tam">${tamanhosDe(k).map(([v, n]) => `<button data-w-acao="tam-${v}" class="${v === t ? 'ativo' : ''}" title="${n}">${celular() ? n : n[0]}</button>`).join('')}</div>`;
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = `${Math.max(8, Math.min(x, innerWidth - r.width - 8))}px`;
  m.style.top = `${Math.max(8, Math.min(y, innerHeight - r.height - 8))}px`;
}
export function fecharMenu() { const m = $('#menu-widget'); if (m) m.hidden = true; document.body.classList.remove('menu-aberto'); fecharCamada('menu-widget'); }

function remover(k) {
  const w = estado();
  if (!w.ocultos.includes(k)) w.ocultos.push(k);
  ctx.guardar(); aplicar();
  ctx.avisar(`"${WIDGETS[k].nome}" removido. Dá pra trazer de volta em Editar widgets.`);
}
function mudarTam(k, t) {
  estado().tam[k] = t;
  ctx.guardar(); aplicar();
  requestAnimationFrame(() => ctx.redimensionar());
}

function entrarEdicao() {
  document.body.classList.add('editando-widgets');
  $('#barra-widgets').hidden = false;
  aplicar();
}
function sairEdicao() {
  document.body.classList.remove('editando-widgets');
  $('#barra-widgets').hidden = true;
  ctx.redimensionar();
}

// arrastar no modo edição: o card acompanha o dedo e os outros abrem espaço
function arrastar(grade) {
  let arrastado = null, ponto = null, id = null;
  grade.addEventListener('pointerdown', e => {
    if (!editando() || e.target.closest('.w-ctrl')) return;
    const el = e.target.closest('[data-widget]');
    if (!el) return;
    e.preventDefault();
    arrastado = el; ponto = [e.clientX, e.clientY]; id = e.pointerId;
    el.setPointerCapture(id);
    el.classList.add('arrastando');
  });
  grade.addEventListener('pointermove', e => {
    if (!arrastado || e.pointerId !== id) return;
    arrastado.style.transform = `translate(${e.clientX - ponto[0]}px, ${e.clientY - ponto[1]}px)`;
    arrastado.style.pointerEvents = 'none';
    const sob = document.elementFromPoint(e.clientX, e.clientY)?.closest('.grade-painel > [data-widget]');
    arrastado.style.pointerEvents = '';
    if (!sob || sob === arrastado) return;
    const w = estado(), a = arrastado.dataset.widget, b = sob.dataset.widget;
    const antes = arrastado.getBoundingClientRect();
    const ia = w.ordem.indexOf(a), ib = w.ordem.indexOf(b);
    w.ordem.splice(ia, 1);
    const nb = w.ordem.indexOf(b);
    w.ordem.splice(ia < ib ? nb + 1 : nb, 0, a);
    // o card muda de lugar; corrige o deslocamento pra ele continuar debaixo do dedo
    aplicar();
    const depois = arrastado.getBoundingClientRect();
    ponto = [ponto[0] + (depois.left - antes.left), ponto[1] + (depois.top - antes.top)];
    arrastado.style.transform = `translate(${e.clientX - ponto[0]}px, ${e.clientY - ponto[1]}px)`;
  });
  const soltar = e => {
    if (!arrastado || e.pointerId !== id) return;
    arrastado.classList.remove('arrastando');
    arrastado.style.transform = '';
    arrastado = null;
    ctx.guardar();
    ctx.redimensionar();
  };
  grade.addEventListener('pointerup', soltar);
  grade.addEventListener('pointercancel', soltar);
}

// ---------- tela cheia (só gráficos) ----------
let grandao = null;
function telaCheia(k) {
  const g = ctx.instancia(WIDGETS[k].grafico);
  if (!g) return;
  const t = $('#tela-cheia');
  $('#tc-titulo').textContent = WIDGETS[k].nome;
  t.hidden = false;
  document.body.classList.add('com-tela-cheia');
  abrirCamada('tela-cheia', fecharCheia);
  const op = g.getOption();
  grandao?.dispose();
  grandao = echarts.init($('#tc-graf'));
  // mesmos dados, com espaço pra ler os rótulos
  grandao.setOption({ ...op, grid: (op.grid || []).map(x => ({ ...x, left: 16, right: 24, bottom: 16 })), animationDuration: 300 }, true);
  requestAnimationFrame(() => grandao.resize());
}
function fecharCheia() {
  const t = $('#tela-cheia');
  if (!t || t.hidden) return;
  t.hidden = true;
  fecharCamada('tela-cheia');
  document.body.classList.remove('com-tela-cheia');
  grandao?.dispose(); grandao = null;
}
addEventListener('resize', () => grandao?.resize());
