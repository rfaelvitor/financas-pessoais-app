// Visual novo do painel e do comparativo. Os números seguem o Power BI; o jeito de mostrar é de app
import * as C from './calc.js';
import { icone } from './icones.js';
import { abrirCamada, fecharCamada } from './voltar.js';
import { iniciarCarteira, desenharInvestido, desenharCartoes } from './carteira.js';
import { buscarCdi, cdiInfo, taxaMes, pctCdi, progresso, metaPlanoMeses, metaPlano } from './objetivos.js';
import { lerDinheiro, formatarCampo } from './campos.js';
import { alheio, borrao, valorBorrado, nomeEu, conta } from './contas.js';
import { iniciarFixas, carregarFixas, faltamNoMes, fixasCarregadas, sugestoesFixas } from './fixas.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// as cores que mudam com o tema são lidas na hora de desenhar
export const cssv = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
export const COR = { receita: '#57d68d', despesa: '#ff8577', economia: '#ffd966', meta: '#7fb6ff', investe: '#57d68d', resgate: '#ff8577', get anterior() { return cssv('--n-texto3'); }, get texto() { return cssv('--n-texto2'); }, linha: 'rgba(255,255,255,.07)' };
const FONTE = '-apple-system, "Segoe UI Variable Text", "Segoe UI", Roboto, system-ui, sans-serif';
export const ESCONDIDO = 'R$ ••••';
let ctx = null;

// o olho esconde todo valor em dinheiro do app; os gráficos ficam embaçados
export const oculto = () => !!ctx && !ctx.ui.olho;
export const m = v => (oculto() ? ESCONDIDO : C.moeda(v));
const ym = (a, mes) => `${a}-${String(mes).padStart(2, '0')}`;

export function iniciarNovo(c) {
  iniciarCarteira({ P: () => ctx.P(), m, esc, oculto, logoBanco });
  iniciarFixas({ m, esc, avisar: (...a) => ctx.avisar?.(...a), linhas: () => Object.values(ctx.P()?.linhas || {}).flat() });
  ctx = c;
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-seg]');
    if (t) { ctx.ui[t.dataset.seg] = t.dataset.valor; ctx.guardar(); ctx.desenhar(); return; }
    const linha = e.target.closest('[data-xcat]');
    if (linha) {
      const f = ctx.filtros();
      f.xcat = f.xcat === linha.dataset.xcat ? null : linha.dataset.xcat;
      f.xmes = null;
      ctx.desenhar();
      return;
    }
    const tira = e.target.closest('[data-tirar]');
    if (tira) { tirarFiltro(tira.dataset.tirar); return; }
    const per = e.target.closest('[data-abrir-periodo]');
    if (per) { abrir('folha-periodo', per); return; }
    if (e.target.closest('[data-abrir-filtros]')) abrir('folha');
    else if (e.target.closest('[data-fechar-folha]') || e.target.classList.contains('folha-fundo')) fecharFolhas();
  });

  // período: os meses que quiser dentro de um ano
  $('#folha-periodo').addEventListener('click', e => {
    const f = ctx.filtros();
    const ano = anoPeriodo();
    const bm = e.target.closest('[data-p-mes]'), ba = e.target.closest('[data-p-ano]'), bt = e.target.closest('[data-p-atalho]');
    if (bm) {
      const s = new Set(mesesSel());
      s.has(bm.dataset.pMes) ? s.delete(bm.dataset.pMes) : s.add(bm.dataset.pMes);
      definirMeses(s, true);
    } else if (ba) {
      // trocar o ano mantém os mesmos meses, pra comparar março com março
      const novo = Number(ba.dataset.pAno), lim = ultimoMes(novo);
      const s = new Set(mesesSel().map(x => Number(x.slice(5))).filter(x => x <= lim).map(x => ym(novo, x)));
      ctx.setAnoTimeline(novo);
      definirMeses(s.size ? s : new Set([ym(novo, lim)]), true);
    } else if (bt) {
      const fx = atalhos(ano).find(a => a[0] === bt.dataset.pAtalho);
      if (fx) definirMeses(new Set(fx[2]), true);
    } else return;
    f.xcat = null; f.xmes = null;
    montarPeriodo(); ctx.desenhar();
  });

  $('#folha').addEventListener('click', e => {
    const f = ctx.filtros();
    const ch = e.target.closest('[data-f-chip]');
    if (ch) {
      const k = ch.dataset.fChip, v = ch.dataset.valor;
      const s = new Set(f[k] || []);
      s.has(v) ? s.delete(v) : s.add(v);
      f[k] = s.size ? s : null;
    } else if (e.target.closest('[data-f-limpar]')) {
      f.cats = null; f.formas = null; ctx.setMeta(0);
    } else return;
    f.xcat = null; f.xmes = null;
    montarFiltros(); ctx.desenhar();
  });
  const meta = $('#f-meta'), range = $('#f-meta-range');
  const setMeta = v => { ctx.setMeta(v); meta.value = formatarCampo(ctx.filtros().meta || null); range.value = ctx.filtros().meta || 0; };
  meta.onchange = () => setMeta(lerDinheiro(meta.value) || 0);
  range.oninput = () => setMeta(range.value);
  addEventListener('keydown', e => { if (e.key === 'Escape') fecharFolhas(); });
  // só fecha se a largura mudou: no celular o teclado e a barra do navegador também disparam resize
  let largura = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== largura) { largura = innerWidth; fecharFolhas(); } });
  buscarCdi().then(() => { if (!$('#tela-painel').hidden) desenharPainelNovo(); });
}

// ano que o seletor mostra: o dos meses marcados ou o da linha do tempo
function anoPeriodo() {
  const ms = mesesSel();
  return ms.length ? Number(ms.at(-1).slice(0, 4)) : ctx.anoTimeline() || ctx.P().ano;
}

function ultimoMes(ano) {
  const P = ctx.P();
  return ano === P.ano ? Number(P.cal.fim.slice(5, 7)) : 12;
}

// o período é uma lista de meses
export function mesesSel() {
  const f = ctx.filtros();
  if (f.meses?.size) return [...f.meses].sort();
  if (f.periodo) {
    const out = [];
    let [a, mm] = f.periodo.de.split('-').map(Number);
    const fim = f.periodo.ate.slice(0, 7);
    while (ym(a, mm) <= fim && out.length < 36) { out.push(ym(a, mm)); mm++; if (mm > 12) { mm = 1; a++; } }
    return out;
  }
  return [];
}
// clicar num mês de um gráfico vira o período do painel; clicar de novo (ou no chip) volta pro anterior
let periodoAntes = null;
function virarMes(mesYm) {
  const atual = mesesSel();
  if (atual.length === 1 && atual[0] === mesYm && periodoAntes) { definirMeses(new Set(periodoAntes)); periodoAntes = null; }
  else { if (!periodoAntes) periodoAntes = atual; definirMeses(new Set([mesYm])); }
  const f = ctx.filtros(); f.xcat = null; f.xmes = null;
  ctx.desenhar();
}
const cliqueVira = meses => (g, e) => {
  const pt = [e.offsetX, e.offsetY];
  if (!g.containPixel({ gridIndex: 0 }, pt)) return;
  const i = Math.round(g.convertFromPixel({ gridIndex: 0 }, pt)[0]);
  const mm = meses()[i];
  if (mm) virarMes(ym(ctx.V().ano, mm));
};
function definirMeses(s, manual = false) {
  if (manual) periodoAntes = null;
  const f = ctx.filtros();
  f.periodo = null;
  f.meses = s.size ? s : null;
}

function tirarFiltro(k) {
  const f = ctx.filtros();
  if (k === 'x') { f.xcat = null; f.xmes = null; } else if (k === 'meta') ctx.setMeta(0);
  else if (k === 'voltar') { if (periodoAntes) definirMeses(new Set(periodoAntes)); periodoAntes = null; }
  else f[k] = null;
  ctx.desenhar();
}

