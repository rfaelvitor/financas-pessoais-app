// Investimentos por instituição (com a janela de cada ativo) e cartões de crédito, tudo a partir do que a Pluggy lê
import * as C from './calc.js';
import { icone } from './icones.js';
import { alheio, borrao, valorBorrado } from './contas.js';

let h = null;
export function iniciarCarteira(helpers) {
  h = helpers;
  document.addEventListener('click', e => {
    if (e.target.closest('[data-abrir-invest]')) { e.preventDefault(); abrirInvestimentos(); }
    if (e.target.closest('[data-abrir-cartoes]')) { e.preventDefault(); abrirCartoes(); }
  });
}

const dataBr = iso => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const diaMes = iso => dataBr(iso).slice(0, 5);
const pct = (v, casas = 1) => `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
const somaMes = (ym, n) => { const [a, m] = ym.split('-').map(Number); const d = new Date(a, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const nomeMes = ym => `${C.MESES_LONGOS[Number(ym.slice(5, 7)) - 1].toLowerCase()}${ym.slice(0, 4) !== String(new Date().getFullYear()) ? ` de ${ym.slice(0, 4)}` : ''}`;

function logoInst(nome) {
  const logo = h.logoBanco(nome);
  return `<span class="banco-logo">${logo ? `<img src="${logo}" alt="" loading="lazy" onerror="this.remove()">` : ''}<b>${h.esc(String(nome || '?').slice(0, 1))}</b></span>`;
}
const icCartao = () => `<span class="banco-logo cc-ic">${icone('credit-card', 16)}</span>`;

// no card Investido: uma linha por instituição, como as contas. O resto do detalhe fica na janela
const quantos = ls => `${ls.length} ${ls.every(a => a.subtipo === 'Cofrinho') ? 'cofrinho' : 'ativo'}${ls.length === 1 ? '' : 's'}`;
export function desenharInvestido(put, pelosLanc) {
  const P = h.P(), el = document.getElementById('n-invest-inst');
  if (!el) return false;
  const cart = C.carteira(P, pelosLanc);
  if (!cart.lista.length) { el.innerHTML = ''; el.hidden = true; return false; }
  el.hidden = false;
  el.innerHTML = cart.lista.map(g => `<li>${logoInst(g.instituicao)}<span class="banco-nome">${h.esc(g.instituicao)} <small>${quantos(g.ativos)}</small></span><b class="banco-valor">${h.m(g.valor)}</b><span></span></li>`).join('');
  put('investAno', ''); put('investRende', '');
  return true;
}

// evolução do total investido, pelos retratos diários
function grafico(hist, semCofrinhos) {
  const porDia = new Map();
  for (const x of hist) porDia.set(x.dia, (porDia.get(x.dia) || 0) + x.valor);
  const pts = [...porDia.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  if (pts.length < 2) return '<p class="cart-nota">O gráfico de evolução aparece a partir do segundo dia de leitura.</p>';
  const W = 320, H = 90, vs = pts.map(p => p[1]), min = Math.min(...vs), max = Math.max(...vs), amp = max - min || 1;
  const xy = pts.map((p, i) => [i / (pts.length - 1) * W, H - 8 - (p[1] - min) / amp * (H - 16)]);
  const linha = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const dif = vs.at(-1) - vs[0];
  return `<div class="cart-graf"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${linha}L${W},${H}L0,${H}Z" class="area"/><path d="${linha}" class="linha"/></svg>
    <p class="cart-nota">De ${dataBr(pts[0][0])} a ${dataBr(pts.at(-1)[0])}: <b class="${dif >= 0 ? 'pos' : 'neg'}">${dif >= 0 ? '+' : '−'}${h.m(Math.abs(dif))}</b> (inclui aplicações e resgates${semCofrinhos ? ', sem os cofrinhos' : ''})</p></div>`;
}

const ehResgate = t => /sell|resgat|withdraw/i.test(t);
const taxaDe = a => (a.taxa != null ? `${a.taxa.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%${a.indexador ? ` do ${h.esc(a.indexador)}` : ''}` : '');
const movsHtml = movs => (movs?.length ? `<details class="ativo-movs"><summary>Movimentações (${movs.length})</summary>${movs.some(mv => /buy|aplic/i.test(mv.tipo)) ? '' : '<p class="cart-nota">O banco só mandou os resgates; as aplicações mais antigas não vêm pela Pluggy.</p>'}<ul>${movs.map(mv => `<li><span>${ehResgate(mv.tipo) ? 'Resgate' : /buy|aplic/i.test(mv.tipo) ? 'Aplicação' : h.esc(mv.tipo)}<small>${dataBr(mv.data)}</small></span><b class="${ehResgate(mv.tipo) ? 'neg' : 'pos'}">${ehResgate(mv.tipo) ? '−' : '+'}${h.m(mv.valor)}</b></li>`).join('')}</ul></details>` : '');
// cofrinhos do banco num bloco só: o banco não separa o que cada um rendeu
const cofrinhosHtml = g => `<article class="inv-ativo">${g.ativos.filter(C.ehCofrinho).map(a => `<div class="ativo-topo"><span><b>${h.esc(a.nome)}</b>${a.taxa != null ? `<small>${taxaDe(a)}</small>` : ''}</span><b>${h.m(a.saldo)}</b></div>`).join('')}
  ${g.rendLido ? `<p class="cart-nota">Já renderam <b class="pos">${h.m(g.rendLido)}</b></p>` : ''}${movsHtml(g.movs)}</article>`;

function abrirInvestimentos() {
  const P = h.P(), dlg = document.getElementById('dlg-invest');
  const s = C.saldos(P);
  const cart = C.carteira(P, s.pelosLanc);
  if (!cart.lista.length) cart.total = s.investimento;
  const atualizado = P.investimentos?.[0]?.atualizado_em;
  const mes = C.rendeuNoMes(P);
  const nome = C.MESES_LONGOS[new Date().getMonth()].toLowerCase();
  let html = `<header class="cart-topo"><div><small>Investido hoje${atualizado ? ` · lido em ${dataBr(atualizado)}` : ''}</small><b class="cart-total">${h.m(cart.total)}</b>`
    + (cart.lista.length ? `<small>${mes ? `Rendeu <b class="pos">${h.m(mes.valor)}</b> em ${nome}${mes.desde ? ` (desde ${diaMes(mes.desde)})` : ''} · ` : ''}<b class="pos">${h.m(cart.ganho)}</b> no total</small>` : '')
    + '</div></header>';
  if (!cart.lista.length) {
    html += '<p class="cart-nota">Os ativos aparecem aqui depois da próxima leitura dos bancos.</p>';
  } else {
    if (P.investHist?.length) html += grafico(P.investHist, cart.lista.some(g => g.cofrinhos));
    for (const g of cart.lista) {
      html += `<section class="cart-inst"><h3>${logoInst(g.instituicao)}<span>${h.esc(g.instituicao)}</span><b>${h.m(g.valor)}</b></h3>`;
      if (g.cofrinhos) html += cofrinhosHtml(g);
      for (const a of g.ativos.filter(x => !C.ehCofrinho(x))) {
        // cofrinho estimado: o que a leitura já viu render (os rendimentos de antes do saldo informado também contam aqui)
        const ganho = a.ext_id === 'cofrinho' && a.rendLido != null ? Math.max(a.rendLido, Math.round((a.saldo - a.investido) * 100) / 100)
          : a.investido != null ? Math.round((a.saldo - a.investido) * 100) / 100 : null;
        html += `<article class="inv-ativo"><div class="ativo-topo"><span><b>${h.esc(a.nome)}</b><small>${h.esc([a.subtipo || a.tipo, a.codigo].filter(Boolean).join(' · '))}</small></span><b>${h.m(a.saldo)}</b></div>
          <dl class="ativo-dados">
            <div><dt>Valor investido</dt><dd>${a.investido != null ? h.m(a.investido) : '—'}</dd></div>
            <div><dt>Rendeu</dt><dd class="${ganho >= 0 ? 'pos' : 'neg'}">${ganho != null ? `${h.m(ganho)}${a.investido ? ` <small>${pct(ganho / a.investido)}</small>` : ''}` : '—'}</dd></div>
            <div><dt>Rentabilidade</dt><dd>${taxaDe(a) || '—'}</dd></div>
            <div><dt>Vencimento</dt><dd>${a.vencimento ? dataBr(a.vencimento) : a.subtipo === 'Cofrinho' ? 'Sem vencimento' : '—'}</dd></div>
          </dl>
          ${movsHtml(a.movs)}
        </article>`;
      }
      html += '</section>';
    }
  }
  dlg.querySelector('.cart-corpo').innerHTML = html;
  dlg.showModal();
}

// o limite costuma ser um só por banco, dividido entre os cartões dele: vale o maior que algum cartão informa
// no casal o mesmo banco pode ser dos dois: o limite é de cada pessoa
const instDe = c => (c.quem ? `${c.instituicao}|${c.quem}` : c.instituicao);
function limites(cs) {
  const porInst = new Map(), faturaInst = new Map();
  for (const c of cs) if (c.limite) porInst.set(instDe(c), Math.max(porInst.get(instDe(c)) || 0, c.limite));
  for (const c of cs) faturaInst.set(instDe(c), (faturaInst.get(instDe(c)) || 0) + (c.fatura || 0));
  const total = [...porInst.values()].reduce((t, v) => t + v, 0);
  const compartilhado = inst => cs.filter(c => instDe(c) === inst && (c.fatura || c.limite)).length > 1;
  return { porInst, faturaInst, total, compartilhado };
}
function somaDias(iso, n) { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }

// as compras de um cartão separadas em fatura a pagar (fechada) e fatura aberta, mais as parcelas dos meses seguintes.
// Nem todo banco manda a fatura de cada compra: aí a compra vai pra fatura pelo fechamento (uns 10 dias antes do vencimento)
const FECHA_ANTES = 10;
const PAGTO = /pagamento\s*(de\s*)?(da\s*)?fatura|pagamento\s*(recebido|efetuado)|pgto\.?\s*fat|^pagamento$|^pagto/i;

export function faturasDe(P, c) {
  const hoje = C.hojeIso();
  // pagamento da fatura anterior não é compra: fica fora das faturas (estorno de compra continua abatendo)
  const txs = (P.cartaoTx || []).filter(t => t.cartao_id === c.ext_id && t.valor && !(t.valor < 0 && PAGTO.test(t.descricao || '')));
  const bills = (P.faturas || []).filter(f => f.cartao_id === c.ext_id && f.vencimento).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const porBill = new Map(bills.map(b => [b.bill_id, b]));
  const fecha = b => (c.fechamento && b.vencimento === c.vencimento ? c.fechamento : somaDias(b.vencimento, -FECHA_ANTES));
  // parcela sem fatura não dá pra achar pela data da compra (é a data da compra original)
  const faturaDa = t => (t.bill_id && porBill.has(t.bill_id) ? porBill.get(t.bill_id) : (!t.parcela_n && bills.find(b => t.data <= fecha(b))) || null);
  const aPagar = bills.find(b => b.vencimento >= hoje) || null;
  const venc = aPagar?.vencimento || null;
  // vencimento da fatura aberta: o próximo dia de vencimento cujo fechamento ainda não passou
  const dia = (c.vencimento || bills.at(-1)?.vencimento || '').slice(8, 10);
  let vencAberta = null;
  if (venc) vencAberta = `${somaMes(venc.slice(0, 7), 1)}-${venc.slice(8)}`;
  else if (dia) {
    vencAberta = `${hoje.slice(0, 7)}-${dia}`;
    for (let i = 0; i < 3 && somaDias(vencAberta, -FECHA_ANTES) < hoje; i++) vencAberta = `${somaMes(vencAberta.slice(0, 7), 1)}-${dia}`;
  }
  const fechadaTx = aPagar ? txs.filter(t => faturaDa(t) === aPagar) : [];
  // aberta: o que ainda não está em nenhuma fatura conhecida
  const ultimoFecha = bills.length ? fecha(bills.at(-1)) : null;
  const abertaLista = txs.filter(t => !faturaDa(t) && (!t.bill_id || !ultimoFecha || t.data > ultimoFecha));
  // parcelas: cada compra parcelada aparece uma vez por fatura. Pega a última parcela vista de cada compra
  // e projeta as que faltam, uma por mês depois da fatura dela (a da fatura aberta entra nela como "prevista")
  const series = new Map();
  for (const t of txs) {
    if (!(t.parcela_total > 1) || !t.parcela_n) continue;
    const k = `${String(t.descricao).trim().toUpperCase()}|${t.parcela_total}|${Math.round(t.valor)}|${t.data}`;
    const mes = (faturaDa(t)?.vencimento || vencAberta || '').slice(0, 7);
    if (!mes) continue;
    const ant = series.get(k);
    if (!ant || t.parcela_n > ant.t.parcela_n) series.set(k, { t, mes });
  }
  const futuras = new Map(), previstas = [];
  const mesAberta = vencAberta?.slice(0, 7), mesPagar = venc?.slice(0, 7);
  for (const { t, mes } of series.values()) {
    for (let k = 1; k <= t.parcela_total - t.parcela_n; k++) {
      const ym = somaMes(mes, k);
      const p = { ...t, parcela_n: t.parcela_n + k, status: 'PREVISTA', bill_id: null };
      if (mesPagar && ym <= mesPagar) continue;
      if (ym === mesAberta) {
        if (!abertaLista.some(x => x.parcela_n === p.parcela_n && x.parcela_total === p.parcela_total && Math.abs(x.valor - p.valor) < 0.05)) previstas.push(p);
        continue;
      }
      if (mesAberta && ym < mesAberta) continue;
      const g = futuras.get(ym) || { total: 0, itens: [] };
      g.total = Math.round((g.total + t.valor) * 100) / 100;
      g.itens.push(p);
      futuras.set(ym, g);
    }
  }
  const aberta = [...abertaLista, ...previstas];
  const soma = ls => Math.round(ls.reduce((s, t) => s + t.valor, 0) * 100) / 100;
  return {
    fechada: aPagar || fechadaTx.length ? { venc, total: aPagar?.total ?? soma(fechadaTx), itens: fechadaTx } : null,
    aberta: { venc: vencAberta, total: soma(aberta), itens: aberta },
    futuras: [...futuras.entries()].sort((a, b) => a[0].localeCompare(b[0])),
  };
}

function linhaCompra(t, c) {
  if (alheio(c?.quem)) return `<li class="censurado"><span><b>${borrao(t.descricao)}</b><small>${borrao(t.data, 4, 7)}</small></span><b>${valorBorrado()}</b></li>`;
  const parc = t.parcela_total > 1 ? ` <small class="parc">${t.parcela_n}/${t.parcela_total}</small>` : '';
  return `<li><span><b>${h.esc(t.descricao)}${parc}</b><small>${t.status === 'PREVISTA' ? 'parcela prevista' : `${diaMes(t.data)}${t.status === 'PENDING' ? ' · pendente' : ''}`}</small></span><b class="${t.valor < 0 ? 'pos' : ''}">${t.valor < 0 ? '+' : ''}${h.m(Math.abs(t.valor))}</b></li>`;
}

function blocoFatura(titulo, f, aberto = false) {
  if (!f) return '';
  const qtd = f.itens.length;
  return `<details class="fatura"${aberto ? ' open' : ''}><summary><span><b>${titulo}</b><small>${f.venc ? `vence ${diaMes(f.venc)}` : ''}${qtd ? ` · ${qtd} ${qtd === 1 ? 'compra' : 'compras'}` : ''}</small></span><b>${f.total == null ? '—' : f.total < -0.004 ? `<span class="pos">crédito ${h.m(-f.total)}</span>` : h.m(Math.max(0, f.total))}</b>${icone('chevron-down', 16)}</summary>`
    + (qtd ? `<ul class="compras">${f.itens.map(linhaCompra).join('')}</ul>` : '<p class="cart-nota">O banco não mandou as compras dessa fatura.</p>') + '</details>';
}

// o limite usado inclui as parcelas que ainda vão cair: mostra de onde vem o valor
function limiteExplicado(fs, usado) {
  const pagar = fs.reduce((t, [, f]) => t + (f.fechada?.total || 0), 0);
  const aberta = fs.reduce((t, [, f]) => t + Math.max(0, f.aberta.total), 0);
  const futuras = fs.reduce((t, [, f]) => t + f.futuras.reduce((s, [, g]) => s + g.total, 0), 0);
  const resto = Math.round((usado - pagar - aberta - futuras) * 100) / 100;
  const linhas = [['A pagar', pagar], ['Fatura aberta', aberta], ['Parcelas das próximas faturas', futuras]].filter(([, v]) => v > 0.004);
  if (resto > 1) linhas.push(['Que o banco ainda não detalhou', resto]);
  // alguns bancos (Bradesco) não descontam do limite as parcelas que ainda vão cair
  const nota = resto < -1 && futuras > 0.004 ? '<li class="cc-limite-nota">Esse banco não conta as parcelas futuras no limite usado.</li>' : '';
  return linhas.length > 1 || resto > 1 ? `<ul class="cc-limite">${linhas.map(([n, v]) => `<li><span>${n}</span><b>${h.m(v)}</b></li>`).join('')}${nota}</ul>` : '';
}

const visiveis = P => (P.cartoes || []).filter(c => c.fatura || c.limite || (P.cartaoTx || []).some(t => t.cartao_id === c.ext_id));

// card do painel em três colunas: resumo e limite | o que tem pra pagar (com as compras) | fatura aberta e parcelas futuras
export function desenharCartoes() {
  const P = h.P(), el = document.getElementById('n-cartoes');
  if (!el) return;
  const cs = visiveis(P), corpo = el.querySelector('.cart-resumo');
  const so = P.saldosOcultos, nota = so ? `<p class="cart-nota">${icone('lock', 13)} Cartões de ${h.esc(so.quem)} borrados até ${so.ate.split('-').reverse().slice(0, 2).join('/')}</p>` : '';
  if (!cs.length) { corpo.innerHTML = nota || '<p class="cart-nota">Os cartões aparecem aqui depois da próxima leitura dos bancos.</p>'; return; }
  const L = limites(cs);
  const fatura = cs.reduce((t, c) => t + (c.fatura || 0), 0);
  const usado = L.total ? Math.min(1, fatura / L.total) : 0;
  const fs = cs.map(c => [c, faturasDe(P, c)]);
  const muitos = cs.length > 1;
  const nomeC = c => (muitos ? ` <small class="cc-de">${h.esc(c.nome)}</small>` : '');
  // coluna 1: quanto do limite está usado e cada cartão com o próximo vencimento
  let c1 = `<div class="cc-col"><small class="cc-rot">Usado do limite</small><p class="cart-valor neg">${h.m(fatura)}</p>`
    + (L.total ? `<div class="cart-uso"><span>${pct(usado, 0)} do limite</span><span>${h.m(L.total)}</span></div><div class="barra-prog cart-barra"><i style="width:${(usado * 100).toFixed(1)}%"></i></div>` : '')
    + limiteExplicado(fs, fatura)
    + `<ul class="cc-cartoes">${fs.map(([c, f]) => `<li>${icCartao()}<span><b>${h.esc(c.nome)}${c.quem ? ` <small class="quem-tag">${h.esc(c.quem)}</small>` : ''}</b><small>${c.final ? `•••• ${h.esc(c.final)}` : ''}${f.fechada?.venc ? ` · vence ${diaMes(f.fechada.venc)}` : ''}</small></span><b>${h.m(c.fatura || 0)}</b></li>`).join('')}</ul></div>`;
  // coluna 2: a fatura que vence agora, com as compras
  const aPagar = fs.filter(([, f]) => f.fechada);
  const totPagar = aPagar.reduce((t, [, f]) => t + (f.fechada.total || 0), 0);
  let c2 = `<div class="cc-col"><small class="cc-rot">A pagar${aPagar.length === 1 && aPagar[0][1].fechada.venc ? ` até ${diaMes(aPagar[0][1].fechada.venc)}` : ''}</small><p class="cc-total">${h.m(totPagar)}</p>`;
  c2 += aPagar.length ? `<ul class="compras">${aPagar.flatMap(([c, f]) => f.fechada.itens.map(t => linhaCompra(t, c).replace('</b><small>', `${nomeC(c)}</b><small>`))).join('')}</ul>`
    + (aPagar.some(([, f]) => !f.fechada.itens.length) ? '<p class="cart-nota">O banco não mandou as compras de alguma fatura.</p>' : '') : '<p class="cart-nota">Nenhuma fatura fechada esperando pagamento.</p>';
  c2 += '</div>';
  // coluna 3: o que já está na próxima fatura e as parcelas dos meses seguintes
  const abertas = fs.flatMap(([c, f]) => f.aberta.itens.map(t => [c, t]));
  const totAberta = abertas.reduce((t, [, x]) => t + x.valor, 0);
  const fut = new Map();
  for (const [, f] of fs) for (const [ym, g] of f.futuras) fut.set(ym, (fut.get(ym) || 0) + g.total);
  const futLista = [...fut.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(0, 4);
  let c3 = `<div class="cc-col"><small class="cc-rot">Fatura aberta${fs[0][1].aberta.venc ? ` · vence ${diaMes(fs[0][1].aberta.venc)}` : ''}</small><p class="cc-total">${totAberta < -0.004 ? `<span class="pos">crédito de ${h.m(-totAberta)}</span>` : h.m(Math.max(0, totAberta))}</p>`;
  c3 += abertas.length ? `<ul class="compras">${abertas.map(([c, t]) => linhaCompra(t, c).replace('</b><small>', `${nomeC(c)}</b><small>`)).join('')}</ul>` : '<p class="cart-nota">Nada na próxima fatura ainda.</p>';
  if (futLista.length) c3 += `<small class="cc-rot cc-sub">Parcelas nas próximas</small><ul class="cc-meses">${futLista.map(([ym, v]) => `<li><span>${nomeMes(ym)}</span><b>${h.m(v)}</b></li>`).join('')}</ul>`;
  c3 += '</div>';
  corpo.innerHTML = `<div class="cc-grade">${c1}${c2}${c3}</div>${nota}`;
}

function abrirCartoes() {
  const P = h.P(), dlg = document.getElementById('dlg-cartoes');
  const cs = visiveis(P), L = limites(cs);
  let html = `<header class="cart-topo"><div><small>Cartões de crédito</small><b class="cart-total neg">${h.m(cs.reduce((t, c) => t + (c.fatura || 0), 0))}</b><small>usado do limite (fatura a pagar + aberta, como o banco informa)</small></div></header>`;
  if (!cs.length) html += '<p class="cart-nota">Os cartões aparecem aqui depois da próxima leitura dos bancos.</p>';
  const futurasTodas = new Map();
  for (const c of cs) {
    const lim = L.porInst.get(instDe(c)) ?? (c.limite || null);
    const div = L.compartilhado(instDe(c)) && lim != null;
    const gasto = div ? L.faturaInst.get(instDe(c)) : (c.fatura || 0);
    const usado = lim ? Math.min(1, gasto / lim) : 0;
    const disp = div ? Math.round((lim - gasto) * 100) / 100 : (c.disponivel ?? (lim != null ? lim - (c.fatura || 0) : null));
    const f = faturasDe(P, c);
    for (const [ym, g] of f.futuras) { const x = futurasTodas.get(ym) || { total: 0, itens: [] }; x.total = Math.round((x.total + g.total) * 100) / 100; x.itens.push(...g.itens); futurasTodas.set(ym, x); }
    html += `<article class="inv-ativo cartao-cc"><div class="ativo-topo"><span>${icCartao()}<span><b>${h.esc(c.nome)}</b><small>${h.esc([c.instituicao, c.bandeira, c.final ? `•••• ${c.final}` : ''].filter(Boolean).join(' · '))}</small></span></span><b class="neg">${h.m(c.fatura || 0)}</b></div>
      ${lim ? `<div class="cart-uso"><span>${pct(usado, 0)} usado${div ? ' (limite dividido)' : ''}</span><span>Disponível ${h.m(disp)}</span></div><div class="barra-prog cart-barra"><i style="width:${(usado * 100).toFixed(1)}%"></i></div>` : ''}
      <dl class="ativo-dados">
        <div><dt>Limite${div ? ' do banco' : ''}</dt><dd>${lim != null ? h.m(lim) : '—'}</dd></div>
        <div><dt>Vence em</dt><dd>${f.fechada?.venc ? dataBr(f.fechada.venc) : c.vencimento && c.vencimento >= C.hojeIso() ? dataBr(c.vencimento) : '—'}</dd></div>
      </dl>
      ${blocoFatura('Fatura a pagar', f.fechada, true)}${blocoFatura('Fatura aberta', f.aberta.itens.length ? f.aberta : null)}</article>`;
  }
  const fut = [...futurasTodas.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  html += `<section class="cart-inst"><h3>${icone('calendar-due', 18)}<span>Parcelas nas próximas faturas</span><b>${h.m(fut.reduce((t, x) => t + x[1].total, 0))}</b></h3>`
    + (fut.length ? fut.map(([ym, g]) => `<details class="fatura"><summary><span><b>${nomeMes(ym)}</b><small>${g.itens.length} ${g.itens.length === 1 ? 'parcela' : 'parcelas'}</small></span><b>${h.m(g.total)}</b>${icone('chevron-down', 16)}</summary><ul class="compras">${g.itens.map(linhaCompra).join('')}</ul></details>`).join('')
      : '<p class="cart-nota">Nenhuma compra parcelada passando pras próximas faturas.</p>') + '</section>';
  dlg.querySelector('.cart-corpo').innerHTML = html;
  dlg.showModal();
}
