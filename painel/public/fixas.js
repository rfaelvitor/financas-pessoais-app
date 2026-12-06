// Contas fixas: o que já foi pago no mês (e quando), o que falta (e o dia previsto) e as dos próximos meses
import * as C from './calc.js';
import { icone } from './icones.js';
import { conta, nomeEu, nomeParceiro, alheio, borrao, valorBorrado } from './contas.js';
import { confirmar, lerDinheiro } from './campos.js';
import { sugerirFixas, lerAjustesFixas, situacaoDoMes } from './fixas-base.js';

let h = null;
let dados = null, chave = '', carregando = null;

export function iniciarFixas(helpers) {
  h = helpers;
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-abrir-fixas]');
    if (b) { e.preventDefault(); abrirFixas(b.dataset.abrirFixas || ''); }
    // no "Saldo após as fixas": tira do mês uma conta que não vai acontecer
    const p = e.target.closest('[data-fx-pular]');
    if (p) {
      e.preventDefault(); e.stopPropagation();
      mudarFixa({ acao: 'pular', nome: p.dataset.fxPular }).then(() => h.avisar?.(`${p.dataset.fxPular} fora da previsão deste mês`), er => h.avisar?.(`Não mudou: ${er.message}`));
    }
  });
}

const ymDe = iso => iso.slice(0, 7);
const somaMes = (ym, n) => { const [a, m] = ym.split('-').map(Number); const d = new Date(a, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const nomeMes = ym => `${C.MESES_LONGOS[Number(ym.slice(5, 7)) - 1].replace(/^./, c => c.toUpperCase())}${ym.slice(0, 4) !== String(new Date().getFullYear()) ? ` de ${ym.slice(0, 4)}` : ''}`;
const dataBr = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const diasNoMes = ym => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
const noDia = (ym, dia) => `${ym}-${String(Math.min(dia, diasNoMes(ym))).padStart(2, '0')}`;

async function buscar(dono) {
  const r = await fetch('/api/fixas', { credentials: 'same-origin', headers: dono ? { 'x-conta': dono } : {} });
  if (!r.ok) throw new Error(`erro ${r.status}`);
  return r.json();
}

// carrega uma vez por conta aberta; no casal junta as duas com o nome de quem é
export function carregarFixas(forcar = false) {
  const k = chaveAtual();
  if (!forcar && dados && chave === k) return Promise.resolve(dados);
  if (carregando && chave === k) return carregando;
  chave = k;
  carregando = (async () => {
    try {
      // os meses pulados de cada conta vão junto dela (no casal cada pessoa tem os seus)
      const comPulos = (d, quem) => d.itens.map(x => ({ ...x, quem, pulos: Object.keys(d.pular || {}).filter(m => d.pular[m].includes(x.nome)) }));
      if (conta.visao === 'casal' && conta.info?.parceiro) {
        const [a, b] = await Promise.all([buscar(conta.info.eu?.dono), buscar(conta.info.parceiro.dono)]);
        dados = { hoje: a.hoje, itens: [...comPulos(a, nomeEu()), ...comPulos(b, nomeParceiro())] };
      } else { const d = await buscar(); dados = { hoje: d.hoje, itens: comPulos(d, undefined), dispensadas: d.dispensadas || [], mantidas: d.mantidas || {} }; }
    } catch { dados = dados || { hoje: C.hojeIso(), itens: [] }; }
    carregando = null;
    return dados;
  })();
  return carregando;
}
const chaveAtual = () => `${conta.visao}|${conta.info?.parceiro?.dono || ''}`;
export const fixasCarregadas = () => (chave === chaveAtual() && !carregando ? dados : null);
export function invalidarFixas() { dados = null; chave = ''; }

export { situacaoDoMes };

// o que ainda vai sair da conta neste mês (pro "Saldo após as fixas")
export function faltamNoMes(hoje = C.hojeIso()) {
  if (!dados) return null;
  // lançada mas ainda sem cobrança no banco também não saiu da conta
  return situacaoDoMes(dados.itens, ymDe(hoje), hoje).filter(x => x.status === 'falta' || x.status === 'lancado');
}

// próximas cobranças, com data futura: uma por conta fixa (a mais próxima) ou todas até `meses` à frente
export function proximasFixas(meses = 6, hoje = C.hojeIso()) {
  if (!dados) return [];
  const r = [];
  for (let i = 0; i <= meses; i++) {
    const ym = somaMes(ymDe(hoje), i);
    for (const x of situacaoDoMes(dados.itens, ym, hoje)) {
      // atrasada (o dia passou e não saiu do banco) continua nos Próximos, marcada
      if (x.status === 'pago' || x.status === 'pulada' || x.status === 'lancado' || (x.previsto <= hoje && !x.atrasado)) continue;
      r.push({ id: `fixa-${x.nome}-${ym}`, atrasada: x.atrasado, serie: `${x.quem || ''}|${x.nome}`, data: x.previsto, descricao: x.nome, valor: x.valor, categoria: x.categoria || 'Contas fixas',
        forma: x.forma, tipo: 'SAÍDA', quem: x.quem, oculto: x.oculto, previsto: true, fixo: true, mes: ym });
    }
  }
  return r.sort((a, b) => a.data.localeCompare(b.data));
}

const minha = x => !x.oculto && !alheio(x.quem) && (!x.quem || x.quem === nomeEu() || conta.visao === 'parceiro');
const linha = (x, ym) => {
  const esc = h.esc, m = h.m;
  const fora = x.oculto || alheio(x.quem);
  const st = x.status === 'pago' ? `<span class="fx-st pago">${icone('check', 14)}pago ${x.quando ? dataBr(x.quando) : ''}</span>`
    : x.status === 'lancado' ? `<span class="fx-st lancado">lançado · ainda sem cobrança no banco</span>`
      : x.status === 'pulada' ? '<span class="fx-st pulada">não vai ter neste mês</span>'
        : x.variavel ? `<span class="fx-st falta">varia · média ${h.m(x.media)}/mês${x.gasto ? ` · já foi ${h.m(x.gasto)}` : ''}</span>`
          : `<span class="fx-st ${x.atrasado ? 'atrasado' : 'falta'}">${x.atrasado ? 'era pra ' : 'falta · '}dia ${Number(x.previsto.slice(8, 10))}</span>`;
  const b = (fx, rot, extra = '') => `<button type="button" class="link${fx === 'parar' ? ' perigo' : ''}" data-fx="${fx}" data-nome="${esc(x.nome)}" data-mes="${ym}" data-valor="${x.valor}"${extra}>${rot}</button>`;
  const vari = b('variavel', x.variavel ? 'Valor fixo (última cobrança)' : 'Valor varia: usar a média', ` data-ligar="${x.variavel ? '0' : '1'}"`);
  const acoes = !minha(x) ? '' : x.status === 'pulada' ? b('despular', 'Voltar a prever neste mês')
    : x.status === 'pago' ? (x.variavel ? '' : b('valor', 'Mudar valor ou dia')) + vari
      : b('pular', 'Não vai ter neste mês') + (x.variavel ? '' : b('valor', 'Mudar valor ou dia')) + vari + b('parar', 'Parar de prever');
  return `<li class="${fora ? 'censurado' : ''}${x.status === 'pulada' ? ' pulada' : ''}"><div class="fx-linha"><span class="fx-nome"><b>${fora ? borrao(x.nome) : esc(x.nome)}${x.quem ? ` <span class="etq quem">${esc(x.quem)}</span>` : ''}</b>${st}</span>
    <b class="fx-val">${fora ? valorBorrado() : m(x.valor)}</b>${acoes ? `<button type="button" class="ic-btn peq" data-fx-mais aria-label="Opções">${icone('dots', 16)}</button>` : ''}</div>
    ${acoes ? `<div class="fx-acoes" hidden>${acoes}</div>` : ''}</li>`;
};

// pular o mês, parar de prever, voltar, mudar valor ou dia, criar e remover (o chat usa o mesmo caminho)
export async function mudarFixa(corpo) {
  const r = await fetch('/api/fixas', { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || `erro ${r.status}`);
  invalidarFixas();
  await carregarFixas(true);
  dispatchEvent(new CustomEvent('fixas-mudaram'));
  return j;
}
// gastos que parecem conta fixa e contas que sumiram (só na própria conta)
export function sugestoesFixas() {
  if (!dados || conta.visao !== 'eu' || !h?.linhas) return { novas: [], sumidas: [] };
  const aj = lerAjustesFixas({ dispensadas: dados.dispensadas, mantidas: dados.mantidas });
  return sugerirFixas(h.linhas(), dados.itens, aj, C.hojeIso());
}
const paradas = () => (dados?.itens || []).filter(x => x.parada && minha(x));
export const nomesFixas = () => [...new Set((dados?.itens || []).filter(minha).map(x => x.nome))];

export async function abrirFixas(mesInicial = '') {
  const dlg = document.getElementById('dlg-fixas');
  const corpo = dlg.querySelector('.cart-corpo');
  const hoje = C.hojeIso();
  let ym = mesInicial || ymDe(hoje);
  const desenhar = () => {
    const lista = situacaoDoMes(dados?.itens || [], ym, hoje);
    const pagas = lista.filter(x => x.status === 'pago'), puladas = lista.filter(x => x.status === 'pulada');
    const outras = lista.filter(x => x.status !== 'pago' && x.status !== 'pulada');
    const soma = l => l.reduce((t, x) => t + x.valor, 0);
    const pr = paradas();
    corpo.innerHTML = `<div class="cart-topo"><h2>${icone('repeat', 20)} Contas fixas</h2></div>
      <div class="fx-mes"><button class="icone-btn" data-mes="-1" aria-label="Mês anterior">${icone('chevron-left', 18)}</button><b>${nomeMes(ym)}</b><button class="icone-btn" data-mes="1" aria-label="Próximo mês">${icone('chevron-right', 18)}</button></div>
      ${!dados ? '<p class="dica">Carregando…</p>' : !lista.length ? '<p class="dica">Nenhuma conta fixa nesse mês. Crie uma aqui embaixo, marque um lançamento como "Gasto fixo" ou peça no chat ("nova conta fixa: academia 99 todo dia 10").</p>' : `
      <div class="fx-resumo"><span><small>Já pagas</small><b class="pos">${h.m(soma(pagas))}</b><em>${pagas.length} de ${pagas.length + outras.length}</em></span><span><small>Faltam</small><b class="neg">${h.m(soma(outras))}</b><em>${outras.length} ${outras.length === 1 ? 'conta' : 'contas'}</em></span></div>
      ${outras.length ? `<h3>Faltam</h3><ul class="fx-lista">${outras.map(x => linha(x, ym)).join('')}</ul>` : ''}
      ${pagas.length ? `<h3>Pagas</h3><ul class="fx-lista">${pagas.map(x => linha(x, ym)).join('')}</ul>` : ''}
      ${puladas.length ? `<h3>Não vão ter neste mês</h3><ul class="fx-lista">${puladas.map(x => linha(x, ym)).join('')}</ul>` : ''}`}
      ${sugHtml()}
      ${pr.length ? `<details class="fx-paradas"><summary>Paradas (${pr.length})</summary><ul class="fx-lista">${pr.map(x => `<li><div class="fx-linha"><span class="fx-nome"><b>${h.esc(x.nome)}</b><span class="fx-st">fora da previsão</span></span><button type="button" class="link" data-fx="voltar" data-nome="${h.esc(x.nome)}">Voltar a prever</button></div></li>`).join('')}</ul></details>` : ''}
      <button type="button" class="botao claro peq fx-nova" data-fx-nova>${icone('plus', 15)} Nova conta fixa</button>
      <p class="dica">Pago é a cobrança que o banco mostrou (ou o lançamento, quando a conta não passa pelo banco). O dia previsto é o da última cobrança. Conta que muda todo mês (gasolina, luz) pode usar a média dos últimos 3 meses. Toque em ⋯ pra pular um mês, mudar o valor, usar a média ou parar de prever.</p>`;
  };
  const sugHtml = () => {
    if (ym !== ymDe(hoje)) return '';
    const sg = sugestoesFixas();
    if (!sg.novas.length && !sg.sumidas.length) return '';
    const d = iso => `${C.MESES_LONGOS[Number(iso.slice(5, 7)) - 1]}`;
    return `<h3>Sugestões</h3><ul class="fx-lista fx-sug">${sg.novas.map(x => `<li><div class="fx-linha"><span class="fx-nome"><b>${h.esc(x.nome)}</b><span class="fx-st">parece conta fixa · todo dia ~${x.dia} nos últimos 3 meses</span></span><b class="fx-val">${h.m(x.valor)}</b></div>
        <div class="fx-acoes"><button type="button" class="link" data-sug-criar='${h.esc(JSON.stringify(x))}'>Virar conta fixa</button><button type="button" class="link" data-sug-dispensar="${h.esc(x.chave)}">Não é</button></div></li>`).join('')}
      ${sg.sumidas.map(x => `<li><div class="fx-linha"><span class="fx-nome"><b>${h.esc(x.nome)}</b><span class="fx-st atrasado">não aparece desde ${d(x.desde)}</span></span><b class="fx-val">${h.m(x.valor)}</b></div>
        <div class="fx-acoes"><button type="button" class="link perigo" data-fx="parar" data-nome="${h.esc(x.nome)}">Parar de prever</button><button type="button" class="link" data-sug-manter="${h.esc(x.nome)}">Ainda pago</button></div></li>`).join('')}</ul>`;
  };
  const acao = async b => {
    const nome = b.dataset.nome, tipo = b.dataset.fx;
    try {
      if (tipo === 'valor') {
        const v = await confirmar({ titulo: `Mudar ${nome}`, corpo: '<p class="dica">Valor novo e, se mudou, o dia (ex.: "49,90" ou "49,90 dia 12").</p>', ok: 'Salvar', campo: { rotulo: 'Valor e dia', valor: String(b.dataset.valor || '').replace('.', ',') } });
        if (!v) return;
        const md = String(v).match(/dia\s*(\d{1,2})/i), valor = lerDinheiro(String(v).replace(/dia\s*\d{1,2}/i, '').trim());
        await mudarFixa({ acao: 'valor', nome, valor: valor > 0 ? valor : null, dia: md ? Number(md[1]) : null, mes: ym });
      } else if (tipo === 'parar') {
        if (!(await confirmar({ titulo: `Parar de prever ${nome}?`, corpo: '<p>Ela sai da previsão de todos os meses. Dá pra voltar em "Paradas", nesta janela.</p>', ok: 'Parar' }))) return;
        await mudarFixa({ acao: 'parar', nome });
      } else if (tipo === 'variavel') {
        await mudarFixa({ acao: 'variavel', nome, ligar: b.dataset.ligar === '1' });
      } else await mudarFixa({ acao: tipo, nome, mes: b.dataset.mes || ym });
      h.avisar?.('Contas fixas atualizadas');
    } catch (e) { h.avisar?.(`Não mudou: ${e.message}`); }
    desenhar();
  };
  corpo.onclick = async e => {
    const sc = e.target.closest('[data-sug-criar]'), sd = e.target.closest('[data-sug-dispensar]'), sm = e.target.closest('[data-sug-manter]');
    if (sc || sd || sm) {
      try {
        if (sc) { const x = JSON.parse(sc.dataset.sugCriar); await mudarFixa({ acao: 'criar', nome: x.nome, valor: x.valor, dia: x.dia, categoria: x.categoria, forma: x.forma }); h.avisar?.(`${x.nome} virou conta fixa`); }
        else if (sd) { await mudarFixa({ acao: 'dispensar', nome: sd.dataset.sugDispensar }); h.avisar?.('Não sugiro mais esse'); }
        else { await mudarFixa({ acao: 'manter', nome: sm.dataset.sugManter }); h.avisar?.('Combinado, continua prevista'); }
      } catch (er) { h.avisar?.(`Não mudou: ${er.message}`); }
      desenhar(); return;
    }
    const mais = e.target.closest('[data-fx-mais]');
    if (mais) { const a = mais.closest('li').querySelector('.fx-acoes'); if (a) a.hidden = !a.hidden; return; }
    const b = e.target.closest('[data-fx]');
    if (b) { await acao(b); return; }
    if (e.target.closest('[data-fx-nova]')) {
      const v = await confirmar({ titulo: 'Nova conta fixa', corpo: '<p class="dica">Nome, valor e o dia, se souber. Ex.: "academia 99,90 dia 10".</p>', ok: 'Criar', campo: { rotulo: 'Conta', placeholder: 'academia 99,90 dia 10' } });
      if (!v) return;
      const md = String(v).match(/dia\s*(\d{1,2})/i), resto = String(v).replace(/dia\s*\d{1,2}/i, ' ');
      const mv = resto.match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/);
      const nome = resto.replace(mv?.[0] || '', ' ').replace(/\s+/g, ' ').trim();
      if (!nome || !mv) { h.avisar?.('Escreva o nome e o valor, ex.: academia 99,90'); return; }
      try { await mudarFixa({ acao: 'criar', nome, valor: lerDinheiro(mv[1]), dia: md ? Number(md[1]) : null }); h.avisar?.('Conta fixa criada'); } catch (er) { h.avisar?.(`Não criou: ${er.message}`); }
      desenhar(); return;
    }
    const b2 = e.target.closest('[data-mes]');
    if (b2 && !b2.dataset.fx) { ym = somaMes(ym, Number(b2.dataset.mes)); desenhar(); }
  };
  desenhar();
  dlg.showModal();
  if (!dados) { await carregarFixas(); desenhar(); }
}