// ---------- folhas: no celular sobem de baixo; no computador o período abre sob o botão ----------
function abrir(id, ancora) {
  fecharFolhas(id);
  const fundo = $(`#${id}`);
  if (id === 'folha') montarFiltros(); else montarPeriodo();
  const painel = fundo.firstElementChild;
  const cel = matchMedia('(max-width:760px), (max-height:430px) and (max-width:950px)').matches;
  if (ancora && !cel) {
    const r = ancora.getBoundingClientRect();
    painel.style.left = `${Math.max(12, Math.min(r.left, innerWidth - 372))}px`;
    painel.style.top = `${r.bottom + 8}px`;
  } else { painel.style.left = ''; painel.style.top = ''; }
  fundo.hidden = false;
  requestAnimationFrame(() => fundo.classList.add('aberta'));
  abrirCamada(`folha-${id}`, () => fecharFolhas());
}
export function fecharFolhas(exceto) {
  for (const fundo of $$('.folha-fundo')) {
    if (fundo.id === exceto || fundo.hidden) continue;
    fundo.classList.remove('aberta');
    fecharCamada(`folha-${fundo.id}`);
    setTimeout(() => { if (!fundo.classList.contains('aberta')) fundo.hidden = true; }, 220);
  }
}
export const abrirFolha = sim => (sim ? abrir('folha') : fecharFolhas());

function atalhos(ano) {
  const lim = ultimoMes(ano), hoje = new Date();
  const atual = hoje.getFullYear() === ano ? Math.min(hoje.getMonth() + 1, lim) : lim;
  const fx = (de, ate) => Array.from({ length: Math.max(0, ate - de + 1) }, (_, i) => ym(ano, de + i));
  return [
    ['mes', hoje.getFullYear() === ano ? 'Este mês' : 'Último mês', fx(atual, atual)],
    ['anterior', 'Mês anterior', fx(atual - 1, atual - 1).filter(x => !x.endsWith('-00'))],
    ['tri', 'Últimos 3 meses', fx(Math.max(1, atual - 2), atual)],
    ['ano', 'Ano inteiro', fx(1, lim)],
  ].filter(a => a[2].length);
}

function montarPeriodo() {
  const P = ctx.P();
  const anos = [P.anoAnt, P.ano].filter(a => (P.linhas[a] || []).length);
  const ano = anoPeriodo(), lim = ultimoMes(ano);
  const sel = new Set(mesesSel());
  $('#p-anos').innerHTML = anos.map(a => `<button class="${a === ano ? 'ativo' : ''}" data-p-ano="${a}">${a}</button>`).join('');
  const igual = arr => arr.length === sel.size && arr.every(x => sel.has(x));
  $('#p-atalhos').innerHTML = atalhos(ano).map(([k, t, a]) => `<button class="chip${igual(a) ? ' ativo' : ''}" data-p-atalho="${k}">${t}</button>`).join('');
  let html = '';
  for (let mm = 1; mm <= 12; mm++) {
    const k = ym(ano, mm), nome = C.MESES_CURTOS[mm - 1];
    html += mm > lim ? `<span class="mes-p vazio">${nome}</span>`
      : `<button class="mes-p${sel.has(k) ? ' ativo' : ''}" data-p-mes="${k}" aria-pressed="${sel.has(k)}">${nome}</button>`;
  }
  $('#p-meses').innerHTML = html;
  $('#p-resumo').textContent = sel.size ? nomePeriodo() : `Nenhum mês marcado: mostra ${ano} inteiro`;
}

function montarFiltros() {
  const P = ctx.P(), f = ctx.filtros();
  const chips = (k, itens) => itens.map(v => `<button class="chip${f[k] && f[k].has(v) ? ' ativo' : ''}" data-f-chip="${k}" data-valor="${esc(v)}">${esc(v)}</button>`).join('');
  $('#f-cats').innerHTML = chips('cats', P.listas.despesas);
  const formas = [...new Set((P.listas.formas || []).concat(P.atual.map(r => r.forma)).filter(x => x && x !== '-'))];
  $('#f-formas').innerHTML = chips('formas', formas);
  $('#f-meta').value = formatarCampo(f.meta || null);
  const doPlano = metaPlanoMeses(mesesSel().length ? mesesSel() : []);
  $('#f-meta').placeholder = doPlano != null ? `do plano: ${formatarCampo(doPlano)}` : 'sem plano';
  $('#f-meta-range').value = f.meta || 0;
}

// "abril de 2026", "mar a jun de 2026", "jan, mar e jul de 2026", "2026 inteiro"
const nomeDe = l => nomePeriodo(l);
export function nomePeriodo(ms = mesesSel()) {
  if (!ms.length) return `${ctx.V()?.ano ?? ctx.P().ano} inteiro`;
  const ano = ms[0].slice(0, 4), nums = ms.map(x => Number(x.slice(5)));
  if (!ms.every(x => x.slice(0, 4) === ano)) return `${ms.length} meses`;
  if (nums[0] === 1 && nums.length === ultimoMes(Number(ano))) return `${ano} inteiro`;
  if (nums.length === 1) return `${C.MESES_LONGOS[nums[0] - 1]} de ${ano}`;
  if (nums.every((n, i) => !i || n === nums[i - 1] + 1)) return `${C.MESES_CURTOS[nums[0] - 1]} a ${C.MESES_CURTOS[nums.at(-1) - 1]} de ${ano}`;
  if (nums.length <= 4) return `${nums.slice(0, -1).map(n => C.MESES_CURTOS[n - 1]).join(', ')} e ${C.MESES_CURTOS[nums.at(-1) - 1]} de ${ano}`;
  return `${nums.length} meses de ${ano}`;
}

function chipsAtivos() {
  const f = ctx.filtros(), V = ctx.V();
  const itens = [];
  if (f.cats) itens.push(['cats', `Categoria: ${[...f.cats].join(', ')}`]);
  if (f.formas) itens.push(['formas', `Forma: ${[...f.formas].join(', ')}`]);
  if (periodoAntes && mesesSel().length === 1) itens.unshift(['voltar', `Voltar pra ${nomeDe(periodoAntes)}`]);
  if (f.meta) itens.push(['meta', `Meta de investimento: ${C.moeda(f.meta)}`]);
  if (f.xcat) itens.push(['x', `Só ${f.xcat}`]);
  if (f.xmes) itens.push(['x', `Só ${C.anoMes(V.ano, Number(f.xmes.ym.slice(5)))}`]);
  $('#np-ativos').innerHTML = itens.map(([k, t]) => `<button class="chip ativo tiravel" data-tirar="${k}">${esc(t)}${icone('x', 14)}</button>`).join('');
  $('#np-ativos').hidden = !itens.length;
  const n = (f.cats ? 1 : 0) + (f.formas ? 1 : 0) + (f.meta ? 1 : 0);
  for (const b of $$('.contador-filtros')) { b.textContent = n || ''; b.hidden = !n; }
}

// ---------- painel ----------
const pct = v => (v == null ? '—' : C.pct(v));

// mesmo recorte no mês anterior ao único mês escolhido (janeiro olha dezembro do ano passado)
function mesAnterior(f, ms) {
  if (ms.length !== 1) return null;
  let [a, mm] = ms[0].split('-').map(Number);
  mm--; if (!mm) { mm = 12; a--; }
  const Va = ctx.visaoDoAno(a);
  if (Va.ano !== a) return null;
  return { r: C.pagina1(Va, { ...f, periodo: null, meses: new Set([ym(a, mm)]), xcat: null, xmes: null }), nome: C.MESES_LONGOS[mm - 1] };
}
function variacao(atual, antes, nome, subirEhBom) {
  if (!antes || oculto()) return '';
  const d = atual / antes - 1;
  if (!Number.isFinite(d) || Math.abs(d) < 0.005) return `<span class="var-delta">≈</span> igual a ${nome}`;
  const bom = (d > 0) === subirEhBom;
  return `<span class="var-delta ${bom ? 'bom' : 'ruim'}">${d > 0 ? '▲' : '▼'} ${C.pct(Math.abs(d))}</span> vs ${nome}`;
}

