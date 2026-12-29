// Conta de casal: trocar entre a minha conta, a da parceira e a visão dos dois somada.
// A escolha fica por aba (sessionStorage): dá pra deixar uma aba em cada conta na reunião
import { vibrar } from './movimento.js';
import { demoLigado, respostaDemo } from './demo.js';
import * as C from './calc.js';
import { icone } from './icones.js';
import { confirmar } from './campos.js';
import { abrirCamada, fecharCamada } from './voltar.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const conta = {
  visao: (() => { try { return sessionStorage.getItem('conta') || 'eu'; } catch { return 'eu'; } })(),  // eu | parceiro | casal
  info: null,    // { eu, parceiro, convite, conviteEnviado } vindo do servidor
};
const guardarVisao = () => { try { sessionStorage.setItem('conta', conta.visao); } catch { /* sem storage */ } };

export const temParceiro = () => !!conta.info?.parceiro;
export const soLeitura = () => conta.visao === 'casal';
export const nomeParceiro = () => conta.info?.parceiro?.nome || 'parceira';
export const nomeEu = () => conta.info?.eu?.nome || 'você';
// o nome de quem é dono de um dado (objetivo, lançamento)
export function nomeDoDono(dono) {
  if (!conta.info) return '';
  if (dono === conta.info.eu?.dono) return conta.info.eu.nome;
  if (dono === conta.info.parceiro?.dono) return conta.info.parceiro.nome;
  return '';
}
// lançamento de quem é parceiro: aparece borrado (o servidor nem manda o texto)
// cada pessoa escolhe nos Ajustes se a outra vê os lançamentos dela (padrão: borrados)
export const alheio = quem => !conta.info?.parceiro?.mostra && (conta.visao === 'parceiro' || (conta.visao === 'casal' && !!quem && quem === nomeParceiro()));
const LETRAS = 'abcdefghilmnoprstuv';
export function borrao(semente = '', min = 7, max = 16) {
  let h = 0;
  for (const c of String(semente)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const n = min + (h % (max - min + 1));
  let t = '';
  for (let i = 0; i < n; i++) { h = (h * 1103515245 + 12345) >>> 0; t += i && h % 6 === 0 ? ' ' : LETRAS[h % LETRAS.length]; }
  return `<span class="borrao" aria-label="oculto">${t}</span>`;
}
export const valorBorrado = () => '<span class="borrao" aria-label="oculto">R$ 000,00</span>';

// de quem é a conta que está aberta (no casal, a minha)
export const donoAtual = () => (conta.visao === 'parceiro' ? conta.info?.parceiro?.dono : conta.info?.eu?.dono);

// toda chamada /api/ vai com a conta escolhida; na visão do casal nada é gravado
export function instalarFetch() {
  const original = window.fetch.bind(window);
  window.fetch = (url, init = {}) => {
    const u = typeof url === 'string' ? url : url.url;
    const metodo = (init.method || 'GET').toUpperCase();
    // na demonstração quem responde é o demo.js (o CDI continua vindo de verdade)
    if (u.startsWith('/api/') && !u.startsWith('/api/cdi') && demoLigado()) {
      const h = new Headers(init.headers || {});
      if (!h.has('x-conta') && conta.visao === 'parceiro') h.set('x-conta', 'demo-sam');
      const r = respostaDemo(u, metodo, { ...init, headers: h });
      if (r) return r;
      // IA, áudio e avisos do aparelho vão pro servidor, marcados pra não usar nada da conta
      const hd = new Headers(init.headers || {});
      hd.set('x-demo', '1'); hd.delete('x-conta');
      return original(url, { ...init, headers: hd });
    }
    if (!u.startsWith('/api/') || u.startsWith('/api/casal') || u.startsWith('/api/cdi')) return original(url, init).then(avisarSeOffline);
    if (metodo !== 'GET' && !navigator.onLine) return Promise.reject(new Error('sem internet: dá pra ver tudo, mas mudar só quando a conexão voltar'));
    // a conversa do chat é de quem está logado, em qualquer visão
    if (soLeitura() && metodo !== 'GET' && !u.startsWith('/api/chat/conversas')) return Promise.reject(new Error('na visão do casal só dá pra ver; troque pra uma das contas pra mudar algo'));
    const h = new Headers(init.headers || {});
    if (!h.has('x-conta') && conta.visao === 'parceiro' && conta.info?.parceiro) h.set('x-conta', conta.info.parceiro.dono);
    return original(url, { ...init, headers: h }).catch(e => sessaoVencida(original, e)).then(avisarSeOffline).then(r => {
      if (r.status === 401) pedirLogin();
      // salvou, apagou ou confirmou algo: vibração curta no celular
      if (r.ok && metodo !== 'GET' && !/^\/api\/(chat|push|avisos|sincronizar)/.test(u)) vibrar();
      return r;
    });
  };
}

// o login do Access vence (ou muda): a API passa a redirecionar pro login e o fetch falha como se fosse rede.
// Confere sem seguir o redirecionamento; se for o login, pede pra entrar de novo
async function sessaoVencida(original, erro) {
  if (navigator.onLine) {
    const r = await original('/api/perfil', { redirect: 'manual', credentials: 'same-origin' }).catch(() => null);
    if (r && (r.type === 'opaqueredirect' || r.status === 401)) pedirLogin();
  }
  throw erro;
}
let pedindoLogin = false;
function pedirLogin() {
  // antes de entrar a primeira vez quem aparece é a apresentação do app, não o aviso de sessão vencida
  if (pedindoLogin || window.__semLogin || document.getElementById('app')?.hidden) return;
  pedindoLogin = true;
  confirmar({ titulo: 'Entre de novo', corpo: '<p>Sua sessão expirou. É só entrar de novo com o seu e-mail.</p>', ok: 'Entrar', semCancelar: true }).then(() => location.reload());
}

// resposta que veio da cópia guardada pelo service worker: o app mostra a faixa de offline
function avisarSeOffline(r) {
  const quando = r.headers?.get?.('x-offline');
  if (quando != null) dispatchEvent(new CustomEvent('dados-offline', { detail: quando }));
  return r;
}

async function buscar(base, dono) {
  const r = await fetch(`/api/dados${base ? `?base=${base}` : ''}`, { credentials: 'same-origin', headers: dono ? { 'x-conta': dono } : {} });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(corpo.erro || `erro ${r.status}`), { status: r.status });
  return corpo;
}

