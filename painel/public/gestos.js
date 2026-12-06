// No celular, deslizar o dedo pros lados troca de tela (na ordem da barra de baixo).
// A tela acompanha o dedo; soltando depois da metade do caminho (ou num gesto rápido) ela sai pro lado
// e a próxima entra do lado oposto
const celular = () => matchMedia('(max-width:760px), (max-height:430px) and (max-width:950px)').matches;
const semMovimento = () => document.documentElement.classList.contains('calmo');
const telaAtual = () => document.querySelector('main .tela:not([hidden])');

export function iniciarGestos({ telas, atual, ir }) {
  let x0 = null, y0 = null, t0 = 0, eixo = null, el = null, dx = 0, prox = null, dir = 0, noGrafico = false;

  const vizinha = d => {
    const lista = telas(), i = lista.indexOf(atual() === 'comparar' ? 'painel' : atual());
    return lista[i + d] || null;
  };
  const soltar = (anima = true) => {
    if (!el) return;
    el.style.transition = anima ? 'transform .22s cubic-bezier(.2, .8, .2, 1), opacity .22s' : '';
    el.style.transform = '';
    el.style.opacity = '';
    const e = el;
    setTimeout(() => { e.style.transition = ''; e.style.willChange = ''; }, 240);
  };

  document.addEventListener('touchstart', e => {
    x0 = null;
    if (!celular() || e.touches.length !== 1) return;
    // listas que rolam de lado, janelas abertas e o modo de editar widgets ficam com o gesto
    if (e.target.closest('.chips, .chat-sugestoes, .seg, dialog, .folha-fundo, .chat-pop, .tela-cheia, .menu-widget, input, select, textarea')
      || document.body.classList.contains('editando-widgets') || document.body.classList.contains('chat-aberto')) return;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = e.timeStamp;
    eixo = null; dx = 0; el = null;
    // no gráfico, dedo devagar é a pessoa lendo os valores; só um gesto rápido troca de tela
    noGrafico = !!e.target.closest('.graf');
  }, { passive: true });

  document.addEventListener('touchmove', e => {
    if (x0 == null) return;
    const t = e.touches[0];
    dx = t.clientX - x0;
    const dy = t.clientY - y0;
    // decide o eixo no começo do gesto, pra não brigar com a rolagem
    if (!eixo) {
      if (noGrafico) {
        if (Math.abs(dx) < 30 && Math.abs(dy) < 14) return;
        // ~0,8 px/ms: um arrasto de quem lê os valores fica bem abaixo disso, um gesto de trocar de tela fica acima
        const veloz = Math.abs(dx) / Math.max(1, e.timeStamp - t0) >= 0.8;
        eixo = Math.abs(dx) > Math.abs(dy) * 1.4 && veloz ? 'x' : 'grafico';
        if (eixo === 'x') { document.body.classList.add('deslizando'); dispatchEvent(new Event('esconder-dicas')); }
      } else {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        eixo = Math.abs(dx) > Math.abs(dy) * 1.4 ? 'x' : 'y';
      }
      if (eixo === 'x') { el = telaAtual(); if (el) el.style.willChange = 'transform'; }
    }
    if (eixo !== 'x' || !el) return;
    e.preventDefault();
    dir = dx < 0 ? 1 : -1;
    prox = vizinha(dir);
    // sem tela daquele lado, só resiste um pouco
    const x = prox ? dx : dx * 0.22;
    el.style.transform = `translate3d(${x}px, 0, 0)`;
    el.style.opacity = String(1 - Math.min(0.35, Math.abs(x) / innerWidth * 0.5));
  }, { passive: false });

  const fim = () => {
    if (x0 == null) return;
    x0 = null;
    if (document.body.classList.contains('deslizando')) setTimeout(() => { document.body.classList.remove('deslizando'); dispatchEvent(new Event('esconder-dicas')); }, 60);
    if (eixo !== 'x' || !el) return;
    const rapido = Math.abs(dx) / Math.max(1, performance.now() - t0) > 0.45 && Math.abs(dx) > 50;
    if (!prox || !(rapido || Math.abs(dx) > innerWidth * 0.3)) { soltar(); return; }
    // termina de sair pro lado do dedo e só então troca de tela
    const e = el, destino = dir;
    e.style.transition = 'transform .16s ease-in, opacity .16s ease-in';
    e.style.transform = `translate3d(${dir > 0 ? -innerWidth : innerWidth}px, 0, 0)`;
    e.style.opacity = '0';
    // a tela velha fica fora do lugar até a nova aparecer (limpar antes fazia ela piscar no meio)
    setTimeout(() => ir(prox, semMovimento() ? 0 : destino), 150);
    el = null;
  };
  document.addEventListener('touchend', fim, { passive: true });
  document.addEventListener('touchcancel', () => { x0 = null; soltar(); el = null; document.body.classList.remove('deslizando'); }, { passive: true });
}

// a tela que chega entra pelo lado oposto ao que a outra saiu
export function entrarDoLado(dir) {
  // a que saiu já está escondida: só agora volta ao normal
  for (const t of document.querySelectorAll('main .tela[hidden]')) { t.style.transition = ''; t.style.transform = ''; t.style.opacity = ''; t.style.willChange = ''; }
  const el = telaAtual();
  if (!el || !dir) return;
  el.classList.remove('entra-dir', 'entra-esq');
  void el.offsetWidth;
  el.classList.add(dir > 0 ? 'entra-dir' : 'entra-esq');
  setTimeout(() => el.classList.remove('entra-dir', 'entra-esq'), 320);
}