// ---------- topo: saudação, data, dias e fins de semana até o fim do mês, última atualização ----------
function desenharTopo(put) {
  const h = new Date();
  const nome = nomeOi();
  const P = ctx.P();
  const pag = C.proximoSalario(P.config.salario_dia, h);
  put('saudacao', saudacao(h, nome, pag));
  desenharRevisar();
  put('hojeTxt', h.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }));
  // conta até o próximo salário (se a pessoa disse quando recebe) ou até o fim do mês
  const hoje0 = new Date(h.getFullYear(), h.getMonth(), h.getDate());
  const alvo = pag || new Date(h.getFullYear(), h.getMonth() + 1, 0);
  const dias = Math.round((alvo - hoje0) / 864e5);
  // um fim de semana conta enquanto o sábado ou o domingo ainda não passou
  let fds = 0;
  for (let d = new Date(hoje0); d <= alvo; d.setDate(d.getDate() + 1)) {
    const dia = d.getDay();
    if (dia === 6 || (dia === 0 && d.getTime() === hoje0.getTime())) fds++;
  }
  if (pag) put('diasFim', dias === 0 ? 'hoje é dia de salário' : `${dias} ${dias === 1 ? 'dia' : 'dias'} pro próximo salário`);
  else put('diasFim', dias === 0 ? 'último dia do mês' : `${dias} ${dias === 1 ? 'dia' : 'dias'} pro fim do mês`);
  put('fdsFim', fds ? `${fds} ${fds === 1 ? 'fim de semana' : 'fins de semana'}${pag ? ' até o salário' : ''}` : 'sem fim de semana até lá');
  put('atualizadoEm', temPassport() ? 'Atualizar saldo' : 'Atualizar');
}

// saudação com cara de gente: o dia, a hora e o que está acontecendo
// muda a cada 3 horas e não repete no mesmo dia; dentro do bloco fica igual em toda tela
function saudacao(h, nome, pag) {
  const n = nome ? `, ${nome}` : '';
  const hora = h.getHours(), dia = h.getDay(), md = `${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`;
  const ultimoDoMes = new Date(h.getFullYear(), h.getMonth() + 1, 0).getDate() === h.getDate();
  const ehPagamento = pag && pag.toDateString() === h.toDateString();
  if (md === '12-25') return `Feliz Natal${n}!`;
  if (md === '12-24' && hora >= 17) return `Boa ceia${n}!`;
  if (md === '01-01') return `Feliz ano novo${n}!`;
  if (md === '12-31') return `Último dia do ano${n}!`;

  const periodo = hora < 5
    ? [`Ainda por aqui${n}?`, `Madrugada${n}?`, `Boa madrugada${n}`, `Sem sono${n}?`]
    : hora < 12
      ? [`Bom dia${n}`, `Bom dia${n}! Café tomado?`, `Bora${n}?`, `Começando o dia${n}`, `Que o dia renda${n}`, `Oi${n}! Bom dia`]
      : hora < 18
        ? [`Boa tarde${n}`, `Oi${n}`, `E aí${n}?`, `Tarde produtiva${n}?`, `Metade do dia já foi${n}`, `Passando pra conferir${n}?`]
        : [`Boa noite${n}`, `Fim de dia${n}`, `Como foi o dia${n}?`, `Hora de descansar${n}`, `Fechando o dia${n}`, `Noite tranquila${n}?`];
  const doDia = hora < 5 ? [] : [
    [`Bom domingo${n}`, `Domingou${n}`, `Domingo de boa${n}?`, hora >= 18 ? `Amanhã é segunda${n}` : `Dia de descanso${n}`],
    [`Boa semana${n}`, `Segunda com tudo${n}`, `Semana nova${n}`],
    [`Boa terça${n}`, `Terça${n}! Segue o jogo`],
    [`Meio da semana${n}`, `Quarta já${n}`],
    [`Boa quinta${n}`, `Quinta${n}! Quase lá`],
    [`Sextou${n}!`, `Boa sexta${n}`, `Sexta${n}! Finalmente`],
    [`Bom sábado${n}`, `Sábado${n}!`, `Sabadou${n}`],
  ][dia];
  const momento = [];
  if (ehPagamento) momento.push(`Dia de salário${n}!`, `Caiu o salário${n}?`);
  if (h.getDate() === 1) momento.push(`Mês novo${n}!`, `Começo de mês${n}`);
  if (ultimoDoMes) momento.push(`Fechando o mês${n}`, `Último dia do mês${n}`);

  // intercala os grupos pra não aparecer o mesmo tipo em sequência
  const grupos = [momento, doDia, periodo].filter(g => g.length), lista = [];
  for (let i = 0; lista.length < grupos.reduce((t, g) => t + g.length, 0); i++) for (const g of grupos) if (g[i]) lista.push(g[i]);
  const semente = h.getFullYear() * 400 + h.getMonth() * 31 + h.getDate(), bloco = Math.floor(hora / 3);
  return lista[(semente + bloco) % lista.length];
}
function nomeOi() {
  const P = ctx.P();
  const n = ctx.nomeConta?.() || P.config.nome || '';
  const primeiro = (String(n).match(/^[A-Za-zÀ-ÿ]+/) || [''])[0];
  return primeiro.replace(/^./, c => c.toUpperCase());
}
// a leitura dos bancos (automação) e o envio da planilha; vale o mais novo
// lançamentos que vieram do banco e esperam conferência
function desenharRevisar() {
  const n = ctx.P().revisar || 0, b = $('[data-ir-revisar]');
  if (!b) return;
  b.hidden = !n;
  $('#np-revisar').textContent = `${n} pra revisar`;
}

// os bancos vêm do Pluggy Passport: o botão do topo leva pra lá
export const temPassport = () => conta.visao === 'eu' && (ctx.P().bancos || []).some(x => x.lido_em);

// ---------- contas: saldo por banco da última leitura e o mesmo dia do mês anterior ----------
const BANCO_DOMINIO = { 'mercado pago': 'mercadopago.com.br', infinitepay: 'infinitepay.io', nubank: 'nubank.com.br', inter: 'bancointer.com.br', itau: 'itau.com.br', 'itaú': 'itau.com.br',
  bradesco: 'bradesco.com.br', santander: 'santander.com.br', caixa: 'caixa.gov.br', 'banco do brasil': 'bb.com.br', c6: 'c6bank.com.br', picpay: 'picpay.com', recargapay: 'recargapay.com.br', neon: 'neon.com.br', sicredi: 'sicredi.com.br', sicoob: 'sicoob.com.br', 'pagbank': 'pagbank.com.br', xp: 'xpi.com.br', btg: 'btgpactual.com', rico: 'rico.com.vc' };
