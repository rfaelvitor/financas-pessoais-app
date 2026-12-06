// Notificação no celular (Web Push) sem conteúdo: o aviso fica guardado no banco e o service worker
// busca o texto quando a notificação chega. Assim não precisa criptografar a mensagem, só assinar (VAPID)
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const txt = s => b64u(new TextEncoder().encode(s));

// chaves VAPID do próprio app: criadas na primeira vez e guardadas no banco (não são senha de ninguém)
export async function chavesVapid(env) {
  const salvo = await env.DB.prepare("SELECT valor FROM config WHERE dono = '*' AND chave = 'vapid'").first();
  if (salvo) {
    const { publica, privada } = JSON.parse(salvo.valor);
    return { publica, chave: await crypto.subtle.importKey('jwk', privada, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']) };
  }
  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publica = b64u(await crypto.subtle.exportKey('raw', par.publicKey));
  const privada = await crypto.subtle.exportKey('jwk', par.privateKey);
  await env.DB.prepare("INSERT INTO config (dono, chave, valor) VALUES ('*', 'vapid', ?) ON CONFLICT (dono, chave) DO NOTHING").bind(JSON.stringify({ publica, privada })).run();
  return chavesVapid(env);
}

async function jwt(chave, aud, sub) {
  const cab = txt(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const corpo = txt(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub }));
  const ass = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, chave, new TextEncoder().encode(`${cab}.${corpo}`));
  return `${cab}.${corpo}.${b64u(ass)}`;
}

// avisa todos os aparelhos do dono; inscrição que o serviço diz que não existe mais sai da lista
export async function cutucar(env, dono, origem) {
  const insc = (await env.DB.prepare('SELECT endpoint FROM push_inscricoes WHERE dono = ?').bind(dono).all()).results;
  const res = { aparelhos: insc.length, entregues: 0, recusas: [] };
  if (!insc.length) return res;
  const { publica, chave } = await chavesVapid(env);
  for (const { endpoint } of insc) {
    const servico = new URL(endpoint).host;
    try {
      const aud = new URL(endpoint).origin;
      const r = await fetch(endpoint, { method: 'POST', headers: { TTL: '86400', Urgency: 'normal', Authorization: `vapid t=${await jwt(chave, aud, origem)}, k=${publica}`, 'Content-Length': '0' } });
      if (r.status === 404 || r.status === 410) { await env.DB.prepare('DELETE FROM push_inscricoes WHERE endpoint = ?').bind(endpoint).run(); res.recusas.push({ servico, status: r.status, motivo: 'inscrição vencida, removida' }); }
      else if (r.ok) res.entregues++;
      else { const t = await r.text().catch(() => ''); console.log('push recusado', r.status, t); res.recusas.push({ servico, status: r.status, motivo: t.slice(0, 160) }); }
    } catch (e) { console.log('push falhou', e.message); res.recusas.push({ servico, status: 0, motivo: e.message }); }
  }
  return res;
}

// guarda o aviso (uma vez por chave) e cutuca os aparelhos
export async function avisar(env, dono, { tipo, chave = null, titulo, texto = '', url = '/#painel' }, origem = 'https://financas-pessoais-app.pages.dev') {
  const r = await env.DB.prepare('INSERT INTO avisos (dono, tipo, chave, titulo, texto, url, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id')
    .bind(dono, tipo, chave, titulo, texto, url, new Date().toISOString()).first();
  if (!r) return false;
  return { novo: true, ...(await cutucar(env, dono, origem)) };
}
