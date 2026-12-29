// Página de lançamentos: a tabela com tudo que entrou e saiu, pra incluir, editar e excluir
import * as C from './calc.js';
import { planilha } from './xlsx.js';
import { icone } from './icones.js';
import { m, oculto } from './novo.js';
import { conta, soLeitura, nomeEu, nomeParceiro, alheio, borrao, valorBorrado } from './contas.js';
import { confirmar } from './campos.js';
import { emojiDe, urlEmoji } from './emoji.js';
import { sugestoes } from './divisao.js';
import { proximasFixas, carregarFixas, fixasCarregadas, invalidarFixas } from './fixas.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// "- fixo" no fim da descrição é a marca que vem da planilha (o Power BI lia assim); no app vira etiqueta
const RE_FIXO = /\s*[-–]\s*fixo\b\s*$/i;
export const ehFixo = l => /\bfixo\b/i.test(l?.descricao || '');
export const semFixo = d => String(d || '').replace(RE_FIXO, '').replace(/\s*[-–]\s*fixo\b/i, '').trim();
const dataBr = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const numero = v => Number(String(v ?? '').trim().replace(/\./g, (m, i, s) => (s.includes(',') ? '' : m)).replace(',', '.'));
// mesmas colunas da tabela Lançamentos_AAAA (os nomes não mudam, nem o espaço no fim de DESCRIÇÃO)
const COLUNAS = [
  { nome: 'DATA', tipo: 'data', largura: 12 }, { nome: 'MÊS', tipo: 'texto', largura: 7 }, { nome: 'CATEGORIA', tipo: 'texto', largura: 20 },
  { nome: 'TIPO', tipo: 'texto', largura: 13 }, { nome: 'FORMA DE PAGAMENTO', tipo: 'texto', largura: 22 }, { nome: 'DESCRIÇÃO ', tipo: 'texto', largura: 48 },
  { nome: 'VALOR', tipo: 'moeda', largura: 13 }, { nome: 'CASHBACK', tipo: 'moeda', largura: 11 },
];
const PAGINA = 300;

let ctx = null;
let cache = { base: null, linhas: [] };
let limite = PAGINA;
let editando = null;
let rapido = '';
let rateios = [], todosRateios = false;
let deExtrato = null;   // item de "Não lançadas" que está virando lançamento

// filtros rápidos (chips); os avançados ficam no botão Filtros
const RAPIDOS = [
  ['', 'Tudo'], ['revisar', 'Pra revisar', l => !!l.revisar], ['saida', 'Saídas', l => l.tipo === 'SAÍDA'], ['entrada', 'Entradas', l => l.tipo === 'ENTRADA'],
  ['invest', 'Investimentos', l => l.tipo === 'INVESTIMENTO'], ['fixo', 'Fixos', l => /fixo/i.test(l.descricao || '')],
  ['credito', 'Crédito', l => /cr[eé]dito/i.test(l.forma || '')], ['pix', 'Pix', l => /pix/i.test(l.forma || '')],
  ['cashback', 'Com cashback', l => (l.cashback || 0) > 0],
  // estes dois não são lançamentos: mostram o extrato que a leitura viu e deixou de fora
  ['rendimentos', 'Rendimentos'], ['ignoradas', 'Não lançadas'],
];
const EXTRATO = new Set(['rendimentos', 'ignoradas']);
let extrato = { tipo: null, itens: [], carregando: false };
// o salário do fim do mês conta pro mês seguinte, mas aparece no dia em que caiu
const diaDe = l => l.data_real || l.data;

// logo da loja pelo nome na descrição; se não achar, fica o ícone da categoria
const LOJAS = [
  [/uber/i, 'uber.com'], [/\b99\b|99app|99 pop/i, '99app.com'], [/ifood/i, 'ifood.com.br'], [/rappi/i, 'rappi.com.br'],
  [/mc ?donald/i, 'mcdonalds.com.br'], [/burger king/i, 'burgerking.com.br'], [/subway/i, 'subway.com'], [/starbucks/i, 'starbucks.com.br'],
  [/claro/i, 'claro.com.br'], [/\btim\b/i, 'tim.com.br'], [/vivo/i, 'vivo.com.br'], [/\boi\b/i, 'oi.com.br'],
  [/well ?hub|gympass/i, 'wellhub.com'], [/smart ?fit/i, 'smartfit.com.br'], [/anthropic|claude/i, 'anthropic.com'], [/openai|chatgpt/i, 'openai.com'],
  [/netflix/i, 'netflix.com'], [/spotify/i, 'spotify.com'], [/youtube/i, 'youtube.com'], [/disney/i, 'disneyplus.com'], [/\bhbo|\bmax\b/i, 'max.com'],
  [/prime video|amazon/i, 'amazon.com.br'], [/apple|icloud/i, 'apple.com'], [/google/i, 'google.com'], [/microsoft|xbox/i, 'microsoft.com'], [/steam/i, 'steampowered.com'],
  [/mercado ?livre/i, 'mercadolivre.com.br'], [/mercado ?pago/i, 'mercadopago.com.br'], [/shopee/i, 'shopee.com.br'], [/shein/i, 'shein.com'], [/aliexpress/i, 'aliexpress.com'],
  [/magalu|magazine luiza/i, 'magazineluiza.com.br'], [/renner/i, 'lojasrenner.com.br'], [/riachuelo/i, 'riachuelo.com.br'], [/c&a\b/i, 'cea.com.br'], [/centauro/i, 'centauro.com.br'], [/decathlon/i, 'decathlon.com.br'],
  [/drogasil|raia/i, 'drogaraia.com.br'], [/panvel/i, 'panvel.com'], [/pague menos/i, 'paguemenos.com.br'],
  [/shell/i, 'shell.com.br'], [/ipiranga/i, 'ipiranga.com.br'], [/petrobras|\bbr\b mania/i, 'petrobras.com.br'],
  [/carrefour/i, 'carrefour.com.br'], [/assa[ií]/i, 'assai.com.br'], [/atacad[aã]o/i, 'atacadao.com.br'], [/giassi/i, 'giassi.com.br'], [/angeloni/i, 'angeloni.com.br'],
  [/airbnb/i, 'airbnb.com'], [/booking/i, 'booking.com'], [/latam/i, 'latamairlines.com'], [/\bgol\b/i, 'voegol.com.br'], [/azul linhas|voe ?azul/i, 'voeazul.com.br'],
  [/\bbmg\b/i, 'bancobmg.com.br'], [/nubank/i, 'nubank.com.br'], [/\binter\b/i, 'bancointer.com.br'], [/ita[uú]/i, 'itau.com.br'], [/bradesco/i, 'bradesco.com.br'],
  [/santander/i, 'santander.com.br'], [/caixa/i, 'caixa.gov.br'], [/banco do brasil|\bbb\b/i, 'bb.com.br'], [/infinite ?pay/i, 'infinitepay.io'], [/recarga ?pay/i, 'recargapay.com.br'], [/picpay/i, 'picpay.com'],
  [/univille/i, 'univille.edu.br'], [/sem parar/i, 'semparar.com.br'], [/detran/i, 'detran.sc.gov.br'],
];
const ICONE_CAT = [
  [/aliment|mercado|padaria|restaur/i, 'tools-kitchen-2'], [/transporte|uber|combust|gasolina/i, 'car'], [/moradia|casa|aluguel/i, 'home'],
  [/sa[uú]de|higiene|farm/i, 'first-aid-kit'], [/lazer|viag/i, 'confetti'], [/bem-estar|shopping|roupa/i, 'shopping-bag'], [/educa/i, 'school'],
  [/^investimento/i, 'trending-up'], [/resgate/i, 'arrow-back-up'], [/rendimento/i, 'coins'], [/sal[aá]rio|renda|freela/i, 'cash'], [/presente/i, 'gift'],
];
const FORMAS = [[/pix/i, 'bolt', 'pix'], [/cr[eé]dito/i, 'credit-card', 'cred'], [/d[eé]bito/i, 'building-bank', 'deb'], [/boleto/i, 'barcode', 'bol']];
const logoDe = l => LOJAS.find(([re]) => re.test(l.descricao || ''))?.[1] || null;
const iconeCat = l => ICONE_CAT.find(([re]) => re.test(l.categoria || ''))?.[1] || (ICONE_TIPO[l.tipo] || ['receipt-2'])[0];
function formaTag(forma) {
  if (!forma || forma === '-') return '';
  const f = FORMAS.find(([re]) => re.test(forma));
  return `<span class="forma ${f ? f[2] : ''}">${f ? icone(f[1], 12) : ''}${esc(forma)}</span>`;
}

