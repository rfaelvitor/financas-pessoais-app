// enquanto algo está sendo gravado: o botão que a pessoa tocou fica "carregando" e não aceita outro toque,
// e uma barrinha no topo mostra que o app está trabalhando. Vale pra tudo que grava (POST, PUT, DELETE)
const FORA = /^\/api\/(chat|push|avisos|cdi|ui|sincronizar\?volta)/;
let ultimo = null, pendentes = 0, alvoAtual = null, soltar = null;

function marcarToque(el) { if (el) ultimo = { el, t: Date.now() }; }

function prender(el) {
  if (!el || el.classList.contains('ocupado')) return;
  el.classList.add('ocupado');
  el.setAttribute('aria-busy', 'true');
  if ('disabled' in el && !el.disabled && el.tagName !== 'SELECT' && el.type !== 'checkbox') { el.disabled = true; el.dataset.ocupadoDesligou = '1'; }
}
function liberar(el) {
  if (!el) return;
  el.classList.remove('ocupado');
  el.removeAttribute('aria-busy');
  if (el.dataset.ocupadoDesligou) { el.disabled = false; delete el.dataset.ocupadoDesligou; }
}

export function instalarOcupado() {
  document.addEventListener('click', e => marcarToque(e.target.closest('button, a.botao, [role="button"], .linha-cat, label')), true);
  document.addEventListener('change', e => marcarToque(e.target.closest('input, select, textarea')), true);
  document.addEventListener('submit', e => marcarToque(e.submitter || e.target.querySelector('button:not([type="button"])') || null), true);
  // sair da conta leva uns segundos até o login: mostra que está indo
  document.addEventListener('click', e => { if (e.target.closest('[data-sair-conta]')) document.body.classList.add('saindo'); });

  const barra = document.createElement('div');
  barra.className = 'barra-gravando';
  barra.setAttribute('aria-hidden', 'true');
  document.body.append(barra);

  const original = window.fetch;
  window.fetch = (url, init = {}) => {
    const u = typeof url === 'string' ? url : url?.url || '';
    const metodo = (init.method || (typeof url === 'object' && url?.method) || 'GET').toUpperCase();
    if (metodo === 'GET' || metodo === 'HEAD' || !u.startsWith('/api/') || FORA.test(u)) return original(url, init);
    pendentes++;
    document.body.classList.add('gravando');
    // rede travada não pode prender a tela pra sempre
    clearTimeout(window.__travaGravando);
    window.__travaGravando = setTimeout(() => { pendentes = 0; document.body.classList.remove('gravando'); liberar(alvoAtual); alvoAtual = null; }, 25000);
    clearTimeout(soltar);
    const el = ultimo && Date.now() - ultimo.t < 1500 && ultimo.el.isConnected ? ultimo.el : null;
    ultimo = null;
    if (el && el !== alvoAtual) { liberar(alvoAtual); alvoAtual = el; prender(el); }
    const fim = () => {
      pendentes = Math.max(0, pendentes - 1);
      if (pendentes) return;
      // espera um instante: muitas ações gravam em duas ou três chamadas seguidas
      soltar = setTimeout(() => {
        if (pendentes) return;
        document.body.classList.remove('gravando');
        liberar(alvoAtual); alvoAtual = null;
      }, 250);
    };
    return original(url, init).then(r => { fim(); return r; }, e => { fim(); throw e; });
  };
}
