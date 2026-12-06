// suporte: abrir e acompanhar chamados; a IA revisa o texto e mostra o que o admin vai ver (anonimizado) antes de enviar
import { confirmar } from './campos.js';
import { icone } from './icones.js';
import { demoLigado } from './demo.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const quando = iso => iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
const dinheiro = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBr = d => String(d || '').split('-').reverse().join('/');
let ctx = { avisar: () => {}, admin: false };

const TIPOS = [
  { k: 'bug', nome: 'Algo não funciona', ic: 'bug', dica: 'Conte o que você fez, o que esperava e o que aconteceu. Em que tela foi?' },
  { k: 'dado', nome: 'Lançamento ou valor errado', ic: 'receipt', dica: 'Anexe os lançamentos e diga o que precisa mudar em cada um.' },
  { k: 'duvida', nome: 'Dúvida', ic: 'help', dica: 'Pergunte do jeito que vier. Dica: o chat do app responde na hora muita coisa de como funciona.' },
  { k: 'ideia', nome: 'Sugestão', ic: 'bulb', dica: 'O que faria o app ficar melhor pra você?' },
];
const STATUS = { aberto: 'Aberto', andamento: 'Em andamento', precisa_voce: 'Precisa de você', resolvido: 'Resolvido', fechado: 'Encerrado' };
const CAMPOS = { categoria: 'Categoria', valor: 'Valor', data: 'Data', descricao: 'Descrição', forma: 'Forma de pagamento', tipo: 'Tipo', apagar: 'Apagar (duplicado ou errado)', outro: 'Outra coisa' };