export function logoBanco(nome) {
  const n = String(nome || '').toLowerCase();
  const k = Object.keys(BANCO_DOMINIO).find(b => n.includes(b));
  return k ? `https://icons.duckduckgo.com/ip3/${BANCO_DOMINIO[k]}.ico` : null;
}
const horaLida = iso => {
  const d = new Date(iso), ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
  const dia = d.toDateString() === new Date().toDateString() ? '' : d.toDateString() === ontem.toDateString() ? 'ontem ' : `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} `;
  return `lido ${dia}às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h')}`;
};
function desenharBancos(totalContas, put) {
  const P = ctx.P(), lista = P.bancos || [];
  const el = $('#n-bancos');
  const so = P.saldosOcultos, nota = so ? `<li class="bancos-nota">${icone('lock', 13)} Saldos e cartões de ${esc(so.quem)} borrados até ${so.ate.split('-').reverse().slice(0, 2).join('/')}</li>` : '';
  if (so && !lista.length) { put('contasMesAnt', ''); el.innerHTML = nota; return; }
  if (!lista.length) {
    put('contasMesAnt', '');
    el.innerHTML = '<li class="bancos-vazio">O saldo de cada banco aparece aqui depois da próxima leitura da automação.</li>';
    return;
  }
  const dias = [...new Set(lista.map(x => x.dia))].sort();
  const ult = dias.at(-1);
  // mesmo dia do mês anterior (ou o dia lido mais perto antes dele)
  const [a, mm, d] = ult.split('-').map(Number);
  const alvo = new Date(a, mm - 2, Math.min(d, new Date(a, mm - 1, 0).getDate()));
  const alvoIso = `${alvo.getFullYear()}-${String(alvo.getMonth() + 1).padStart(2, '0')}-${String(alvo.getDate()).padStart(2, '0')}`;
  const diaAnt = dias.filter(x => x <= alvoIso).at(-1);
  const deDia = dia => { const mp = new Map(); for (const x of lista) if (x.dia === dia) mp.set(x.banco, (mp.get(x.banco) || 0) + x.valor); return mp; };
  const lidos = new Map(lista.filter(x => x.dia === ult && x.lido_em).map(x => [x.banco, x.lido_em]));
  const agora = deDia(ult), antes = diaAnt ? deDia(diaAnt) : null;
  const totAntes = antes ? [...antes.values()].reduce((t, v) => t + v, 0) : null;
  const totAgora = [...agora.values()].reduce((t, v) => t + v, 0);
  const dataBr = iso => iso.split('-').reverse().slice(0, 2).join('/');
  const var2 = (v, ant) => {
    if (ant == null || oculto()) return '';
    const dif = v - ant;
    if (Math.abs(dif) < 0.5) return '<em class="bv">=</em>';
    // diferença em reais contra o mesmo dia do mês anterior
    return `<em class="bv ${dif > 0 ? 'bom' : 'ruim'}" title="${dif > 0 ? 'A mais' : 'A menos'} que em ${dataBr(diaAnt)}">${dif > 0 ? '+' : '−'}${C.moedaInteira(Math.abs(dif))}</em>`;
  };
  put('contasMesAnt', totAntes != null ? `Em ${dataBr(diaAnt)}: <b>${m(totAntes)}</b> ${var2(totAgora, totAntes)}` : `Lido em ${dataBr(ult)}`, true);
  const itens = [...agora.entries()].filter(([, v]) => v > 0.004).sort((x, y) => y[1] - x[1]);
  el.innerHTML = itens.map(([b, v]) => {
    const logo = logoBanco(b);
    return `<li><span class="banco-logo">${logo ? `<img src="${logo}" alt="" loading="lazy" onerror="this.remove()">` : ''}<b>${esc(b.slice(0, 1))}</b></span>
      <span class="banco-nome">${esc(b)}${lidos.has(b) ? `<small class="banco-hora">${horaLida(lidos.get(b))}</small>` : ''}</span><b class="banco-valor">${m(v)}</b>${var2(v, antes?.get(b))}</li>`;
  }).join('') || '<li class="bancos-vazio">Nenhuma conta com saldo.</li>';
  if (so) { put('contasMesAnt', ''); el.insertAdjacentHTML('beforeend', nota); return; }
  const fora = Math.abs(totAgora - totalContas) > 1 && !oculto();
  if (fora) el.insertAdjacentHTML('beforeend', `<li class="bancos-nota">Bancos somam ${C.moeda(totAgora)} na leitura de ${dataBr(ult)}.</li>`);
}

function desenharPrevisao(saldoHoje) {
  const el = $('#n-previsao');
  // as contas fixas vêm do servidor (cobrança do banco + lançamentos marcados como fixo); enquanto não chegam, usa o jeito antigo
  const doServidor = fixasCarregadas();
  if (!doServidor) carregarFixas().then(() => desenharPrevisao(saldoHoje));
  const faltam = doServidor ? faltamNoMes() : C.contasFixasPendentes(ctx.P()).map(x => ({ ...x, previsto: null }));
  const total = Math.round(faltam.reduce((t, x) => t + x.valor, 0) * 100) / 100;
  const previsto = Math.round((saldoHoje - total) * 100) / 100;
  const sug = doServidor && conta.visao === 'eu' ? sugestoesFixas() : null, nSug = sug ? sug.novas.length + sug.sumidas.length : 0;
  const prox = new Date(); prox.setDate(1); prox.setMonth(prox.getMonth() + 1);
  const ymProx = `${prox.getFullYear()}-${String(prox.getMonth() + 1).padStart(2, '0')}`;
  const quando = x => (x.status === 'lancado' ? 'lançada, sem cobrança no banco ainda' : x.atrasado ? `<span class="atrasada">atrasada · era dia ${Number(x.previsto.slice(8, 10))}</span>` : x.previsto ? `previsto dia ${Number(x.previsto.slice(8, 10))}` : `dia ${Number(x.dia)} no mês passado`);
  el.hidden = false;
  el.innerHTML = `<summary><span class="prev-rot">Saldo após as fixas</span><b class="${previsto < 0 ? 'neg' : ''}">${ctx.P().saldosOcultos ? valorBorrado() : m(previsto)}</b>`
    + `<small>${faltam.length ? `${faltam.length === 1 ? 'falta 1 conta fixa' : `faltam ${faltam.length} contas fixas`} no mês · ${m(total)}` : 'as contas fixas do mês já saíram'}</small></summary>`
    + (faltam.length ? `<ul>${faltam.map(x => (x.oculto || alheio(x.quem)) ? `<li class="censurado"><span>${borrao(x.nome)}</span><small>${quando(x)}</small><b>${valorBorrado()}</b></li>` : `<li${x.atrasado ? ' class="atrasada"' : ''}><span>${esc(x.nome)}</span><small>${quando(x)}</small><b>${m(x.valor)}</b>${x.previsto && (!x.quem || x.quem === nomeEu()) ? `<button type="button" class="ic-btn peq prev-pular" data-fx-pular="${esc(x.nome)}" title="Não vai ter neste mês" aria-label="Não vai ter neste mês">${icone('x', 14)}</button>` : ''}</li>`).join('')}</ul>` : '')
    + `<p class="prev-nota">O saldo de hoje menos as contas fixas que ainda não saíram do banco neste mês. Entradas que ainda vão cair não entram na conta.</p>`
    + `<div class="prev-acoes">${nSug ? `<button type="button" class="botao claro peq sug-fixas" data-abrir-fixas>${icone('sparkles', 15)} ${nSug === 1 ? '1 sugestão' : `${nSug} sugestões`}</button>` : ''}<button type="button" class="botao claro peq" data-abrir-fixas>${icone('repeat', 15)} Todas as fixas</button><button type="button" class="botao claro peq" data-abrir-fixas="${ymProx}">${C.MESES_LONGOS[prox.getMonth()]}</button></div>`;
  desenharPrevisaoFim(doServidor ? faltam : null);
}

