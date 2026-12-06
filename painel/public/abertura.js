// Tela de abertura: roda antes do app (script normal, sem módulo) pra animação aparecer na hora.
// A escolha fica em Ajustes: uma, várias ou "sortear" (todas). Com mais de uma, todas passam antes de repetir. Os desenhos são SVG animados pelo abertura.css
(function () {
  const brilhos = (n, w = 200, h = 160) => Array.from({ length: n }, (_, i) => {
    const x = (i * 53 + 17) % w, y = (i * 37 + 11) % (h * 0.7), r = 0.8 + (i % 3) * 0.5;
    return `<circle class="estrela" cx="${x}" cy="${y}" r="${r}" style="animation-delay:${(i * 0.37) % 2.4}s"/>`;
  }).join('');

  const CENAS = {
    porquinho: {
      nome: 'Porquinho', frase: 'Contando as moedinhas…',
      svg: `<svg viewBox="0 0 200 160" class="ab ab-porco" aria-hidden="true">
        <defs>
          <radialGradient id="pg-corpo" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#ffd3d6"/><stop offset=".6" stop-color="#f4a9b0"/><stop offset="1" stop-color="#d9838c"/></radialGradient>
          <linearGradient id="pg-moeda" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2a8"/><stop offset=".5" stop-color="#ffd24a"/><stop offset="1" stop-color="#e0a419"/></linearGradient>
        </defs>
        <g class="ceu">${brilhos(9)}</g>
        <ellipse class="sombra" cx="100" cy="146" rx="46" ry="6"/>
        <g class="moedas">
          ${[0, 1, 2].map(i => `<g class="moeda m${i}"><g class="gira"><circle cx="100" cy="12" r="10" fill="url(#pg-moeda)" stroke="#c98a10" stroke-width="1.5"/><circle cx="100" cy="12" r="6.5" fill="none" stroke="#c98a10" stroke-width="1" opacity=".6"/><text x="100" y="15.5">$</text></g></g>`).join('')}
        </g>
        <g class="faisca"><path d="M100 52 l2 -8 l2 8 l8 2 l-8 2 l-2 8 l-2 -8 l-8 -2 z"/></g>
        <g class="porco">
          <path class="rabo" d="M52 96 q-14 -4 -12 -14 q2 -8 10 -4 q6 4 -2 8" fill="none"/>
          <rect class="perna p1" x="68" y="122" width="13" height="20" rx="6"/>
          <rect class="perna p2" x="114" y="122" width="13" height="20" rx="6"/>
          <ellipse cx="100" cy="98" rx="50" ry="36" fill="url(#pg-corpo)"/>
          <ellipse cx="88" cy="80" rx="22" ry="10" fill="#fff" opacity=".22"/>
          <path d="M76 66 l-8 -18 l20 10 z" fill="#e8949c"/><path d="M118 62 l10 -17 l5 20 z" fill="#e8949c"/>
          <rect x="88" y="62" width="24" height="5" rx="2.5" fill="#7a3a46"/>
          <ellipse cx="147" cy="100" rx="13" ry="11" fill="#eb9aa3" stroke="#d27c86" stroke-width="1.5"/>
          <ellipse cx="143" cy="99" rx="2.2" ry="3" fill="#7a3a46"/><ellipse cx="151" cy="99" rx="2.2" ry="3" fill="#7a3a46"/>
          <g class="olho"><circle cx="126" cy="86" r="4.2" fill="#3a1f2b"/><circle cx="127.4" cy="84.6" r="1.3" fill="#fff"/></g>
          <ellipse cx="128" cy="104" rx="7" ry="4" fill="#ff8a96" opacity=".45"/>
          <path d="M116 112 q8 6 16 0" fill="none" stroke="#7a3a46" stroke-width="2" stroke-linecap="round"/>
        </g>
      </svg>`,
    },
    nota: {
      nome: 'Nota correndo', frase: 'Organizando a papelada…',
      svg: `<svg viewBox="0 0 200 160" class="ab ab-nota" aria-hidden="true">
        <g class="chao"><path d="M10 146 h40 M70 146 h26 M120 146 h50 M182 146 h14"/></g>
        <g class="poeira"><circle cx="58" cy="140" r="5"/><circle cx="46" cy="136" r="4"/><circle cx="36" cy="141" r="3"/></g>
        <g class="corredor">
          <path class="braco bt" d="M74 70 q-14 8 -20 22" fill="none"/>
          <path class="perna pe" d="M88 118 l-10 18 l-9 2" fill="none"/>
          <path class="perna pd" d="M108 118 l10 18 l9 2" fill="none"/>
          <path class="papel" d="M70 24 h60 v96 l-6 -5 l-6 5 l-6 -5 l-6 5 l-6 -5 l-6 5 l-6 -5 l-6 5 l-6 -5 l-6 5 z"/>
          <path d="M70 24 h60 v8 h-60 z" fill="#e3e6ff"/>
          <g class="rosto"><circle cx="90" cy="44" r="3.2"/><circle cx="110" cy="44" r="3.2"/><path d="M93 52 q7 6 14 0" fill="none" stroke-width="2.2" stroke-linecap="round"/></g>
          <rect class="linha l1" x="80" y="62" width="40" height="4" rx="2"/>
          <rect class="linha l2" x="80" y="72" width="28" height="4" rx="2"/>
          <rect class="linha l3" x="80" y="82" width="34" height="4" rx="2"/>
          <rect class="linha total" x="80" y="96" width="40" height="7" rx="3.5"/>
          <path class="suor" d="M134 34 q4 6 0 9 q-4 -3 0 -9z"/>
          <path class="braco bf" d="M126 70 q14 8 18 22" fill="none"/>
        </g>
      </svg>`,
    },
    moeda: {
      nome: 'Moeda no Pix', frase: 'Fazendo um Pix pros seus dados…',
      svg: `<svg viewBox="0 0 200 160" class="ab ab-moeda" aria-hidden="true">
        <defs><linearGradient id="mo-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2a8"/><stop offset=".55" stop-color="#ffd24a"/><stop offset="1" stop-color="#d99a12"/></linearGradient></defs>
        <g class="celular"><rect x="150" y="44" width="38" height="70" rx="8"/><rect class="tela-cel" x="154" y="52" width="30" height="52" rx="3"/><circle class="check" cx="169" cy="78" r="9"/><path class="v" d="M164 78 l4 4 l7 -8" fill="none"/></g>
        <g class="linhas">${[0, 1, 2, 3].map(i => `<rect x="${10 + i * 6}" y="${60 + i * 9}" width="${34 - i * 4}" height="3" rx="1.5" style="animation-delay:${i * 0.08}s"/>`).join('')}</g>
        <g class="viagem"><g class="gira"><circle cx="70" cy="78" r="26" fill="url(#mo-g)" stroke="#c48610" stroke-width="2"/><circle cx="70" cy="78" r="19" fill="none" stroke="#c48610" stroke-width="1.5" stroke-dasharray="3 3"/><text x="70" y="85">R$</text><path d="M56 64 q8 -6 18 -4" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/></g></g>
        <g class="estouro">${[0, 1, 2, 3, 4, 5].map(i => `<line x1="169" y1="78" x2="${169 + Math.cos(i) * 20}" y2="${78 + Math.sin(i) * 20}" style="--a:${i * 60}deg"/>`).join('')}</g>
      </svg>`,
    },
    barras: {
      nome: 'Gráfico vivo', frase: 'Finanças',
      svg: `<svg viewBox="0 0 200 160" class="ab ab-barras" aria-hidden="true">
        <defs>
          <linearGradient id="ba-1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd3ff"/><stop offset="1" stop-color="#4c9bf5"/></linearGradient>
          <linearGradient id="ba-2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd0d4"/><stop offset="1" stop-color="#e98e98"/></linearGradient>
          <linearGradient id="ba-3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0a8"/><stop offset="1" stop-color="#ffc531"/></linearGradient>
          <linearGradient id="ba-4" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9ff0d6"/><stop offset="1" stop-color="#36b48f"/></linearGradient>
        </defs>
        <rect class="cartao-g" x="22" y="18" width="156" height="126" rx="16"/>
        <g class="grade"><path d="M38 116 h124 M38 92 h124 M38 68 h124 M38 44 h124"/></g>
        <rect class="b b1" x="44" y="56" width="20" height="60" rx="5" fill="url(#ba-1)"/>
        <rect class="b b2" x="74" y="56" width="20" height="60" rx="5" fill="url(#ba-2)"/>
        <rect class="b b3" x="104" y="56" width="20" height="60" rx="5" fill="url(#ba-3)"/>
        <rect class="b b4" x="134" y="56" width="20" height="60" rx="5" fill="url(#ba-4)"/>
        <path class="traco" d="M54 90 L84 76 L114 82 L144 48" fill="none"/>
        <circle class="ponta" cx="144" cy="48" r="5"/>
        <g class="confete">${[0, 1, 2, 3, 4, 5, 6].map(i => `<rect x="${140 + (i % 3) * 6}" y="44" width="4" height="7" rx="1" style="--dx:${(i - 3) * 9}px;--r:${i * 50}deg;animation-delay:${0.9 + i * 0.03}s;fill:${['#ffd966', '#70bbff', '#efb5b9', '#3dc6a4'][i % 4]}"/>`).join('')}</g>
      </svg>`,
    },
    arvore: {
      nome: 'Árvore de dinheiro', frase: 'Regando o seu dinheiro…',
      svg: `<svg viewBox="0 0 200 160" class="ab ab-arvore" aria-hidden="true">
        <defs><linearGradient id="ar-v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e2895a"/><stop offset="1" stop-color="#b2603a"/></linearGradient></defs>
        <g class="ceu">${brilhos(7)}</g>
        <g class="regador"><path d="M30 40 h30 l6 22 h-42 z" fill="#70bbff"/><path d="M60 46 l22 -10" stroke="#70bbff" stroke-width="5" stroke-linecap="round"/><path d="M30 46 q-10 4 -4 14" fill="none" stroke="#4c9bf5" stroke-width="4"/>
          <g class="gotas"><circle cx="86" cy="42" r="2.4"/><circle cx="90" cy="48" r="2"/><circle cx="84" cy="52" r="2.2"/></g></g>
        <path class="caule" d="M110 128 C110 108 106 92 112 74 C116 62 112 52 114 44" fill="none"/>
        <path class="galho g1" d="M111 96 q-14 -6 -22 -18" fill="none"/><path class="galho g2" d="M112 80 q14 -4 22 -16" fill="none"/>
        <g class="folhas">
          <path class="folha f1" d="M89 78 q-16 -4 -18 -16 q14 0 18 16z"/><path class="folha f2" d="M134 64 q16 -6 20 -18 q-14 0 -20 18z"/>
          <path class="folha f3" d="M114 44 q-10 -12 -2 -24 q10 10 2 24z"/><path class="folha f4" d="M112 104 q14 -2 20 -12 q-14 -2 -20 12z"/>
        </g>
        <g class="frutos">${[[86, 70], [138, 56], [116, 30], [130, 92]].map(([x, y], i) => `<g class="fruto" style="animation-delay:${1.1 + i * 0.25}s"><circle cx="${x}" cy="${y}" r="6.5"/><text x="${x}" y="${y + 3}">$</text></g>`).join('')}</g>
        <path d="M86 126 h50 l-6 26 h-38 z" fill="url(#ar-v)"/><rect x="82" y="120" width="58" height="10" rx="4" fill="#cf7447"/>
      </svg>`,
    },
    foguete: {
      nome: 'Foguete da meta', frase: 'Decolando rumo à meta…',
      svg: `<svg viewBox="0 0 200 160" class="ab ab-foguete" aria-hidden="true">
        <g class="riscos">${Array.from({ length: 10 }, (_, i) => `<line x1="${12 + i * 19}" y1="0" x2="${12 + i * 19}" y2="${10 + (i % 3) * 8}" style="animation-delay:${(i * 0.13) % 0.9}s"/>`).join('')}</g>
        <circle class="planeta" cx="34" cy="40" r="11"/><ellipse class="anel" cx="34" cy="40" rx="18" ry="4.5"/>
        <g class="nave">
          <g class="fogo"><path class="f-ext" d="M88 118 q12 36 24 0 z"/><path class="f-int" d="M94 118 q6 22 12 0 z"/></g>
          <path d="M82 104 l-16 18 l20 -4 z" fill="#ef6f7c"/><path d="M118 104 l16 18 l-20 -4 z" fill="#ef6f7c"/>
          <path d="M100 22 c22 16 22 62 18 96 h-36 c-4 -34 -4 -80 18 -96z" fill="#f4f5ff"/>
          <path d="M100 22 c8 6 13 14 16 24 h-32 c3 -10 8 -18 16 -24z" fill="#ef6f7c"/>
          <circle cx="100" cy="68" r="12" fill="#4c9bf5" stroke="#cfd5ff" stroke-width="4"/>
          <text x="100" y="73.5" class="cifrao">$</text>
          <rect x="90" y="96" width="20" height="5" rx="2.5" fill="#cfd5ff"/>
        </g>
        <g class="fumaca"><circle cx="86" cy="150" r="8"/><circle cx="114" cy="152" r="9"/><circle cx="100" cy="156" r="7"/></g>
      </svg>`,
    },
    cofre: {
      nome: 'Cofre', frase: 'Abrindo o cofre…',
      svg: `<svg viewBox="0 0 200 160" class="ab ab-cofre" aria-hidden="true">
        <defs><linearGradient id="co-c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8f9bc8"/><stop offset="1" stop-color="#4b5590"/></linearGradient></defs>
        <g class="brilho-dentro"><rect x="56" y="34" width="88" height="88" rx="6"/></g>
        <g class="pilhas">${[0, 1, 2].map(c => Array.from({ length: 4 }, (_, i) => `<ellipse class="mo" cx="${80 + c * 20}" cy="${112 - i * 7}" rx="8" ry="3.2" style="animation-delay:${0.9 + c * 0.15 + i * 0.12}s"/>`).join('')).join('')}</g>
        <rect x="42" y="22" width="116" height="114" rx="14" fill="url(#co-c)" class="corpo"/>
        <rect x="50" y="136" width="18" height="8" rx="2" fill="#3c4478"/><rect x="132" y="136" width="18" height="8" rx="2" fill="#3c4478"/>
        <g class="porta">
          <rect x="54" y="32" width="92" height="92" rx="8" fill="#6c78b4" stroke="#9aa6dc" stroke-width="2"/>
          <g class="disco"><circle cx="100" cy="78" r="22" fill="#3c4478" stroke="#c9d0f5" stroke-width="3"/>
            ${Array.from({ length: 12 }, (_, i) => `<line x1="100" y1="58" x2="100" y2="${i % 3 ? 62 : 65}" transform="rotate(${i * 30} 100 78)"/>`).join('')}
            <circle cx="100" cy="78" r="6" fill="#ffd966"/><rect x="98" y="58" width="4" height="12" rx="2" fill="#ffd966"/></g>
          <rect x="132" y="66" width="8" height="24" rx="4" fill="#c9d0f5"/>
        </g>
      </svg>`,
    },
    carteira: {
      nome: 'Carteira comilona', frase: 'Alimentando a carteira…',
      svg: `<svg viewBox="0 0 200 160" class="ab ab-carteira" aria-hidden="true">
        <defs><linearGradient id="ca-c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a6cf0"/><stop offset="1" stop-color="#5a3fc4"/></linearGradient></defs>
        <g class="voando">${[0, 1, 2].map(i => `<g class="vm" style="animation-delay:${i * 0.55}s"><circle cx="186" cy="${60 + i * 8}" r="7.5"/><text x="186" y="${63 + i * 8}">$</text></g>`).join('')}
          <g class="nota-voa"><rect x="176" y="40" width="22" height="12" rx="2"/><circle cx="187" cy="46" r="3"/></g></g>
        <ellipse class="sombra" cx="96" cy="146" rx="50" ry="5"/>
        <g class="bicho">
          <rect x="44" y="62" width="104" height="76" rx="16" fill="url(#ca-c)"/>
          <g class="tampa"><path d="M44 78 q0 -30 30 -30 h44 q30 0 30 30 z" fill="#7b5ce6"/><path d="M60 64 h72" stroke="#a892ff" stroke-width="3" stroke-linecap="round"/></g>
          <path class="boca" d="M44 80 h104 v6 h-104z" fill="#2a1b63"/>
          <g class="olhos"><circle cx="78" cy="102" r="7" fill="#fff"/><circle cx="114" cy="102" r="7" fill="#fff"/><circle class="pupila" cx="80" cy="103" r="3.4" fill="#2a1b63"/><circle class="pupila" cx="116" cy="103" r="3.4" fill="#2a1b63"/></g>
          <ellipse cx="66" cy="118" rx="7" ry="4" fill="#ff8ad1" opacity=".5"/><ellipse cx="126" cy="118" rx="7" ry="4" fill="#ff8ad1" opacity=".5"/>
          <rect x="132" y="94" width="20" height="18" rx="5" fill="#ffd966"/><circle cx="142" cy="103" r="3" fill="#b48a10"/>
        </g>
      </svg>`,
    },
  };
  // animações prontas da LottieFiles (grátis, Lottie Simple License), tocadas pelo lottie-web
  const LOTTIE = [
    ['cofrinho-rosa', 'Cofrinho rosa', 'Engordando o porquinho…', 'Sara Figueroa'],
    ['moeda-3d', 'Moeda brilhante', 'Polindo as moedas…', 'Christina Bublyk'],
    ['dinheiro', 'Pilha de dinheiro', 'Empilhando as notinhas…', 'Mahendra'],
    ['bau', 'Baú do tesouro', 'Abrindo o baú do tesouro…', 'Qrious Studio'],
    ['carteira-cheia', 'Carteira cheia', 'Arrumando a carteira…', 'Mohamed Metwally'],
    ['carteira-voadora', 'Carteira voadora', 'Chamando a carteira de volta…', 'Bayu Febrianto'],
    ['grafico-subindo', 'Gráfico subindo', 'Subindo os gráficos…', 'Rishabh'],
  ];
  for (const [k, nome, frase, autor] of LOTTIE) CENAS[`l-${k}`] = { nome, frase, autor, lottie: `/animacoes/${k}.json` };
  window.CENAS_ABERTURA = CENAS;

  // o player só é baixado quando alguma animação da LottieFiles vai aparecer
  let player = null;
  const carregarPlayer = () => (player ||= new Promise((ok, erro) => {
    if (window.lottie) return ok(window.lottie);
    const sc = document.createElement('script');
    sc.src = '/vendor/lottie_light.min.js';
    sc.onload = () => ok(window.lottie); sc.onerror = erro;
    document.head.append(sc);
  }));
  // toca uma animação da LottieFiles dentro do elemento; devolve a instância pra poder parar
  window.tocarLottie = async (nome, alvo) => {
    const c = CENAS[nome];
    if (!c?.lottie) return null;
    try {
      const [lottie, dados] = await Promise.all([carregarPlayer(), fetch(c.lottie).then(r => r.json())]);
      if (!alvo.isConnected) return null;
      return lottie.loadAnimation({ container: alvo, renderer: 'svg', loop: true, autoplay: true, animationData: dados });
    } catch { return null; }
  };
  // cada cópia na tela precisa dos próprios ids de gradiente (repetidos, o navegador pega o primeiro e ele pode estar escondido)
  let n = 0;
  window.svgAbertura = nome => {
    if (CENAS[nome]?.lottie) return `<div class="ab ab-lottie" data-lottie="${nome}"></div>`;
    const k = `-${++n}`; return (CENAS[nome] || CENAS.porquinho).svg.replace(/id="([\w-]+)"/g, `id="$1${k}"`).replace(/url\(#([\w-]+)\)/g, `url(#$1${k})`); };

  let escolha = 'porquinho', marcadas = null, calmo = false;
  let cor = null;
  document.documentElement.dataset.estilo = 'sobrio';
  try { const ui = JSON.parse(localStorage.getItem('painel') || '{}').ui || {}; escolha = ui.abertura || 'porquinho'; marcadas = ui.aberturas; calmo = !!ui.reduzirAnimacoes; cor = ui.destaque; if (ui.estilo !== 'atual') { document.documentElement.dataset.estilo = 'sobrio'; cor = 'laranja'; } else delete document.documentElement.dataset.estilo; } catch { /* modo privado */ }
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
  // aparelho de toque: marca cedo pra desligar a seleção de texto ao segurar o dedo
  const marcarToque = () => document.documentElement.classList.add('toque');
  if (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) marcarToque();
  addEventListener('touchstart', marcarToque, { once: true, passive: true });
  // o tema entra antes do app pra não piscar o azul padrão
  window.aplicarTema(cor);
  // as animações seguem a escolha do app, não a do sistema (no Windows com "efeitos de animação" desligado elas sumiam)
  document.documentElement.classList.toggle('calmo', calmo);
  // de onde sai a abertura: todas no sorteio, senão as marcadas (quem só tinha uma escolha antiga continua com ela)
  const todas = Object.keys(CENAS);
  let monte = escolha === 'sortear' ? todas : (Array.isArray(marcadas) && marcadas.length ? marcadas : [escolha]).filter(k => CENAS[k]);
  if (!monte.length) monte = ['porquinho'];
  escolha = monte.length === 1 ? monte[0] : proxima(monte);

  // fila sem repetição: embaralha o monte, tira uma por abertura e só reembaralha quando todas passaram.
  // A primeira do ciclo novo nunca é a última do anterior
  function proxima(lista) {
    const CHAVE = 'painel-abertura-fila', assin = [...lista].sort().join(',');
    let f = {};
    try { f = JSON.parse(localStorage.getItem(CHAVE) || '{}'); } catch { /* sem fila */ }
    let resto = f.monte === assin && Array.isArray(f.resto) ? f.resto.filter(k => lista.includes(k)) : [];
    if (!resto.length) {
      resto = [...lista];
      for (let i = resto.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [resto[i], resto[j]] = [resto[j], resto[i]]; }
      if (resto[0] === f.ultima && resto.length > 1) resto.push(resto.shift());
    }
    const k = resto.shift();
    try { localStorage.setItem(CHAVE, JSON.stringify({ monte: assin, resto, ultima: k })); } catch { /* modo privado */ }
    return k;
  }

  window.mostrarAbertura = function (nome, alvo) {
    const c = CENAS[nome] || CENAS.porquinho;
    alvo.innerHTML = `<div class="abertura">${window.svgAbertura(nome)}<p>${c.frase}</p></div>`;
    for (const el of alvo.querySelectorAll('[data-lottie]')) window.tocarLottie(el.dataset.lottie, el);
  };
  const el = document.getElementById('carregando');
  if (el) { mostrarAbertura(escolha, el); window.aberturaDesde = performance.now(); }
})();