// carrega a conta da vez e, se houver vínculo, a da outra pessoa (pros objetivos compartilhados e pro casal)
export async function carregarContas(base) {
  let primeiro;
  try { primeiro = await buscar(base); } catch (e) {
    if (e.status !== 403 || conta.visao === 'eu') throw e;
    conta.visao = 'eu'; guardarVisao();   // o vínculo acabou: volta pra própria conta
    primeiro = await buscar(base);
  }
  conta.info = primeiro.contas;
  if (!conta.info?.parceiro && conta.visao !== 'eu') { conta.visao = 'eu'; guardarVisao(); }
  // abrindo já na conta da outra pessoa, o primeiro pedido ainda não sabe quem ela é e volta com a própria
  if (conta.visao === 'parceiro' && primeiro.dono !== conta.info.parceiro.dono) primeiro = await buscar(base, conta.info.parceiro.dono);
  let outra = null;
  if (conta.info?.parceiro) {
    const donoOutra = conta.visao === 'parceiro' ? conta.info.eu.dono : conta.info.parceiro.dono;
    outra = await buscar(null, donoOutra).catch(() => null);
  }
  const api = conta.visao === 'casal' && outra ? mesclar(primeiro, outra) : primeiro;
  const P = C.preparar(api);
  P.dono = api.dono;
  P.membros = api.membros || [];
  P.simulacoes = api.simulacoes || [];
  P.bancos = api.bancos || [];
  P.revisar = api.revisar || 0;
  // a outra pessoa escondeu um lançamento recente: os saldos e cartões dela ficam borrados até a data
  P.saldosOcultos = api.saldosOcultos ? { quem: nomeParceiro(), ...api.saldosOcultos } : null;
  P.porDono = {};
  for (const a of [primeiro, outra].filter(Boolean)) {
    const Q = a === api ? P : C.preparar(a);
    Q.dono = a.dono; Q.membros = a.membros || [];
    P.porDono[a.dono] = Q;
  }
  return { api, P };
}