async function pedir(url, metodo = 'GET', corpo) {
  const r = await fetch(url, { method: metodo, credentials: 'same-origin', headers: corpo ? { 'content-type': 'application/json' } : {}, body: corpo ? JSON.stringify(corpo) : undefined });
  const c = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(c.erro || `erro ${r.status}`);
  return c;
}
function janela(id, html, classe = '') {
  let d = document.getElementById(id);
  if (!d) { d = document.createElement('dialog'); d.id = id; d.dataset.semDescartar = ''; document.body.append(d); }
  d.className = `dlg-sup ${classe}`;
  d.innerHTML = html;
  d.querySelectorAll('[data-fechar]').forEach(b => b.addEventListener('click', () => d.close()));
  return d;
}
const pill = st => `<span class="sup-pill st-${st}">${STATUS[st] || st}</span>`;
const reabrivel = c => c.status === 'fechado' && Date.now() - new Date(c.atualizado_em).getTime() < 30 * 864e5;
// há quanto tempo, curto
const ha = iso => { const m = Math.max(0, (Date.now() - new Date(iso)) / 6e4); return m < 60 ? `${Math.round(m) || 1} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };

export function iniciarSuporte({ avisar, admin }) {
  ctx = { avisar, admin };
  document.addEventListener('click', e => {
    if (e.target.closest('[data-novo-chamado]')) novoChamado();
    else if (e.target.closest('[data-aj-aba="ajuda"]')) montarLista();
    const ab = e.target.closest('[data-abrir-chamado]');
    if (ab) verChamado(Number(ab.dataset.abrirChamado));
  });
  if (!demoLigado()) marcarNovidades();
  caches?.keys().then(ks => { window.VERSAO_APP = ks.find(k => k.startsWith('painel-v')) || ''; }).catch(() => {});
}

// bolinha na aba Ajuda quando tem resposta ou pedido de acesso
async function marcarNovidades() {
  try {
    const { chamados } = await pedir('/api/suporte');
    const tem = chamados.some(c => c.novo || c.pede_acesso);
    document.querySelector('[data-aj-aba="ajuda"]')?.classList.toggle('tem-novo', tem);
    document.querySelector('.nav-item[data-tela="ajustes"]')?.classList.toggle('tem-novo', tem);
    return chamados;
  } catch { return []; }
}

export async function montarLista() {
  const el = $('#suporte-lista');
  if (!el) return;
  if (demoLigado()) { el.innerHTML = '<p class="dica">Na demonstração o suporte fica desligado.</p>'; return; }
  const chamados = await marcarNovidades();
  el.innerHTML = chamados.length
    ? `<ul class="sup-lista">${chamados.map(c => `<li><button type="button" data-abrir-chamado="${c.id}">
        <span class="sup-l1"><b>${esc(c.titulo)}</b>${c.novo || c.pede_acesso ? '<i class="ponto"></i>' : ''}</span>
        <span class="sup-l2">${pill(c.pede_acesso ? 'precisa_voce' : c.status)}<small>#${c.id} · ${quando(c.atualizado_em)}</small></span>
        ${c.status === 'resolvido' ? '<span class="sup-l3">Resolveu? Toque pra confirmar</span>' : c.resposta ? `<span class="sup-l3">Rafael: ${esc(c.resposta)}</span>` : ''}</button></li>`).join('')}</ul>`
    : '<p class="dica">Nenhum chamado ainda.</p>';
}

// ---------- novo chamado ----------
function contexto() {
  const ua = navigator.userAgent;
  const nav = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'outro';
  const so = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'outro';
  return { navegador: nav, sistema: so, tela: `${innerWidth}x${innerHeight}`, instalado: matchMedia('(display-mode: standalone)').matches ? 'sim' : 'não', online: navigator.onLine ? 'sim' : 'não', versao: window.VERSAO_APP || '' };
}

function novoChamado() {
  if (demoLigado()) { ctx.avisar('Saia da demonstração pra abrir um chamado'); return; }
  const st = { tipo: 'bug', texto: '', refs: [], respostas: [], rev: null };
  const d = janela('dlg-chamado', `<h2>Abrir um chamado</h2><div class="sup-corpo"></div>`, 'dlg-sup-largo');
  const corpo = d.querySelector('.sup-corpo');

  const passo1 = () => {
    const t = TIPOS.find(x => x.k === st.tipo);
    corpo.innerHTML = `<div class="sup-tipos" role="radiogroup">${TIPOS.map(x => `<button type="button" role="radio" aria-checked="${x.k === st.tipo}" data-tipo="${x.k}" class="${x.k === st.tipo ? 'on' : ''}">${icone(x.ic, 20)}<span>${x.nome}</span></button>`).join('')}</div>
      <label>O que aconteceu? <textarea name="texto" rows="5" maxlength="3000" placeholder="${esc(t.dica)}">${esc(st.texto)}</textarea></label>
      ${st.tipo === 'dado' || st.tipo === 'bug' ? `<div class="sup-anexos">
        <div class="sup-anexos-cab"><span>Lançamentos anexados${st.tipo === 'bug' ? ' <small>(opcional)</small>' : ''}</span><button type="button" class="botao claro peq" data-anexar>${icone('paperclip', 16)}Anexar</button></div>
        <ul>${st.refs.map((r, i) => `<li data-i="${i}"><div class="sup-anx-l"><b>${esc(r.l.descricao)}</b><small>${dataBr(r.l.data)} · ${dinheiro(r.l.valor)} · ${esc(r.l.categoria)}</small></div>
          <div class="sup-anx-m"><select data-campo aria-label="O que mudar">${Object.entries(CAMPOS).map(([k, v]) => `<option value="${k}"${k === r.campo ? ' selected' : ''}>${v}</option>`).join('')}</select>
          <input data-novo placeholder="como deveria ficar" value="${esc(r.novo)}"${r.campo === 'apagar' ? ' hidden' : ''}>
          <button type="button" class="ic-btn" data-tirar aria-label="Tirar">${icone('x', 16)}</button></div></li>`).join('')}</ul>
      </div>` : ''}
      <p class="sup-priv">${icone('lock', 16)}<span>Antes de enviar, você vê o texto revisado e exatamente o que o Rafael vai receber: valores, nomes e descrições viram etiquetas como [VALOR_1].</span></p>
      <div class="acoes"><span class="dir"><button type="button" class="botao claro" data-fechar>Cancelar</button><button type="button" class="botao" data-revisar>${icone('sparkles', 16)}Revisar</button></span></div>`;
    corpo.querySelector('[data-fechar]').onclick = () => d.close();
    corpo.querySelectorAll('[data-tipo]').forEach(b => b.onclick = () => { st.texto = corpo.querySelector('[name=texto]').value; st.tipo = b.dataset.tipo; passo1(); });
    corpo.querySelector('[name=texto]').oninput = e => { st.texto = e.target.value; };
    corpo.querySelector('[data-anexar]')?.addEventListener('click', () => { st.texto = corpo.querySelector('[name=texto]').value; anexar(st.refs.map(r => r.id), ls => { for (const l of ls) if (!st.refs.some(r => r.id === l.id)) st.refs.push({ id: l.id, l, campo: st.tipo === 'dado' ? 'categoria' : 'outro', novo: '' }); passo1(); }); });
    corpo.querySelectorAll('.sup-anexos li').forEach(li => {
      const r = st.refs[Number(li.dataset.i)];
      li.querySelector('[data-campo]').onchange = e => { r.campo = e.target.value; li.querySelector('[data-novo]').hidden = r.campo === 'apagar'; };
      li.querySelector('[data-novo]').oninput = e => { r.novo = e.target.value; };
      li.querySelector('[data-tirar]').onclick = () => { st.refs.splice(Number(li.dataset.i), 1); passo1(); };
    });
    corpo.querySelector('[data-revisar]').onclick = async e => {
      st.texto = corpo.querySelector('[name=texto]').value.trim();
      if (st.texto.length < 8) { ctx.avisar('Conte um pouco mais'); return; }
      st.respostas = [];
      await rodarRevisao(e.currentTarget);
    };
  };

  const rodarRevisao = async botao => {
    const txt = botao.innerHTML;
    botao.disabled = true; botao.textContent = 'Revisando…';
    try {
      st.rev = await pedir('/api/suporte/revisar', 'POST', { tipo: st.tipo, texto: st.texto, refs: st.refs.map(r => ({ id: r.id, campo: r.campo, novo: r.novo })), respostas: st.respostas });
      passo2();
    } catch (er) { ctx.avisar(er.message); botao.disabled = false; botao.innerHTML = txt; }
  };

  const passo2 = () => {
    const r = st.rev;
    corpo.innerHTML = `<label>Como ficou <small class="dica">Pode editar antes de enviar</small><textarea name="claro" rows="6">${esc(r.claro)}</textarea></label>
      ${r.perguntas.length ? `<div class="sup-perguntas"><p><b>Pra resolver mais rápido:</b></p>${r.perguntas.map((p, i) => `<label>${esc(p)}<input data-resp="${i}" autocomplete="off"></label>`).join('')}
        <button type="button" class="botao claro peq" data-responder>Responder e revisar de novo</button></div>` : ''}
      <div class="sup-ve">
        <p class="sup-ve-cab">${icone('eye', 16)}<b>O que o Rafael vai ver</b></p>
        <p class="sup-ve-tit">${esc(r.anon.titulo)}</p><p class="sup-ve-txt">${esc(r.anon.texto).replace(/\n/g, '<br>')}</p>
        ${st.refs.length ? `<p class="dica">+ ${st.refs.length} lançamento(s) anexado(s), só pelo número. Ele só vê o conteúdo se você permitir depois.</p>` : ''}
        ${r.ia ? '' : '<p class="dica">A IA não respondeu agora; o texto foi só anonimizado.</p>'}
      </div>
      <div class="acoes"><button type="button" class="botao claro" data-voltar>Voltar</button><span class="dir"><button type="button" class="botao" data-enviar>${icone('send', 16)}Enviar</button></span></div>`;
    corpo.querySelector('[data-voltar]').onclick = passo1;
    corpo.querySelector('[data-responder]')?.addEventListener('click', async e => {
      const novas = r.perguntas.map((p, i) => ({ p, r: corpo.querySelector(`[data-resp="${i}"]`).value.trim() })).filter(x => x.r);
      if (!novas.length) { ctx.avisar('Responda ao menos uma'); return; }
      st.respostas.push(...novas);
      await rodarRevisao(e.currentTarget);
    });
    corpo.querySelector('[data-enviar]').onclick = async e => {
      const b = e.currentTarget;
      // respostas digitadas e não revisadas também vão
      const soltas = r.perguntas.map((p, i) => ({ p, r: corpo.querySelector(`[data-resp="${i}"]`)?.value.trim() })).filter(x => x.r);
      const claro = corpo.querySelector('[name=claro]').value.trim() + (soltas.length ? `\n${soltas.map(x => `${x.p} ${x.r}`).join('\n')}` : '');
      b.disabled = true; b.textContent = 'Enviando…';
      try {
        const res = await pedir('/api/suporte', 'POST', { tipo: st.tipo, titulo: r.titulo, extras: r.extras, texto: st.texto, claro, refs: st.refs.map(x => ({ id: x.id, campo: x.campo, novo: x.novo })), contexto: contexto() });
        d.close();
        ctx.avisar(`Chamado #${res.id} enviado`);
        montarLista();
      } catch (er) { ctx.avisar(er.message); b.disabled = false; b.innerHTML = `${icone('send', 16)}Enviar`; }
    };
  };
  passo1();
  d.showModal();
}

