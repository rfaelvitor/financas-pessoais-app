// Anotações nos Objetivos: frases curtas pra lembrar do que se percebeu analisando os gastos
import { icone } from './icones.js';
import { confirmar } from './campos.js';
import { conta, nomeEu, nomeParceiro } from './contas.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let notas = null, editando = null, avisar = () => {};
let quem = { eu: null, parceiro: null };
// filtro: minhas, da outra pessoa ou todas. Sem escolha, segue a conta aberta
let filtro = (() => { try { return sessionStorage.getItem('notas-filtro') || ''; } catch { return ''; } })();
const filtroAtual = () => (!quem.parceiro ? 'minhas' : filtro || (conta.visao === 'casal' ? 'todas' : conta.visao === 'parceiro' ? 'parceiro' : 'minhas'));
const daParceira = n => n.dono === quem.parceiro;
const minha = n => n.dono === quem.eu;
const posso = n => minha(n) || !!n.casal;
const visiveis = () => notas.filter(n => ({ minhas: minha(n) || n.casal, parceiro: daParceira(n) || n.casal, todas: true })[filtroAtual()]);

async function api(caminho, metodo = 'GET', corpo) {
  const r = await fetch(caminho, { method: metodo, credentials: 'same-origin', headers: corpo ? { 'content-type': 'application/json' } : {}, body: corpo ? JSON.stringify(corpo) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || `erro ${r.status}`);
  return j;
}

export function iniciarNotas(c) {
  avisar = c.avisar || avisar;
  const campo = $('#notas-texto');
  // o campo só aparece no "+"; vazio e fora de foco, some de novo
  $('[data-notas-nova]').addEventListener('click', () => {
    const f = $('#notas-form');
    f.hidden = !f.hidden;
    if (!f.hidden) campo.focus();
  });
  campo.addEventListener('blur', () => setTimeout(() => { if (!campo.value.trim() && document.activeElement !== $('#notas-salvar')) $('#notas-form').hidden = true; }, 150));
  $('[data-notas-info]').addEventListener('click', () => $('#dlg-notas-info').showModal());
  $('[data-fechar-notas-info]').addEventListener('click', () => $('#dlg-notas-info').close());
  campo.addEventListener('input', () => { $('#notas-salvar').disabled = !campo.value.trim(); campo.style.height = 'auto'; campo.style.height = `${Math.min(220, campo.scrollHeight)}px`; });
  campo.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('#notas-form').requestSubmit(); });
  $('#notas-form').addEventListener('submit', async e => {
    e.preventDefault();
    const texto = campo.value.trim();
    if (!texto) return;
    try {
      await guardarNota(texto);
      campo.value = ''; campo.style.height = ''; $('#notas-salvar').disabled = true;
      $('#notas-form').hidden = true;
    } catch (err) { avisar(`Não guardou: ${err.message}`); }
  });
  $('#notas-filtro').addEventListener('click', e => {
    const b = e.target.closest('[data-filtro]');
    if (!b) return;
    filtro = b.dataset.filtro;
    try { sessionStorage.setItem('notas-filtro', filtro); } catch { /* sem storage */ }
    desenhar();
  });
  $('#notas-lista').addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const id = Number(b.closest('[data-nota]')?.dataset.nota);
    const n = notas?.find(x => x.id === id);
    if (!n) return;
    try {
      if (b.dataset.acao === 'fixar') { Object.assign(n, (await api(`/api/notas/${id}`, 'PUT', { fixada: !n.fixada })).nota); desenhar(); }
      else if (b.dataset.acao === 'editar') { editando = id; desenhar(); $(`[data-nota="${id}"] textarea`)?.focus(); }
      else if (b.dataset.acao === 'cancelar') { editando = null; desenhar(); }
      else if (b.dataset.acao === 'salvar') {
        const t = $(`[data-nota="${id}"] textarea`).value.trim();
        if (!t) return;
        Object.assign(n, (await api(`/api/notas/${id}`, 'PUT', { texto: t })).nota); editando = null; desenhar();
      } else if (b.dataset.acao === 'apagar') {
        if (!(await confirmar({ titulo: 'Apagar esta anotação?', corpo: 'Não dá pra desfazer.', ok: 'Apagar', perigo: true }))) return;
        await api(`/api/notas/${id}`, 'DELETE'); notas = notas.filter(x => x.id !== id); desenhar();
      }
    } catch (err) { avisar(`Não deu: ${err.message}`); }
  });
}

