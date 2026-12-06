// Apresentação pra quem ainda não entrou: slides que deslizam pro lado, no estilo das boas-vindas.
// O botão de entrar ou criar conta só aparece no último
export function mostrarApresentacao() {
  const el = document.getElementById('bem-vindo-pub');
  const trilho = el.querySelector('.apr-trilho'), slides = [...el.querySelectorAll('.apr-slide')];
  const barras = el.querySelector('.apr-barras');
  const voltar = el.querySelector('[data-apr-voltar]'), seguir = el.querySelector('[data-apr-seguir]'), pular = el.querySelector('[data-apr-pular]');
  barras.innerHTML = slides.map(() => '<li><i></i></li>').join('');
  let i = 0;

  const ir = n => {
    i = Math.max(0, Math.min(slides.length - 1, n));
    trilho.style.transform = `translateX(${-i * 100}%)`;
    slides.forEach((s, k) => {
      s.classList.toggle('ativo', k === i);
      s.setAttribute('aria-hidden', String(k !== i));
      s.inert = k !== i;
    });
    [...barras.children].forEach((b, k) => { b.classList.toggle('feito', k < i); b.classList.toggle('atual', k === i); });
    const ultimo = i === slides.length - 1;
    voltar.style.visibility = i ? '' : 'hidden';
    seguir.hidden = ultimo;
    pular.style.visibility = ultimo ? 'hidden' : '';
    el.classList.toggle('no-fim', ultimo);
  };

  voltar.onclick = () => ir(i - 1);
  seguir.onclick = () => ir(i + 1);
  pular.onclick = () => ir(slides.length - 1);
  el.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') ir(i + 1);
    else if (e.key === 'ArrowLeft') ir(i - 1);
  });

  // arrastar com o dedo: o trilho acompanha e solta no slide vizinho
  let x0 = null, dx = 0, largura = 1;
  const janela = el.querySelector('.apr-janela');
  janela.addEventListener('pointerdown', e => {
    if (e.target.closest('a, button')) return;
    x0 = e.clientX; dx = 0; largura = janela.clientWidth || 1;
    trilho.classList.add('arrastando');
    janela.setPointerCapture?.(e.pointerId);
  });
  janela.addEventListener('pointermove', e => {
    if (x0 == null) return;
    dx = e.clientX - x0;
    const borda = (i === 0 && dx > 0) || (i === slides.length - 1 && dx < 0) ? 0.3 : 1;
    trilho.style.transform = `translateX(calc(${-i * 100}% + ${dx * borda}px))`;
  });
  const soltar = () => {
    if (x0 == null) return;
    trilho.classList.remove('arrastando');
    const passo = Math.abs(dx) > Math.min(70, largura * 0.18) ? (dx < 0 ? 1 : -1) : 0;
    x0 = null;
    ir(i + passo);
  };
  janela.addEventListener('pointerup', soltar);
  janela.addEventListener('pointercancel', soltar);

  el.hidden = false;
  el.tabIndex = -1;
  ir(0);
  el.focus({ preventScroll: true });
}