// quanto sobra até o salário (ou o fim do mês) no ritmo de gastos dos últimos 3 meses
function desenharPrevisaoFim(faltam) {
  const el = $('#n-previsao-fim');
  if (!el) return;
  const P = ctx.P();
  if (!faltam || conta.visao !== 'eu') { el.hidden = true; return; }
  const pv = C.previsaoMes(P, { faltam, cartoes: P.cartoes || [] });
  if (!pv.temHistorico) { el.hidden = true; return; }
  const dia = `${Number(pv.ate.slice(8, 10))}/${pv.ate.slice(5, 7)}`;
  const rot = pv.porSalario ? `Até o salário (${dia})` : `No fim do mês (${dia})`;
  el.hidden = false;
  el.innerHTML = `<summary><span class="prev-rot">${rot}</span><b class="${pv.saldo < 0 ? 'neg' : ''}">${m(pv.saldo)}</b>`
    + `<small>previsão no seu ritmo de gastos</small></summary>`
    + `<ul><li><span>Nas contas hoje</span><small></small><b>${m(pv.partes.contas)}</b></li>`
    + `<li><span>Contas fixas até lá</span><small>fora do cartão</small><b>−${m(pv.partes.fixas)}</b></li>`
    + (pv.partes.faturas ? `<li><span>Faturas que vencem</span><small></small><b>−${m(pv.partes.faturas)}</b></li>` : '')
    + `<li><span>Gastos do dia a dia</span><small>${m(pv.partes.ritmoDia)} por dia · ${pv.dias} ${pv.dias === 1 ? 'dia' : 'dias'}</small><b>−${m(pv.partes.ritmo)}</b></li></ul>`
    + `<p class="prev-nota">O ritmo é a média do que saiu no débito e no Pix nos últimos 3 meses, sem as contas fixas. Compras no cartão entram pela fatura. É uma estimativa: entradas que vão cair antes${pv.porSalario ? ' do salário' : ''} não contam.</p>`;
}

export function desenharPainelNovo() {
  const V = ctx.prepararV(), f0 = ctx.filtros(), P = ctx.P();
  const ms = mesesSel();
  // sem meta escolhida no filtro, vale a do plano de economia (tela Objetivos) nos meses do período
  const doPeriodo = ms.length ? ms : Array.from({ length: ultimoMes(V.ano) }, (_, i) => ym(V.ano, i + 1));
  const metaDoPlano = f0.meta ? null : metaPlanoMeses(doPeriodo);
  const f = metaDoPlano != null ? { ...f0, meta: metaDoPlano } : f0;
  const r = C.pagina1(V, f);
  const s = C.saldos(P);
  const nMeses = C.mesesNoFiltro(V, f, 'TD');
  const tela = $('#tela-painel');
  tela.classList.toggle('censurado', oculto());
  $('#np-periodo').textContent = nomePeriodo();
  $('#np-base').hidden = true;   // só existe a base do app agora
  chipsAtivos();
  const put = (k, v, html = false) => { for (const el of $$(`[data-n="${k}"]`, tela)) el[html ? 'innerHTML' : 'textContent'] = v; };

  // patrimônio: filtro nenhum mexe; só o cashback segue o período
  desenharTopo(put);
  // saldos da outra pessoa borrados (ela escondeu um lançamento recente): o total também, senão a subtração entrega
  const so = P.saldosOcultos, mS = v => (so ? valorBorrado() : m(v));
  put('saldoTotal', mS(s.total), true);
  put('contas', mS(s.contas), true); desenharBancos(s.contas, put); desenharPrevisao(s.contas); put('investimento', m(s.investimento)); put('fgts', m(s.fgts)); put('cashback', m(r.cashback || 0));
  put('comFgts', `Com FGTS <b>${mS(s.total + s.fgts)}</b>`, true);
  // sem FGTS cadastrado, o FGTS some do painel
  for (const el of $$('[data-n="fgts"]', tela)) { const li = el.closest('li'); if (li) { li.hidden = !s.fgts; li.nextElementSibling?.classList.toggle('li-largo', !s.fgts); } }
  for (const el of $$('[data-n="comFgts"]', tela)) el.hidden = !s.fgts;
  // investido em destaque: quanto entrou no ano, quanto rende por mês no CDI de hoje e o objetivo ligado a ele
  const apAno = C.aportesMes(P).total;
  put('investAno', `${apAno >= 0 ? 'Aplicou' : 'Resgatou'} <b>${m(Math.abs(apAno))}</b> líquido em ${P.ano}`, true);
  put('aporteAno', `${apAno >= 0 ? 'Aplicou' : 'Resgatou'} <b>${m(Math.abs(apAno))}</b> líquido em ${P.ano}`, true);
  put('investRende', cdiInfo.cdi ? `Rende uns <b>${m(s.investimento * taxaMes(cdiInfo.cdi))}</b> por mês a ${formatarCampo(pctCdi())}% do CDI` : '', true);
  // com a carteira da Pluggy: uma linha por instituição e o quanto já rendeu de verdade
  desenharInvestido(put, s.pelosLanc);
  desenharCartoes();
  const objs = P.objetivos.filter(o => !o.concluido_em);
  const obj = objs.find(o => o.fonte === 'investido') || objs[0];
  const elObj = $('[data-n="investObj"]', tela);
  if (obj) {
    const pr = progresso(obj), pctv = Math.max(0, Math.min(1, pr.atual / Number(obj.alvo)));
    elObj.innerHTML = `<span>${icone(obj.icone || 'target', 15)}${esc(obj.nome)}</span><b>${C.pct(pctv)}</b><i style="--p:${pctv * 100}%"></i>`;
    elObj.title = `${C.moeda(pr.atual)} de ${C.moeda(Number(obj.alvo))}`;
  }
  elObj.hidden = !obj;

  const ant = mesAnterior(f, ms);
  const media = (k, v) => put(k, nMeses > 1 ? `Média por mês <b>${m(v)}</b>` : '', true);
  put('receita', m(r.receita)); media('rodReceita', r.mediaReceita);
  put('despesas', m(r.despesas)); media('rodDespesa', r.mediaDespesa);
  put('economia', m(r.economia)); media('rodEconomia', r.mediaEconomia);
  put('varReceita', ant && ant.r.receita ? variacao(r.receita, ant.r.receita, ant.nome, true) : '', true);
  put('varDespesa', ant && ant.r.despesas ? variacao(r.despesas, ant.r.despesas, ant.nome, false) : '', true);
  put('varEconomia', ant && ant.r.economia > 0 && r.economia > 0 ? variacao(r.economia, ant.r.economia, ant.nome, true) : '', true);
  put('pctDespesa', `${pct(r.pctDespesa)} da receita`); put('pctEconomia', `${pct(r.pctEconomia)} da receita`);
  put('fixas', m(r.fixas)); put('variaveis', m(r.variaveis));
  put('pctFixas', pct(r.pctFixas)); put('pctVariaveis', pct(r.pctVariaveis));
  put('mediaFixas', nMeses > 1 ? `média ${m(r.mediaFixas)}` : ''); put('mediaVariaveis', nMeses > 1 ? `média ${m(r.mediaVariaveis)}` : '');
  $('#n-economia').classList.toggle('negativo', r.economia < 0);
  const fx = r.despesas > 0 ? Math.max(0, Math.min(1, r.fixas / r.despesas)) : 0;
  $('#n-divisao .fixa').style.width = `${fx * 100}%`;
  $('#n-divisao .var').style.width = `${r.despesas > 0 ? (1 - fx) * 100 : 0}%`;

  // limite = receita menos a meta; no mês corrente diz quanto dá por dia até o fim do mês
  const passou = r.gastoLimite < 0;
  const usado = r.limiteGasto > 0 ? Math.min(1, r.gaugeDespesas / r.limiteGasto) : (r.gaugeDespesas > 0 ? 1 : 0);
  $('#n-limite').classList.toggle('passou', passou);
  $('#n-limite').classList.toggle('perto', !passou && usado >= 0.85);
  put('limiteTitulo', passou ? 'Passou do limite em' : 'Ainda pode gastar');
  put('gastoLimite', m(Math.abs(r.gastoLimite)));
  put('limiteDetalhe', `Gastou ${m(r.gaugeDespesas)} de ${m(Math.max(r.limiteGasto, 0))} · ${C.pct(usado)}`);
  put('limiteMeta', r.meta ? `${metaDoPlano != null ? 'Investir (plano)' : 'Investir'} ${m(r.meta)}` : 'Definir meta de investimento');
  const hoje = new Date();
  let porDia = '';
  if (ms.length === 1 && ms[0] === ym(hoje.getFullYear(), hoje.getMonth() + 1) && !passou && r.gastoLimite > 0) {
    const dias = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate() - hoje.getDate() + 1;
    porDia = `Dá <b>${m(r.gastoLimite / dias)}</b> por dia nos ${dias} ${dias === 1 ? 'dia que falta' : 'dias que faltam'}`;
  }
  put('limiteDia', porDia, true);
  $('#n-limite .barra-prog i').style.width = `${usado * 100}%`;

  for (const b of $$('[data-olho]')) {
    if (b.closest('#c-saldo')) continue;
    b.innerHTML = icone(oculto() ? 'eye-off' : 'eye');
    b.setAttribute('aria-label', oculto() ? 'Mostrar valores' : 'Esconder valores');
    b.classList.toggle('ligado', oculto());
  }

  desenharDistribuicao(r, ant);
  const sel = new Set(ms.filter(x => Number(x.slice(0, 4)) === V.ano).map(x => Number(x.slice(5))));
  desenharEvolucao(C.seriesMensais(V, f, C.REGRAS.evolucao), sel);
  desenharFluxo(C.seriesMensais(V, f, ctx.ui.fluxo === 'meta' ? C.REGRAS.area : C.REGRAS.combo), sel);
  // investimentos: o ano todo no gráfico, os meses do período em destaque e somados no topo
  const ap = C.aportesMes(V, { ...f, meses: null, periodo: null });
  desenharAportes(ap, sel);
  const noPeriodo = ap.meses.filter(x => !sel.size || sel.has(x.mes));
  const totalP = noPeriodo.reduce((acc, x) => acc + x.valor, 0);
  put('aporteTotal', `${sel.size && noPeriodo.length < ap.meses.length ? 'No período' : 'No ano'} <b>${m(totalP)}</b>`, true);
  put('aporteMedia', noPeriodo.length > 1 ? `Média <b>${m(totalP / noPeriodo.length)}</b>` : '', true);
  // meta de investimento do plano nos meses do período (só os que já têm lançamento)
  const mesesComDado = noPeriodo.map(x => ym(V.ano, x.mes));
  const metaInv = metaPlanoMeses(mesesComDado);
  const elPlano = $('[data-n="planoInv"]', tela);
  if (metaInv != null) {
    const dif = totalP - metaInv;
    elPlano.innerHTML = dif >= 0 ? `${icone('check', 14)}Bateu a meta de ${m(metaInv)}` : `Faltam <b>${m(-dif)}</b> pra meta de ${m(metaInv)}`;
    elPlano.className = `kpi-plano ${dif >= 0 ? 'bom' : 'ruim'}`;
  } else { elPlano.innerHTML = `${icone('target', 14)}Definir meta de investimento`; elPlano.className = 'kpi-plano vazio'; }
  for (const b of $$('[data-seg]')) b.classList.toggle('ativo', ctx.ui[b.dataset.seg] === b.dataset.valor);
}