// escolher lançamentos da própria lista
async function anexar(jaTem, pronto) {
  const d = janela('dlg-anexar', `<h2>Anexar lançamentos</h2>
    <input type="search" placeholder="buscar por descrição, valor ou data" data-busca autocomplete="off">
    <ul class="sup-pick"><li class="dica">Carregando…</li></ul>
    <div class="acoes"><span class="dir"><button type="button" class="botao claro" data-fechar>Cancelar</button><button type="button" class="botao" data-ok>Anexar</button></span></div>`);
  d.showModal();
  let todos = [];
  const sel = new Set();
  try { todos = (await pedir('/api/lancamentos?base=app')).lancamentos; } catch (e) { d.querySelector('.sup-pick').innerHTML = `<li class="dica">${esc(e.message)}</li>`; return; }
  const ul = d.querySelector('.sup-pick');
  const desenhar = () => {
    const q = d.querySelector('[data-busca]').value.trim().toLowerCase();
    const lista = todos.filter(l => !jaTem.includes(l.id) && (!q || `${l.descricao} ${l.categoria} ${dataBr(l.data)} ${String(l.valor).replace('.', ',')}`.toLowerCase().includes(q))).slice(0, 80);
    ul.innerHTML = lista.length ? lista.map(l => `<li><label><input type="checkbox" value="${l.id}"${sel.has(l.id) ? ' checked' : ''}><span><b>${esc(l.descricao || l.categoria)}</b><small>${dataBr(l.data)} · ${esc(l.categoria)}</small></span><em class="${l.tipo === 'ENTRADA' ? 'pos' : ''}">${dinheiro(l.valor)}</em></label></li>`).join('') : '<li class="dica">Nada encontrado.</li>';
    ul.querySelectorAll('input').forEach(i => i.onchange = () => { const id = Number(i.value); i.checked ? sel.add(id) : sel.delete(id); d.querySelector('[data-ok]').textContent = sel.size ? `Anexar ${sel.size}` : 'Anexar'; });
  };
  d.querySelector('[data-busca]').oninput = desenhar;
  d.querySelector('[data-ok]').onclick = () => { d.close(); pronto(todos.filter(l => sel.has(l.id))); };
  desenhar();
}