export function iniciarLista(c) {
  ctx = c;
  for (const id of ['f-ano', 'f-mes', 'f-cat', 'f-tipo', 'f-forma']) $(`#${id}`).onchange = () => { limite = PAGINA; desenharTabela(); };
  $('#chips-lanc').innerHTML = RAPIDOS.map(([k, r]) => `<button class="chip${k === rapido ? ' ativo' : ''}" data-rapido="${k}">${r}</button>`).join('');
  $('#chips-lanc').onclick = e => {
    const b = e.target.closest('[data-rapido]');
    if (!b) return;
    rapido = b.dataset.rapido === rapido ? '' : b.dataset.rapido;
    extrato.tipo = null;
    for (const c of $('#chips-lanc').children) c.classList.toggle('ativo', c.dataset.rapido === rapido);
    limite = PAGINA; desenharTabela();
  };
  $('#abrir-filtros-lanc').onclick = () => $('#dlg-filtros-lanc').showModal();
  $('#limpar-filtros-lanc').onclick = () => {
    for (const id of ['f-mes', 'f-cat', 'f-tipo', 'f-forma']) $(`#${id}`).value = '';
    $('#f-ano').value = String(ctx.P().ano);
    limite = PAGINA; desenharTabela();
  };
  let t;
  $('#f-busca').oninput = () => { clearTimeout(t); t = setTimeout(() => { limite = PAGINA; desenharTabela(); }, 200); };
  $('#novo-lanc').onclick = () => abrir(null);
  $('#novo-lanc-fab').onclick = () => abrir(null);
  $('#exportar').onclick = exportar;
  $('#rateios-lista').onclick = e => {
    if (e.target.closest('[data-mais-rateios]')) { todosRateios = true; desenharRateios(); return; }
    const art = e.target.closest('[data-rateio]');
    if (!art) return;
    const c = e.target.closest('[data-dividir-com]'), a = e.target.closest('[data-rateio-acao]');
    if (c) resolverRateio(art.dataset.rateio, { acao: 'dividir', lancamento_ids: c.dataset.dividirCom.split(',').map(Number) });
    else if (e.target.closest('[data-escolher]')) escolherGasto(rateios.find(r => r.id === Number(art.dataset.rateio)));
    else if (a) resolverRateio(art.dataset.rateio, { acao: a.dataset.rateioAcao });
  };
  $('#tabela-lista').onclick = e => {
    if (e.target.closest('[data-confirmar-ia]')) { confirmarSugeridas(); return; }
    if (e.target.closest('.mais')) { limite += PAGINA; desenharTabela(); return; }
    if (e.target.closest('[data-todos-prox]')) { todosProximos = !todosProximos; futurosAbertos = true; desenharTabela(); return; }
    const lx = e.target.closest('[data-lancar-extrato]');
    if (lx) { lancarDoExtrato(lx); return; }
    const tr = e.target.closest('[data-id]');
    if (tr) abrir(cache.linhas.find(l => l.id === Number(tr.dataset.id)));
  };
  $('#form-lanc').onsubmit = e => { e.preventDefault(); salvar(); };
  $('#lanc-cancelar').onclick = () => $('#lanc').close();
  $('#lanc-excluir').onclick = excluir;
}

async function pedir(url, op = {}) {
  const r = await fetch(url, { credentials: 'same-origin', headers: { 'content-type': 'application/json' }, ...op });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(corpo.erro || `erro ${r.status}`);
  return corpo;
}

// atalho do painel: abre já filtrando o que está pra revisar
export function pedirRevisar() { rapido = 'revisar'; for (const c of $('#chips-lanc').children) c.classList.toggle('ativo', c.dataset.rapido === 'revisar'); }

export function redesenharLista() { if (document.getElementById('tabela-lista').childElementCount) desenharTabela(); }