function desenharDistribuicao(r, ant) {
  const f = ctx.filtros();
  // com um mês só, cada categoria mostra quanto mudou contra o mês anterior (subir gasto é ruim)
  const antes = ant ? new Map(ant.r.distribuicao.map(x => [x.categoria, x.valor])) : null;
  const delta = cat => {
    if (!antes || oculto()) return '';
    const a = antes.get(cat), v = r.distribuicao.find(x => x.categoria === cat)?.valor || 0;
    if (!a) return '<span class="dcat novo" title="não teve no mês anterior">novo</span>';
    const d = v / a - 1;
    if (Math.abs(d) < 0.005) return '<span class="dcat">=</span>';
    return `<span class="dcat ${d > 0 ? 'ruim' : 'bom'}" title="${C.moeda(a)} em ${ant.nome}">${d > 0 ? '▲' : '▼'} ${C.pct(Math.min(9.99, Math.abs(d)))}</span>`;
  };
  $('[data-n="distribDica"]').textContent = antes && ctx.ui.distribNovo !== 'top5' ? `Setas: contra ${ant.nome}` : '';
  if (ctx.ui.distribNovo === 'top5') {
    $('#n-distrib-lista').innerHTML = r.top10.length
      ? r.top10.map((t, i) => `<div class="linha-top${alheio(t.quem) ? ' censurado' : ''}"><span class="pos">${i + 1}</span><span class="desc">${alheio(t.quem) ? borrao(t.descricao) : esc(t.descricao)}${t.quem ? ` <small class="quem-tag">${esc(t.quem)}</small>` : ''}</span><b>${alheio(t.quem) ? valorBorrado() : m(t.valor)}</b></div>`).join('')
        + `<div class="linha-total"><span>Total dos ${r.top10.length}</span><b>${m(r.top10Total)}</b></div>`
      : '<p class="vazio">Sem gastos no período.</p>';
    return;
  }
  const d = r.distribuicao;
  const max = Math.max(...d.map(x => x.valor), 1), soma = d.reduce((s, x) => s + x.valor, 0) || 1;
  $('#n-distrib-lista').innerHTML = d.length ? d.map(x => `
    <button class="linha-cat${f.xcat && f.xcat !== x.categoria ? ' apagada' : ''}${f.xcat === x.categoria ? ' marcada' : ''}" data-xcat="${esc(x.categoria)}">
      <span class="nome">${esc(x.categoria)}${delta(x.categoria)}</span><span class="pcat">${C.pct(x.valor / soma)}</span><b>${m(x.valor)}</b>
      <span class="trilho"><i style="width:${(x.valor / max) * 100}%"></i></span>
    </button>`).join('') : '<p class="vazio">Sem gastos no período.</p>';
}

const eixoBase = { axisLine: { show: false }, axisTick: { show: false }, get axisLabel() { return { color: COR.texto, fontFamily: FONTE, fontSize: 11 }; } };
const base = () => ({ textStyle: { fontFamily: FONTE, color: COR.texto }, animationDuration: 350 });
const grade = () => ({ left: 8, right: 8, top: 16, bottom: 4, containLabel: true });
const curtoMil = v => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `${Math.round(v)}`);
const yMil = extra => ({ type: 'value', splitNumber: 3, ...eixoBase, splitLine: { lineStyle: { color: COR.linha } }, axisLabel: { ...eixoBase.axisLabel, formatter: v => (v === 0 ? '0' : curtoMil(v)) }, ...extra });
const dica = {
  get backgroundColor() { return cssv('--n-sup3'); }, borderColor: 'rgba(255,255,255,.12)', borderWidth: 1, padding: [10, 12],
  get textStyle() { return { color: cssv('--n-texto'), fontFamily: FONTE, fontSize: 13 }; },
  extraCssText: 'border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.35);max-width:240px;white-space:normal;',
};
// eixo de meses: os do período ficam em amarelo e negrito, os de fora apagados
const eixoMeses = (series, sel, extra = {}) => {
  const marca = sel.size && sel.size < series.length;
  return { type: 'category', data: series.map(x => C.MESES_CURTOS[x.mes - 1]), ...eixoBase, ...extra,
    axisLabel: { ...eixoBase.axisLabel,
      color: (_, i) => (!marca ? COR.texto : sel.has(series[i].mes) ? COR.economia : 'rgba(169,174,212,.45)'),
      fontWeight: marca ? 600 : 400 } };
};
const apagar = (sel, mm, marcado) => (marcado ? (marcado === mm ? 1 : 0.3) : sel.size && !sel.has(mm) ? 0.38 : 1);
const semDica = () => (oculto() ? { show: false } : null);

let mesesEvo = [], mesesFluxo = [], mesesAp = [];