// usado também pelo chat ("anota: …")
export async function guardarNota(texto) {
  const r = await api('/api/notas', 'POST', { texto, casal: conta.visao === 'casal' });
  if (notas) {
    notas.unshift(r.nota); ordenar();
    // a nota nova sempre aparece: se o filtro escondia, mostra todas
    if (!visiveis().includes(r.nota)) filtro = 'todas';
    desenhar();
  }
  return r.nota;
}

const ordenar = () => notas.sort((a, b) => (b.fixada - a.fixada) || b.criada_em.localeCompare(a.criada_em));

// sempre busca de novo: a outra pessoa pode ter escrito, e trocar de conta não pode mostrar a lista velha
export async function mostrarNotas() {
  if (!notas) $('#notas-lista').innerHTML = `<li class="esqueleto"><i></i><i></i></li>`;
  else desenhar();
  try {
    const r = await api('/api/notas');
    notas = r.notas || []; quem = { eu: r.eu, parceiro: r.parceiro };
  } catch { if (!notas) { $('#notas-lista').innerHTML = '<li class="dica">Não consegui carregar as anotações agora.</li>'; return; } }
  desenhar();
}

function desenhar() {
  const ul = $('#notas-lista');
  if (!ul || !notas) return;
  const f = filtroAtual(), fs = $('#notas-filtro');
  fs.hidden = !quem.parceiro;
  if (quem.parceiro) fs.innerHTML = [['minhas', 'Minhas'], ['parceiro', `De ${nomeParceiro()}`], ['todas', 'Todas']]
    .map(([k, t]) => `<button type="button" role="tab" aria-selected="${f === k}" class="${f === k ? 'ativo' : ''}" data-filtro="${k}">${esc(t)}</button>`).join('');
  const lista = visiveis();
  $('#notas-n').textContent = lista.length ? `${lista.length} ${lista.length === 1 ? 'anotação' : 'anotações'}` : '';
  const autor = n => (!quem.parceiro ? '' : n.casal ? '<span class="etq casal">do casal</span>' : `<span class="etq quem">${esc(minha(n) ? nomeEu() : nomeParceiro())}</span>`);
  const quando = iso => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', '');
  ul.innerHTML = lista.length ? lista.map(n => editando === n.id
    ? `<li class="anot editando" data-nota="${n.id}"><textarea rows="3" maxlength="2000">${esc(n.texto)}</textarea>
        <div class="anot-acoes"><button class="botao claro peq" data-acao="cancelar">Cancelar</button><button class="botao peq" data-acao="salvar">Salvar</button></div></li>`
    : `<li class="anot${n.fixada ? ' fixada' : ''}" data-nota="${n.id}"><p>${esc(n.texto)}</p>
        <div class="anot-rodape"><small>${autor(n)}${n.fixada ? `${icone('pin', 13)} fixada · ` : ''}${quando(n.criada_em)}</small>
        <span>${posso(n) ? `<button class="ic-btn peq" data-acao="fixar" title="${n.fixada ? 'Desafixar' : 'Fixar no topo'}" aria-label="${n.fixada ? 'Desafixar' : 'Fixar no topo'}">${icone('pin', 16)}</button>
        <button class="ic-btn peq" data-acao="editar" title="Editar" aria-label="Editar">${icone('pencil', 16)}</button>
        <button class="ic-btn peq" data-acao="apagar" title="Apagar" aria-label="Apagar">${icone('trash', 16)}</button>` : ''}</span></div></li>`).join('')
    : `<li class="dica">${notas.length ? 'Nenhuma anotação nesse filtro.' : 'Nenhuma anotação ainda. Toque no + pra guardar a primeira ideia.'}</li>`;
}