// soma as duas contas numa só (visão do casal)
function mesclar(a, b) {
  const anos = {};
  const nomeA = a.contas?.eu?.nome || nomeEu(), nomeB = nomeParceiro();
  // cada linha leva o nome de quem é (posição 7), pra etiqueta nos maiores gastos
  for (const [x, quem] of [[a, nomeA], [b, nomeB]]) for (const [ano, ls] of Object.entries(x.anos || {})) (anos[ano] ||= []).push(...ls.map(l => [...l.slice(0, 7), quem]));
  for (const ls of Object.values(anos)) ls.sort((p, q) => String(p[0]).localeCompare(String(q[0])));
  const num = k => String((Number(a.config?.[k]) || 0) + (Number(b.config?.[k]) || 0));
  const uniq = (l1, l2) => [...new Set([...(l1 || []), ...(l2 || [])])];
  const porId = l => [...new Map(l.map(x => [x.id ?? `${x.objetivo_id}-${x.dono}`, x])).values()];
  const plano = new Map();
  for (const x of [...(a.plano || []), ...(b.plano || [])]) {
    const k = `${x.ano}-${x.mes}`;
    plano.set(k, { ano: x.ano, mes: x.mes, meta: (plano.get(k)?.meta || 0) + Number(x.meta) });
  }
  return {
    ...a, dono: 'casal', anos,
    saldosOcultos: b.saldosOcultos ? { ...b.saldosOcultos, quem: nomeB } : null,
    ajuste: [...(a.ajuste || []), ...(b.ajuste || [])],
    config: {
      ...a.config, fgts: num('fgts'), saldo_inv_anterior: num('saldo_inv_anterior'),
      lista_despesas: uniq(a.config?.lista_despesas, b.config?.lista_despesas), lista_formas: uniq(a.config?.lista_formas, b.config?.lista_formas),
    },
    objetivos: porId([...(a.objetivos || []), ...(b.objetivos || [])]),
    movs: porId([...(a.movs || []), ...(b.movs || [])]),
    membros: porId([...(a.membros || []), ...(b.membros || [])]),
    plano: [...plano.values()],
    // no casal, cada banco vem com o nome de quem é
    bancos: [...(a.bancos || []).map(x => ({ ...x, banco: `${x.banco} · ${a.contas?.eu?.nome || nomeEu()}` })), ...(b.bancos || []).map(x => ({ ...x, banco: `${x.banco} · ${nomeParceiro()}` }))],
    bases: { app: (a.bases?.app || 0) + (b.bases?.app || 0) },
    // cartões, faturas e investimentos dos dois juntos; o nome do cartão leva o dono
    cartoes: [...(a.cartoes || []).map(c => ({ ...c, quem: nomeA })), ...(b.cartoes || []).map(c => ({ ...c, quem: nomeB }))],
    cartaoTx: [...(a.cartaoTx || []), ...(b.cartaoTx || [])],
    faturas: [...(a.faturas || []), ...(b.faturas || [])],
    investimentos: [...(a.investimentos || []).map(x => ({ ...x, quem: nomeA })), ...(b.investimentos || []).map(x => ({ ...x, quem: nomeB }))],
    investHist: [...(a.investHist || []).map(x => ({ ...x, instituicao: `${x.instituicao} · ${nomeA}` })), ...(b.investHist || []).map(x => ({ ...x, instituicao: `${x.instituicao} · ${nomeB}` }))],
    rendFora: [...(a.rendFora || []).map(x => ({ ...x, instituicao: `${x.instituicao} · ${nomeA}` })), ...(b.rendFora || []).map(x => ({ ...x, instituicao: `${x.instituicao} · ${nomeB}` }))],
    rendForaMes: a.rendForaMes || b.rendForaMes ? { valor: (Number(a.rendForaMes?.valor) || 0) + (Number(b.rendForaMes?.valor) || 0), desde: [a.rendForaMes?.desde, b.rendForaMes?.desde].filter(Boolean).sort()[0] || null } : null,
  };
}

// ---------- interface ----------
let aoTrocar = null;
export function iniciarContas({ trocou }) {
  aoTrocar = trocou;
  // botão de conta no topo de cada tela do visual novo
  for (const barra of $$('.tela .barra-acoes')) barra.insertAdjacentHTML('afterbegin', '<button class="conta-btn" data-abrir-contas aria-haspopup="menu" hidden></button>');
  document.addEventListener('click', e => {
    const abrir = e.target.closest('[data-abrir-contas]');
    const item = e.target.closest('[data-visao]');
    if (item) { fecharMenu(); trocar(item.dataset.visao); return; }
    if (abrir) { menuAberto() ? fecharMenu() : abrirMenu(abrir); return; }
    if (!e.target.closest('#menu-contas')) fecharMenu();
    if (e.target.closest('[data-aceitar-casal]')) aceitar();
    if (e.target.closest('[data-recusar-casal]')) { $('#convite-casal').hidden = true; try { sessionStorage.setItem('convite-adiado', '1'); } catch { /* sem storage */ } }
  });
  addEventListener('keydown', e => { if (e.key === 'Escape') fecharMenu(); });
}

