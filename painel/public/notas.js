// Anotações nos Objetivos: frases curtas pra lembrar do que se percebeu analisando os gastos
import { icone } from './icones.js';
import { confirmar } from './campos.js';
import { nomeEu, nomeParceiro } from './contas.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let notas = null, editando = null, avisar = () => {};
let quem = { eu: null, parceiro: null };
// toda anotação é do casal ou de uma das pessoas (o rótulo, não quem escreveu). Abre sempre em Todas
let filtro = 'todas', rotuloNovo = 'casal';
// recolhida: só as fixadas (ou as 3 mais novas, se nenhuma estiver fixada) e a que acabou de ser criada
let aberta = false, recemCriada = null;
const rotuloDe = n => n.rotulo || (n.casal ? 'casal' : n.dono);
const nomeRotulo = r => (r === 'casal' ? 'Casal' : r === quem.eu ? nomeEu() : nomeParceiro());
const visiveis = () => notas.filter(n => filtro === 'todas' || !quem.parceiro || rotuloDe(n) === filtro);
// escolha do rótulo: Casal, eu ou a outra pessoa (só com conta de casal)
const opcoesRotulo = atual => (!quem.parceiro ? '' : `<div class="seg peq notas-rotulo" role="group" aria-label="De quem é">${[['casal', 'Casal'], [quem.eu, nomeEu()], [quem.parceiro, nomeParceiro()]]
  .map(([k, t]) => `<button type="button" data-rotulo="${esc(k)}" class="${atual === k ? 'ativo' : ''}">${esc(t)}</button>`).join('')}</div>`);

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
    if (!f.hidden) { rotuloNovo = 'casal'; $('#notas-rotulo').innerHTML = opcoesRotulo(rotuloNovo); campo.focus(); }
  });
  campo.addEventListener('blur', () => setTimeout(() => { if (!campo.value.trim() && !$('#notas-form').contains(document.activeElement)) $('#notas-form').hidden = true; }, 150));
  $('#notas-rotulo').addEventListener('click', e => {
    const b = e.target.closest('[data-rotulo]');
    if (!b) return;
    rotuloNovo = b.dataset.rotulo;
    $('#notas-rotulo').innerHTML = opcoesRotulo(rotuloNovo);
    campo.focus();
  });
  $('[data-notas-info]').addEventListener('click', () => $('#dlg-notas-info').showModal());
  $('[data-fechar-notas-info]').addEventListener('click', () => $('#dlg-notas-info').close());
  campo.addEventListener('input', () => { $('#notas-salvar').disabled = !campo.value.trim(); campo.style.height = 'auto'; campo.style.height = `${Math.min(220, campo.scrollHeight)}px`; });
  campo.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('#notas-form').requestSubmit(); });
  $('#notas-form').addEventListener('submit', async e => {
    e.preventDefault();
    const texto = campo.value.trim();
    if (!texto) return;
    try {
      await guardarNota(texto, rotuloNovo);
      campo.value = ''; campo.style.height = ''; $('#notas-salvar').disabled = true;
      $('#notas-form').hidden = true;
    } catch (err) { avisar(`Não guardou: ${err.message}`); }
  });
  $('#notas-filtro').addEventListener('click', e => {
    const b = e.target.closest('[data-filtro]');
    if (!b) return;
    filtro = b.dataset.filtro;
    desenhar();
  });
  $('#notas-lista').addEventListener('click', e => {
    if (!e.target.closest('[data-notas-mais]')) return;
    aberta = !aberta;
    desenhar();
  });
  $('#notas-lista').addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.rotulo) { const li = b.closest('[data-nota]'); li.dataset.rotuloEd = b.dataset.rotulo; li.querySelector('.notas-rotulo').outerHTML = opcoesRotulo(b.dataset.rotulo); return; }
    const id = Number(b.closest('[data-nota]')?.dataset.nota);
    const n = notas?.find(x => x.id === id);
    if (!n) return;
    try {
      if (b.dataset.acao === 'fixar') { Object.assign(n, (await api(`/api/notas/${id}`, 'PUT', { fixada: !n.fixada })).nota); desenhar(); }
      else if (b.dataset.acao === 'editar') { editando = id; desenhar(); $(`[data-nota="${id}"] textarea`)?.focus(); }
      else if (b.dataset.acao === 'cancelar') { editando = null; desenhar(); }
      else if (b.dataset.acao === 'salvar') {
        const li = $(`[data-nota="${id}"]`), t = li.querySelector('textarea').value.trim();
        if (!t) return;
        Object.assign(n, (await api(`/api/notas/${id}`, 'PUT', { texto: t, ...(li.dataset.rotuloEd ? { rotulo: li.dataset.rotuloEd } : {}) })).nota); editando = null; desenhar();
      } else if (b.dataset.acao === 'apagar') {
        if (!(await confirmar({ titulo: 'Apagar esta anotação?', corpo: 'Não dá pra desfazer.', ok: 'Apagar', perigo: true }))) return;
        await api(`/api/notas/${id}`, 'DELETE'); notas = notas.filter(x => x.id !== id); desenhar();
      }
    } catch (err) { avisar(`Não deu: ${err.message}`); }
  });
}

