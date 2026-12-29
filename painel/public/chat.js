// Chat e avisos dentro do app (substitui o bot do Telegram).
// As contas são sempre do app: perguntas conhecidas respondem aqui mesmo; o servidor só entende
// o texto livre (lançamento ou pergunta diferente) e transcreve o áudio
import * as C from './calc.js';
import { icone } from './icones.js';
import { confirmar } from './campos.js';
import { m, oculto } from './novo.js';
import { guardarNota } from './notas.js';
import { carregarFixas, situacaoDoMes, mudarFixa, nomesFixas, fixasCarregadas, faltamNoMes } from './fixas.js';
import { alheio, conta, donoAtual } from './contas.js';
import { abrirCamada, fecharCamada } from './voltar.js';
import { estadoAvisos, ligarAvisos, desligarAvisos, testarAvisos, listarAvisos, marcarLidos, listarAparelhos } from './avisos.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ym = (a, mes) => `${a}-${String(mes).padStart(2, '0')}`;

let ctx = null;
const conversa = [];
const rascunhos = new Map();   // lançamentos propostos pelo chat, esperando "Salvar"
const ajustes = new Map();     // mudanças em lançamentos que já existem, esperando "Confirmar"
const SUGESTOES = ['O que está pra revisar?', 'Quanto gastei este mês?', 'Resumo da semana', 'Resumo do mês passado', 'Quanto ainda posso gastar?', 'Maiores gastos do mês', 'Quanto investi este ano?', 'Comparar com o mês passado'];
let conversaId = null, salvando = null, salvarDepois = null, avisouSemIa = false;
const CATEGORIAS = ['Alimentação', 'Transporte', 'Moradia', 'Saúde / higiene', 'Lazer', 'Bem-estar / shopping', 'Educação', 'Outros'];
let gravador = null;

async function servidor(caminho, corpo) {
  const r = await fetch(caminho, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || `erro ${r.status}`);
  return j;
}

export function iniciarChat(c) {
  ctx = c;
  $('#chat-form').addEventListener('submit', e => {
    e.preventDefault();
    const campo = $('#chat-campo');
    const texto = campo.value.trim();
    if (!texto) return;
    campo.value = ''; $('#chat-enviar').disabled = true;
    perguntar(texto);
  });
  $('#chat-campo').addEventListener('input', e => { $('#chat-enviar').disabled = !e.target.value.trim(); });
  document.addEventListener('click', e => {
    if (e.target.closest('[data-abrir-chat]')) { $('#tela-chat').hidden ? abrirChat() : fecharChat(); return; }
    if (e.target.closest('[data-fechar-chat]')) fecharChat();
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#tela-chat').hidden) fecharChat(); });
  $('#tela-chat').addEventListener('click', e => {
    const s = e.target.closest('[data-sugestao]');
    if (s) { perguntar(s.dataset.sugestao); return; }
    const aba = e.target.closest('[data-chat-aba]');
    if (aba) { ctx.ui.chatAba = aba.dataset.chatAba; mostrarChat(); return; }
    if (e.target.closest('#chat-mic')) { gravar(); return; }
    const sv = e.target.closest('[data-salvar-rasc]');
    if (sv) { salvarRascunho(sv.dataset.salvarRasc); return; }
    const cx = e.target.closest('[data-cancelar-rasc]');
    if (cx) { const r = rascunhos.get(cx.dataset.cancelarRasc); if (r) { r.estado = 'cancelado'; desenharConversa(); } return; }
    const cat = e.target.closest('[data-cat-rasc]');
    if (cat) { const r = rascunhos.get(cat.dataset.catRasc); if (r && r.estado === 'aberto') { r.l.categoria = cat.dataset.cat; r.l.sugerido = false; desenharConversa(); } return; }
    const ac = e.target.closest('[data-confirmar-acoes]');
    if (ac) { aplicarAcoes(Number(ac.dataset.confirmarAcoes)); return; }
    const acx = e.target.closest('[data-cancelar-acoes]');
    if (acx) { const msg = conversa[Number(acx.dataset.cancelarAcoes)]; if (msg) { msg.estado = 'cancelado'; desenharConversa(); } return; }
    const aj = e.target.closest('[data-confirmar-ajuste]');
    if (aj) { confirmarAjuste(aj.dataset.confirmarAjuste); return; }
    const ajx = e.target.closest('[data-cancelar-ajuste]');
    if (ajx) { const a = ajustes.get(ajx.dataset.cancelarAjuste); if (a) { a.estado = 'cancelado'; desenharConversa(); } return; }
    const ok = e.target.closest('[data-confirmar-rev]');
    if (ok) { confirmarRevisao(ok.dataset.confirmarRev, ok.dataset.msg); return; }
    if (e.target.closest('[data-chat-historico]')) { alternarHistorico(); return; }
    if (e.target.closest('[data-chat-nova]')) { novaConversa(); return; }
    const hc = e.target.closest('[data-abrir-conversa]');
    if (hc) { abrirConversa(Number(hc.dataset.abrirConversa)); return; }
    const hx = e.target.closest('[data-apagar-conversa]');
    if (hx) { apagarConversa(Number(hx.dataset.apagarConversa)); return; }
    if (e.target.closest('[data-avisos-ligar]')) { alternarAvisos(); return; }
    if (e.target.closest('[data-avisos-teste]')) { testarAvisos().then(r => { ctx.avisar?.(textoTeste(r), 8000); setTimeout(desenharAparelhos, 6000); setTimeout(desenharAparelhos, 20000); }); }
  });
}

// janela flutuante: abre por cima de qualquer tela
export async function abrirChat({ recente = false } = {}) {
  // vindo de um aviso (ex.: resumo do mês), abre a conversa mais nova
  if (recente) {
    const lista = await fetch('/api/chat/conversas', { credentials: 'same-origin' }).then(r => r.json()).then(j => j.conversas || []).catch(() => []);
    if (lista[0] && lista[0].id !== conversaId) { conversa.length = 0; conversaId = null; ctx.ui.chatConversa = lista[0].id; }
  }
  const pop = $('#tela-chat');
  pop.hidden = false;
  document.body.classList.add('chat-aberto');
  abrirCamada('chat', fecharChat);
  mostrarChat();
  requestAnimationFrame(() => pop.classList.add('aberto'));
  setTimeout(() => $('#chat-campo').focus(), 200);
}
export function fecharChat() {
  const pop = $('#tela-chat');
  pop.classList.remove('aberto');
  document.body.classList.remove('chat-aberto');
  fecharCamada('chat');
  setTimeout(() => { if (!pop.classList.contains('aberto')) pop.hidden = true; }, 200);
}

export function mostrarChat() {
  // reabre a última conversa guardada na primeira vez que o chat abre
  if (!conversa.length && !conversaId && ctx.ui.chatConversa) { abrirConversa(ctx.ui.chatConversa, { quieto: true }); return; }
  const aba = ctx.ui.chatAba || 'conversa';
  $('#chat-historico').hidden = true;
  for (const b of document.querySelectorAll('[data-chat-aba]')) b.classList.toggle('ativo', b.dataset.chatAba === aba);
  $('#chat-conversa').hidden = aba !== 'conversa';
  $('#chat-avisos').hidden = aba !== 'avisos';
  $('#chat-form').hidden = aba !== 'conversa';
  if (aba === 'avisos') desenharAvisos(); else desenharConversa();
}

// ---------- conversa ----------
function boasVindas() {
  return [
    { de: 'bot', tipo: 'texto', boasVindas: true, texto: 'Oi! Pode perguntar sobre os seus números ou lançar um gasto do jeito que falaria: "gastei 45,90 no mercado no débito", "uber 23 ontem", "recebi 300 de freela".' },
    { de: 'bot', tipo: 'texto', boasVindas: true, texto: 'Também dá pra corrigir com as suas palavras: "o que está pra revisar?", "o pix do Jean foi almoço do trabalho", "apaga o uber de hoje". O microfone grava um áudio.' },
    { de: 'bot', tipo: 'texto', boasVindas: true, texto: 'E mudo o app pra você, sempre com confirmação: "a internet agora é 80", "esse mês não tem netflix", "nova conta fixa academia 99 dia 10", "cria a categoria pets", "meu salário cai dia 5", "muda pro colorido", "cria um objetivo carro de 40 mil".' },
  ];
}

function desenharConversa() {
  const msgs = conversa.length ? conversa : boasVindas();
  if (!conversa.length) conversa.push(...msgs);
  $('#chat-lista').innerHTML = msgs.map(balao).join('');
  $('#chat-sugestoes').innerHTML = SUGESTOES.map(t => `<button class="chip" data-sugestao="${esc(t)}">${esc(t)}</button>`).join('');
  const l = $('#chat-lista');
  requestAnimationFrame(() => (l.scrollTop = l.scrollHeight));
  agendarSalvar();
}

// ---------- conversas guardadas ----------
function paraGuardar() {
  return conversa.filter(x => x.tipo !== 'pensando' && !x.boasVindas)
    .map(x => (x.tipo === 'lancamento' ? { ...x, r: rascunhos.get(x.id) } : x.tipo === 'ajuste' ? { ...x, a: ajustes.get(x.id) } : x));
}
function agendarSalvar() { clearTimeout(salvarDepois); salvarDepois = setTimeout(salvarConversa, 700); }
async function salvarConversa() {
  const msgs = paraGuardar();
  if (!msgs.some(x => x.de === 'eu')) return;
  if (salvando) { await salvando; }
  salvando = (async () => {
    try {
      if (!conversaId) {
        const titulo = (msgs.find(x => x.de === 'eu')?.texto || 'Conversa').replace(/\s+/g, ' ').slice(0, 60);
        conversaId = (await servidor('/api/chat/conversas', { titulo, mensagens: msgs })).id;
        ctx.ui.chatConversa = conversaId; ctx.guardar?.();
      } else {
        await fetch(`/api/chat/conversas/${conversaId}`, { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mensagens: msgs }) });
      }
    } catch { /* sem internet: a conversa fica só na tela */ }
  })();
  await salvando; salvando = null;
}
async function abrirConversa(id, { quieto = false } = {}) {
  try {
    const r = await fetch(`/api/chat/conversas/${id}`, { credentials: 'same-origin' }).then(x => (x.ok ? x.json() : Promise.reject(new Error('não achei'))));
    conversa.length = 0; rascunhos.clear(); ajustes.clear();
    for (const msg of r.mensagens || []) {
      if (msg.tipo === 'lancamento' && msg.r) rascunhos.set(msg.id, msg.r);
      if (msg.tipo === 'ajuste' && msg.a) ajustes.set(msg.id, msg.a);
      const { r: _r, a: _a, ...resto } = msg;
      conversa.push(resto);
    }
    conversaId = id; ctx.ui.chatConversa = id; ctx.guardar?.();
  } catch (e) {
    conversaId = null; delete ctx.ui.chatConversa;
    if (!quieto) ctx.avisar?.(`Não abriu a conversa: ${e.message}`);
  }
  mostrarChat();
}
function novaConversa() {
  clearTimeout(salvarDepois);
  conversa.length = 0; rascunhos.clear(); ajustes.clear();
  conversaId = null; delete ctx.ui.chatConversa; ctx.guardar?.();
  ctx.ui.chatAba = 'conversa';
  mostrarChat();
  $('#chat-campo').focus();
}
async function alternarHistorico() {
  const h = $('#chat-historico');
  if (!h.hidden) { h.hidden = true; return; }
  h.hidden = false;
  const ul = $('#chat-hist-lista');
  ul.innerHTML = `<li class="esqueleto">${'<i></i>'.repeat(3)}</li>`;
  const lista = await fetch('/api/chat/conversas', { credentials: 'same-origin' }).then(r => r.json()).then(j => j.conversas || []).catch(() => []);
  const quando = iso => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  ul.innerHTML = lista.length ? lista.map(c => `<li class="${c.id === conversaId ? 'ativo' : ''}"><button type="button" data-abrir-conversa="${c.id}"><b>${esc(c.titulo)}</b><small>${quando(c.atualizada_em)}</small></button>
    <button type="button" class="ic-btn peq" data-apagar-conversa="${c.id}" aria-label="Apagar conversa">${icone('trash', 16)}</button></li>`).join('')
    : '<li class="dica">Nenhuma conversa guardada ainda.</li>';
}
async function apagarConversa(id) {
  if (!(await confirmar({ titulo: 'Apagar esta conversa?', corpo: 'Ela some do histórico do chat.', ok: 'Apagar', perigo: true }))) return;
  await fetch(`/api/chat/conversas/${id}`, { method: 'DELETE', credentials: 'same-origin' }).catch(() => {});
  if (id === conversaId) novaConversa();
  $('#chat-historico').hidden = true;
  alternarHistorico();
}