// ---------- ver um chamado ----------
export async function verChamado(id) {
  const d = janela('dlg-ver-chamado', '<p class="dica">Carregando…</p>', 'dlg-sup-largo');
  if (!d.open) d.showModal();
  let c;
  try { c = await pedir(`/api/suporte/${id}`); } catch (e) { d.innerHTML = `<p class="dica">${esc(e.message)}</p>`; return; }
  const aberto = c.status !== 'fechado';
  const pede = c.acesso.pedido_em && !c.acesso.ate && aberto;
  d.innerHTML = `<div class="sup-cab"><h2>${esc(c.titulo)}</h2>${pill(c.status)}</div><p class="dica">#${c.id} · aberto em ${quando(c.criado_em)}</p>
    ${pede ? `<div class="sup-pede">${icone('shield-lock', 20)}<div><b>O Rafael pediu pra ver os lançamentos anexados</b><p>${esc(c.acesso.motivo || '')}</p>
      <p class="dica">Ele vê só esses lançamentos, por 24 horas. Cada vez que ele abrir, aparece aqui embaixo.</p>
      <div class="linha-acao"><button type="button" class="botao peq" data-permitir>Permitir por 24h</button><button type="button" class="botao claro peq" data-recusar>Recusar</button></div></div></div>` : ''}
    ${c.acesso.ate ? `<div class="sup-pede on">${icone('lock-open', 20)}<div><b>Acesso liberado até ${quando(c.acesso.ate)}</b><div class="linha-acao"><button type="button" class="botao claro peq" data-recusar>Encerrar acesso agora</button></div></div></div>` : ''}
    <details class="sup-det"><summary>O que você enviou</summary><p>${esc(c.claro).replace(/\n/g, '<br>')}</p>
      <p class="sup-ve-cab">${icone('eye', 14)}O que o Rafael vê</p><p class="sup-ve-txt">${esc(c.anon).replace(/\n/g, '<br>')}</p></details>
    ${c.refs.length ? `<ul class="sup-refs">${c.refs.map((r, i) => `<li><span>${i + 1}. ${r.lanc ? `<b>${esc(r.lanc.descricao)}</b> <small>${dataBr(r.lanc.data)} · ${dinheiro(r.lanc.valor)}</small>` : '<small>lançamento não existe mais</small>'}<br><small>${CAMPOS[r.campo] || r.campo}${r.novo ? ` → ${esc(r.novo)}` : ''}</small></span>${r.aplicado_em ? `<em class="ok">${icone('check', 14)}aplicada</em>` : ''}</li>`).join('')}</ul>` : ''}
    <div class="sup-msgs">${c.msgs.map(m => `<div class="sup-msg ${m.autor}"><p>${esc(m.texto).replace(/\n/g, '<br>')}</p><small>${m.autor === 'admin' ? 'Rafael' : m.autor === 'sistema' ? 'App' : 'Você'} · ${quando(m.criado_em)}</small></div>`).join('') || '<p class="dica">Ainda sem resposta. Você recebe um aviso quando tiver.</p>'}</div>
    ${c.acessos.length ? `<details class="sup-det"><summary>Quem viu seus dados (${c.acessos.length})</summary><ul class="sup-log">${c.acessos.map(a => `<li>${quando(a.quando)}: ${esc(a.o_que)}</li>`).join('')}</ul></details>` : ''}
    ${c.status === 'resolvido' ? `<div class="sup-resolveu"><b>Resolveu?</b><p class="dica">Se sim, o chamado é encerrado. Se não, ele volta pra fila. Dá pra escrever o que falta aqui embaixo antes de tocar.</p>
      <div class="linha-acao"><button type="button" class="botao peq" data-resolveu="1">${icone('check', 16)}Sim, resolveu</button><button type="button" class="botao claro peq" data-resolveu="0">Ainda não</button></div></div>` : ''}
    ${aberto ? `<label>Responder <textarea name="resp" rows="2" maxlength="2000" placeholder="valores e nomes também são escondidos do Rafael"></textarea></label>` : ''}
    <div class="acoes">${aberto ? '<button type="button" class="botao claro perigo-claro" data-encerrar>Encerrar chamado</button>' : reabrivel(c) ? '<button type="button" class="botao claro" data-reabrir>Reabrir</button>' : ''}<span class="dir"><button type="button" class="botao claro" data-fechar>Fechar</button>${aberto ? `<button type="button" class="botao" data-resp>${icone('send', 16)}Enviar</button>` : ''}</span></div>`;
  d.querySelector('[data-fechar]').onclick = () => d.close();
  const acao = async (url, corpo, msg) => { try { await pedir(url, 'POST', corpo); if (msg) ctx.avisar(msg); verChamado(id); montarLista(); } catch (e) { ctx.avisar(e.message); } };
  d.querySelector('[data-permitir]')?.addEventListener('click', () => acao(`/api/suporte/${id}/acesso`, { permitir: true }, 'Acesso liberado por 24h'));
  d.querySelector('[data-recusar]')?.addEventListener('click', () => acao(`/api/suporte/${id}/acesso`, { permitir: false }, 'Acesso fechado'));
  d.querySelector('[data-resp]')?.addEventListener('click', () => { const t = d.querySelector('[name=resp]').value.trim(); if (t) acao(`/api/suporte/${id}/msg`, { texto: t }); });
  d.querySelectorAll('[data-resolveu]').forEach(b => b.addEventListener('click', async () => {
    const sim = b.dataset.resolveu === '1';
    await acao(`/api/suporte/${id}/resolveu`, { sim, texto: d.querySelector('[name=resp]')?.value.trim() || '' }, sim ? 'Obrigado! Chamado encerrado' : 'Reaberto. Conte o que ainda falta');
  }));
  d.querySelector('[data-reabrir]')?.addEventListener('click', () => acao(`/api/suporte/${id}/reabrir`, {}, 'Chamado reaberto'));
  d.querySelector('[data-encerrar]')?.addEventListener('click', async () => {
    if (await confirmar({ titulo: 'Encerrar o chamado?', corpo: '<p>Se tiver acesso liberado, ele também é fechado.</p>', ok: 'Encerrar' })) acao(`/api/suporte/${id}/fechar`, {}, 'Chamado encerrado');
  });
}