// o ⓘ do gráfico explica a previsão com os números do mês
let ultimaProj = null;
function mostrarComoPreve() {
  const p = ultimaProj;
  if (!p) return;
  const m = v => (oculto() ? C.moeda(0) : C.moeda(v));
  const resto = p.projecaoDespesas - p.jaSaiu - p.fixasFaltam;
  document.getElementById('proj-conta').innerHTML = `<li><span>Já saiu no mês</span><b>${m(p.jaSaiu)}</b></li>`
    + `<li><span>Contas fixas que faltam</span><b>+ ${m(p.fixasFaltam)}</b></li>`
    + `<li><span>Dia normal ${m(p.ritmoDia)} × ${p.diasRestantes} ${p.diasRestantes === 1 ? 'dia' : 'dias'}</span><b>+ ${m(resto)}</b></li>`
    + `<li class="total"><span>Previsão pro fim do mês</span><b>${m(p.projecaoDespesas)}</b></li>`;
  document.getElementById('dlg-proj-info').showModal();
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-proj-info]')) mostrarComoPreve();
  else if (e.target.closest('[data-fechar-proj-info]')) document.getElementById('dlg-proj-info').close();
});

function desenharEvolucao(series, sel) {
  mesesEvo = series.map(s => s.mes);
  const { proj, iAtual } = projecaoDoMes(series);
  ultimaProj = proj;
  const bInfo = document.querySelector('[data-proj-info]');
  if (bInfo) bInfo.hidden = !proj;
  const g = ctx.grafico('ng-evolucao', cliqueVira(() => mesesEvo));
  if (!g) return;
  const marcado = null;
  g.setOption({
    ...base(), grid: { ...grade(), right: 16 },
    tooltip: semDica() || { ...dica, trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: 'rgba(255,255,255,.2)' } },
      formatter: ps => `<b>${C.moeda(series[ps[0].dataIndex].despesas)}</b>${proj && ps[0].dataIndex === iAtual ? `<br><span style="color:var(--n-texto2)">até agora · previsão pro fim do mês ${C.moeda(proj.projecaoDespesas)}</span>` : ''}<br><span style="color:var(--n-texto2)">${ctx.textoMotivo(series[ps[0].dataIndex].mes)}</span>` },
    xAxis: eixoMeses(series, sel, { boundaryGap: false }),
    yAxis: yMil(),
    series: [{ type: 'line', smooth: 0.3, symbol: 'circle', data: series.map((s, i) => ({ value: proj && i === iAtual ? null : s.despesas, symbolSize: s.mes === marcado ? 10 : sel.has(s.mes) && sel.size < series.length ? 8 : 6, itemStyle: { opacity: apagar(sel, s.mes, marcado) } })),
      lineStyle: { width: 2.5, color: COR.despesa }, itemStyle: { color: COR.despesa }, areaStyle: { color: 'rgba(255,133,119,.12)' } },
    ...(proj ? [{ type: 'line', name: 'Previsão', symbol: 'emptyCircle', symbolSize: 7, z: 3, data: series.map((s, i) => (i === iAtual - 1 ? s.despesas : i === iAtual ? proj.projecaoDespesas : null)),
      lineStyle: { width: 2, type: 'dashed', color: COR.despesa, opacity: .75 }, itemStyle: { color: COR.despesa }, tooltip: { show: false } },
    // o que já saiu no mês em andamento fica como um ponto solto, sem a linha descer até ele
    { type: 'scatter', name: 'Até agora', symbolSize: 7, z: 4, data: series.map((s, i) => (i === iAtual ? s.despesas : null)), itemStyle: { color: COR.despesa, opacity: .55 }, tooltip: { show: false } }] : [])],
  }, true);
}
let esperandoFixas = false;
// o mês em andamento parece uma queda no gráfico: a linha tracejada mostra onde ele deve terminar
function projecaoDoMes(series) {
  const h = new Date(), mm = h.getMonth() + 1;
  if (ctx.V().ano !== h.getFullYear() || conta.visao === 'parceiro') return { proj: null, iAtual: -1 };
  const iAtual = series.findIndex(s => s.mes === mm);
  const faltam = fixasCarregadas() ? faltamNoMes() : null;
  if (!faltam && !esperandoFixas) { esperandoFixas = true; carregarFixas().then(() => { try { ctx.desenhar(); } catch { /* sem dados */ } }); }
  if (iAtual < 1 || !faltam) return { proj: null, iAtual };
  const proj = C.previsaoMes(ctx.P(), { faltam });
  return { proj: proj.temHistorico && proj.diasRestantes > 0 ? proj : null, iAtual };
}

function desenharFluxo(series, sel) {
  mesesFluxo = series.map(s => s.mes);
  const g = ctx.grafico('ng-fluxo', cliqueVira(() => mesesFluxo));
  if (!g) return;
  const marcado = null, metaFixa = Number(ctx.filtros().meta) || 0;
  const metaMes = mm => metaFixa || metaPlano(ctx.V().ano, mm);
  const op = mm => apagar(sel, mm, marcado);
  const legenda = { top: 0, left: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, itemGap: 14, textStyle: { color: COR.texto, fontSize: 12 } };
  const tip = semDica() || { ...dica, trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(255,255,255,.04)' } }, valueFormatter: v => (v == null ? '—' : C.moeda(v)) };
  if (ctx.ui.fluxo === 'meta') {
    g.setOption({ ...base(), legend: legenda, grid: { ...grade(), top: 30, right: 16 }, tooltip: tip,
      xAxis: eixoMeses(series, sel, { boundaryGap: false }), yAxis: yMil(),
      series: [
        { name: 'Economia', type: 'line', smooth: 0.3, symbol: 'circle', symbolSize: 5, data: series.map(s => ({ value: s.economia, itemStyle: { opacity: op(s.mes) } })), lineStyle: { width: 2.5, color: COR.economia }, itemStyle: { color: COR.economia }, areaStyle: { color: 'rgba(255,217,102,.14)' } },
        { name: 'Meta de investimento', type: 'line', symbol: 'none', data: series.map(x => metaMes(x.mes)), step: 'middle', lineStyle: { width: 1.5, type: 'dashed', color: COR.meta }, itemStyle: { color: COR.meta } },
      ] }, true);
    return;
  }
  g.setOption({ ...base(), legend: legenda, grid: { ...grade(), top: 30 }, tooltip: tip,
    xAxis: eixoMeses(series, sel), yAxis: yMil(),
    series: [
      { name: 'Receita', type: 'bar', barGap: '20%', barCategoryGap: '38%', barMaxWidth: 22, data: series.map(s => ({ value: s.receita, itemStyle: { opacity: op(s.mes) } })), itemStyle: { color: COR.receita, borderRadius: [4, 4, 0, 0] } },
      { name: 'Despesa', type: 'bar', barMaxWidth: 22, data: series.map(s => ({ value: s.despesas, itemStyle: { opacity: op(s.mes) } })), itemStyle: { color: COR.despesa, borderRadius: [4, 4, 0, 0] } },
      { name: 'Economia', type: 'line', smooth: 0.3, symbol: 'circle', symbolSize: 6, data: series.map(s => ({ value: s.economia, itemStyle: { opacity: op(s.mes) } })), lineStyle: { width: 2.5, color: COR.economia }, itemStyle: { color: COR.economia } },
    ] }, true);
}

// saldo investido no fim de cada mês: o saldo de antes do ano mais aplicações menos resgates (a mesma conta do card Investido)
function saldoInvestidoMes(V) {
  const P = ctx.P();
  const liquido = rs => rs.reduce((t, r) => t + (r.forma === 'Dinheiro' ? 0 : r.categoria === 'Investimento' ? r.valor : r.categoria === 'Resgate' ? -r.valor : 0), 0);
  // volta do valor de hoje tirando o que entrou desde o começo do ano mostrado
  const depois = Object.keys(P.linhas).filter(a => Number(a) >= V.ano).flatMap(a => P.linhas[a]);
  const out = [];
  let acum = C.saldos(P).pelosLanc - liquido(depois);
  const ult = V.ano === P.ano ? Number(P.cal.fim.slice(5, 7)) : 12;
  for (let mes = 1; mes <= ult; mes++) {
    acum += liquido((V.atual || []).filter(r => r.data && Number(r.data.slice(5, 7)) === mes));
    out.push({ mes, valor: Math.round(acum * 100) / 100 });
  }
  return out;
}

function desenharAportes(a, sel) {
  mesesAp = a.meses.map(x => x.mes);
  const g = ctx.grafico('ng-aportes', cliqueVira(() => mesesAp));
  if (!g) return;
  if (ctx.ui.aportesVis === 'saldo') {
    const sv = saldoInvestidoMes(ctx.V());
    mesesAp = sv.map(x => x.mes);
    g.setOption({ ...base(), grid: { ...grade(), top: 26, bottom: 6, left: 14, right: 26 },
      tooltip: semDica() || { ...dica, trigger: 'axis', valueFormatter: v => C.moeda(v) },
      xAxis: eixoMeses(sv, sel, { boundaryGap: false }), yAxis: yMil({ show: false, scale: true }),
      series: [{ type: 'line', smooth: 0.3, symbol: 'circle', symbolSize: 7, data: sv.map(x => ({ value: x.valor, itemStyle: { opacity: apagar(sel, x.mes, null) } })),
        lineStyle: { width: 2.5, color: COR.investe }, itemStyle: { color: COR.investe }, areaStyle: { color: 'rgba(87,214,141,.12)' },
        label: { show: !oculto(), position: 'top', distance: 6, color: '#a6efc4', fontSize: 11, fontWeight: 600, formatter: p => curtoMil(p.value) } }],
      labelLayout: { hideOverlap: true },
    }, true);
    return;
  }
  const marcado = null;
  g.setOption({ ...base(), grid: { ...grade(), top: 22, bottom: 6, left: 4, right: 4 },
    tooltip: semDica() || { ...dica, trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(255,255,255,.04)' } },
      formatter: ps => `<b>${C.moeda(a.meses[ps[0].dataIndex].valor)}</b><br><span style="color:var(--n-texto2)">${ctx.textoMotivo(a.meses[ps[0].dataIndex].mes)}</span>` },
    xAxis: eixoMeses(a.meses, sel), yAxis: yMil({ show: false }),
    labelLayout: { hideOverlap: true },
    series: [{ type: 'bar', barMaxWidth: 34, barCategoryGap: '28%', data: a.meses.map(x => {
      const op = apagar(sel, x.mes, marcado);
      return { value: x.valor,
        itemStyle: { color: x.valor >= 0 ? COR.investe : COR.resgate, opacity: op, borderRadius: x.valor >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4] },
        label: { show: !oculto() && x.valor !== 0, position: x.valor >= 0 ? 'top' : 'bottom', distance: 4, color: x.valor >= 0 ? '#a6efc4' : '#ffb7ad',
          fontSize: 11, fontWeight: 600, opacity: op < 1 ? 0.55 : 1, formatter: () => `${x.valor < 0 ? '−' : ''}${curtoMil(Math.abs(x.valor))}` } };
    }) }],
  }, true);
}