export async function mostrarLista(recarregar = false) {
  const P = ctx.P();
  const casal = soLeitura();
  $('#novo-lanc').disabled = casal;
  $('#novo-lanc-fab').hidden = casal;
  const aviso = $('#aviso-base');
  aviso.hidden = !casal;
  if (casal) aviso.innerHTML = `${icone('database', 18)}<span>Visão do casal: lançamentos de ${esc(nomeEu())} e ${esc(nomeParceiro())} juntos, só pra ver.</span>`;
  const chave = conta.visao;
  if (recarregar || cache.base !== chave) {
    // na primeira vez mostra o esqueleto; recarregando, a lista atual fica até a nova chegar
    if (cache.base !== chave) $('#tabela-lista').innerHTML = `<div class="esqueleto">${'<i></i>'.repeat(6)}</div>`;
    try {
      const r1 = await pedir('/api/lancamentos');
      let linhas = r1.lancamentos, borrado = !!r1.borrado;
      // no casal junta os dois, cada linha com o nome de quem lançou
      if (casal && conta.info?.parceiro) {
        const r2 = await pedir('/api/lancamentos', { headers: { 'x-conta': conta.info.parceiro.dono } });
        const dela = r2.lancamentos;
        borrado = !!r2.borrado;
        linhas = linhas.map(l => ({ ...l, quem: nomeEu() })).concat(dela.map(l => ({ ...l, quem: nomeParceiro() })))
          .sort((a, b) => (b.data || '').localeCompare(a.data || ''));
      }
      cache = { base: chave, linhas, borrado };
    } catch (e) {
      $('#tabela-lista').innerHTML = `<div class="vazio">Não consegui carregar: ${esc(e.message)}</div>`;
      return;
    }
    montarFiltros();
  }
  // Pix de pessoa esperando "de qual gasto era a parte" (só na própria conta)
  rateios = [];
  if (!casal && conta.visao !== 'parceiro') rateios = ((await pedir('/api/rateios').catch(() => ({ rateios: [] }))).rateios || []).map(r => ({ ...r, candidatos: sugestoes(cache.linhas, r, r.pessoa) }));
  desenharTabela();
}

function opcoes(sel, itens, rotulo = v => v, manter = true) {
  const atual = sel.value;
  sel.innerHTML = itens.map(([v, r]) => `<option value="${esc(v)}">${esc(r ?? rotulo(v))}</option>`).join('');
  if (manter && [...sel.options].some(o => o.value === atual)) sel.value = atual;
}

function montarFiltros() {
  const P = ctx.P();
  const anos = [...new Set(cache.linhas.map(l => l.ano))].sort((a, b) => b - a);
  const anoSel = $('#f-ano').value;
  opcoes($('#f-ano'), [['', 'Todos'], ...anos.map(a => [String(a), String(a)])]);
  if (!anoSel && anos.includes(P.ano)) $('#f-ano').value = String(P.ano);
  opcoes($('#f-mes'), [['', 'Todos'], ...C.MESES_LONGOS.map((m, i) => [String(i + 1), m])]);
  opcoes($('#f-cat'), [['', 'Todas'], ...listas().categorias.map(c => [c, c])]);
  opcoes($('#f-tipo'), [['', 'Todos'], ...listas().tipos.map(c => [c, c])]);
  opcoes($('#f-forma'), [['', 'Todas'], ...listas().formas.filter(f => f !== '-').map(c => [c, c])]);
}

function listas() {
  const P = ctx.P();
  const daBase = k => cache.linhas.map(l => l[k]).filter(Boolean);
  const uniq = a => [...new Set(a.map(s => String(s).trim()).filter(Boolean))];
  return {
    categorias: uniq([...P.listas.despesas, ...(P.config.lista_entradas || []), 'Investimento', 'Resgate', 'Rendimentos', ...daBase('categoria')]),
    tipos: uniq(['SAÍDA', 'ENTRADA', 'INVESTIMENTO', ...daBase('tipo')]),
    formas: uniq([...(P.listas.formas || []), ...daBase('forma')]),
  };
}

// chip "Pra revisar" só aparece quando tem algo, com a contagem
function atualizarChipRevisar() {
  const n = cache.linhas.filter(l => l.revisar).length + rateios.length;
  const b = $('#chips-lanc [data-rapido="revisar"]');
  if (!b) return;
  b.hidden = !n;
  b.innerHTML = `Pra revisar <span class="contador">${n}</span>`;
  if (!n && rapido === 'revisar') { rapido = ''; for (const c of $('#chips-lanc').children) c.classList.toggle('ativo', c.dataset.rapido === ''); }
}

function filtradas() {
  const ano = Number($('#f-ano').value) || null, mes = Number($('#f-mes').value) || null;
  const cat = $('#f-cat').value, tipo = $('#f-tipo').value, forma = $('#f-forma').value;
  const q = $('#f-busca').value.trim().toLowerCase();
  const r = RAPIDOS.find(x => x[0] === rapido)?.[2];
  // conta quantos filtros avançados estão ligados pra mostrar no botão (o ano do painel não conta)
  const n = [mes, cat, tipo, forma].filter(Boolean).length + (ano && ano !== ctx.P().ano ? 1 : 0);
  $('#n-filtros').hidden = !n; $('#n-filtros').textContent = n;
  return cache.linhas.filter(l => (!ano || l.ano === ano) && (!mes || Number((l.data || '').slice(5, 7)) === mes)
    && (!cat || l.categoria === cat) && (!tipo || l.tipo === tipo) && (!forma || l.forma === forma) && (!r || r(l))
    && (!q || (!(l.oculto || alheio(l.quem)) && `${l.descricao} ${l.forma} ${l.categoria} ${C.moeda(l.valor)} ${l.valor}`.toLowerCase().includes(q))));
}

// lista agrupada por dia, como extrato de app de banco
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
function nomeDia(iso) {
  if (!iso) return 'Sem data';
  const hoje = new Date(), d = new Date(iso + 'T12:00:00');
  const h = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
  const ontem = new Date(hoje); ontem.setDate(hoje.getDate() - 1);
  const o = `${ontem.getFullYear()}-${String(ontem.getMonth() + 1).padStart(2, '0')}-${String(ontem.getDate()).padStart(2, '0')}`;
  if (iso === h) return 'Hoje';
  if (iso === o) return 'Ontem';
  return `${DIAS[d.getDay()]}, ${Number(iso.slice(8))} de ${C.MESES_LONGOS[Number(iso.slice(5, 7)) - 1].toLowerCase()}${iso.slice(0, 4) !== String(hoje.getFullYear()) ? ` de ${iso.slice(0, 4)}` : ''}`;
}
const ICONE_TIPO = { ENTRADA: ['arrow-down-left', 'pos'], 'SAÍDA': ['arrow-up-right', 'neg'], INVESTIMENTO: ['trending-up', 'info'] };