const iniciais = n => String(n || '?').trim().split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase();
function avatar(quem) {
  if (quem === 'casal') return `<span class="av av-eu">${esc(iniciais(nomeEu()))}</span><span class="av av-par sobre">${esc(iniciais(nomeParceiro()))}</span>`;
  return `<span class="av ${quem === 'parceiro' ? 'av-par' : 'av-eu'}">${esc(iniciais(quem === 'parceiro' ? nomeParceiro() : nomeEu()))}</span>`;
}

export function desenharContas() {
  const tem = temParceiro();
  for (const b of $$('.conta-btn')) {
    b.hidden = !tem;
    b.innerHTML = avatar(conta.visao);
    b.title = conta.visao === 'casal' ? `Visão do casal: ${nomeEu()} + ${nomeParceiro()}` : conta.visao === 'parceiro' ? `Conta de ${nomeParceiro()}` : `Sua conta (${nomeEu()})`;
  }
  document.body.classList.toggle('so-leitura', soLeitura());
  document.body.dataset.contaVisao = conta.visao;
  const faixa = $('#faixa-conta');
  faixa.hidden = !tem || conta.visao === 'eu';
  if (conta.visao === 'parceiro') faixa.innerHTML = `${avatar('parceiro')}<span>Você está na conta de <b>${esc(nomeParceiro())}</b>. O que mudar aqui muda na conta de ${esc(nomeParceiro())}.</span><button class="link" data-visao="eu">Voltar pra minha</button>`;
  if (conta.visao === 'casal') faixa.innerHTML = `${avatar('casal')}<span><b>Visão do casal</b>: tudo somado (${esc(nomeEu())} + ${esc(nomeParceiro())}). Aqui é só pra ver.</span><button class="link" data-visao="eu">Voltar pra minha</button>`;
  const conv = $('#convite-casal');
  const adiado = (() => { try { return sessionStorage.getItem('convite-adiado'); } catch { return null; } })();
  conv.hidden = !conta.info?.convite || !!adiado;
  if (conta.info?.convite) conv.querySelector('[data-quem]').textContent = conta.info.convite.nome;
}

const menuAberto = () => !$('#menu-contas').hidden;
function abrirMenu(botao) {
  const m = $('#menu-contas'), r = botao.getBoundingClientRect();
  const op = (v, titulo, sub) => `<button role="menuitemradio" aria-checked="${conta.visao === v}" class="${conta.visao === v ? 'ativo' : ''}" data-visao="${v}">
    <span class="mc-av">${avatar(v)}</span><span><b>${esc(titulo)}</b><small>${esc(sub)}</small></span>${conta.visao === v ? icone('check', 18) : ''}</button>`;
  m.innerHTML = op('eu', nomeEu(), 'sua conta')
    + op('parceiro', nomeParceiro(), 'ver e mexer na conta')
    + op('casal', 'Nós dois', 'tudo somado, só pra ver');
  m.style.top = `${r.bottom + 8}px`;
  m.style.left = `${Math.max(12, Math.min(r.right - 280, innerWidth - 292))}px`;
  m.hidden = false;
  abrirCamada('menu-contas', fecharMenu);
}
export function fecharMenu() { $('#menu-contas').hidden = true; fecharCamada('menu-contas'); }

async function trocar(v) {
  if (v === conta.visao) return;
  conta.visao = v; guardarVisao();
  await aoTrocar?.();
}

async function aceitar() {
  const r = await fetch('/api/casal/aceitar', { method: 'POST', credentials: 'same-origin' });
  if (!r.ok) { alertar('Não deu pra aceitar agora. Tente de novo.'); return; }
  $('#convite-casal').hidden = true;
  await aoTrocar?.();
}
const alertar = t => confirmar({ titulo: 'Conta de casal', corpo: esc(t), ok: 'Ok', semCancelar: true });