// ---------- comparativo de anos ----------
export function desenharCompararNovo() {
  const P = ctx.P();
  const r = C.pagina2(P);
  $('#tela-comparar').classList.toggle('censurado', oculto());
  $('#nc-anos').textContent = `${P.anoAnt} x ${P.ano}`;
  // mesma janela nos dois anos: só os meses que o ano atual já tem
  const meses = new Set(r.despesas.filter(d => d.atual != null).map(d => d.mes));
  const somaAtu = r.despesas.reduce((s, d) => s + (d.atual || 0), 0);
  const somaAnt = r.despesas.filter(d => meses.has(d.mes)).reduce((s, d) => s + (d.anterior || 0), 0);
  const delta = somaAnt ? somaAtu / somaAnt - 1 : null;
  const apAtu = r.aportes.reduce((s, d) => s + (d.atual || 0), 0);
  const apAnt = r.aportes.filter(d => meses.has(d.mes)).reduce((s, d) => s + (d.anterior || 0), 0);
  const ult = Math.max(...meses, 1);
  const selo = delta == null || oculto() ? '' : ` <span class="selo ${delta > 0 ? 'ruim' : 'bom'}">${delta > 0 ? '+' : ''}${C.pct(delta)}</span>`;
  $('#nc-resumo').innerHTML = `
    <article class="cartao kpi"><div class="kpi-topo"><span class="kpi-ic neg">${icone('arrow-up-right', 18)}</span><span class="kpi-nome">Despesas até ${C.MESES_CURTOS[ult - 1]}</span></div>
      <div class="kpi-valor">${m(somaAtu)}</div><div class="kpi-rodape">${P.anoAnt} no mesmo período <b>${m(somaAnt)}</b>${selo}</div></article>
    <article class="cartao kpi"><div class="kpi-topo"><span class="kpi-ic pos">${icone('pig-money', 18)}</span><span class="kpi-nome">Investido até ${C.MESES_CURTOS[ult - 1]}</span></div>
      <div class="kpi-valor">${m(apAtu)}</div><div class="kpi-rodape">${P.anoAnt} no mesmo período <b>${m(apAnt)}</b></div></article>
    <article class="cartao kpi"><div class="kpi-topo"><span class="kpi-ic info">${icone('coins', 18)}</span><span class="kpi-nome">Investido nos dois anos</span></div>
      <div class="kpi-valor">${m(r.total)}</div><div class="kpi-rodape">Média por mês <b>${m(r.media)}</b></div></article>`;
  const legenda = { top: 0, left: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, textStyle: { color: COR.texto, fontSize: 12 } };
  const tip = semDica() || { ...dica, trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(255,255,255,.04)' } }, valueFormatter: v => (v == null ? '—' : C.moeda(v)) };
  const g1 = ctx.grafico('nc-despesas');
  if (g1) g1.setOption({ ...base(), legend: legenda, grid: { ...grade(), top: 30 }, tooltip: tip,
    xAxis: { type: 'category', data: r.despesas.map(d => C.MESES_CURTOS[d.mes - 1]), ...eixoBase }, yAxis: yMil(),
    series: [
      { name: String(P.anoAnt), type: 'bar', barGap: '15%', barMaxWidth: 20, data: r.despesas.map(d => d.anterior), itemStyle: { color: COR.anterior, borderRadius: [4, 4, 0, 0] } },
      { name: String(P.ano), type: 'bar', barMaxWidth: 20, data: r.despesas.map(d => d.atual), itemStyle: { color: COR.despesa, borderRadius: [4, 4, 0, 0] } },
    ] }, true);
  const rot = cor => ({ show: !oculto(), position: 'top', color: cor, fontSize: 10, fontWeight: 600, formatter: p => (p.value ? `${p.value < 0 ? '−' : ''}${curtoMil(Math.abs(p.value))}` : '') });
  const lado = v => (v == null ? null : { value: v, label: { position: v < 0 ? 'bottom' : 'top' } });
  const g2 = ctx.grafico('nc-aportes');
  if (g2) g2.setOption({ ...base(), legend: legenda, grid: { ...grade(), top: 34 }, tooltip: tip, labelLayout: { hideOverlap: true },
    xAxis: { type: 'category', data: r.aportes.map(d => C.MESES_CURTOS[d.mes - 1]), ...eixoBase }, yAxis: yMil(),
    series: [
      { name: String(P.anoAnt), type: 'bar', barGap: '15%', barMaxWidth: 20, data: r.aportes.map(d => lado(d.anterior)), itemStyle: { color: COR.anterior, borderRadius: 3 }, label: rot(cssv('--n-texto2')) },
      { name: String(P.ano), type: 'bar', barMaxWidth: 20, data: r.aportes.map(d => lado(d.atual)), itemStyle: { color: COR.investe, borderRadius: 3 }, label: rot('#a6efc4') },
    ] }, true);
}
