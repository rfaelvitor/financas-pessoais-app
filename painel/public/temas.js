// temas do app num arquivo só: o app (pela abertura) e a página de termos usam os mesmos
(() => {
  // temas: cada um troca fundo, cartões, textos e destaque. Contraste conferido em todos (texto fraco >= 4,5:1 no cartão)
  const TEMAS = {
    amarelo: { nome: 'Noite', bg: '#0b1033', sup: '#141a47', sup2: '#1c2358', sup3: '#252d6a', t: '#eef0fb', t2: '#a9aed4', t3: '#7d84b3', ac: '#ffd966' },
    menta: { nome: 'Floresta', bg: '#08170f', sup: '#0f2419', sup2: '#163122', sup3: '#1e3f2d', t: '#ecf6ef', t2: '#a6c9b4', t3: '#7fa48e', ac: '#5ee0b6' },
    azul: { nome: 'Oceano', bg: '#06141f', sup: '#0b2030', sup2: '#112b3f', sup3: '#18374f', t: '#eaf4fa', t2: '#a2c2d6', t3: '#7b9db3', ac: '#7cc4ff' },
    rosa: { nome: 'Ameixa', bg: '#1a0a16', sup: '#271121', sup2: '#33182d', sup3: '#41203a', t: '#f8edf4', t2: '#d3a9c3', t3: '#ab849b', ac: '#ff9fc0' },
    lilas: { nome: 'Violeta', bg: '#100b24', sup: '#1a1336', sup2: '#231b46', sup3: '#2e2457', t: '#f0ecfb', t2: '#b9aedb', t3: '#9388b8', ac: '#b9a0ff' },
    laranja: { nome: 'Grafite', bg: '#121110', sup: '#1c1b19', sup2: '#262421', sup3: '#312e2a', t: '#f5f2ee', t2: '#c4bbb1', t3: '#9b9389', ac: '#ffb067' },
  };
  window.TEMAS = TEMAS;
  window.aplicarTema = k => {
    const t = TEMAS[k] || TEMAS.amarelo, st = document.documentElement.style;
    for (const [v, c] of [['bg', 'bg'], ['sup', 'sup'], ['sup2', 'sup2'], ['sup3', 'sup3'], ['texto', 't'], ['texto2', 't2'], ['texto3', 't3'], ['accent', 'ac']]) st.setProperty(`--n-${v}`, t[c]);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.bg);
  };
  // pra páginas avulsas: aplica o estilo e o tema que a pessoa escolheu no app
  window.aplicarTemaGuardado = () => {
    let ui = {};
    try { ui = JSON.parse(localStorage.getItem('painel') || '{}').ui || {}; } catch { /* modo privado */ }
    const sobrio = ui.estilo !== 'atual';
    if (sobrio) document.documentElement.dataset.estilo = 'sobrio'; else delete document.documentElement.dataset.estilo;
    window.aplicarTema(sobrio ? 'laranja' : ui.destaque);
    if (sobrio) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#121212');
  };
})();