function desenharRateios() {
  const el = $('#rateios-lista');
  el.hidden = !rateios.length || !['', 'revisar'].includes(rapido);
  if (el.hidden) return;
  // os mais novos à mostra, o resto recolhido
  const mostrar = todosRateios ? rateios : rateios.slice(0, 2), faltam = rateios.length - mostrar.length;
  const bate = r => r.candidatos.some(c => c.provavel);
  el.innerHTML = `<h3>${icone('arrows-exchange', 16)}Pix pra dividir</h3>` + mostrar.map(r => `<article class="rateio" data-rateio="${r.id}">
    <p><b>${esc(r.nome)}</b> te mandou <b>${oculto() ? m(0) : C.moeda(r.valor)}</b> em ${dataBr(r.data).slice(0, 5)}. Era a parte em qual gasto?</p>
    ${bate(r) ? '' : `<p class="dica">Nenhum gasto bate com esse valor.${r.candidatos.length ? ' Os mais perto:' : ''}</p>`}
    <div class="rateio-cands">${r.candidatos.map(c => `<button type="button" class="rateio-cand${c.provavel ? ' provavel' : ''}" data-dividir-com="${c.ids}"><span>${esc(c.descricao)}<small>${dataBr(c.data).slice(0, 5)} · ${oculto() ? esc(c.categoria) : esc(c.motivo)}</small></span><b>${oculto() ? m(0) : C.moeda(c.valor)}</b></button>`).join('')}</div>
    <div class="rateio-acoes"><button type="button" class="link" data-escolher>Escolher outro gasto</button><button type="button" class="link" data-rateio-acao="nao">Não era divisão</button><button type="button" class="link" data-rateio-acao="entrada">Lançar como dinheiro recebido</button></div>
  </article>`).join('') + (faltam ? `<button type="button" class="link" data-mais-rateios>${faltam === 1 ? 'Ver mais 1' : `Ver mais ${faltam}`}</button>` : '');
}

// a pessoa marca de qual gasto era, um ou mais (duas cobranças da mesma viagem, por exemplo)
function escolherGasto(r) {
  let d = $('#dlg-gasto');
  if (!d) { d = document.createElement('dialog'); d.id = 'dlg-gasto'; d.dataset.semDescartar = ''; document.body.append(d); }
  const marcados = new Set(), dist = l => Math.abs(new Date(l.data) - new Date(r.data));
  const gastos = cache.linhas.filter(l => l.tipo === 'SAÍDA' && l.valor > 0 && l.data).sort((a, b) => dist(a) - dist(b));
  d.innerHTML = `<div class="dlg-corpo"><h2>De qual gasto era?</h2>
    <p class="dica">${esc(r.nome)} te mandou ${oculto() ? m(0) : C.moeda(r.valor)} em ${dataBr(r.data).slice(0, 5)}. Dá pra marcar mais de um.</p>
    <label class="busca">${icone('search', 16)}<input type="search" placeholder="Buscar descrição ou valor" aria-label="Buscar gasto"></label>
    <div class="rateio-cands gasto-lista"></div>
    <div class="acoes"><small class="gasto-soma" aria-live="polite"></small><span class="dir"><button type="button" class="botao" disabled>Dividir</button></span></div></div>`;
  const lista = d.querySelector('.gasto-lista'), busca = d.querySelector('input'), ok = d.querySelector('.acoes .botao');
  const desenhar = () => {
    const t = busca.value.trim().toLowerCase();
    const ls = gastos.filter(l => marcados.has(l.id) || !t || `${l.descricao} ${l.categoria} ${String(l.valor).replace('.', ',')}`.toLowerCase().includes(t)).slice(0, 30);
    lista.innerHTML = ls.map(l => `<label class="rateio-cand"><input type="checkbox" value="${l.id}"${marcados.has(l.id) ? ' checked' : ''}><span>${esc(l.descricao || l.categoria)}<small>${dataBr(l.data).slice(0, 5)} · ${esc(l.categoria)}</small></span><b>${oculto() ? m(0) : C.moeda(l.valor)}</b></label>`).join('') || '<p class="dica">Nenhum gasto com isso.</p>';
  };
  const somar = () => {
    const soma = gastos.filter(l => marcados.has(l.id)).reduce((s, l) => s + l.valor, 0), cabe = soma >= r.valor - 0.005;
    ok.disabled = !marcados.size || !cabe;
    d.querySelector('.gasto-soma').textContent = !marcados.size ? '' : !cabe ? 'O Pix é maior. Marque mais um' : oculto() ? '' : `Fica em ${C.moeda(soma - r.valor)} pra você`;
  };
  busca.oninput = desenhar;
  lista.onchange = e => { const id = Number(e.target.value); if (e.target.checked) marcados.add(id); else marcados.delete(id); somar(); };
  ok.onclick = () => { d.close(); resolverRateio(r.id, { acao: 'dividir', lancamento_ids: [...marcados] }); };
  desenhar(); somar();
  d.showModal();
}

async function resolverRateio(id, corpo) {
  try {
    const r = await pedir(`/api/rateios/${id}`, { method: 'POST', body: JSON.stringify(corpo) });
    ctx.avisar?.(corpo.acao === 'dividir' ? `Dividido: o gasto ficou em ${C.moeda(r.novo)}` : corpo.acao === 'entrada' ? 'Lançado como dinheiro recebido' : 'Ok, não era divisão');
    await mostrarLista(true);
    ctx.aoMudar();
  } catch (e) { ctx.avisar?.(`Não deu: ${e.message}`); }
}