// ---------- admin ----------
// lista curta como a da pessoa; tocar abre o chamado inteiro numa janela
let filtroAdm = 'vez', chamadosAdm = [];
const RAPIDAS = ['Recebi, vou olhar ainda hoje.', 'Corrigi. Pode conferir e me dizer se ficou certo?', 'Consegue me contar em que tela foi e se acontece sempre?', 'Isso é uma ideia boa, anotei pra uma próxima versão.'];
export async function montarChamadosAdmin() {
  const el = $('#admin-chamados');
  if (!el) return;
  if (!chamadosAdm.length) el.innerHTML = '<p class="dica">Carregando…</p>';
  try { chamadosAdm = (await pedir('/api/admin/chamados')).chamados; } catch (e) { el.innerHTML = `<p class="dica">${esc(e.message)}</p>`; return; }
  const cs = chamadosAdm;
  const abertos = cs.filter(c => !['resolvido', 'fechado'].includes(c.status)), vez = cs.filter(c => c.sua_vez);
  document.querySelector('[data-aj-aba="admin"]')?.classList.toggle('tem-novo', cs.some(c => c.novo));
  if (filtroAdm === 'vez' && !vez.length) filtroAdm = abertos.length ? 'abertos' : 'todos';
  const lista = filtroAdm === 'vez' ? vez : filtroAdm === 'abertos' ? abertos : cs;
  const ultima = c => { const m = [...c.msgs].reverse().find(x => x.autor !== 'sistema'); return m ? `${m.autor === 'admin' ? 'Você' : esc(c.nome || 'Pessoa')}: ${esc(m.texto)}` : esc(c.texto); };
  el.innerHTML = `<div class="seg peq adm-filtro" role="tablist">
      <button type="button" data-fadm="vez" class="${filtroAdm === 'vez' ? 'ativo' : ''}">Sua vez${vez.length ? ` (${vez.length})` : ''}</button>
      <button type="button" data-fadm="abertos" class="${filtroAdm === 'abertos' ? 'ativo' : ''}">Em aberto${abertos.length ? ` (${abertos.length})` : ''}</button>
      <button type="button" data-fadm="todos" class="${filtroAdm === 'todos' ? 'ativo' : ''}">Todos</button></div>
    ${lista.length ? `<ul class="sup-lista">${lista.map(c => `<li><button type="button" data-ch="${c.id}">
      <span class="sup-l1"><b>#${c.id} ${esc(c.titulo)}</b>${c.novo ? '<i class="ponto"></i>' : ''}</span>
      <span class="sup-l2">${pill(c.status)}${c.sua_vez ? `<span class="sup-pill st-vez">sua vez · ${ha(c.atualizado_em)}</span>` : ''}<small>${esc(c.nome || c.dono)} · ${esc(TIPOS.find(t => t.k === c.tipo)?.nome || c.tipo)}${c.refs.length ? ` · ${c.refs.length} anexo${c.refs.length > 1 ? 's' : ''}` : ''}</small></span>
      <span class="sup-l3">${ultima(c)}</span></button></li>`).join('')}</ul>`
      : `<p class="dica">${filtroAdm === 'todos' ? 'Nenhum chamado ainda.' : 'Nada esperando você.'}</p>`}
    <p class="dica adm-sup-nota">${icone('lock', 14)} Você vê o texto anonimizado. Os lançamentos anexados só com permissão da pessoa, e cada olhada fica registrada pra ela.</p>`;
  el.querySelectorAll('[data-fadm]').forEach(b => b.onclick = () => { filtroAdm = b.dataset.fadm; montarChamadosAdmin(); });
  el.querySelectorAll('[data-ch]').forEach(b => b.onclick = () => verChamadoAdmin(Number(b.dataset.ch)));
}