// grupo "Conta de casal" dos Ajustes
export function montarCasal(avisar, recarregar) {
  const el = $('#casal-corpo'), i = conta.info || {};
  if (i.parceiro) {
    el.innerHTML = `<p class="casal-ok">${avatar('casal')}<span>Vinculada com <b>${esc(i.parceiro.nome)}</b> <small>${esc(i.parceiro.email)}</small></span></p>
      <p class="dica">Vocês dois veem as contas um do outro e podem compartilhar objetivos. Use o botão com as iniciais no topo pra trocar de conta ou ver os dois somados.</p>
      <div class="linha-aj"><span>Mostrar meus lançamentos pra ${esc(i.parceiro.nome)}<small>${i.eu?.mostra ? `${esc(i.parceiro.nome)} vê descrição e valor de cada lançamento seu e pode corrigir. Pra esconder um só (um presente, por exemplo), abra o lançamento e ligue "Esconder de ${esc(i.parceiro.nome)}".` : `Desligado: ${esc(i.parceiro.nome)} vê totais, saldos e gráficos, mas cada lançamento seu aparece borrado.`}</small></span>
        <label class="chave"><input type="checkbox" id="casal-mostrar" ${i.eu?.mostra ? 'checked' : ''}><i></i></label></div>
      <p class="dica">${i.parceiro.mostra ? `${esc(i.parceiro.nome)} deixou os lançamentos à mostra pra você.` : `Os lançamentos de ${esc(i.parceiro.nome)} aparecem borrados pra você: é escolha de ${esc(i.parceiro.nome)}.`}</p>
      <button type="button" class="botao claro peq perigo-claro" id="casal-desfazer">Desfazer o vínculo</button>`;
  } else if (i.conviteEnviado) {
    el.innerHTML = `<p class="dica">Convite enviado para <b>${esc(i.conviteEnviado)}</b>. Peça pra entrar no app com esse e-mail e tocar em "Aceitar".</p>
      <button type="button" class="botao claro peq" id="casal-desfazer">Cancelar convite</button>`;
  } else if (i.convite) {
    el.innerHTML = `<p class="dica"><b>${esc(i.convite.nome)}</b> convidou você pra conta de casal.</p><button type="button" class="botao peq" data-aceitar-casal>Aceitar</button>`;
  } else {
    el.innerHTML = `<p class="dica">Junte a sua conta com a de outra pessoa: um vê e mexe na conta do outro, dá pra compartilhar objetivos e ver tudo somado.</p>
      <div class="linha-acao"><input id="casal-email" type="email" placeholder="e-mail da pessoa" autocomplete="off"><button type="button" class="botao peq" id="casal-convidar">Convidar</button></div>
      <small class="dica">A pessoa entra no app com esse e-mail (se ainda não tiver conta, ela é criada na hora) e aceita o convite.</small>`;
  }
  const conv = $('#casal-convidar');
  if (conv) conv.onclick = async () => {
    const email = $('#casal-email').value.trim();
    const r = await fetch('/api/casal/convite', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
    const c = await r.json().catch(() => ({}));
    if (!r.ok) { avisar(`Não convidou: ${c.erro || r.status}`); return; }
    avisar('Convite criado'); await recarregar();
  };
  const mostrar = $('#casal-mostrar');
  if (mostrar) mostrar.onchange = async () => {
    const r = await fetch('/api/casal/privacidade', { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mostrar: mostrar.checked }) }).catch(() => null);
    if (!r?.ok) { mostrar.checked = !mostrar.checked; avisar('Não deu pra mudar agora. Tente de novo.'); return; }
    avisar(mostrar.checked ? 'Seus lançamentos agora aparecem pra quem é parceiro' : 'Seus lançamentos agora aparecem borrados pra quem é parceiro');
    await recarregar();
  };
  const desf = $('#casal-desfazer');
  if (desf) desf.onclick = async () => {
    const vinculo = !!i.parceiro;
    if (vinculo && !(await confirmar({ titulo: 'Desfazer o vínculo?', corpo: `Vocês deixam de ver a conta um do outro e os objetivos compartilhados voltam a ser só de quem criou. Os lançamentos de cada um continuam onde estão.`, ok: 'Desfazer', perigo: true }))) return;
    await fetch('/api/casal', { method: 'DELETE', credentials: 'same-origin' });
    conta.visao = 'eu'; guardarVisao();
    await recarregar();
  };
}