function desenharTabela() {
  atualizarChipRevisar();
  desenharRateios();
  if (EXTRATO.has(rapido)) { desenharExtrato(); return; }
  const ls = filtradas();
  const soma = t => ls.reduce((s, l) => (l.tipo === t ? s + Math.round((l.valor || 0) * 1e4) : s), 0) / 1e4;
  // tipo INVESTIMENTO junta aplicação, resgate e rendimento: somar tudo dava um número que não existe.
  // O que vale é o líquido, igual ao painel (aplicado menos resgates e rendimentos)
  const aplicado = ls.filter(l => l.categoria === 'Investimento').reduce((s, l) => s + Math.round((l.valor || 0) * 1e4), 0) / 1e4;
  const liquido = C.aportes(ls);
  $('#resumo-lista').innerHTML = `<span class="res"><small>Entradas</small><b class="pos">${m(soma('ENTRADA'))}</b></span>`
    + `<span class="res"><small>Saídas</small><b class="neg">${m(soma('SAÍDA'))}</b></span>`
    + `<span class="res" title="Aplicado menos resgates e rendimentos"><small>${liquido < 0 ? 'Resgatou mais do que aplicou' : 'Investido (líquido)'}</small><b>${m(Math.abs(liquido))}</b>`
    + `${aplicado && aplicado !== liquido ? `<em>aplicou ${m(aplicado)} · resgatou ${m(Math.round((aplicado - liquido) * 1e4) / 1e4)}</em>` : ''}</span>`
    + `<span class="res"><small>Lançamentos</small><b>${ls.length}</b></span>`;
  $('#pag3').classList.toggle('censurado', oculto());
  // quem deixou tudo borrado não manda lançamento nenhum: no painel aparece só o total do mês
  const borr = cache.borrado ? `<div class="vazio">${icone('lock', 16)} ${esc(nomeParceiro())} deixou os lançamentos borrados. No painel aparece só o total de cada mês.</div>` : '';
  if (!ls.length) { $('#tabela-lista').innerHTML = borr || '<div class="vazio">Nenhum lançamento com esses filtros.</div>'; return; }
  const saldoDia = saldosPorDia();
  const hoje = C.hojeIso();
  // parcelas e lançamentos com data que ainda não chegou ficam recolhidos no topo: o primeiro dia que aparece é hoje
  // contas fixas dos próximos meses entram como previsão: só a próxima de cada uma, ou todas com "ver todos os meses"
  if (!fixasCarregadas()) carregarFixas().then(() => { if (fixasCarregadas()) desenharTabela(); });
  const filtroLivre = !$('#f-busca').value.trim() && !$('#f-cat').value && !$('#f-forma').value && (!rapido || ['saida', 'fixo'].includes(rapido));
  const previstas = filtroLivre ? proximasFixas(todosProximos ? 12 : 2) : [];
  const vistas = new Set();
  const fixasProx = todosProximos ? previstas : previstas.filter(x => (vistas.has(x.serie) ? false : vistas.add(x.serie)));
  const futuros = [...ls.filter(l => diaDe(l) > hoje), ...fixasProx].sort((a, b) => a.data.localeCompare(b.data)), presentes = ls.filter(l => !(diaDe(l) > hoje)).sort((a, b) => diaDe(b).localeCompare(diaDe(a)));
  const sug = rapido === 'revisar' ? sugeridas() : [];
  let html = sug.length > 1 ? `<div class="confirmar-ia"><span>${sug.length} com categoria sugerida pela IA</span><button type="button" class="botao claro peq" data-confirmar-ia>Confirmar todos</button></div>` : '';
  if (futuros.length) {
    const total = futuros.some(borrada) ? 0 : futuros.filter(l => l.tipo === 'SAÍDA').reduce((t, l) => t + Math.round((l.valor || 0) * 100), 0) / 100;
    const nPrev = fixasProx.length, nReal = futuros.length - nPrev;
    const resumo = [nReal ? `${nReal} ${nReal === 1 ? 'lançamento' : 'lançamentos'} com data futura` : '', nPrev ? `${nPrev} ${nPrev === 1 ? 'conta fixa prevista' : 'contas fixas previstas'}` : ''].filter(Boolean).join(' · ');
    const botao = previstas.length > fixasProx.length || todosProximos
      ? `<button type="button" class="botao claro peq todos-prox" data-todos-prox>${todosProximos ? 'Mostrar só a próxima de cada conta fixa' : 'Ver todos os próximos meses'}</button>` : '';
    html += `<details class="futuros"${futurosAbertos ? ' open' : ''}><summary>${icone('calendar', 16)}<span><b>Próximos</b><small>${resumo} · ainda fora das contas</small></span>`
      + `<b class="neg">${total ? (oculto() ? m(0) : C.moeda(-total)) : ''}</b>${icone('chevron-down', 16)}</summary>${grupos(futuros, null)}${botao}</details>`;
  }
  html += grupos(presentes.slice(0, limite), saldoDia, presentes);
  $('#tabela-lista').innerHTML = (borr ? borr.replace('class="vazio"', 'class="aviso-borrado"') : '') + html + (presentes.length > limite ? `<button class="botao claro mais">Mostrar mais (${presentes.length - limite})</button>` : '');
  $('#tabela-lista details.futuros')?.addEventListener('toggle', e => { futurosAbertos = e.target.open; });
}
let futurosAbertos = false, todosProximos = false;

// rendimentos do dia a dia e o que veio do banco sem virar lançamento, com o motivo
async function desenharExtrato() {
  const tipo = rapido;
  const el = $('#tabela-lista');
  if (extrato.tipo !== tipo) {
    extrato = { tipo, itens: [], carregando: true };
    el.innerHTML = '<div class="vazio">Carregando…</div>';
    try { extrato.itens = (await fetch(`/api/extrato?tipo=${tipo}`, { credentials: 'same-origin' }).then(r => r.json())).itens || []; } catch { extrato.itens = []; }
    extrato.carregando = false;
    if (rapido !== tipo) return;
  }
  const q = $('#f-busca').value.trim().toLowerCase();
  const ls = extrato.itens.filter(x => !q || `${x.descricao} ${x.instituicao} ${x.motivo}`.toLowerCase().includes(q));
  const total = ls.reduce((t, x) => t + Math.round((x.valor || 0) * 100), 0) / 100;
  const rend = tipo === 'rendimentos';
  $('#resumo-lista').innerHTML = rend
    ? `<span class="res"><small>Rendeu no período</small><b class="pos">${m(total)}</b></span><span class="res"><small>Registros</small><b>${ls.length}</b></span>`
    : `<span class="res"><small>Fora dos lançamentos</small><b>${ls.length}</b></span>`;
  if (!ls.length) {
    el.innerHTML = `<div class="vazio">${rend ? 'Nenhum rendimento registrado ainda. Eles aparecem a partir da próxima leitura dos bancos.' : 'Nada ficou de fora nas últimas leituras.'}</div>`;
    return;
  }
  const nota = rend
    ? '<p class="extrato-nota">Rendimento diário que fica guardado no investimento. Já está somado no card Investido, então não entra em Receitas.</p>'
    : '<p class="extrato-nota">Movimentos que vieram do banco e ficaram de fora de propósito, cada um com o motivo. Transferência entre as suas contas, por exemplo, não é gasto.</p>';
  let html = nota, dia = null;
  for (const x of ls) {
    if (x.data !== dia) {
      if (dia !== null) html += '</div>';
      dia = x.data;
      const doDia = ls.filter(y => y.data === dia).reduce((t, y) => t + (y.valor || 0), 0);
      html += `<div class="dia"><h3><span>${nomeDia(dia)}</span>${rend ? `<span class="dia-num"><small class="dia-gasto pos">${m(doDia)}</small></span>` : ''}</h3>`;
    }
    const pos = x.valor > 0;
    html += `<div class="lanc extrato-item"><span class="lanc-ic ${rend || pos ? 'pos' : 'neg'}">${icone(rend ? 'trending-up' : 'filter-off', 18)}</span>`
      + `<span class="lanc-txt"><b>${esc(x.descricao || '')}</b><small>${esc(x.instituicao || '')}${rend ? '' : ` · ${esc(x.motivo || '')}`}</small>`
      + `${rend ? '' : `<button type="button" class="link lancar-assim" data-lancar-extrato="${esc(x.id)}">Lançar mesmo assim</button>`}</span>`
      + `<span class="lanc-val ${pos ? 'pos' : 'neg'}">${oculto() ? m(0) : `${pos ? '+' : '−'}${C.moeda(Math.abs(x.valor))}`}</span></div>`;
  }
  el.innerHTML = html + '</div>';
}