function verChamadoAdmin(id) {
  const c = chamadosAdm.find(x => x.id === id);
  if (!c) return;
  const url = `/api/admin/chamados/${c.id}`;
  const fazer = async (fim, corpo, msg, metodo = 'POST') => { try { const r = await pedir(`${url}/${fim}`, metodo, corpo); if (msg) ctx.avisar(msg); return r; } catch (e) { ctx.avisar(e.message); return null; } };
  const depois = async () => { await montarChamadosAdmin(); if (d.open) verChamadoAdmin(id); };
  if (c.novo) { c.novo = false; fazer('visto', {}).then(montarChamadosAdmin); }
  const ctxTxt = Object.entries(c.contexto || {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(' · ');
  const d = janela('dlg-adm-chamado', `<div class="sup-cab"><h2>#${c.id} ${esc(c.titulo)}</h2>${pill(c.status)}</div>
    <p class="dica">${esc(c.nome || c.dono)} · ${esc(TIPOS.find(t => t.k === c.tipo)?.nome || c.tipo)} · aberto em ${quando(c.criado_em)}</p>
    <div class="sup-det adm-texto"><p>${esc(c.texto).replace(/\n/g, '<br>')}</p>${ctxTxt ? `<small>${esc(ctxTxt)}</small>` : ''}</div>
    ${c.refs.length ? `<ul class="sup-refs">${c.refs.map((r, i) => `<li><span>${r.n}. lançamento #${r.id}: <b>${CAMPOS[r.campo] || r.campo}</b>${r.novo ? ` → ${r.novo === 'oculto' ? '<i>valor oculto</i>' : esc(r.novo)}` : ''}</span>${r.aplicado_em ? `<em class="ok">${icone('check', 14)}aplicada</em>` : r.campo !== 'outro' ? `<button type="button" class="botao claro peq" data-aplicar="${i}">Aplicar</button>` : ''}</li>`).join('')}</ul>` : ''}
    <div class="adm-dados"></div>
    <div class="sup-msgs">${c.msgs.map(m => `<div class="sup-msg ${m.autor === 'admin' ? 'usuario' : m.autor === 'usuario' ? 'admin' : 'sistema'}"><p>${esc(m.texto).replace(/\n/g, '<br>')}</p><small>${m.autor === 'admin' ? 'Você' : m.autor === 'sistema' ? 'App' : esc(c.nome || 'Pessoa')} · ${quando(m.criado_em)}</small></div>`).join('') || '<p class="dica">Ainda sem conversa.</p>'}</div>
    ${c.status !== 'fechado' ? `<div class="adm-rapidas">${RAPIDAS.map((t, i) => `<button type="button" class="hab-chip" data-rapida="${i}">${esc(t)}</button>`).join('')}</div>` : ''}
    <textarea data-msg rows="3" placeholder="Responder"></textarea>
    <div class="linha-acao adm-acoes"><select data-status aria-label="Status depois de enviar">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}"${k === (c.status === 'aberto' ? 'andamento' : c.status) ? ' selected' : ''}>${v}</option>`).join('')}</select>
      <button type="button" class="botao peq" data-enviar>${icone('send', 16)}Enviar</button></div>
    <div class="linha-acao adm-acoes">
      ${c.refs.length ? (c.acesso_ativo ? '<button type="button" class="botao claro peq" data-ver>Ver dados anexados</button>' : `<button type="button" class="botao claro peq" data-pedir>${c.acesso_pedido_em ? 'Pedir acesso de novo' : 'Pedir acesso'}</button>`) : ''}
      <button type="button" class="botao claro peq" data-claude>Copiar pro Claude</button></div>
    <div class="acoes"><span class="dir"><button type="button" class="botao claro" data-fechar>Fechar</button></span></div>`, 'dlg-sup-largo');
  if (!d.open) d.showModal();
  d.querySelector('.sup-msgs')?.lastElementChild?.scrollIntoView({ block: 'nearest' });
  const txt = d.querySelector('[data-msg]'), sel = d.querySelector('[data-status]');
  d.querySelectorAll('[data-rapida]').forEach(b => b.onclick = () => {
    const t = RAPIDAS[Number(b.dataset.rapida)];
    txt.value = txt.value ? `${txt.value}\n${t}` : t;
    // a resposta pronta já sugere o status certo
    sel.value = { 0: 'andamento', 1: 'resolvido', 2: 'precisa_voce', 3: 'fechado' }[b.dataset.rapida];
    txt.focus();
  });
  d.querySelector('[data-enviar]').onclick = async e => {
    const t = txt.value.trim(), st = sel.value;
    if (!t && st === c.status) { ctx.avisar('Escreva uma resposta ou mude o status'); return; }
    e.currentTarget.disabled = true;
    if (t) await fazer('msg', { texto: t, status: st }, 'Resposta enviada');
    else await fazer('status', { status: st }, 'Status atualizado');
    depois();
  };
  d.querySelectorAll('[data-aplicar]').forEach(b => b.onclick = async () => {
    const r = c.refs[Number(b.dataset.aplicar)];
    if (!(await confirmar({ titulo: `Aplicar a correção ${r.n}?`, corpo: `<p>Muda o lançamento #${r.id} na conta de ${esc(c.nome || c.dono)}: ${CAMPOS[r.campo]}${r.novo && r.novo !== 'oculto' ? ` → ${esc(r.novo)}` : ''}. É o que a pessoa pediu; você não vê o conteúdo.</p>`, ok: 'Aplicar' }))) return;
    if (await fazer('aplicar', { i: Number(b.dataset.aplicar) }, 'Correção aplicada')) depois();
  });
  d.querySelector('[data-pedir]')?.addEventListener('click', async () => {
    const motivo = await confirmar({ titulo: 'Pedir acesso aos dados anexados', corpo: '<p>A pessoa recebe um aviso e decide. Se permitir, você vê só os lançamentos anexados, por 24 horas, e ela vê cada vez que você abrir.</p>', ok: 'Pedir', campo: { rotulo: 'Por que precisa ver', placeholder: 'ex: conferir se a data veio errada do banco' } });
    if (motivo && await fazer('pedir-acesso', { motivo }, 'Pedido enviado')) depois();
  });
  d.querySelector('[data-ver]')?.addEventListener('click', async () => {
    const r = await fazer('dados', null, null, 'GET');
    if (!r) return;
    d.querySelector('.adm-dados').innerHTML = `<div class="sup-pede on"><div><b>Dados anexados</b> <small>(acesso até ${quando(r.ate)}, registrado)</small>
      <ul class="sup-refs">${r.refs.map((x, i) => `<li><span>${i + 1}. #${x.id} ${x.lanc ? `${esc(x.lanc.descricao)} · ${dataBr(x.lanc.data)} · ${dinheiro(x.lanc.valor)} · ${esc(x.lanc.categoria)} · ${esc(x.lanc.forma)}` : 'não existe mais'}<br><small>${CAMPOS[x.campo]}${x.novo ? ` → ${esc(x.novo)}` : ''}</small></span></li>`).join('')}</ul></div></div>`;
  });
  d.querySelector('[data-claude]').onclick = async () => {
    const texto = [`Chamado #${c.id} do app Finanças (${TIPOS.find(t => t.k === c.tipo)?.nome}), status ${STATUS[c.status]}`, `Conta: ${c.dono}`,
      `Contexto: ${Object.entries(c.contexto || {}).map(([k, v]) => `${k} ${v}`).join(', ')}`, '', c.texto,
      ...(c.refs.length ? ['', 'Correções pedidas (lançamentos só por id; o conteúdo é da pessoa):', ...c.refs.map(r => `${r.n}. lançamento #${r.id}: ${r.campo}${r.novo ? ` → ${r.novo}` : ''}${r.aplicado_em ? ' (já aplicada)' : ''}`)] : []),
      ...(c.msgs.length ? ['', 'Conversa:', ...c.msgs.map(m => `${m.autor}: ${m.texto}`)] : []), '',
      'Os valores e nomes reais estão escondidos como [VALOR_1], [TEXTO_1] etc. Não tente descobrir. Correção em lançamento: use o botão Aplicar do admin. Bug de código: reproduza com dados de exemplo.'].join('\n');
    try { await navigator.clipboard.writeText(texto); ctx.avisar('Copiado'); } catch { ctx.avisar('Não deu pra copiar'); }
  };
}
