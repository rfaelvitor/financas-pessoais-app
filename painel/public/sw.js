// Guarda só a "casca" do app (html, js, css, imagens) pra abrir rápido. Os dados vêm sempre da API
const VERSAO = 'painel-v96';
const CASCA = ['/', '/index.html', '/estilo.css', '/app.js', '/calc.js', '/lancamentos.js', '/xlsx.js', '/novo.js', '/chat.js', '/objetivos.js', '/campos.js', '/contas.js', '/avisos.js', '/widgets.js', '/gestos.js', '/demo.js', '/icones.js', '/temas.js', '/abertura.js', '/abertura.css', '/movimento.js', '/notas.js', '/voltar.js', '/carteira.js', '/perfil.js', '/suporte.js', '/ocupado.js', '/sobrio.css', '/fixas.js', '/fixas-base.js', '/privacidade.js', '/divisao.js', '/chaves.js', '/apresentacao.js', '/emoji.js', '/instalar.js', '/termos.html', '/vendor/echarts.min.js', '/vendor/lottie_light.min.js', '/animacoes/cofrinho-rosa.json', '/manifest.webmanifest', '/img/icone-192.png', '/img/icone-512.png', '/img/icone.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(CASCA)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO && k !== DADOS).map(k => caches.delete(k)))));
  self.clients.claim();
});

// dados pra abrir sem internet: guarda a última resposta boa de cada leitura e usa quando a rede falha
// o número sobe quando a cópia antiga pode ter algo que a outra pessoa não devia ver
const DADOS = 'painel-dados-3';
const OFFLINE = ['/api/dados', '/api/lancamentos', '/api/rateios', '/api/avisos', '/api/push/aparelhos', '/api/objetivos', '/api/simulacoes', '/api/chat/conversas', '/api/cdi', '/api/casal'];
const chaveDados = req => { const u = new URL(req.url); u.searchParams.set('__conta', req.headers.get('x-conta') || ''); return u.href; };

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/cdn-cgi/')) return;
  if (url.pathname.startsWith('/api/')) {
    if (!OFFLINE.some(p => url.pathname === p || url.pathname.startsWith(`${p}/`))) return;
    e.respondWith(fetch(new Request(e.request, { redirect: 'manual' })).then(r => {
      // login do Access venceu: avisa o app em vez de mostrar a cópia antiga como se estivesse sem internet
      if (r.type === 'opaqueredirect') return new Response(JSON.stringify({ erro: 'Sua sessão expirou. Entre de novo.', relogin: true }), { status: 401, headers: { 'content-type': 'application/json' } });
      const json = (r.headers.get('content-type') || '').includes('json');
      if (r.ok && json && !r.redirected) { const copia = r.clone(); caches.open(DADOS).then(c => c.put(chaveDados(e.request), copia)); }
      return r;
    }).catch(async () => {
      const guardado = await caches.open(DADOS).then(c => c.match(chaveDados(e.request)));
      if (!guardado) throw new Error('sem internet e sem cópia guardada');
      // marca que veio da cópia, com a hora em que foi guardada
      const h = new Headers(guardado.headers);
      h.set('x-offline', guardado.headers.get('date') || '');
      return new Response(await guardado.blob(), { status: 200, headers: h });
    }));
    return;
  }
  // rede primeiro (pega versão nova e respeita o login); sem rede, usa o que ficou guardado
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && r.type === 'basic') { const copia = r.clone(); caches.open(VERSAO).then(c => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request).then(r => r || caches.match('/'))));
});

// ao sair da conta, apaga a cópia offline
self.addEventListener('message', e => { if (e.data === 'limpar-dados') caches.delete(DADOS); });

// avisos: a notificação chega vazia e o texto vem do app (fica guardado lá, atrás do login)
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let avisos = [];
    try {
      const sub = await self.registration.pushManager.getSubscription().catch(() => null);
      const r = await fetch(`/api/avisos/novos${sub ? `?ep=${encodeURIComponent(sub.endpoint)}` : ''}`, { credentials: 'include' });
      if (r.ok) avisos = (await r.json()).avisos || [];
    } catch { /* sem rede ou login vencido: mostra o genérico */ }
    if (!avisos.length) avisos = [{ titulo: 'Finanças', texto: 'Tem aviso novo no app.', url: '/#painel' }];
    for (const a of avisos) {
      await self.registration.showNotification(a.titulo, { body: a.texto || '', icon: '/img/icone-192.png', badge: '/img/icone-192.png', tag: a.id ? `aviso-${a.id}` : 'aviso', data: { url: a.url || '/#painel' } });
    }
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const alvo = new URL(e.notification.data?.url || '/#painel', self.location.origin).href;
  e.waitUntil((async () => {
    const abertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const ja = abertas.find(c => c.url.startsWith(self.location.origin));
    if (ja) { await ja.focus(); return ja.navigate(alvo).catch(() => {}); }
    return self.clients.openWindow(alvo);
  })());
});