function lancarDoExtrato(b) {
  const x = extrato.itens.find(y => String(y.id) === b.dataset.lancarExtrato);
  if (!x) return;
  const pix = /pix/i.test(x.descricao || ''), entrada = x.valor > 0;
  abrir(null, { origem: x, campos: { data: x.data, valor: String(Math.abs(x.valor)).replace('.', ','), tipo: entrada ? 'ENTRADA' : 'SAÍDA', descricao: x.descricao || '', forma: pix ? 'Pix' : 'Débito' } });
}

function grupos(lista, saldoDia, todas = lista) {
  let html = '', dia = null;
  for (const l of lista) {
    if (diaDe(l) !== dia) {
      if (dia !== null) html += '</div>';
      dia = diaDe(l);
      const doDia = todas.filter(x => diaDe(x) === dia && x.tipo === 'SAÍDA');
      // com linha borrada no dia, o total contaria o valor dela
      const totalDia = doDia.some(borrada) ? 0 : doDia.reduce((s, x) => s + (x.valor || 0), 0);
      const sd = saldoDia?.get(dia);
      html += `<div class="dia"><h3><span>${nomeDia(dia)}</span><span class="dia-num">${totalDia ? `<small class="dia-gasto">${oculto() ? m(0) : C.moeda(-totalDia)}</small>` : ''}`
        + `${sd != null ? `<small class="dia-saldo" title="Saldo das contas no fim do dia">saldo <b class="${sd < 0 ? 'neg' : ''}">${m(sd)}</b></small>` : ''}</span></h3>`;
    }
    html += linhaLanc(l);
  }
  return dia === null ? '' : html + '</div>';
}

