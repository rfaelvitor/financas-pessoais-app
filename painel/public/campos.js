// Campos de dinheiro com máscara (1.234,56) e leitura de volta pra número
// Qualquer input com data-dinheiro ganha a máscara; data-dinheiro="neg" aceita valor negativo

export function lerDinheiro(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s) return null;
  const n = Number(s.replace(/[R$\s.]/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export function formatarCampo(v) {
  if (v == null || v === '' || !Number.isFinite(Number(v))) return '';
  const n = Number(v);
  return n.toLocaleString('pt-BR', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
}

function mascarar(el) {
  const v = el.value;
  const neg = el.dataset.dinheiro === 'neg' && v.trim().startsWith('-');
  const pos = el.selectionStart ?? v.length;
  const antes = v.slice(0, pos).replace(/[^\d,]/g, '').length;
  const limpo = v.replace(/[^\d,]/g, '');
  const i = limpo.indexOf(',');
  let inteiro = i < 0 ? limpo : limpo.slice(0, i);
  const dec = i < 0 ? null : limpo.slice(i + 1).replace(/,/g, '').slice(0, 2);
  inteiro = inteiro.replace(/^0+(?=\d)/, '');
  if (!inteiro && dec != null) inteiro = '0';
  const novo = (neg ? '-' : '') + inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (dec != null ? `,${dec}` : '');
  if (novo === v) return;
  el.value = novo;
  // cursor volta pro mesmo dígito em que estava
  let k = 0, n = 0;
  while (k < novo.length && n < antes) { if (/[\d,]/.test(novo[k])) n++; k++; }
  if (document.activeElement === el) el.setSelectionRange(k, k);
}

export function ligarMascaras() {
  document.addEventListener('input', e => { if (e.target.matches?.('input[data-dinheiro]')) mascarar(e.target); }, true);
}

// janela de confirmação no mesmo estilo dos outros diálogos (no lugar do confirm do navegador)
// campo: { rotulo, valor, placeholder } pede um texto; a resposta vem como string (ou false se cancelar)
export function confirmar({ titulo, corpo = '', ok = 'Confirmar', cancelar = 'Cancelar', perigo = false, semCancelar = false, campo = null }) {
  let d = document.getElementById('dlg-confirmar');
  if (!d) {
    d = document.createElement('dialog');
    d.id = 'dlg-confirmar';
    document.body.append(d);
  }
  d.innerHTML = `<form method="dialog" class="confirmar">
      <h2></h2><div class="confirmar-corpo">${corpo}</div>
      ${campo ? `<label class="confirmar-campo">${campo.rotulo || ''}<input maxlength="60" autocomplete="off"></label>` : ''}
      <div class="acoes"><span class="dir">${semCancelar ? '' : `<button type="button" class="botao claro" value="nao">${cancelar}</button>`}
        <button class="botao${perigo ? ' botao-perigo' : ''}" value="sim">${ok}</button></span></div>
    </form>`;
  d.querySelector('h2').textContent = titulo;
  const entrada = d.querySelector('.confirmar-campo input');
  if (entrada) { entrada.value = campo.valor || ''; entrada.placeholder = campo.placeholder || ''; }
  return new Promise(resolve => {
    let resposta = false;
    d.querySelector('[value="nao"]')?.addEventListener('click', () => d.close());
    d.querySelector('form').addEventListener('submit', e => {
      e.preventDefault();
      if (entrada && !entrada.value.trim()) { entrada.focus(); return; }
      resposta = entrada ? entrada.value.trim() : true;
      d.close();
    });
    d.addEventListener('close', () => resolve(resposta), { once: true });
    d.showModal();
    (entrada || d.querySelector('[value="sim"]')).focus();
  });
}

// Todas as janelas (dialog) ganham o X no canto e fecham ao tocar fora, sem salvar nada.
// O X entra na hora de abrir, então vale também pras janelas montadas depois (como a de confirmar)
export function ligarDialogos(iconeX) {
  const abrir = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () {
    if (!this.querySelector(':scope > .dlg-x')) {
      this.insertAdjacentHTML('afterbegin', `<button type="button" class="dlg-x" aria-label="Fechar">${iconeX}</button>`);
    }
    this.dataset.mexido = '';
    return abrir.call(this);
  };
  // o que a pessoa digitar marca a janela; tocar fora dela aí pergunta antes de jogar fora
  document.addEventListener('input', e => { const d = e.target.closest?.('dialog'); if (d && d.id !== 'dlg-confirmar') d.dataset.mexido = '1'; }, true);
  document.addEventListener('change', e => { const d = e.target.closest?.('dialog'); if (d && d.id !== 'dlg-confirmar' && e.target.matches('input[type=checkbox], select')) d.dataset.mexido = '1'; }, true);
  // só fecha se o toque começou e terminou fora da caixa (arrastar uma seleção pra fora não conta)
  let comecouFora = false;
  const fora = (d, e) => {
    const r = d.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  document.addEventListener('pointerdown', e => { comecouFora = e.target.matches?.('dialog[open]') && fora(e.target, e); });
  document.addEventListener('click', e => {
    const x = e.target.closest('.dlg-x');
    if (x) { x.closest('dialog')?.close(); return; }
    const d = e.target;
    if (comecouFora && d.matches?.('dialog[open]') && fora(d, e)) {
      if (d.dataset.mexido === '1' && d.id !== 'dlg-confirmar' && !d.hasAttribute('data-sem-descartar')) {
        confirmar({ titulo: 'Descartar o que você digitou?', corpo: 'Fechando agora, o que foi preenchido nesta janela não é salvo.', ok: 'Descartar', cancelar: 'Continuar editando', perigo: true })
          .then(sim => { if (sim) d.close(); });
      } else d.close();
    }
    comecouFora = false;
  });
}

