// Detalhes de movimento: entrada do app, números contando e vibração
const calmo = () => document.documentElement.classList.contains('calmo');

// vibração curta no Android quando algo é salvo (no iPhone o navegador não deixa)
export function vibrar(ms = 12) {
  try { navigator.vibrate?.(ms); } catch { /* sem suporte */ }
}

// "R$ 1.234,56" ou "-R$ 12,00" vira número; texto escondido pelo olho não conta
function lerValor(txt) {
  const m = String(txt).match(/^(-?)\s*R\$\s*([\d.]+,\d{2})$/);
  return m ? Number(`${m[1]}${m[2].replace(/\./g, '').replace(',', '.')}`) : null;
}
const fmt = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function contarAte(els, atraso = 0, dur = 900) {
  if (calmo()) return;
  for (const el of els) {
    let fim = lerValor(el.textContent.trim()), alvoTxt = el.textContent;
    if (fim == null || Math.abs(fim) < 1) continue;
    let escrito = el.textContent = fmt(0);
    const ini = performance.now() + atraso;
    const passo = t => {
      // se o app redesenhou o valor no meio, ele vira o novo destino e a contagem segue
      if (el.textContent !== escrito) {
        const novo = lerValor(el.textContent.trim());
        if (novo == null) return;
        fim = novo; alvoTxt = el.textContent;
      }
      const p = Math.min(1, Math.max(0, (t - ini) / dur)), e = 1 - (1 - p) ** 3;
      escrito = el.textContent = p >= 1 ? alvoTxt : fmt(Math.round(fim * e * 100) / 100);
      if (p < 1) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  }
}

// abertura: espera a animação aparecer um pouco, some com ela e entra o app
export async function entrar({ desenhado }) {
  const el = document.getElementById('carregando');
  const ja = performance.now() - (window.aberturaDesde || 0);
  if (!calmo() && ja < 1200) await new Promise(r => setTimeout(r, 1200 - ja));
  document.body.classList.add('entrando');
  document.querySelectorAll('.tela:not([hidden]) .cartao').forEach((c, i) => c.style.setProperty('--i', Math.min(i, 10)));
  el.classList.add('saindo');
  setTimeout(() => { el.hidden = true; }, 380);
  desenhado?.();
  setTimeout(() => document.body.classList.remove('entrando'), 3400);
}

// no computador, listas que rolam de lado (sugestões do chat, filtros) também arrastam com o mouse e com a roda
export function arrastarComMouse(seletor) {
  let el = null, x0 = 0, s0 = 0, moveu = false;
  document.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    el = e.target.closest(seletor);
    if (!el || el.scrollWidth <= el.clientWidth) { el = null; return; }
    x0 = e.clientX; s0 = el.scrollLeft; moveu = false;
  });
  document.addEventListener('pointermove', e => {
    if (!el) return;
    const dx = e.clientX - x0;
    if (Math.abs(dx) > 4) { moveu = true; el.classList.add('arrastando-lado'); }
    if (moveu) el.scrollLeft = s0 - dx;
  });
  document.addEventListener('pointerup', () => {
    if (!el) return;
    const alvo = el; el = null;
    setTimeout(() => alvo.classList.remove('arrastando-lado'), 0);
  });
  // arrastou: o clique que vem junto não aciona o botão embaixo do mouse
  document.addEventListener('click', e => { if (moveu && e.target.closest(seletor)) { e.stopPropagation(); e.preventDefault(); moveu = false; } }, true);
  document.addEventListener('wheel', e => {
    const alvo = e.target.closest(seletor);
    if (!alvo || alvo.scrollWidth <= alvo.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    alvo.scrollLeft += e.deltaY;
    e.preventDefault();
  }, { passive: false });
}