function balao(msg) {
  const lado = msg.de === 'eu' ? 'eu' : 'bot';
  if (msg.tipo === 'exemplo') {
    return `<div class="chat-exemplo"><span class="chat-exemplo-rot">${icone('sparkles', 14)}${esc(msg.titulo)}</span>${msg.itens.map(balao).join('')}</div>`;
  }
  if (msg.tipo === 'audio') {
    const barras = Array.from({ length: 22 }, (_, i) => `<i style="height:${6 + Math.round(Math.abs(Math.sin(i * 1.7)) * 14)}px"></i>`).join('');
    return `<div class="msg ${lado}"><div class="bolha audio"><span class="tocar">${icone('microphone', 16)}</span><span class="onda">${barras}</span><small>${esc(msg.dur)}</small></div>${msg.texto ? `<p class="transcrito">“${esc(msg.texto)}”</p>` : ''}</div>`;
  }
  if (msg.tipo === 'lancamento') {
    const r = rascunhos.get(msg.id);
    if (!r) return '';
    const l = r.l, aberto = r.estado === 'aberto';
    const titulo = r.estado === 'salvo' ? `${icone('circle-check', 16)}Salvo na base do app` : r.estado === 'cancelado' ? 'Descartado' : `${icone('receipt-2', 16)}Confere antes de salvar`;
    return `<div class="msg ${lado}"><div class="bolha cartao-lanc ${r.estado}">
      <p class="cl-tit">${titulo}</p>
      <dl><dt>Valor</dt><dd><b>${l.tipo === 'ENTRADA' ? '+' : ''}${m(l.valor)}</b></dd><dt>Descrição</dt><dd>${esc(l.descricao || '—')}</dd>
        <dt>Categoria</dt><dd>${esc(l.categoria)}${l.sugerido && aberto ? ' <span class="etq revisar">sugerida pela IA</span>' : ''}</dd><dt>Forma</dt><dd>${esc(l.forma)}</dd><dt>Data</dt><dd>${esc(l.data.split('-').reverse().join('/'))}</dd></dl>
      ${aberto && l.tipo === 'SAÍDA' ? `<div class="cl-cats">${(l.tipo === "SAÍDA" ? ctx.P().listas.despesas : CATEGORIAS).map(c => `<button type="button" class="chip${c === l.categoria ? ' ativo' : ''}" data-cat-rasc="${msg.id}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      ${aberto ? `<div class="cl-acoes"><button class="botao peq" data-salvar-rasc="${msg.id}">Salvar</button><button class="botao claro peq" data-cancelar-rasc="${msg.id}">Descartar</button></div>` : ''}</div></div>`;
  }
  if (msg.tipo === 'revisao') {
    const pend = msg.itens.filter(x => !x.feito);
    return `<div class="msg bot"><div class="bolha revisao"><p>${esc(msg.texto)}</p>${msg.itens.map(x => `<div class="rev-item${x.feito ? ' feito' : ''}">
      <span><b>${esc(x.descricao)}</b><small>${esc(x.data.split('-').reverse().join('/').slice(0, 5))} · ${esc(x.categoria)}${x.sugerido ? ' (sugerida)' : ''} · ${esc(x.forma || '')}</small></span>
      <b class="neg">${m(x.valor)}</b>${x.feito ? `<span class="rev-ok">${icone('check', 16)}</span>` : `<button type="button" class="botao claro peq" data-confirmar-rev="${x.id}" data-msg="${msg.id}">Tá certo</button>`}</div>`).join('')}
      ${pend.length ? '<p class="dica">Ou me conte o que foi, do seu jeito: "o pix do Jean foi almoço do trabalho". Eu ajusto a descrição e a categoria e você confirma.</p>' : ''}</div></div>`;
  }
  if (msg.tipo === 'ajuste') {
    const a = ajustes.get(msg.id);
    if (!a) return '';
    const aberto = a.estado === 'aberto';
    const linhas = a.apagar ? `<dt>Apagar</dt><dd>${esc(a.antes.descricao)} · ${m(a.antes.valor)} · ${esc(a.antes.data.split('-').reverse().join('/'))}</dd>`
      : ['descricao', 'categoria', 'valor', 'data', 'forma'].filter(k => a.depois[k] != null && a.depois[k] !== a.antes[k]).map(k => {
        const f = v => (k === 'valor' ? m(v) : k === 'data' ? String(v).split('-').reverse().join('/') : esc(v));
        return `<dt>${{ descricao: 'Descrição', categoria: 'Categoria', valor: 'Valor', data: 'Data', forma: 'Forma' }[k]}</dt><dd><s>${f(a.antes[k])}</s> → <b>${f(a.depois[k])}</b></dd>`;
      }).join('') || `<dt>Confirmar</dt><dd>${esc(a.antes.descricao)} · ${esc(a.antes.categoria)}</dd>`;
    const titulo = a.estado === 'salvo' ? `${icone('circle-check', 16)}${a.apagar ? 'Apagado' : 'Ajustado'}` : a.estado === 'cancelado' ? 'Descartado' : `${icone('pencil', 16)}Confere a mudança`;
    return `<div class="msg bot"><div class="bolha cartao-lanc ajuste ${a.estado}"><p class="cl-tit">${titulo}</p>
      ${a.apagar ? '' : `<p class="aj-alvo">${esc(a.antes.descricao)} · ${m(a.antes.valor)} · ${esc(a.antes.data.split('-').reverse().join('/').slice(0, 5))}</p>`}
      <dl>${linhas}</dl>
      ${aberto ? `<div class="cl-acoes"><button class="botao peq" data-confirmar-ajuste="${msg.id}">${a.apagar ? 'Apagar' : 'Confirmar'}</button><button class="botao claro peq" data-cancelar-ajuste="${msg.id}">Descartar</button></div>` : ''}</div></div>`;
  }
  if (msg.tipo === 'acoes') {
    const i = conversa.indexOf(msg), aberto = msg.estado === 'aberto';
    const titulo = msg.estado === 'feito' ? `${icone('circle-check', 16)}Feito` : msg.estado === 'cancelado' ? 'Descartado' : msg.estado === 'erro' ? `Não deu: ${esc(msg.erro || '')}` : msg.estado === 'aplicando' ? 'Aplicando…' : `${icone('settings', 16)}Confere o que vou mudar`;
    return `<div class="msg bot"><div class="bolha cartao-lanc ajuste ${msg.estado}"><p class="cl-tit">${titulo}</p>
      <ul class="acoes-lista">${msg.acoes.map(a => `<li>${textoAcao(a)}</li>`).join('')}</ul>
      ${aberto ? `<div class="cl-acoes"><button class="botao peq" data-confirmar-acoes="${i}">Confirmar</button><button class="botao claro peq" data-cancelar-acoes="${i}">Descartar</button></div>` : ''}</div></div>`;
  }
  if (msg.tipo === 'pensando') return `<div class="msg bot"><div class="bolha pensando"><i></i><i></i><i></i></div></div>`;
  if (msg.tipo === 'lista') {
    return `<div class="msg ${lado}"><div class="bolha"><p>${esc(msg.texto)}</p><ol class="chat-ol">${msg.itens.map(([a, b]) => `<li><span>${esc(a)}</span><b>${esc(b)}</b></li>`).join('')}</ol></div></div>`;
  }
  return `<div class="msg ${lado}"><div class="bolha">${esc(msg.texto)}</div></div>`;
}

// pedidos de correção: "o pix do jean foi almoço", "muda o uber de hoje pra 25", "apaga o pastel"
const PEDE_AJUSTE = /\b(foi|era|eram|muda|mude|mudar|troca|troque|trocar|corrige|corrija|corrigir|apaga|apague|apagar|exclui|exclua|excluir|deleta|remove|remova|aquele|aquela|categoria|descricao|na verdade)\b/;
const LANCA_NOVO = /\b(gastei|paguei|comprei|recebi|ganhei|lanca|lance|lancar|anota|anotar|registra|registrar)\b/;
// pedidos de lista ("quais são", "liste", "descreva cada um") vão pro filtro do servidor, não pros atalhos locais
const PEDE_LISTA = /\b(quais|qual foi|quais foram|liste|listar|lista|mostre|mostra|mostrar|filtre|filtra|filtrar|descreva|descreve|detalh\w*|cada um|cada uma|me fala|me diga|me mostra)\b/;
// "o plano claro agora é 49,90", "cancelei o spotify", "esse mês não tem cabeleireiro", "nova conta fixa", "meta de dezembro 800"
const PEDE_MUDANCA = /\b(cancel\w*|nao vai ter|nao tem|nao teve|pul(a|ar|e|ei)|agora (e|custa|ta|esta|vai ser|fica)|now (is|costs)|is now|aumentou|subiu|baixou|diminuiu|mudou|passou (a|pra)|nova conta|conta fixa nova|nova categoria|nova forma|cria(r)? (a |uma |um )?(conta|categoria|objetivo|meta|forma)|adiciona\w*|renomei\w*|renomear|rename|cashback|meta de|minha meta|voltar a prever|para de prever|parar de prever|objetivo|salario cai|recebo (todo )?dia|me chama|me chame|call me|tema|theme|estilo|colorido|sobrio|modo compacto|compacto|esconde\w* meus|mostr\w* meus|sempre que aparecer|whenever|% do cdi|fgts|update|change|delete|remove|skip|create|new (fixed|bill|category|goal))\b/;
const FALA_FIXAS = /\b(fix[ao]s?|contas? do mes|contas? mensa\w*|assinaturas?)\b/;
const PEDE_REVISAO = /\b(revis\w*|pendente\w*|pendencia\w*|conferir|falta confirmar)\b/;
const ultimoFoiRevisao = () => { const b = [...conversa].reverse().find(x => x.de === 'bot' && !x.boasVindas); return b?.tipo === 'revisao' && b.itens.some(i => !i.feito); };

async function lancamentosDoApp() {
  const r = await fetch('/api/lancamentos?base=app', { credentials: 'same-origin' }).then(x => x.json());
  return r.lancamentos || [];
}

async function listarRevisao() {
  const ls = (await lancamentosDoApp()).filter(l => l.revisar);
  if (!ls.length) return [{ tipo: 'texto', texto: 'Nada esperando revisão agora. 🎉' }];
  return [{ tipo: 'revisao', id: `v${Date.now()}`, texto: `${ls.length === 1 ? 'Tem 1 lançamento' : `Tem ${ls.length} lançamentos`} pra revisar:`,
    itens: ls.slice(0, 12).map(l => ({ id: l.id, data: l.data, descricao: l.descricao || l.categoria, valor: l.valor, categoria: l.categoria, forma: l.forma, sugerido: !!l.sugerido })) }];
}

async function confirmarRevisao(id, msgId) {
  const msg = conversa.find(x => x.id === msgId), item = msg?.itens.find(i => String(i.id) === String(id));
  try {
    const r = await fetch(`/api/lancamentos/${id}`, { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}' });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || `erro ${r.status}`);
    if (item) item.feito = true;
    desenharConversa(); ctx.recarregar?.();
  } catch (e) { ctx.avisar?.(`Não confirmou: ${e.message}`); }
}

async function pedirAjuste(texto) {
  const P = ctx.P();
  const todos = await lancamentosDoApp();
  const limite = new Date(Date.now() - 75 * 86400000).toISOString().slice(0, 10);
  const recentes = todos.filter(l => (l.data || '') >= limite);
  const candidatos = [...recentes.filter(l => l.revisar), ...recentes.filter(l => !l.revisar).sort((a, b) => (b.data || '').localeCompare(a.data || ''))].slice(0, 60);
  if (!candidatos.length) return null;
  const exemplos = [...new Set(todos.filter(l => !l.revisar && l.tipo === 'SAÍDA' && l.descricao).slice(-80).map(l => l.descricao))].slice(-20);
  const r = await servidor('/api/chat/ajuste', { texto, exemplos, categorias: [...P.listas.despesas, 'Salário', ...(P.config.lista_entradas || [])],
    candidatos: candidatos.map(l => ({ id: l.id, data: l.data, descricao: l.descricao, valor: l.valor, categoria: l.categoria, forma: l.forma, revisar: !!l.revisar })) });
  // um áudio pode corrigir vários lançamentos: um cartão de antes e depois pra cada
  const lista = r.ajustes?.length ? r.ajustes : r.ajuste ? [r.ajuste] : [];
  const msgs = [];
  lista.forEach((aj, i) => {
    const antes = todos.find(l => l.id === aj.id);
    if (!antes) return;
    const { id: _id, apagar, ...mud } = aj;
    const id = `a${Date.now()}${i}`;
    ajustes.set(id, { lanc: antes.id, antes: { descricao: antes.descricao, categoria: antes.categoria, valor: antes.valor, data: antes.data, forma: antes.forma }, depois: { ...mud }, apagar: !!apagar, estado: 'aberto' });
    msgs.push({ tipo: 'ajuste', id });
  });
  if (msgs.length > 1) msgs.unshift({ tipo: 'texto', texto: `Entendi ${msgs.length} correções. Confira cada uma e confirme:` });
  return msgs.length ? msgs : null;
}

async function confirmarAjuste(id) {
  const a = ajustes.get(id);
  if (!a || a.estado !== 'aberto') return;
  try {
    const r = await fetch(`/api/lancamentos/${a.lanc}`, a.apagar ? { method: 'DELETE', credentials: 'same-origin' }
      : { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(a.depois) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || `erro ${r.status}`);
    a.estado = 'salvo';
    // se veio de uma lista de revisão, marca o item como resolvido lá também
    for (const msg of conversa) if (msg.tipo === 'revisao') for (const i of msg.itens) if (i.id === a.lanc) i.feito = true;
    desenharConversa(); ctx.recarregar?.();
  } catch (e) { ctx.avisar?.(`Não ajustou: ${e.message}`); }
}

async function perguntar(texto, { audio = null } = {}) {
  if (audio) conversa.push({ de: 'eu', tipo: 'audio', dur: audio, texto });
  else conversa.push({ de: 'eu', tipo: 'texto', texto });
  // "anota: ..." e os atalhos prontos respondem na hora, sem gastar a IA
  if (/^\s*(?:anota(?:r|ção|cao)?|anote|nota|lembrete)\s*[:\-–]/i.test(texto) || SUGESTOES.includes(texto) || /\b(resumo|como foi)\b.*\bsemana\b/i.test(texto)) return perguntarSemIa(texto);
  conversa.push({ de: 'bot', tipo: 'pensando' }); desenharConversa();
  let r = null;
  try { r = await servidor('/api/chat', { texto, historico: historicoParaIa(), contexto: await contextoParaIa() }); } catch (e) { r = { erro: e.message }; }
  tirarPensando();
  if (r?.plano) {
    try { responder(await executarPlano(r.plano, texto)); } catch (e) { responder([{ tipo: 'texto', texto: `Não consegui agora: ${e.message}` }]); }
    return;
  }
  if (r?.limite) { responder([{ tipo: 'texto', texto: r.erro }]); return; }
  // a IA grátis da Cloudflare tem uma cota por dia pra conta toda; acabou, o chat segue com as regras daqui
  if (r?.semIa && !avisouSemIa) { avisouSemIa = true; responder([{ tipo: 'texto', texto: 'A IA grátis do dia acabou (volta às 21h). Até lá eu respondo pelo jeito simples: perguntas comuns, gastos com valor e mudanças de contas fixas ainda funcionam.' }]); }
  // sem a IA (fora do ar ou sem internet pra ela): o jeito antigo, com as regras daqui
  return perguntarSemIa(texto);
}

// a conversa que a IA lê: as falas da pessoa e um resumo do que o app respondeu
function resumoMsg(x) {
  if (x.tipo === 'texto' || x.tipo === 'audio') return x.texto;
  if (x.tipo === 'lista') return `${x.texto} ${(x.itens || []).slice(0, 6).map(([a, b]) => `${a} ${b}`).join('; ')}`;
  if (x.tipo === 'acoes') return `Propus mudar: ${x.acoes.map(a => `${a.acao} ${a.nome || a.valor || ''}`).join(', ')} (${x.estado})`;
  if (x.tipo === 'lancamento') { const l = rascunhos.get(x.id)?.l; return l ? `Lançamento proposto: ${l.descricao} ${l.valor} ${l.categoria}` : ''; }
  if (x.tipo === 'ajuste') return 'Propus corrigir um lançamento';
  if (x.tipo === 'revisao') return x.texto;
  return '';
}
function historicoParaIa() {
  return conversa.slice(0, -1).filter(x => !x.boasVindas && x.tipo !== 'pensando' && x.tipo !== 'exemplo').slice(-10)
    .map(x => ({ de: x.de, texto: String(resumoMsg(x) || '').slice(0, 300) })).filter(x => x.texto);
}
async function contextoParaIa() {
  const P = ctx.P(), cfg = P.config || {};
  await carregarFixas();
  const d = fixasCarregadas();
  const hojeYm = mesAtual();
  const fixas = d ? situacaoDoMes(d.itens, hojeYm).filter(x => !x.oculto && !alheio(x.quem)).map(x => `${x.nome} R$ ${String(x.valor).replace('.', ',')} dia ${Number(x.previsto.slice(8, 10))}`) : [];
  const cont = new Map();
  for (const r of Object.values(P.linhas || {}).flat()) {
    if (alheio(r.quem) || !r.descricao) continue;
    for (const p of semAcento(r.descricao).replace(/\s*-\s*fixo\b/, '').split(/\s+-\s+|,/)) { const k = p.trim(); if (k.length >= 3 && k.length <= 25) cont.set(k, (cont.get(k) || 0) + 1); }
  }
  return {
    nome: cfg.nome || '', parceiro: conta.info?.parceiro?.nome || '',
    categorias: P.listas.despesas, entradas: ['Salário', ...(cfg.lista_entradas || [])], formas: formasDe(P),
    fixas, fixasNomes: nomesFixas(), objetivos: (P.objetivos || []).map(o => o.nome),
    termos: [...cont.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([k]) => k),
  };
}

async function perguntarSemIa(texto) {
  const t = texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  // "anota: aprender a cozinhar" vira uma anotação nos Objetivos
  // "anota que..." também; "anota 30 de uber" (com valor e sem "que") continua sendo gasto
  const nota = texto.match(/^\s*(?:anota(?:r|ção|cao)?|anote|nota|lembrete)\s*[:\-–]\s*(.+)$/is) || (!/\d/.test(texto) || /^\s*(anota|anote|anotar)\s+que\b/i.test(texto) ? texto.match(/^\s*(?:anota|anote|anotar|lembra(?:r)? que|lembrete)\s+(?:que\s+|aí\s+|ai\s+)?(.+)$/is) : null);
  if (nota) {
    try { await guardarNota(nota[1].trim()); responder([{ tipo: 'texto', texto: 'Anotado. Fica nos Objetivos, em Anotações.' }]); }
    catch (e) { responder([{ tipo: 'texto', texto: `Não anotei: ${e.message}` }]); }
    return;
  }
  // "resumo da semana", "como foi a semana"
  if (/\b(resumo|fechamento|como foi)\b.*\bsemana\b/.test(t)) {
    conversa.push({ de: 'bot', tipo: 'pensando' }); desenharConversa();
    let r; try { r = await servidor('/api/chat/semana', {}); } catch (e) { r = { mensagens: [{ tipo: 'texto', texto: `Não consegui montar agora: ${e.message}` }] }; }
    tirarPensando(); responder((r.mensagens || []).map(({ de, ...x }) => x)); return;
  }
  // "resumo do mês", "resumo de outubro", "fechamento do mês passado"
  if (/\b(resumo|fechamento)\b/.test(t)) {
    const mesNome = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'].findIndex(x => t.includes(x));
    const h = new Date();
    let mes = null;
    if (mesNome >= 0) { const a = mesNome + 1 > h.getMonth() + 1 ? h.getFullYear() - 1 : h.getFullYear(); mes = `${a}-${String(mesNome + 1).padStart(2, '0')}`; }
    else if (/\b(deste|desse|este|esse|atual)\b/.test(t)) mes = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}`;
    conversa.push({ de: 'bot', tipo: 'pensando' }); desenharConversa();
    let r; try { r = await servidor('/api/chat/resumo', { mes }); } catch (e) { r = { mensagens: [{ tipo: 'texto', texto: `Não consegui montar agora: ${e.message}` }] }; }
    tirarPensando(); responder(r.mensagens.map(({ de, ...x }) => x)); return;
  }
  // "o que está pra revisar?"
  if (PEDE_REVISAO.test(t) && !/\d/.test(t) && !PEDE_AJUSTE.test(t)) {
    conversa.push({ de: 'bot', tipo: 'pensando' }); desenharConversa();
    let r; try { r = await listarRevisao(); } catch (e) { r = [{ tipo: 'texto', texto: `Não consegui ver agora: ${e.message}` }]; }
    tirarPensando(); responder(r); return;
  }
  // pedido pra mudar o app (conta fixa, meta, categoria, aparência, objetivo...): a IA monta, a pessoa confirma.
  // Citar uma conta fixa com um número e uma palavra de mudança ("internet now is 80") também é pedido de mudança, não gasto novo
  await carregarFixas();
  const fixasAgora = nomesFixas();
  const daqui = LANCA_NOVO.test(t) ? [] : acaoLocal(t, fixasAgora);
  const ehPergunta = /^\s*(quanto|qual|quais|como|quando|onde|o que|oque|what|how|which|when)\b/.test(t);
  if (!LANCA_NOVO.test(t) && (daqui.length || (!ehPergunta && PEDE_MUDANCA.test(t)) || (temFixaCitada(t, fixasAgora) && DIZ_MUDANCA.test(t)))) {
    conversa.push({ de: 'bot', tipo: 'pensando' }); desenharConversa();
    const P = ctx.P();
    let r = null;
    try { r = await servidor('/api/chat/acao', { texto, fixas: fixasAgora, categorias: P.listas.despesas, formas: formasDe(P), objetivos: (P.objetivos || []).map(o => o.nome) }); } catch { r = null; }
    tirarPensando();
    const acoes = r?.acoes?.length ? r.acoes : daqui;
    if (acoes.length) { responder([{ tipo: 'acoes', acoes, estado: 'aberto', dono: donoAtual() }]); return; }
    desenharConversa();
  }
  // contas fixas: o que já foi pago e o que falta, do mês ou do próximo
  if (FALA_FIXAS.test(t) && !/\d/.test(t) && !LANCA_NOVO.test(t) && !PEDE_MUDANCA.test(t)) {
    conversa.push({ de: 'bot', tipo: 'pensando' }); desenharConversa();
    const r = await respostaFixas(/proxim|que vem|seguinte/.test(t) ? 'proximo' : 'atual');
    tirarPensando(); responder(r); return;
  }
  const lista = PEDE_LISTA.test(t);
  // correção de algo que já existe, do jeito da pessoa
  const pergunta = lista || /^\s*(quanto|qual|quais|como|quando|onde|compar|o que|oque)\b/.test(t);
  if (!pergunta && !LANCA_NOVO.test(t) && (PEDE_AJUSTE.test(t) || ultimoFoiRevisao())) {
    conversa.push({ de: 'bot', tipo: 'pensando' }); desenharConversa();
    let r = null; try { r = await pedirAjuste(texto); } catch { r = null; }
    tirarPensando();
    if (r) { responder(r); return; }
    if (PEDE_AJUSTE.test(t) && !/\d/.test(t)) { responder([{ tipo: 'texto', texto: 'Não achei qual lançamento era. Diz o lugar ou o valor, tipo "o uber de 23 de ontem foi pra faculdade".' }]); return; }
  }
  // o que o app já sabe responder sai daqui mesmo, sem servidor
  const local = lista ? null : entender(texto);
  if (local) { desenharConversa(); setTimeout(() => responder(local), 250); return; }
  conversa.push({ de: 'bot', tipo: 'pensando' });
  desenharConversa();
  let r;
  const historico = conversa.filter(x => (x.tipo === 'texto' || x.tipo === 'audio') && !x.boasVindas && x.texto).slice(-7, -1).map(x => ({ de: x.de, texto: x.texto }));
  try { r = await servidor('/api/chat', { texto, historico, categorias: ctx.P().listas.despesas }); } catch (e) { r = { erro: e.message }; }
  const i = conversa.findIndex(x => x.tipo === 'pensando');
  if (i >= 0) conversa.splice(i, 1);
  if (r.lancamento) {
    const id = `r${Date.now()}`;
    rascunhos.set(id, { l: r.lancamento, estado: 'aberto', dono: donoAtual() });
    responder([{ tipo: 'lancamento', id }]);
  } else if (r.consulta) {
    responder(await executarConsulta(r.consulta));
  } else if (r.pergunta?.assunto === 'gasto_termo' && r.pergunta.termo) {
    const mes = r.pergunta.mes === 'passado' ? antes(mesAtual()) : mesAtual();
    responder(oculto() ? [{ tipo: 'texto', texto: 'Os valores estão escondidos (o olho no topo). Abra o olho pra eu mostrar os números aqui.' }] : porTermo(r.pergunta.termo, mes));
  } else if (r.pergunta) {
    const frase = { gasto_mes: 'quanto gastei', gasto_categoria: `quanto gastei com ${(r.pergunta.categoria || '').toLowerCase()}`, limite: 'quanto ainda posso gastar', maiores_gastos: 'maiores gastos',
      investido: 'quanto investi', saldo: 'saldo', comparar_mes: 'comparar' }[r.pergunta.assunto];
    responder(entender(`${frase}${r.pergunta.mes === 'passado' ? ' mes passado' : ''}`) || naoSei());
  } else if (lista && consultaLocal(t)) responder(await executarConsulta(consultaLocal(t)));
  else if (r.resposta) responder([{ tipo: 'texto', texto: r.resposta }]);
  else responder(r.erro ? [{ tipo: 'texto', texto: `Não consegui agora: ${r.erro}` }] : naoSei());
}

// ---------- o plano que a IA montou, executado com os dados do app ----------
async function executarPlano(p, texto) {
  if (p.tipo === 'consulta') return consultar(p);
  if (p.tipo === 'indicador') return indicador(p);
  if (p.tipo === 'lancamento') {
    return p.lancamentos.map((l, i) => {
      const id = `r${Date.now()}${i}`;
      rascunhos.set(id, { l: { ...l, categoria: l.categoria || 'Outros', forma: l.forma || (l.tipo === 'ENTRADA' ? 'Pix' : 'Débito'), sugerido: !!l.sugerido }, estado: 'aberto', dono: donoAtual() });
      return { tipo: 'lancamento', id };
    });
  }
  if (p.tipo === 'corrigir') {
    const r = await pedirAjuste(texto).catch(() => null);
    return r || [{ tipo: 'texto', texto: 'Não achei qual lançamento era. Diz o lugar, o valor ou o dia, tipo "o uber de 23 de ontem foi pra faculdade".' }];
  }
  if (p.tipo === 'acoes') return [{ tipo: 'acoes', acoes: p.acoes, estado: 'aberto', dono: donoAtual() }];
  if (p.tipo === 'fixas') return respostaFixas(p.mes);
  if (p.tipo === 'resumo' && p.semana) { const r = await servidor('/api/chat/semana', {}); return (r.mensagens || []).map(({ de, ...x }) => x); }
  if (p.tipo === 'resumo') { const r = await servidor('/api/chat/resumo', { mes: p.mes }); return r.mensagens.map(({ de, ...x }) => x); }
  if (p.tipo === 'revisao') return listarRevisao();
  return [{ tipo: 'texto', texto: p.resposta || 'Não entendi. Pode dizer de outro jeito?' }];
}

const INVEST = new Set(['Investimento', 'Resgate', 'Rendimentos']);
const fimMes = ymx => `${ymx}-${String(new Date(Number(ymx.slice(0, 4)), Number(ymx.slice(5, 7)), 0).getDate()).padStart(2, '0')}`;
function nomePeriodo(per) {
  if (!per) return 'no histórico todo';
  const ano = String(new Date().getFullYear());
  const n = x => `${C.MESES_LONGOS[Number(x.slice(5, 7)) - 1]}${x.slice(0, 4) !== ano ? ` de ${x.slice(0, 4)}` : ''}`;
  if (per.de === per.ate) return `em ${n(per.de)}`;
  if (per.de.endsWith('-01') && per.ate.slice(0, 4) === per.de.slice(0, 4) && per.ate >= mesAtual() && per.de.slice(0, 4) === ano) return `em ${ano}`;
  return `de ${n(per.de)} a ${n(per.ate)}`;
}
function linhasDo(p, per) {
  const todos = Object.values(ctx.P().linhas || {}).flat();
  const ini = per ? `${per.de}-01` : '', fim = per ? fimMes(per.ate) : '9999';
  // palavra genérica ("pix", "compra") junto de uma específica ("jean") atrapalha a busca: fica a específica
  const genericas = /^(pix|gasto|gastos|compra|compras|pagamento|transferencia|debito|credito|cartao|boleto|lancamento)$/;
  const t0 = p.termos.map(semAcento), termos = t0.some(t => !genericas.test(t)) ? t0.filter(t => !genericas.test(t)) : t0;
  const casa = r => { const d = semAcento(r.descricao), dj = d.replace(/\s+/g, ''); return termos.some(t => d.includes(t) || dj.includes(t.replace(/\s+/g, '')) || new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(d)); };
  const base = todos.filter(r => r.data && r.data >= ini && r.data <= fim
    && (p.tipo_lanc === 'investimento' ? INVEST.has(r.categoria) : !INVEST.has(r.categoria) && r.tipo === (p.tipo_lanc === 'entrada' ? 'ENTRADA' : 'SAÍDA'))
    && (!p.formas.length || p.formas.some(f => semAcento(r.forma).includes(semAcento(f))))
    && (!p.fixo || /\bfixo\b/i.test(r.descricao || ''))
    && (p.valor_min == null || r.valor >= p.valor_min) && (p.valor_max == null || r.valor <= p.valor_max));
  const porCat = rs => (p.categorias.length ? rs.filter(r => p.categorias.includes(r.categoria)) : rs);
  // lançamento borrado da outra pessoa não entra em busca por nome (a IA não vê a descrição)
  const porTermo = rs => (termos.length ? rs.filter(r => !alheio(r.quem) && casa(r)) : rs);
  let rs = porTermo(porCat(base));
  // categoria e termo juntos que não deram nada: o termo sozinho costuma ser o que a pessoa quis
  if (!rs.length && termos.length && p.categorias.length) rs = porTermo(base);
  return rs;
}
const somaR = rs => rs.reduce((t, r) => t + Math.round(r.valor * 100), 0) / 100;
const nomeR = r => (alheio(r.quem) ? 'lançamento da outra pessoa' : (r.descricao || r.categoria).replace(/\s*[-–]\s*fixo\b/i, '')) + (r.quem ? ` (${r.quem})` : '');
function consultar(p) {
  if (oculto()) return [{ tipo: 'texto', texto: 'Os valores estão escondidos (o olho no topo). Abra o olho pra eu mostrar os números aqui.' }];
  const rs = linhasDo(p, p.periodo), quando = nomePeriodo(p.periodo);
  const oque = [p.fixo ? 'gastos fixos' : p.tipo_lanc === 'entrada' ? 'entradas' : p.tipo_lanc === 'investimento' ? 'movimentos de investimento' : 'gastos',
    p.categorias.length ? `de ${p.categorias.join(' e ')}` : '', p.termos.length ? `com “${p.termos.find(t => !/^(pix|gastos?|compras?|pagamento|transfer[eê]ncia)$/i.test(t)) || p.termos[0]}”` : '', p.formas.length ? `no ${p.formas.join(' ou ')}` : '',
    p.valor_min != null ? `acima de ${m(p.valor_min)}` : '', p.valor_max != null ? `até ${m(p.valor_max)}` : ''].filter(Boolean).join(' ');
  const Oque = oque[0].toUpperCase() + oque.slice(1);
  if (p.operacao === 'comparar') {
    const outro = linhasDo(p, p.comparar_com), a = somaR(rs), b = somaR(outro), dif = Math.round((a - b) * 100) / 100;
    const qb = nomePeriodo(p.comparar_com);
    const msgs = [{ tipo: 'texto', texto: `${Oque} ${quando}: ${m(a)} (${rs.length}). ${qb[0].toUpperCase()}${qb.slice(1)}: ${m(b)} (${outro.length}). ${dif === 0 ? 'Igual.' : `${dif > 0 ? 'Mais' : 'Menos'} ${m(Math.abs(dif))}${b ? ` (${C.pct(Math.abs(dif / b))})` : ''} ${quando}.`}` }];
    const cats = new Map();
    for (const r of rs) cats.set(r.categoria, (cats.get(r.categoria) || 0) + r.valor);
    for (const r of outro) cats.set(r.categoria, (cats.get(r.categoria) || 0) - r.valor);
    const mud = [...cats.entries()].filter(([, v]) => Math.abs(v) >= 1).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 5);
    if (mud.length > 1) msgs.push({ tipo: 'lista', texto: 'O que mais mudou:', itens: mud.map(([k, v]) => [k, `${v > 0 ? '+' : '−'}${m(Math.abs(v))}`]) });
    return msgs;
  }
  if (!rs.length) return [{ tipo: 'texto', texto: `Não achei ${oque} ${quando}.${p.termos.length ? ' A busca olha a descrição dos lançamentos.' : ''}` }];
  const total = somaR(rs);
  const cab = `${Oque} ${quando}: ${m(total)} em ${rs.length} ${rs.length === 1 ? 'lançamento' : 'lançamentos'}`;
  if (p.operacao === 'contar') return [{ tipo: 'texto', texto: `${cab}.` }];
  if (p.operacao === 'por_categoria' || p.operacao === 'por_mes') {
    const g = new Map();
    for (const r of rs) { const k = p.operacao === 'por_mes' ? r.data.slice(0, 7) : r.categoria || 'Outros'; g.set(k, (g.get(k) || 0) + Math.round(r.valor * 100)); }
    const itens = [...g.entries()].sort((x, y) => (p.operacao === 'por_mes' ? x[0].localeCompare(y[0]) : y[1] - x[1]))
      .map(([k, v]) => [p.operacao === 'por_mes' ? nomePeriodo({ de: k, ate: k }).replace(/^em /, '') : k, `${m(v / 100)} · ${C.pct(v / 100 / total)}`]);
    return [{ tipo: 'lista', texto: `${cab}. ${p.operacao === 'por_mes' ? 'Mês a mês' : 'Por categoria'}:`, itens }];
  }
  if (p.operacao === 'media') {
    const meses = p.periodo ? Math.max(1, (Number(p.periodo.ate.slice(0, 4)) - Number(p.periodo.de.slice(0, 4))) * 12 + Number(p.periodo.ate.slice(5)) - Number(p.periodo.de.slice(5)) + 1) : new Set(rs.map(r => r.data.slice(0, 7))).size || 1;
    return [{ tipo: 'texto', texto: `${cab}. Média de ${m(Math.round(total / meses * 100) / 100)} por mês (${meses} ${meses === 1 ? 'mês' : 'meses'}).` }];
  }
  const porData = p.operacao === 'listar' && p.ordenar === 'data';
  const ord = rs.slice().sort((a, b) => (porData ? b.data.localeCompare(a.data) : b.valor - a.valor)).slice(0, p.operacao === 'total' ? 8 : p.limite);
  const mostra = p.operacao !== 'total' || rs.length <= 12;
  if (!mostra) return [{ tipo: 'texto', texto: `${cab}. Quer a lista? Pergunte "quais foram?".` }];
  const resto = rs.length > ord.length ? ` (${p.operacao === 'maiores' || !porData ? 'os maiores' : 'os mais recentes'} ${ord.length} abaixo)` : '';
  return [{ tipo: 'lista', texto: `${cab}${resto}:`, itens: ord.map(r => [`${dm(r.data)} · ${nomeR(r)}`, m(r.valor)]) }];
}
// com um gasto escondido recente, o painel borra o saldo da outra pessoa. Aqui também
function saldoBorrado() {
  const so = ctx.P().saldosOcultos;
  return so && [{ tipo: 'texto', texto: `O saldo de ${so.quem} está borrado até ${dm(so.ate)}.` }];
}
function indicador(p) {
  const P = ctx.P();
  if (oculto() && p.nome !== 'salario') return [{ tipo: 'texto', texto: 'Os valores estão escondidos (o olho no topo). Abra o olho pra eu mostrar os números aqui.' }];
  const r = doMes(p.mes), nm = nomeMes(p.mes), s = C.saldos(P);
  if (['saldo', 'patrimonio', 'sobra_fixas'].includes(p.nome) && P.saldosOcultos) return saldoBorrado();
  if (p.nome === 'saldo') return [{ tipo: 'texto', texto: `Nas contas hoje: ${m(s.contas)}. Investido: ${m(s.investimento)}. Total: ${m(s.total)}.` }];
  if (p.nome === 'patrimonio') return [{ tipo: 'texto', texto: `Patrimônio hoje: ${m(s.total)} (contas ${m(s.contas)} e investido ${m(s.investimento)}), sem contar o FGTS de ${m(s.fgts)}.` }];
  if (p.nome === 'investido') { const ap = C.aportesMes(P, C.filtrosVazios()); return [{ tipo: 'texto', texto: `Investido hoje: ${m(s.investimento)}. Em ${P.ano} você colocou ${m(ap.total)} líquido (aplicações menos resgates e rendimentos).` }]; }
  if (p.nome === 'limite') return entender('quanto ainda posso gastar') || naoSei();
  if (p.nome === 'economia') return [{ tipo: 'texto', texto: `Em ${nm}: entrou ${m(r.receita)}, saiu ${m(r.despesas)}. ${r.economia >= 0 ? `Sobrou ${m(r.economia)}` : `Faltou ${m(-r.economia)}`}${r.receita ? ` (${C.pct(Math.abs(r.economia / r.receita))} da receita)` : ''}.` }];
  if (p.nome === 'receita') return [{ tipo: 'texto', texto: `Receita de ${nm}: ${m(r.receita)}.` }];
  if (p.nome === 'despesa') return [{ tipo: 'texto', texto: `Gastos de ${nm}: ${m(r.despesas)} (${m(r.fixas)} fixos e ${m(r.variaveis)} variáveis).` }];
  if (p.nome === 'sobra_fixas') {
    const f = faltamNoMes();
    if (!f) return [{ tipo: 'texto', texto: 'Ainda estou carregando as contas fixas. Tenta de novo em um segundo.' }];
    const falta = Math.round(f.reduce((t, x) => t + x.valor, 0) * 100) / 100;
    return [{ tipo: 'texto', texto: `Nas contas: ${m(s.contas)}. Faltam ${f.length} contas fixas este mês (${m(falta)}). Depois delas sobram ${m(Math.round((s.contas - falta) * 100) / 100)}.` }];
  }
  if (p.nome === 'salario') {
    const pag = C.proximoSalario(P.config.salario_dia, new Date());
    if (!pag) return [{ tipo: 'texto', texto: 'Você ainda não disse quando recebe. Fala aqui: "meu salário cai dia 5".' }];
    const h = new Date(); const dias = Math.round((pag - new Date(h.getFullYear(), h.getMonth(), h.getDate())) / 864e5);
    return [{ tipo: 'texto', texto: dias === 0 ? 'Hoje é dia de salário!' : `Faltam ${dias} ${dias === 1 ? 'dia' : 'dias'} pro salário (${pag.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}).` }];
  }
  if (p.nome === 'cartoes') {
    const cs = P.cartoes || [];
    if (!cs.length) return [{ tipo: 'texto', texto: 'Não tenho cartões lidos dos bancos.' }];
    return [{ tipo: 'lista', texto: `Faturas abertas: ${m(cs.reduce((t, c) => t + (Number(c.fatura) || 0), 0))}`, itens: cs.map(c => [`${c.nome}${c.vencimento ? ` · vence ${dm(c.vencimento)}` : ''}`, m(Number(c.fatura) || 0)]) }];
  }
  return naoSei();
}

// sem a IA (ou quando ela não entende): "liste os gastos de mercado do mês passado" ainda vira filtro
function consultaLocal(t) {
  const mes = /passad|anterior/.test(t) ? 'passado' : /\b(ano)\b/.test(t) ? 'ano' : /\b(mes|semana|hoje)\b/.test(t) ? 'atual' : 'atual';
  const P = ctx.P();
  const categoria = P.listas.despesas.find(c => t.includes(semAcento(c).split(/[ /]/)[0])) || null;
  const m = t.replace(/[?!.]/g, ' ').match(/\b(?:de|do|da|dos|das|com|no|na|em)\s+([a-z0-9 ]+?)(?:\s+(?:do|deste|desse|neste|nesse|no|este|esse|em)\s+(?:mes|ano|semana)|\s+(?:mes|ano)\s+passado|$)/);
  let termo = m ? m[1].trim() : null;
  if (termo && (/^(gastos?|despesas?|lancamentos?|compras?|mes|ano|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)$/.test(termo) || (categoria && semAcento(categoria).startsWith(termo)))) termo = null;
  if (!termo && !categoria && !/fix/.test(t)) return null;
  return { tipo: 'consulta', acao: 'listar', mes, categoria, termo, fixo: /fix/.test(t), entrada: /entrad|receit/.test(t), forma: null, ordenar: 'valor', limite: 15 };
}
const naoSei = () => [{ tipo: 'texto', texto: 'Não entendi. Dá pra perguntar sobre gastos do mês, de uma categoria, limite, maiores gastos, investimentos e saldo, ou lançar um gasto com o valor ("padaria 12 no pix").' }];

// a conversa reabre com qualquer conta aberta, mas o que ficou por confirmar só vale na conta em que foi pedido
function deOutraConta(x) {
  if (!x.dono || x.dono === donoAtual()) return false;
  ctx.avisar?.('Isso foi pedido em outra conta. Troque de conta pra confirmar', 5000);
  return true;
}
async function salvarRascunho(id) {
  const r = rascunhos.get(id);
  if (!r || r.estado !== 'aberto' || deOutraConta(r)) return;
  const l = r.l;
  try {
    await servidor('/api/lancamentos', { data: l.data, valor: l.valor, tipo: l.tipo, categoria: l.categoria, forma: l.forma, descricao: l.descricao || l.categoria.toLowerCase(), cashback: 0, origem: 'chat', chave: l.chave });
    r.estado = 'salvo';
    desenharConversa();
    ctx.recarregar?.();
  } catch (e) { responder([{ tipo: 'texto', texto: `Não salvou: ${e.message}` }]); }
}

// áudio: toca uma vez pra gravar, outra pra parar; o texto transcrito passa pelo mesmo caminho do digitado
async function gravar() {
  const mic = $('#chat-mic');
  if (gravador) { gravador.stop(); return; }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { responder([{ tipo: 'texto', texto: 'Este navegador não grava áudio.' }]); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { responder([{ tipo: 'texto', texto: 'Sem permissão pro microfone.' }]); return; }
  const partes = [], inicio = Date.now();
  gravador = new MediaRecorder(stream);
  gravador.ondataavailable = e => e.data.size && partes.push(e.data);
  gravador.onstop = async () => {
    stream.getTracks().forEach(t => t.stop());
    gravador = null; mic.classList.remove('gravando');
    const seg = Math.round((Date.now() - inicio) / 1000);
    if (seg < 1) return;
    const blob = new Blob(partes, { type: partes[0]?.type || 'audio/webm' });
    const b64 = await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.readAsDataURL(blob); });
    conversa.push({ de: 'bot', tipo: 'pensando' }); desenharConversa();
    let texto = '';
    try { texto = (await servidor('/api/chat/audio', { audio: b64 })).texto; } catch (e) { texto = ''; responder([{ tipo: 'texto', texto: `Não consegui transcrever: ${e.message}` }]); }
    const i = conversa.findIndex(x => x.tipo === 'pensando');
    if (i >= 0) conversa.splice(i, 1);
    if (texto) perguntar(texto, { audio: `0:${String(seg).padStart(2, '0')}` }); else desenharConversa();
  };
  gravador.start();
  mic.classList.add('gravando');
  setTimeout(() => gravador?.state === 'recording' && gravador.stop(), 120000);
}
function tirarPensando() {
  const i = conversa.findIndex(x => x.tipo === 'pensando');
  if (i >= 0) conversa.splice(i, 1);
}
function responder(msgs) {
  conversa.push(...msgs.map(x => ({ de: 'bot', ...x })));
  desenharConversa();
}

// ---------- respostas com os dados que o app já tem ----------
const hojeIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
function mesAtual() {
  const P = ctx.P(), h = new Date();
  const fim = P.cal.fim.slice(0, 7);
  const atual = ym(h.getFullYear(), h.getMonth() + 1);
  return atual <= fim ? atual : fim;
}
function visao(mes) {
  const P = ctx.P(), a = Number(mes.slice(0, 4));
  return a === P.ano ? P : { ...P, ano: a, atual: P.linhas[a] || [], ultimoMes: 12 };
}
function doMes(mes) {
  const f = { ...C.filtrosVazios(), meta: ctx.filtros().meta || 0, meses: new Set([mes]) };
  return C.pagina1(visao(mes), f);
}
const antes = mes => { let [a, mm] = mes.split('-').map(Number); mm--; if (!mm) { mm = 12; a--; } return ym(a, mm); };
const nomeMes = mes => `${C.MESES_LONGOS[Number(mes.slice(5)) - 1]}`;

function entender(texto) {
  const t = texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  // tem valor e não é pergunta: é lançamento, vai pro servidor
  if (/\d/.test(t) && !/^\s*(quanto|qual|quais|como|compar)/.test(t)) return null;
  const mes = mesCitado(t) || (/passad|anterior/.test(t) ? antes(mesAtual()) : mesAtual());
  const r = doMes(mes);
  if (oculto() && /gast|invest|sobr|limite|compar|saldo/.test(t)) return [{ tipo: 'texto', texto: 'Os valores estão escondidos (o olho no topo). Abra o olho pra eu mostrar os números aqui.' }];
  if (/compar/.test(t)) {
    const a = doMes(antes(mes));
    const d = a.despesas ? r.despesas / a.despesas - 1 : null;
    return [{ tipo: 'texto', texto: `Em ${nomeMes(mes)} você gastou ${m(r.despesas)}, contra ${m(a.despesas)} em ${nomeMes(antes(mes))}${d == null ? '' : ` (${d > 0 ? 'mais' : 'menos'} ${C.pct(Math.abs(d))})`}. Economia: ${m(r.economia)} agora, ${m(a.economia)} antes.` }];
  }
  if (/limite|ainda posso|posso gastar|sobr/.test(t)) {
    if (!r.meta) return [{ tipo: 'texto', texto: `Sem meta de economia definida, o limite é a receita: ainda dá ${m(r.gastoLimite)} em ${nomeMes(mes)}. Dá pra definir a meta no filtro do painel.` }];
    return [{ tipo: 'texto', texto: r.gastoLimite >= 0
      ? `Com a meta de ${m(r.meta)}, ainda dá pra gastar ${m(r.gastoLimite)} em ${nomeMes(mes)}.`
      : `Em ${nomeMes(mes)} já passou ${m(-r.gastoLimite)} do limite, considerando a meta de ${m(r.meta)}.` }];
  }
  if (/maior|top|mais gast/.test(t)) {
    if (!r.top5.length) return [{ tipo: 'texto', texto: `Nenhum gasto em ${nomeMes(mes)} ainda.` }];
    return [{ tipo: 'lista', texto: `Maiores gastos de ${nomeMes(mes)}:`, itens: r.top10.map(x => [x.descricao, m(x.valor)]) }];
  }
  if (/invest|aport/.test(t)) {
    const P = ctx.P();
    const ap = C.aportesMes(P, C.filtrosVazios());
    return [{ tipo: 'texto', texto: `Em ${P.ano} você investiu ${m(ap.total)} líquido (aplicações menos resgates e rendimentos). Hoje o investido está em ${m(C.saldos(P).investimento)}.` }];
  }
  if (/saldo|patrimonio|quanto tenho/.test(t)) {
    if (ctx.P().saldosOcultos) return saldoBorrado();
    const s = C.saldos(ctx.P());
    return [{ tipo: 'texto', texto: `Patrimônio hoje: ${m(s.total)} (contas ${m(s.contas)} e investido ${m(s.investimento)}), sem contar o FGTS de ${m(s.fgts)}.` }];
  }
  const termo = termoDe(t);
  if (/gast|despes/.test(t) || termo) {
    const cat = ctx.P().listas.despesas.find(c => t.includes(c.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[ /]/)[0]));
    if (termo && !cat) return porTermo(termo, mes);
    if (cat) {
      const v = r.distribuicao.find(x => x.categoria === cat)?.valor || 0;
      return [{ tipo: 'texto', texto: `${cat} em ${nomeMes(mes)}: ${m(v)}.` }];
    }
    const top = r.distribuicao[0];
    return [{ tipo: 'texto', texto: `Em ${nomeMes(mes)} você gastou ${m(r.despesas)}: ${m(r.fixas)} em fixas e ${m(r.variaveis)} em variáveis.${top ? ` A maior parte foi ${top.categoria} (${m(top.valor)}).` : ''}` }];
  }
  // palavra solta ("ifood", "uber"): se aparece nos gastos do mês, responde o total dela
  const solta = t.replace(/[?!.]/g, '').trim();
  const papo = /^(oi+|ola|opa|eai|e ai|hey|bom dia|boa tarde|boa noite|valeu|obrigad\w*|vlw|tudo bem|tudo bom|blz|beleza|ok|okay|show|top|legal|kk+|haha+)\b/.test(solta);
  if (solta && !papo && solta.length >= 3 && solta.split(/\s+/).length <= 3 && comTermo(solta, mes).length) return porTermo(solta, mes);
  return null;
}

// ---------- mudanças no app pedidas no chat (sempre com Confirmar) ----------
const MESES_N = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mesTxt = ym => `${MESES_N[Number(ym.slice(5, 7)) - 1]}${ym.slice(0, 4) !== String(new Date().getFullYear()) ? ` de ${ym.slice(0, 4)}` : ''}`;
const NOMES_TEMA = { amarelo: 'Noite', menta: 'Floresta', azul: 'Oceano', rosa: 'Ameixa', lilas: 'Violeta', laranja: 'Grafite' };
function textoAcao(a) {
  const n = `<b>${esc(a.nome || '')}</b>`;
  return {
    fixa_valor: () => `${n}: ${a.valor ? `valor passa a ser <b>${m(a.valor)}</b>` : ''}${a.valor && a.dia ? ', ' : ''}${a.dia ? `cobra todo dia <b>${a.dia}</b>` : ''} (previsão e próximos lançamentos mudam junto)`,
    fixa_pular: () => `${n} não entra na previsão de ${mesTxt(a.mes)}`,
    fixa_voltar: () => `${n} volta pra previsão`,
    fixa_remover: () => `${n} sai das contas fixas (para de prever e de lançar)`,
    fixa_criar: () => `Nova conta fixa ${n}: <b>${m(a.valor)}</b>${a.dia ? ` todo dia ${a.dia}` : ''} · ${esc(a.categoria)}${a.forma ? ` · ${esc(a.forma)}` : ''} (entra também nos seus hábitos)`,
    fixa_renomear: () => `Conta fixa ${n} passa a se chamar <b>${esc(a.novo_nome)}</b>`,
    meta_mes: () => `Meta de investimento: <b>${m(a.valor)}</b> ${a.todos ? 'em todos os meses que faltam no ano' : `em ${mesTxt(a.mes)}`}`,
    categoria_criar: () => `Nova categoria de gasto ${n}`,
    categoria_renomear: () => `Categoria ${n} vira <b>${esc(a.novo_nome)}</b> (os lançamentos antigos mudam junto)`,
    categoria_remover: () => `Categoria ${n} sai da lista (os lançamentos antigos continuam com ela)`,
    forma_criar: () => `Nova forma de pagamento ${n}`,
    forma_remover: () => `Forma de pagamento ${n} sai da lista`,
    cashback: () => `Cashback de <b>${esc(a.forma)}</b>: <b>${String(a.valor).replace('.', ',')}%</b>`,
    salario_dia: () => `Salário cai todo dia <b>${a.dia}</b> (o painel conta os dias até ele)`,
    cdi: () => `Seu investimento rende <b>${String(a.valor).replace('.', ',')}% do CDI</b>`,
    fgts: () => `FGTS: <b>${m(a.valor)}</b>`,
    nome: () => `Passo a te chamar de ${n}`,
    estilo: () => `Visual do app: <b>${a.valor === 'colorido' ? 'Colorido' : 'Sóbrio'}</b>`,
    tema: () => `Tema <b>${esc(NOMES_TEMA[a.valor] || a.valor)}</b> (liga o estilo Colorido)`,
    compacto: () => `Modo compacto <b>${a.valor ? 'ligado' : 'desligado'}</b>`,
    privacidade: () => `Seus lançamentos ficam <b>${a.valor ? 'visíveis' : 'borrados'}</b> pra quem está na conta de casal com você`,
    objetivo_criar: () => `Novo objetivo ${n}: juntar <b>${m(a.valor)}</b>${a.prazo ? ` até ${mesTxt(a.prazo)}` : ''}`,
    objetivo_valor: () => `Objetivo ${n}: ${a.valor ? `total passa a ser <b>${m(a.valor)}</b>` : ''}${a.valor && a.prazo ? ', ' : ''}${a.prazo ? `prazo <b>${mesTxt(a.prazo)}</b>` : ''}`,
    objetivo_remover: () => `Apagar o objetivo ${n}`,
    regra_lugar: () => `Sempre que aparecer <b>${esc(a.texto)}</b> no extrato: ${esc(a.categoria)}${a.descricao ? ` · "${esc(a.descricao)}"` : ''}`,
    nota: () => `Anotar: “${esc(a.texto)}”`,
  }[a.acao]?.() || esc(a.acao);
}

// sem a IA (ou antes dela), os pedidos mais comuns: contas fixas, aparência, salário, categorias e metas
const DIZ_MUDANCA = /\b(agora (e|custa|ta|esta|vai ser|fica|sao)|now (is|costs)|is now|costs now|passou (a|pra|para)|passa a|mudou|aumentou|subiu|baixou|diminuiu|reduziu|atualiz\w*|update\w*|chang\w*|alter\w*|ajust\w*|novo valor|new (value|price)|set)\b/;
function acaoLocal(t, fixas) {
  const fixa = fixas.find(f => t.includes(semAcento(f))) || fixas.find(f => semAcento(f).split(/\s+/).some(p => p.length >= 4 && t.includes(p)));
  const v = t.replace(/\bdia\s*\d{1,2}\b/g, ' ').match(/(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})|\d+(?:[.,]\d{1,2})?)/);
  const valor = v ? Number(v[1].replace(/\.(?=\d{3})/g, '').replace(',', '.')) : null;
  const dia = Number((t.match(/\bdia\s*(\d{1,2})\b/) || t.match(/\bday\s*(\d{1,2})\b/) || [])[1]) || null;
  const h = new Date(), mes = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}`;
  const proximo = `${h.getMonth() === 11 ? h.getFullYear() + 1 : h.getFullYear()}-${String((h.getMonth() + 1) % 12 + 1).padStart(2, '0')}`;
  const P = ctx.P();
  const nova = t.match(/(?:nova conta fixa|conta fixa nova|cria(?:r)? (?:a |uma )?(?:nova )?conta fixa|new (?:fixed )?(?:bill|expense)|add (?:a )?(?:fixed )?bill)\s*:?\s*(?:d[aeo] |pra |para |for )?([a-z ]+?)\s+(?:de |of )?(?:r\$\s*)?\d/);
  if (nova && valor) {
    const categoria = P.listas.despesas.find(c => t.includes(semAcento(c).split(/[ /]/)[0])) || 'Outros';
    return [{ acao: 'fixa_criar', nome: nova[1].trim(), valor, dia, categoria, forma: (P.listas.formas || []).find(f => t.includes(semAcento(f))) || null }];
  }
  if (fixa) {
    if (/cancel|nao pago mais|parei de pagar|nao tenho mais|tira (a|o) |remove|delete|apaga/.test(t)) return [{ acao: 'fixa_remover', nome: fixa }];
    if (/nao vai ter|nao tem|nao teve|pul|skip|nao vou pagar|nao paga/.test(t)) return [{ acao: 'fixa_pular', nome: fixa, mes: /proxim|que vem|next/.test(t) ? proximo : mes }];
    if (/voltar a prever|volta|de novo|again/.test(t) && !valor) return [{ acao: 'fixa_voltar', nome: fixa }];
    if ((valor || dia) && (DIZ_MUDANCA.test(t) || /\b(e|is|vence|cobra)\b/.test(t))) return [{ acao: 'fixa_valor', nome: fixa, valor: valor || null, dia }];
  }
  if (/\b(sobrio|sober)\b/.test(t)) return [{ acao: 'estilo', valor: 'sobrio' }];
  const tema = Object.entries(NOMES_TEMA).find(([, nome]) => t.includes(semAcento(nome).toLowerCase()));
  if (tema && /\b(tema|cor|theme|color)\b/.test(t)) return [{ acao: 'tema', valor: tema[0] }];
  if (/\b(colorido|colorful|colori)\b/.test(t)) return [{ acao: 'estilo', valor: 'colorido' }];
  if (/\bcompact/.test(t)) return [{ acao: 'compacto', valor: !/\b(desliga|tira|sem|off|disable)\b/.test(t) }];
  if (/salario|salary|pagamento cai|recebo/.test(t) && dia) return [{ acao: 'salario_dia', dia }];
  if (/\bfgts\b/.test(t) && valor) return [{ acao: 'fgts', valor }];
  const cdi = t.match(/(\d+(?:[.,]\d+)?)\s*%\s*(?:do\s*)?cdi/);
  if (cdi) return [{ acao: 'cdi', valor: Number(cdi[1].replace(',', '.')) }];
  const apelido = t.match(/^(?:me chama|me chame|pode me chamar|call me)\s+(?:de\s+)?([a-z]+)/);
  if (apelido) return [{ acao: 'nome', nome: apelido[1].replace(/^./, c => c.toUpperCase()) }];
  if (/\b(esconde|esconder|borra|oculta)\w*\b.*\b(meus|minhas)\b/.test(t)) return [{ acao: 'privacidade', valor: false }];
  if (/\b(mostra|mostrar|libera)\w*\b.*\b(meus|minhas)\b.*\b(lancamentos|gastos)\b/.test(t)) return [{ acao: 'privacidade', valor: true }];
  const formaFora = (P.listas.formas || []).find(f => t.includes(semAcento(f)));
  if (formaFora && /\b(tira|remove|apaga|exclui)\b.*\bforma\b/.test(t)) return [{ acao: 'forma_remover', nome: formaFora }];
  const catTroca = t.match(/(?:troca|renomeia|renomear|muda) (?:a )?categoria (.+?) (?:por|para|pra) (.+)$/);
  if (catTroca) { const c = P.listas.despesas.find(x => semAcento(x) === catTroca[1].trim()); if (c) return [{ acao: 'categoria_renomear', nome: c, novo_nome: catTroca[2].trim().replace(/^./, x => x.toUpperCase()) }]; }
  const cat = t.match(/(?:nova categoria|cria(?:r)? (?:a |uma )?categoria|new category|add category)\s*:?\s*([a-z /]+)$/);
  if (cat) return [{ acao: 'categoria_criar', nome: cat[1].trim().replace(/^./, c => c.toUpperCase()) }];
  const meta = t.match(/\bmeta\b.*?(\d[\d.,]*)/);
  if (meta && /\b(meta de|minha meta|meta do mes|meta mensal)\b/.test(t)) return [{ acao: 'meta_mes', valor, mes, todos: /todo|todos|cada mes|por mes|mensal/.test(t) }];
  return [];
}
const temFixaCitada = (t, fixas) => fixas.some(f => t.includes(semAcento(f)));
const formasDe = P => (P.listas.formas?.length ? P.listas.formas : ['Pix', 'Débito', 'Crédito', 'Dinheiro']);
async function pedirApi(url, metodo, corpo) {
  const r = await fetch(url, { method: metodo, credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || `erro ${r.status}`);
  return j;
}
async function aplicarAcoes(i) {
  const msg = conversa[i];
  if (!msg || msg.estado !== 'aberto' || deOutraConta(msg)) return;
  msg.estado = 'aplicando'; desenharConversa();
  const P = ctx.P(), cfg = P.config || {};
  let cb = {};
  // sem cashback salvo vale o padrão da leitura dos bancos; mandar {} desligaria ele sem a pessoa pedir
  try { cb = typeof cfg.cashback_formas === 'string' ? JSON.parse(cfg.cashback_formas) : (cfg.cashback_formas || { 'InfinitePay Crédito': 1.5 }); } catch { cb = {}; }
  const listas = { despesas: [...P.listas.despesas], entradas: [...(cfg.lista_entradas || [])], formas: [...formasDe(P)], cashback: { ...cb }, renomear: { categoria: {}, forma: {} } };
  const hojeYm = new Date().toISOString().slice(0, 7);
  const aparencia = {};
  let mexeuListas = false, mexeuFixas = false;
  try {
    for (const a of msg.acoes) {
      const fx = { fixa_valor: 'valor', fixa_pular: 'pular', fixa_voltar: 'voltar', fixa_remover: 'remover', fixa_criar: 'criar', fixa_renomear: 'renomear' }[a.acao];
      if (fx) { await mudarFixa({ acao: fx, nome: a.nome, novo_nome: a.novo_nome, valor: a.valor, dia: a.dia, mes: a.mes, categoria: a.categoria, forma: a.forma }); mexeuFixas = true; }
      else if (a.acao === 'meta_mes') {
        const ano = Number(a.mes.slice(0, 4)), h = new Date();
        const meses = a.todos ? Array.from({ length: 12 }, (_, k) => k + 1).filter(mm => ano > h.getFullYear() || mm >= h.getMonth() + 1) : [Number(a.mes.slice(5, 7))];
        await pedirApi('/api/plano', 'PUT', { ano, meses, meta: a.valor });
      } else if (a.acao === 'categoria_criar') { if (!listas.despesas.includes(a.nome)) listas.despesas.push(a.nome); mexeuListas = true; }
      else if (a.acao === 'categoria_renomear') { listas.despesas = listas.despesas.map(c => (c === a.nome ? a.novo_nome : c)); listas.renomear.categoria[a.nome] = a.novo_nome; mexeuListas = true; }
      else if (a.acao === 'categoria_remover') { listas.despesas = listas.despesas.filter(c => c !== a.nome); mexeuListas = true; }
      else if (a.acao === 'forma_criar') { if (!listas.formas.includes(a.nome)) listas.formas.push(a.nome); mexeuListas = true; }
      else if (a.acao === 'forma_remover') { listas.formas = listas.formas.filter(f => f !== a.nome); delete listas.cashback[a.nome]; mexeuListas = true; }
      else if (a.acao === 'cashback') { if (!listas.formas.includes(a.forma)) listas.formas.push(a.forma); listas.cashback[a.forma] = a.valor; mexeuListas = true; }
      else if (a.acao === 'salario_dia') await pedirApi('/api/config', 'PUT', { chave: 'salario_dia', valor: String(a.dia) });
      else if (a.acao === 'cdi') await pedirApi('/api/config', 'PUT', { chave: 'cdi_percentual', valor: String(a.valor) });
      else if (a.acao === 'fgts') await pedirApi('/api/config', 'PUT', { chave: 'fgts', valor: String(a.valor) });
      else if (a.acao === 'nome') await pedirApi('/api/config', 'PUT', { chave: 'nome', valor: a.nome });
      else if (a.acao === 'estilo') aparencia.estilo = a.valor === 'colorido' ? 'atual' : 'sobrio';
      else if (a.acao === 'tema') { aparencia.estilo = 'atual'; aparencia.tema = a.valor; }
      else if (a.acao === 'compacto') aparencia.compacto = !!a.valor;
      else if (a.acao === 'privacidade') await pedirApi('/api/casal/privacidade', 'PUT', { mostrar: !!a.valor });
      else if (a.acao === 'objetivo_criar') await pedirApi('/api/objetivos', 'POST', { nome: a.nome, alvo: a.valor, prazo: a.prazo, icone: 'pig-money', fonte: 'manual', pct: 0, inicial: 0, inicio: hojeYm });
      else if (a.acao === 'objetivo_valor' || a.acao === 'objetivo_remover') {
        const o = (P.objetivos || []).find(x => x.nome === a.nome);
        if (!o) throw new Error(`não achei o objetivo ${a.nome}`);
        if (a.acao === 'objetivo_remover') await pedirApi(`/api/objetivos/${o.id}`, 'DELETE', {});
        else await pedirApi(`/api/objetivos/${o.id}`, 'PUT', { ...o, ...(a.valor ? { alvo: a.valor } : {}), ...(a.prazo ? { prazo: a.prazo } : {}) });
      } else if (a.acao === 'regra_lugar') {
        const hab = await (await fetch('/api/habitos', { credentials: 'same-origin' })).json();
        const lugares = [...(hab.lugares || []), { texto: a.texto, categoria: a.categoria, descricao: a.descricao || a.texto.toLowerCase() }];
        await pedirApi('/api/habitos', 'PUT', { lugares, pessoas: hab.pessoas || [], fixos: hab.fixos || [], titular: hab.titular || [], salario: hab.salario ?? undefined });
      } else if (a.acao === 'nota') await guardarNota(a.texto);
    }
    if (mexeuListas) await pedirApi('/api/listas', 'PUT', listas);
    if (Object.keys(aparencia).length) dispatchEvent(new CustomEvent('aparencia', { detail: aparencia }));
    msg.estado = 'feito';
    await ctx.recarregar?.();
    if (mexeuFixas) dispatchEvent(new CustomEvent('fixas-mudaram'));
  } catch (e) { msg.estado = 'erro'; msg.erro = e.message; }
  desenharConversa();
}

// ---------- consulta montada pela IA e executada aqui, nos lançamentos (nenhum número vem da IA) ----------
const dm = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const proxMes = mes => { let [a, mm] = mes.split('-').map(Number); mm++; if (mm > 12) { mm = 1; a++; } return ym(a, mm); };
async function respostaFixas(qual) {
  if (oculto()) return [{ tipo: 'texto', texto: 'Os valores estão escondidos (o olho no topo). Abra o olho pra eu mostrar os números aqui.' }];
  const d = await carregarFixas();
  const h = new Date(), atual = ym(h.getFullYear(), h.getMonth() + 1), mes = /^\d{4}-\d{2}$/.test(qual || '') ? qual : qual === 'proximo' ? proxMes(atual) : atual;
  const todas = situacaoDoMes(d?.itens || [], mes), puladas = todas.filter(x => x.status === 'pulada'), l = todas.filter(x => x.status !== 'pulada');
  if (!l.length) return [{ tipo: 'texto', texto: `Não achei contas fixas pra ${nomeMes(mes)}. Marque um lançamento como "Gasto fixo" (no lápis) ou cadastre em Ajustes → Automação → Seus hábitos.` }];
  const deles = x => x.oculto || alheio(x.quem), valor = x => (deles(x) ? '—' : m(x.valor));
  const nome = x => (deles(x) ? 'conta da outra pessoa' : x.nome) + (x.quem ? ` (${x.quem})` : '');
  const pagas = l.filter(x => x.status === 'pago'), faltam = l.filter(x => x.status !== 'pago');
  const soma = a => a.reduce((t, x) => t + x.valor, 0);
  const itens = [...faltam.map(x => [`${nome(x)} · ${x.status === 'lancado' ? 'lançada, sem cobrança no banco ainda' : `falta, dia ${Number(x.previsto.slice(8, 10))}`}`, valor(x)]),
    ...pagas.map(x => [`${nome(x)} · paga ${x.quando ? dm(x.quando) : ''}`, valor(x)]), ...puladas.map(x => [`${nome(x)} · não vai ter neste mês`, '—'])];
  return [{ tipo: 'lista', texto: `Contas fixas de ${nomeMes(mes)}: ${m(soma(l))} no total. ${pagas.length ? `Já pagas: ${m(soma(pagas))}. ` : ''}${faltam.length ? `Faltam: ${m(soma(faltam))}.` : 'Nenhuma falta.'}`, itens },
    { tipo: 'texto', texto: 'Dá pra ver mês a mês no Painel, em "Saldo após as fixas" → Todas as fixas.' }];
}

async function executarConsulta(c) {
  if (c.tipo === 'fixas') return respostaFixas(c.mes);
  if (c.tipo === 'assunto') {
    const frase = { gasto_mes: 'quanto gastei', limite: 'quanto ainda posso gastar', maiores_gastos: 'maiores gastos', investido: 'quanto investi', saldo: 'saldo', comparar_mes: 'comparar' }[c.assunto];
    return entender(`${frase}${c.mes === 'passado' ? ' mes passado' : ''}`) || naoSei();
  }
  if (oculto()) return [{ tipo: 'texto', texto: 'Os valores estão escondidos (o olho no topo). Abra o olho pra eu mostrar os números aqui.' }];
  const P = ctx.P();
  const atual = mesAtual();
  const mes = c.mes === 'atual' ? atual : c.mes === 'passado' ? antes(atual) : /^\d{4}-\d{2}$/.test(c.mes || '') ? c.mes : null;
  const todos = Object.values(P.linhas || {}).flat();
  const alvo = c.termo ? semAcento(c.termo) : null;
  const rs = todos.filter(r => r.data && (c.entrada ? r.tipo === 'ENTRADA' : r.tipo === 'SAÍDA')
    && (!mes || r.data.startsWith(mes)) && (c.mes !== 'ano' || r.data.startsWith(String(P.ano)))
    && (!c.categoria || r.categoria === c.categoria) && (!c.fixo || /\bfixo\b/i.test(r.descricao || ''))
    && (!c.forma || semAcento(r.forma).includes(semAcento(c.forma)))
    && (!alvo || (!alheio(r.quem) && (semAcento(r.descricao).includes(alvo) || semAcento(r.descricao).replace(/\s+/g, '').includes(alvo.replace(/\s+/g, ''))))));
  const quando = mes ? `em ${nomeMes(mes)}` : c.mes === 'ano' ? `em ${P.ano}` : 'no histórico todo';
  const oque = [c.fixo ? 'gastos fixos' : c.entrada ? 'entradas' : 'gastos', c.categoria ? `de ${c.categoria}` : '', c.termo ? `com “${c.termo}”` : '', c.forma ? `no ${c.forma}` : ''].filter(Boolean).join(' ');
  if (!rs.length) return [{ tipo: 'texto', texto: `Não achei ${oque} ${quando}.` }];
  const total = rs.reduce((t, r) => t + Math.round(r.valor * 100), 0) / 100;
  const cab = `${oque[0].toUpperCase()}${oque.slice(1)} ${quando}: ${m(total)} em ${rs.length} ${rs.length === 1 ? 'lançamento' : 'lançamentos'}`;
  if (c.acao === 'contar' || c.acao === 'somar') return [{ tipo: 'texto', texto: `${cab}.` }];
  const ord = rs.slice().sort((a, b) => (c.ordenar === 'data' ? b.data.localeCompare(a.data) : b.valor - a.valor)).slice(0, c.limite || 15);
  const nome = r => (alheio(r.quem) ? 'lançamento da outra pessoa' : (r.descricao || r.categoria).replace(/\s*[-–]\s*fixo\b/i, '')) + (r.quem ? ` (${r.quem})` : '');
  return [{ tipo: 'lista', texto: `${cab}${rs.length > ord.length ? ` (os ${ord.length} ${c.ordenar === 'data' ? 'mais recentes' : 'maiores'} abaixo)` : ''}:`, itens: ord.map(r => [`${dm(r.data)} · ${nome(r)}`, m(r.valor)]) }];
}

// "em novembro", "de outubro de 2025": o mês dito pelo nome (do ano atual, ou do passado se ainda não chegou)
const NOMES_MES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function mesCitado(t) {
  const x = semAcento(t).match(new RegExp(`\\b(${NOMES_MES.join('|')})\\b(?:\\s+de\\s+(\\d{4}))?`));
  if (!x) return null;
  const n = NOMES_MES.indexOf(x[1]) + 1, h = new Date();
  const ano = x[2] ? Number(x[2]) : n > h.getMonth() + 1 ? h.getFullYear() - 1 : h.getFullYear();
  return ym(ano, n);
}
// "quanto gastei de ifood", "quanto de uber esse mês?", "gastos no mercado livre"
function termoDe(t) {
  const x = t.replace(/[?!.]/g, ' ').replace(/\s+/g, ' ').replace(new RegExp(`\\s*\\b(?:em|de|no mes de|no mes|do mes de)?\\s*(?:${NOMES_MES.join('|')})\\b(?:\\s+de\\s+\\d{4})?`, 'g'), ' ').trim();
  const m = x.match(/(?:gast\w*|despes\w*|quanto(?: eu)?(?: gastei| foi| deu)?)\s+(?:de|do|da|dos|das|com|no|na|nos|nas|em)\s+(.+)$/);
  if (!m) return null;
  const s = m[1].replace(/\b(?:(?:n?ess[ea]|n?est[ea]|no|na|em|do|de|da)\s+)?(?:mes|semana|ano|hoje|ontem)\b.*$/, '').replace(/\b(?:passado|anterior)\b.*$/, '').trim();
  if (/^(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|total|tudo|geral)$/.test(s)) return null;
  return s.length >= 2 ? s : null;
}
const semAcento = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function comTermo(termo, mes) {
  const alvo = semAcento(termo), junto = alvo.replace(/\s+/g, '');
  return (visao(mes).atual || []).filter(r => r.tipo === 'SAÍDA' && r.data?.startsWith(mes)
    && (semAcento(r.descricao).includes(alvo) || semAcento(r.descricao).replace(/\s+/g, '').includes(junto)));
}
function porTermo(termo, mes) {
  const rs = comTermo(termo, mes);
  if (!rs.length) return [{ tipo: 'texto', texto: `Não achei nenhum gasto com “${termo}” em ${nomeMes(mes)}. A busca olha a descrição dos lançamentos.` }];
  const total = rs.reduce((t, r) => t + Math.round(r.valor * 100), 0) / 100;
  const itens = rs.slice().sort((a, b) => b.data.localeCompare(a.data)).slice(0, 8).map(r => [`${r.data.slice(8)}/${r.data.slice(5, 7)} · ${r.descricao}`, m(r.valor)]);
  return [{ tipo: 'lista', texto: `“${termo}” em ${nomeMes(mes)}: ${m(total)} em ${rs.length} ${rs.length === 1 ? 'gasto' : 'gastos'}${rs.length > 8 ? ' (os 8 mais recentes abaixo)' : ''}.`, itens }];
}

// ---------- avisos: os que o app mandou, e o liga/desliga deste aparelho ----------
const ICONE_AVISO = { reconectar: ['building-bank', 'neg'], limite100: ['bell', 'neg'], limite80: ['bell', 'eco'], revisar: ['alert-triangle', 'eco'], teste: ['bell', 'info'], resumo: ['chart-bar', 'info'] };
async function desenharAvisos() {
  const el = $('#chat-avisos-lista'), topo = $('#chat-avisos-topo');
  // a lista não espera o estado do aparelho (que depende do service worker e pode demorar)
  const lista = listarAvisos();
  const est = await estadoAvisos();
  topo.innerHTML = est === 'sem-suporte'
    ? '<p class="dica">Este navegador não recebe notificações. No celular, abra pelo app instalado na tela inicial.</p>'
    : `<div class="linha-aj"><span>Avisos neste aparelho<small>${est === 'bloqueado' ? 'Bloqueado nas configurações do celular (ou do navegador)' : 'Banco a reconectar, limite de gastos (80% e 100%) e compras pra revisar'}</small></span>
        <label class="chave"><input type="checkbox" data-avisos-ligar ${est === 'ligado' ? 'checked' : ''} ${est === 'bloqueado' ? 'disabled' : ''}><i></i></label></div>
       <p class="dica">Cada aparelho liga o seu. Pra receber no celular, abra o app instalado nele e ligue aqui também.</p>
       ${est === 'ligado' ? '<button type="button" class="link" data-avisos-teste>Mandar um aviso de teste pra todos os aparelhos</button>' : ''}
       <ul class="aparelhos" id="chat-aparelhos"></ul>`;
  desenharAparelhos();
  const avisos = await lista;
  el.innerHTML = avisos.length ? avisos.map(a => {
    const [ic, cls] = ICONE_AVISO[a.tipo] || ['bell', ''];
    const quando = new Date(a.criado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    return `<li class="aviso${a.lido ? '' : ' novo'}"><span class="aviso-ic ${cls}">${icone(ic, 18)}</span><span><b>${esc(a.titulo)}</b><small>${esc(a.texto || '')}</small><small class="quando">${quando}</small></span></li>`;
  }).join('') : '<li class="dica">Nenhum aviso ainda.</li>';
  if (avisos.some(a => !a.lido)) marcarLidos();
}
// cada aparelho com aviso ligado e quando a notificação chegou nele pela última vez
async function desenharAparelhos() {
  const ul = $('#chat-aparelhos');
  if (!ul) return;
  const lista = await listarAparelhos();
  const hora = iso => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  ul.innerHTML = lista.length ? lista.map(a => `<li><b>${SERVICO[a.servico] || a.servico}${a.este ? ' · este aparelho' : ''}</b>
    <small class="${a.recebido_em ? 'ok' : 'nao'}">${a.recebido_em ? `notificação chegou em ${hora(a.recebido_em)}` : 'ainda não confirmou nenhuma notificação'}</small></li>`).join('') : '';
}
// o teste vai pra todos os aparelhos com avisos ligados, não só pra este
const SERVICO = { 'fcm.googleapis.com': 'Chrome (Android ou PC)', 'updates.push.services.mozilla.com': 'Firefox (Android ou PC)', 'web.push.apple.com': 'iPhone', 'wns2-par02p.notify.windows.com': 'Edge' };
function textoTeste(r) {
  if (r.erro) return `O teste não saiu: ${r.erro}`;
  if (!r.aparelhos) return 'Nenhum aparelho com avisos ligados. Ligue aqui e no celular, pelo app instalado';
  const rec = (r.recusas || []).map(x => `${SERVICO[x.servico] || x.servico} recusou (${x.status})`).join(', ');
  return `Teste enviado pra ${r.entregues} de ${r.aparelhos} ${r.aparelhos === 1 ? 'aparelho' : 'aparelhos'} com avisos ligados${rec ? `. ${rec}` : ''}. Deve aparecer em até 1 minuto`;
}
async function alternarAvisos() {
  const est = await estadoAvisos();
  try {
    if (est === 'ligado') { await desligarAvisos(); ctx.avisar?.('Avisos desligados neste aparelho'); }
    else { await ligarAvisos(); ctx.avisar?.('Avisos ligados neste aparelho'); }
  } catch (e) { ctx.avisar?.(e.message, 9000); }
  desenharAvisos();
}