const borrada = l => l.oculto || alheio(l.quem);
function linhaLanc(l) {
  if (borrada(l)) {
    const cls = (ICONE_TIPO[l.tipo] || ['', ''])[1];
    return `<div class="lanc censurado" title="Só ${esc(l.quem || nomeParceiro())} vê os detalhes">
      <span class="lanc-ic ${cls}">${icone(iconeCat(l), 18)}</span>
      <span class="lanc-txt"><b>${borrao(`${l.id}${l.data}`)}${l.quem ? ` <span class="etq quem">${esc(l.quem)}</span>` : ''}</b><small>${borrao(l.data, 5, 9)}</small></span>
      <span class="lanc-val">${valorBorrado()}</span>
    </div>`;
  }
  if (l.previsto) {
    return `<button type="button" class="lanc previsto" data-abrir-fixas="${l.mes || ''}" title="Previsão pela última cobrança. Toque pra pular o mês, mudar o valor ou parar de prever">
      <span class="lanc-ic gasto${emojiDe(l.descricao) ? ' com-emoji' : ''}">${icone('repeat', 18)}${emojiDe(l.descricao) ? `<img class="emo" src="${urlEmoji(emojiDe(l.descricao))}" alt="" loading="lazy" onerror="this.remove()">` : ''}</span>
      <span class="lanc-txt"><b>${esc(l.descricao)}${l.quem ? ` <span class="etq quem">${esc(l.quem)}</span>` : ''}</b><small><span class="etq fixo">fixo</span>${l.atrasada ? '<span class="etq atrasada">atrasada</span>' : '<span class="etq">previsto</span>'}${esc(l.categoria || '')}${formaTag(l.forma)}</small></span>
      <span class="lanc-val neg">${oculto() ? m(0) : `−${C.moeda(l.valor)}`}</span>
    </button>`;
  }
  const cls = (ICONE_TIPO[l.tipo] || ['', ''])[1];
  const dom = logoDe(l), ic = iconeCat(l), emo = dom ? null : emojiDe(l.descricao);
  const volta = l.tipo === 'ENTRADA' || l.categoria === 'Resgate' || l.categoria === 'Rendimentos';
  const marca = (l.quem ? ` <span class="etq quem">${esc(l.quem)}</span>` : '') + (l.origem && !['planilha', 'copia', 'pluggy', 'fixo'].includes(l.origem) ? ` <span class="etq">${esc(l.origem)}</span>` : '');
  const aviso = (l.privado && conta.info?.parceiro ? `<span class="etq privado" title="Borrado pra ${esc(nomeParceiro())}">${icone('lock', 11)}só seu</span>` : '') + (ehFixo(l) ? '<span class="etq fixo">fixo</span>' : '') + (l.revisar ? `<span class="etq revisar">${l.sugerido ? 'sugerido pela IA' : 'revisar'}</span>` : l.sugerido ? '<span class="etq" title="Categoria escolhida pela IA">IA</span>' : '')
    + (l.data_real && l.data_real !== l.data ? `<span class="etq competencia" title="Caiu em ${l.data_real.split('-').reverse().join('/')}, conta no mês de ${C.MESES_LONGOS[Number(l.data.slice(5, 7)) - 1].toLowerCase()}">conta pra ${C.MESES_LONGOS[Number(l.data.slice(5, 7)) - 1].toLowerCase()}</span>` : '');
  return `<button class="lanc" data-id="${l.id}">
      <span class="lanc-ic ${cls}${emo ? ' com-emoji' : ''}">${icone(ic, 18)}${dom ? `<img src="https://icons.duckduckgo.com/ip3/${dom}.ico" alt="" loading="lazy" onerror="this.remove()">` : emo ? `<img class="emo" src="${urlEmoji(emo)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</span>
      <span class="lanc-txt"><b>${esc(semFixo(l.descricao) || l.categoria)}${marca}</b><small>${aviso}${esc(l.categoria)}${formaTag(l.forma)}</small></span>
      <span class="lanc-val ${volta ? 'pos' : l.tipo === 'SAÍDA' ? 'neg' : ''}">${oculto() ? m(0) : `${l.tipo === 'SAÍDA' ? '−' : volta ? '+' : ''}${C.moeda(l.valor)}`}${l.cashback ? `<small>cashback ${m(l.cashback)}</small>` : ''}</span>
    </button>`;
}

// saldo das contas no fim de cada dia, do ano base pra cá (antes dele não tem saldo inicial conhecido).
// Mesma conta do card Contas: ajuste + entradas - saídas - aplicações + resgates + rendimentos
function saldosPorDia() {
  const P = ctx.P(), mapa = new Map();
  if (soLeitura() || !P?.atual?.length || P.saldosOcultos) return mapa;
  const efeito = l => {
    const v = Math.round((Number(l.valor) || 0) * 1e4);
    let e = 0;
    if (l.tipo === 'ENTRADA') e += v; else if (l.tipo === 'SAÍDA') e -= v;
    if (l.categoria === 'Investimento') e -= v; else if (l.categoria === 'Resgate' || l.categoria === 'Rendimentos') e += v;
    return e;
  };
  const porDia = new Map();
  // igual ao card Contas: dinheiro vivo não passa pelo banco e parcela futura ainda não aconteceu
  for (const l of C.desdeBase(P)) if (l.data) porDia.set(l.data, (porDia.get(l.data) || 0) + (l.forma === 'Dinheiro' ? 0 : efeito(l)));
  let acc = Math.round((P.ajuste || 0) * 1e4);
  for (const d of [...porDia.keys()].sort()) { acc += porDia.get(d); mapa.set(d, Math.round(acc / 100) / 100); }
  return mapa;
}

// cashback da forma escolhida (Ajustes → Categorias e formas), só quando o campo está vazio
function sugerirCashback() {
  const f = $('#form-lanc');
  let tab = {};
  try { const c = ctx.P().config.cashback_formas; tab = typeof c === 'string' ? JSON.parse(c) : (c || { 'InfinitePay Crédito': 1.5 }); } catch { tab = {}; }
  const pct = Number(tab[f.forma.value]) || 0, v = numero(f.valor.value);
  if (pct && Number.isFinite(v) && f.tipo.value === 'SAÍDA' && !f.cashback.value.trim()) f.cashback.value = String(Math.round(v * pct) / 100).replace('.', ',');
}

function abrir(l, pre = null) {
  editando = l;
  deExtrato = pre?.origem || null;
  const f = $('#form-lanc');
  const app = !soLeitura();
  const L = listas();
  // categoria e forma em lista suspensa (no computador o "datalist" quase não aparecia); "Nova…" abre o campo de texto
  const montarSel = (sel, campo, itens, atual, grupos) => {
    const lista = [...new Set([...itens, ...(atual ? [atual] : [])])];
    const opt = v => `<option value="${esc(v)}">${esc(v)}</option>`;
    sel.innerHTML = '<option value="" disabled>Escolha…</option>'
      + (grupos ? grupos.map(([rot, xs]) => { const g = xs.filter(x => lista.includes(x)); return g.length ? `<optgroup label="${rot}">${g.map(opt).join('')}</optgroup>` : ''; }).join('')
        + lista.filter(x => !grupos.some(([, xs]) => xs.includes(x))).map(opt).join('') : lista.map(opt).join(''))
      + '<option value="__nova">+ Nova…</option>';
    sel.value = atual || '';
    campo.value = atual || ''; campo.hidden = true;
    sel.onchange = () => {
      if (sel.value === '__nova') { campo.value = ''; campo.hidden = false; campo.focus(); }
      else { campo.value = sel.value; campo.hidden = true; }
      if (campo === f.forma) sugerirCashback();
      // a categoria já diz o tipo: entrada, investimento ou gasto
      if (campo === f.categoria && sel.value !== '__nova') {
        const tipo = ['Investimento', 'Resgate', 'Rendimentos'].includes(sel.value) ? 'INVESTIMENTO' : gruposCat[1][1].includes(sel.value) ? 'ENTRADA' : P.listas.despesas.includes(sel.value) ? 'SAÍDA' : null;
        if (tipo && [...f.tipo.options].some(o => o.value === tipo || o.text === tipo)) f.tipo.value = tipo;
      }
    };
  };
  const P = ctx.P();
  const gruposCat = [['Gastos', P.listas.despesas], ['Entradas', [...new Set(['Salário', ...(P.config.lista_entradas || [])])]], ['Investimentos', ['Investimento', 'Resgate', 'Rendimentos']]];
  montarSel(f.categoria_sel, f.categoria, L.categorias, l?.categoria || '', gruposCat);
  montarSel(f.forma_sel, f.forma, L.formas, l?.forma || '', null);
  f.tipo.innerHTML = L.tipos.map(t => `<option>${esc(t)}</option>`).join('');
  $('#lanc-titulo').textContent = l ? (app ? 'Editar lançamento' : 'Lançamento') : 'Novo lançamento';
  $('#lanc-dica').textContent = app ? '' : 'Na visão do casal é só pra ver.';
  const hoje = new Date();
  const iso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
  // com "conta pro mês seguinte", a data no formulário é a do dia em que caiu
  f.data.value = l?.data_real || l?.data || iso;
  f.seguinte.checked = !!(l?.data_real && l.data_real !== l.data);
  f.fixo.checked = ehFixo(l);
  // só com conta de casal: esse lançamento fica borrado pra outra pessoa, mesmo com os lançamentos à mostra
  const par = conta.info?.parceiro;
  $('#lanc-privado-rot').hidden = !par || !app;
  if (par) { $('#lanc-privado-tit').textContent = `Esconder de ${nomeParceiro()}`; $('#lanc-privado-dica').textContent = `Fica borrado pra ${nomeParceiro()} mesmo com os seus lançamentos à mostra (um presente, por exemplo)`; }
  f.privado.checked = !!l?.privado;
  f.valor.value = l ? String(l.valor ?? '').replace('.', ',') : '';
  f.tipo.value = l?.tipo || 'SAÍDA';
  f.cashback.value = l?.cashback ? String(l.cashback).replace('.', ',') : '';
  f.descricao.value = semFixo(l?.descricao || '');
  if (pre) {
    for (const [k, v] of Object.entries(pre.campos)) if (f[k]) f[k].value = v;
    for (const [sel, campo] of [[f.categoria_sel, f.categoria], [f.forma_sel, f.forma]]) {
      if (campo.value && ![...sel.options].some(o => o.value === campo.value)) sel.insertAdjacentHTML('afterbegin', `<option value="${esc(campo.value)}">${esc(campo.value)}</option>`);
      sel.value = campo.value;
    }
  }
  for (const el of f.elements) if (el.name) el.disabled = !app;
  $('#lanc-salvar').hidden = !app;
  $('#lanc-excluir').hidden = !app || !l;
  $('#lanc-cancelar').textContent = app ? 'Cancelar' : 'Fechar';
  const quando = l?.alterado_em ? new Date(l.alterado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
  const origens = { planilha: 'veio da planilha', copia: 'copiado da planilha', manual: 'lançado no app', pluggy: 'veio do banco (pela nuvem)', fixo: 'gasto fixo lançado pela nuvem', telegram: 'veio do Telegram' };
  $('#lanc-origem').textContent = pre ? `veio do banco e tinha ficado de fora: ${pre.origem.motivo || ''}` : l ? `${origens[l.origem] || l.origem || ''}${quando ? ` · alterado em ${quando}` : ''}${l.nota ? ` · ${l.nota}` : ''}` : '';
  $('#lanc-status').textContent = '';
  const rv = $('#lanc-revisar');
  let opcoes = [];
  try { opcoes = l?.opcoes ? JSON.parse(l.opcoes) : []; } catch { /* sem sugestões */ }
  rv.hidden = !((l?.revisar || l?.sugerido) && app);
  if (!rv.hidden) {
    rv.innerHTML = `<p>${icone(l.sugerido ? 'sparkles' : 'info-circle', 16)}<span>${esc(l.revisar || 'categoria escolhida pela IA')}</span></p>`
      + (opcoes.length ? `<div class="chips">${opcoes.map(o => `<button type="button" class="chip" data-opcao="${esc(o)}">${esc(o)}</button>`).join('')}</div>` : '')
      + `<small>${!l.revisar ? 'Se estiver errada, troque: as outras desse lugar mudam junto' : l.revisar === C.SUGERIDA ? 'Ao salvar, as outras desse lugar saem da revisão junto' : 'Ao salvar, sai da lista de revisão'} e as próximas já vêm assim.</small>`;
    rv.onclick = e => { const b = e.target.closest('[data-opcao]'); if (b) { f.descricao.value = b.dataset.opcao; f.descricao.dispatchEvent(new Event('input', { bubbles: true })); } };
  }
  $('#lanc-salvar').textContent = l?.revisar && app ? 'Confirmar' : 'Salvar';
  $('#lanc').showModal();
}

// o que a IA pôs em Outros ela não soube dizer: esses continuam um por um
const sugeridas = () => cache.linhas.filter(l => l.revisar === C.SUGERIDA && l.categoria !== 'Outros');
async function confirmarSugeridas() {
  const cats = new Map();
  for (const l of sugeridas()) { const c = cats.get(l.categoria) || new Map(); c.set(l.descricao, (c.get(l.descricao) || 0) + 1); cats.set(l.categoria, c); }
  const corpo = [...cats].map(([c, ls]) => `<p><b>${esc(c)}</b><br>${[...ls].map(([d, n]) => `${esc(d)}${n > 1 ? ` (${n})` : ''}`).join(', ')}</p>`).join('');
  if (!(await confirmar({ titulo: 'Estão certas?', corpo: `${corpo}<p class="dica">As próximas compras desses lugares já vêm assim.</p>`, ok: 'Confirmar todos' }))) return;
  try {
    const r = await pedir('/api/lancamentos/confirmar', { method: 'POST' });
    await mostrarLista(true); ctx.aoMudar();
    ctx.avisar?.(`${r.confirmados} confirmados`);
  } catch (e) { ctx.avisar?.(`Não deu: ${e.message}`); }
}

async function salvar() {
  const f = $('#form-lanc');
  const valor = numero(f.valor.value), cashback = numero(f.cashback.value || '0');
  if (!Number.isFinite(valor)) { $('#lanc-status').textContent = 'Valor inválido'; return; }
  const desc = semFixo(f.descricao.value.trim());
  const corpo = { data: f.data.value, valor, cashback: Number.isFinite(cashback) ? cashback : 0, tipo: f.tipo.value,
    categoria: f.categoria.value.trim(), forma: f.forma.value.trim(), descricao: f.fixo.checked ? `${desc || f.categoria.value.trim()} - fixo` : desc,
    seguinte: f.seguinte.checked, ...(conta.info?.parceiro ? { privado: f.privado.checked } : {}) };
  $('#lanc-status').textContent = 'Salvando…';
  try {
    const r = editando
      ? await pedir(`/api/lancamentos/${editando.id}`, { method: 'PUT', body: JSON.stringify(corpo) })
      : await pedir('/api/lancamentos', { method: 'POST', body: JSON.stringify(corpo) });
    if (deExtrato && !editando) {
      await pedir(`/api/extrato/${encodeURIComponent(deExtrato.id)}/lancar`, { method: 'POST', body: JSON.stringify({ lancamento_id: r.lancamento.id }) }).catch(() => {});
      extrato.itens = extrato.itens.filter(x => x.id !== deExtrato.id);
      deExtrato = null;
    }
    cache.linhas = cache.linhas.filter(l => l.id !== r.lancamento.id).concat([r.lancamento])
      .sort((a, b) => (b.data || '').localeCompare(a.data || '') || b.linha - a.linha);
    $('#lanc').close();
    invalidarFixas();
    if (r.parcelas) { await mostrarLista(true); ctx.avisar?.(`${corpo.privado ? 'Escondida' : 'À mostra'} com as outras parcelas`); }
    else if (r.iguais) { await mostrarLista(true); ctx.avisar?.(r.iguais === 1 ? 'Mais 1 do mesmo lugar confirmado' : `Mais ${r.iguais} do mesmo lugar confirmados`); } else desenharTabela();
    ctx.aoMudar();
  } catch (e) { $('#lanc-status').textContent = `Não salvou: ${e.message}`; }
}

async function excluir() {
  if (!editando || !(await confirmar({ titulo: 'Excluir lançamento?', corpo: esc(`"${editando.descricao || editando.categoria}" de ${dataBr(editando.data)}`), ok: 'Excluir', perigo: true }))) return;
  try {
    await pedir(`/api/lancamentos/${editando.id}`, { method: 'DELETE' });
    cache.linhas = cache.linhas.filter(l => l.id !== editando.id);
    $('#lanc').close();
    invalidarFixas();
    desenharTabela();
    ctx.aoMudar();
  } catch (e) { $('#lanc-status').textContent = `Não excluiu: ${e.message}`; }
}

// Excel com a mesma tabela da planilha; um ano por vez (Lançamentos_AAAA), como no arquivo original
function exportar() {
  const anoSel = Number($('#f-ano').value) || ctx.P().ano;
  const ls = cache.linhas.filter(l => l.ano === anoSel).slice().sort((a, b) => a.linha - b.linha);
  const blob = planilha({
    aba: 'Lançamentos', tabela: `Lançamentos_${anoSel}`, colunas: COLUNAS,
    linhas: ls.map(l => [l.data, l.mes, l.categoria, l.tipo, l.forma, l.descricao, l.valor, l.cashback || 0]),
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Lançamentos ${anoSel}.xlsx`;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
