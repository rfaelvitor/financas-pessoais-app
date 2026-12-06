// Avisos no celular: liga a notificação deste aparelho e lista os avisos que o app mandou
const b64ParaBytes = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };

export const temSuporte = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// o service worker pode não subir (navegador que bloqueia, aba anônima): sem ele a tela de avisos não pode ficar esperando pra sempre
const swPronto = (ms = 4000) => Promise.race([navigator.serviceWorker.ready, new Promise((_, nao) => setTimeout(() => nao(new Error('O app ainda não terminou de instalar neste navegador. Recarregue a página e tente de novo.')), ms))]);
async function inscricaoAtual() {
  const reg = await swPronto().catch(() => null);
  return reg ? reg.pushManager.getSubscription() : null;
}

export async function estadoAvisos() {
  if (!temSuporte()) return 'sem-suporte';
  if (Notification.permission === 'denied') return 'bloqueado';
  return (await inscricaoAtual()) ? 'ligado' : 'desligado';
}

// chamada à API que explica o erro: login vencido no aparelho é o caso mais comum no celular
async function api(url, opcoes = {}) {
  let r;
  try { r = await fetch(url, { credentials: 'same-origin', ...opcoes }); } catch (e) { throw new Error(`sem resposta do app (${e.message}). Feche o app de vez e abra de novo`); }
  const corpo = await r.json().catch(() => null);
  if (r.status === 401 || r.status === 403 || r.redirected || !corpo) throw Object.assign(new Error('o login do app venceu neste aparelho. Vou recarregar pra você entrar de novo; depois ligue os avisos outra vez'), { login: true });
  if (!r.ok) throw new Error(corpo.erro ? `${corpo.erro} (${r.status})` : `o app respondeu ${r.status}`);
  return corpo;
}

export async function ligarAvisos() {
  if (!temSuporte()) throw new Error('este navegador não recebe notificações; no celular, instale o app pela tela inicial');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('a permissão de notificação não foi dada');
  const { publica } = await api('/api/push/chave');
  const reg = await swPronto(8000);
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ParaBytes(publica) });
  try {
    await api('/api/push/inscrever', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
  } catch (e) {
    // sem o registro no app a chave não pode ficar ligada, senão parece que deu certo
    await sub.unsubscribe().catch(() => {});
    if (e.login) setTimeout(() => location.reload(), 2500);
    throw new Error(`não consegui registrar este aparelho: ${e.message}`);
  }
}

// uma vez por dia manda de novo a inscrição deste aparelho (se o app tinha tirado da lista, volta)
export async function conferirInscricao() {
  try {
    const hoje = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem('avisos-conferido') === hoje) return;
    const sub = await inscricaoAtual();
    if (!sub) return;
    await api('/api/push/inscrever', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
    localStorage.setItem('avisos-conferido', hoje);
  } catch { /* tenta amanhã */ }
}

export async function desligarAvisos() {
  const sub = await inscricaoAtual();
  if (!sub) return;
  await fetch('/api/push/inscrever', { method: 'DELETE', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
  await sub.unsubscribe();
}

export const testarAvisos = () => api('/api/push/teste', { method: 'POST' }).catch(e => { if (e.login) setTimeout(() => location.reload(), 2500); return { erro: e.message }; });
export const listarAvisos = () => fetch('/api/avisos', { credentials: 'same-origin' }).then(r => r.json()).then(j => j.avisos || []).catch(() => []);
export const marcarLidos = () => fetch('/api/avisos/lidos', { method: 'POST', credentials: 'same-origin' }).catch(() => {});

export async function listarAparelhos() {
  const sub = await (temSuporte() ? inscricaoAtual().catch(() => null) : null);
  const j = await fetch('/api/push/aparelhos', { credentials: 'same-origin' }).then(r => r.json()).catch(() => ({}));
  return (j.aparelhos || []).map(a => ({ ...a, este: !!sub && sub.endpoint.endsWith(a.fim) }));
}