// usado também pelo chat ("anota: …"): sem escolher, vai pro casal
export async function guardarNota(texto, rotulo = 'casal') {
  const r = await api('/api/notas', 'POST', { texto, rotulo });
  if (notas) {
    notas.unshift(r.nota); ordenar(); recemCriada = r.nota.id;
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
  const fs = $('#notas-filtro');
  fs.hidden = !quem.parceiro;
  if (quem.parceiro) fs.innerHTML = [['todas', 'Todas'], ['casal', 'Casal'], [quem.eu, nomeEu()], [quem.parceiro, nomeParceiro()]]
    .map(([k, t]) => `<button type="button" role="tab" aria-selected="${filtro === k}" class="${filtro === k ? 'ativo' : ''}" data-filtro="${esc(k)}">${esc(t)}</button>`).join('');
  const todasDoFiltro = visiveis();
  $('#notas-n').textContent = todasDoFiltro.length ? `${todasDoFiltro.length} ${todasDoFiltro.length === 1 ? 'anotação' : 'anotações'}` : '';
  const fixadas = todasDoFiltro.filter(n => n.fixada);
  const resumo = new Set([...(fixadas.length ? fixadas : todasDoFiltro.slice(0, 3)), ...todasDoFiltro.filter(n => n.id === recemCriada || n.id === editando)]);
  const lista = aberta ? todasDoFiltro : todasDoFiltro.filter(n => resumo.has(n));
  const escondidas = todasDoFiltro.length - lista.length;
  const etiqueta = n => (!quem.parceiro ? '' : `<span class="etq ${rotuloDe(n) === 'casal' ? 'casal' : 'quem'}">${esc(nomeRotulo(rotuloDe(n)))}</span>`);
  const quando = iso => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', '');
  ul.innerHTML = lista.length ? lista.map(n => editando === n.id
    ? `<li class="anot editando" data-nota="${n.id}"><textarea rows="3" maxlength="2000">${esc(n.texto)}</textarea>
        <div class="anot-acoes">${opcoesRotulo(rotuloDe(n))}<span class="dir"><button class="botao claro peq" data-acao="cancelar">Cancelar</button><button class="botao peq" data-acao="salvar">Salvar</button></span></div></li>`
    : `<li class="anot${n.fixada ? ' fixada' : ''}" data-nota="${n.id}"><p>${esc(n.texto)}</p>
        <div class="anot-rodape"><small>${etiqueta(n)}${n.fixada ? `${icone('pin', 13)} fixada · ` : ''}${quando(n.criada_em)}</small>
        <span><button class="ic-btn peq" data-acao="fixar" title="${n.fixada ? 'Desafixar' : 'Fixar no topo'}" aria-label="${n.fixada ? 'Desafixar' : 'Fixar no topo'}">${icone('pin', 16)}</button>
        <button class="ic-btn peq" data-acao="editar" title="Editar" aria-label="Editar">${icone('pencil', 16)}</button>
        <button class="ic-btn peq" data-acao="apagar" title="Apagar" aria-label="Apagar">${icone('trash', 16)}</button></span></div></li>`).join('')
    : `<li class="dica">${notas.length ? 'Nenhuma anotação com esse rótulo.' : 'Nenhuma anotação ainda. Toque no + pra guardar a primeira ideia.'}</li>`;
  if (escondidas > 0 || (aberta && todasDoFiltro.length > resumo.size)) ul.insertAdjacentHTML('beforeend', `<li class="notas-mais"><button type="button" class="link" data-notas-mais>${aberta ? `${icone('chevron-up', 16)}Recolher` : `${icone('chevron-down', 16)}Ver mais ${escondidas} ${escondidas === 1 ? 'anotação' : 'anotações'}`}</button></li>`);
}
