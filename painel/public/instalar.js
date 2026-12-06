// primeiro acesso no celular: sugere instalar o app na tela inicial (Android pelo próprio Chrome; iPhone com o passo a passo)
import { icone } from './icones.js';

let evento = null;
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const celular = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && innerWidth < 900);
const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const adiado = () => { try { return Number(localStorage.getItem('instalar-adiado') || 0) > Date.now(); } catch { return false; } };
const adiar = dias => { try { localStorage.setItem('instalar-adiado', String(Date.now() + dias * 86400000)); } catch { /* sem storage */ } };

export function iniciarInstalar() {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); evento = e; mostrar(); });
  addEventListener('appinstalled', () => { document.getElementById('faixa-instalar')?.remove(); adiar(3650); });
  // iPhone não tem o evento: mostra o passo a passo depois que o app abriu
  if (ios()) setTimeout(mostrar, 5000);
}

function mostrar() {
  if (instalado() || !celular() || adiado() || document.getElementById('faixa-instalar')) return;
  if (document.querySelector('dialog[open]')) { setTimeout(mostrar, 8000); return; }
  const el = document.createElement('div');
  el.id = 'faixa-instalar';
  el.className = 'faixa-instalar';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Instalar o app');
  el.innerHTML = `<img src="/img/icone-192.png" alt="" width="40" height="40" onerror="this.remove()">
    <span><b>Instale o app no celular</b><small>${evento ? 'Abre direto da tela inicial, em tela cheia, e recebe os avisos.' : `Toque em ${icone('upload', 14)} Compartilhar e depois em <b>Adicionar à Tela de Início</b>.`}</small></span>
    ${evento ? '<button type="button" class="botao peq" data-instalar>Instalar</button>' : ''}
    <button type="button" class="ic-btn peq" data-agora-nao aria-label="Agora não">${icone('x', 16)}</button>`;
  document.body.append(el);
  el.querySelector('[data-instalar]')?.addEventListener('click', async () => {
    try { evento.prompt(); const r = await evento.userChoice; if (r.outcome !== 'accepted') adiar(7); } catch { /* o navegador recusou */ }
    evento = null; el.remove();
  });
  el.querySelector('[data-agora-nao]').addEventListener('click', () => { adiar(7); el.remove(); });
}
