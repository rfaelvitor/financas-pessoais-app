// Figurinha pelo texto do lançamento (pipoca, gasolina, padaria...). Imagens: Fluent Emoji (Microsoft, MIT)
// A ordem importa: o mais específico vem antes ("mercado livre" é compra online, não supermercado)
const LISTA = [
  ['chart-increasing', ['mercado pago (', 'investimento', 'corretora', 'aplicacao', 'cofrinho', 'tesouro', 'acoes', 'cdb']],
  ['popcorn', ['cinema pipoca', 'pipoca']],
  ['package', ['compra - ml', 'compra - ttk', 'ttk shop', 'tiktok shop', 'compra online', 'mercado livre', 'aliexpress', 'americanas', 'encomenda', 'correios', 'magalu', 'amazon', 'shopee', 'frete', 'temu']],
  ['french-fries', ['batata frita', 'burger king', 'fast food', 'mc donald', 'mcdonald', 'bk']],
  ['hot-dog', ['cachorro-quente', 'cachorro quente', 'hot dog', 'dogao']],
  ['soft-ice-cream', ['sorveteria', 'sorvete', 'gelato', 'acai']],
  ['sushi', ['oriental', 'japones', 'temaki', 'sushi']],
  ['pizza', ['pizzaria', 'pizza']],
  ['bento-box', ['quentinha', 'marmitex', 'marmita']],
  ['man-lifting-weights', ['musculacao', 'smart fit', 'academia', 'personal', 'crossfit', 'smartfit', 'wellhub', 'gympass']],
  ['clapper-board', ['ingresso cinema', 'kinoplex', 'cinemark', 'cinema', 'filme']],
  ['fork-and-knife-with-plate', ['self service', 'restaurante', 'refeicao', 'sabores', 'comida', 'almoco', 'jantar', 'buffet']],
  ['hamburger', ['hamburguer', 'lanchonete', 'x-salada', 'burger', 'lanche', 'xis']],
  ['bread', ['panificadora', 'confeitaria', 'padaria', 'pao']],
  ['hot-beverage', ['cappuccino', 'starbucks', 'cafeteria', 'cafe']],
  ['shopping-cart', ['fort atacadista', 'supermercado', 'hortifruti', 'atacadao', 'angeloni', 'komprao', 'mercado', 'giassi', 'condor', 'assai', 'feira']],
  ['fuel-pump', ['combustivel', 'petrobras', 'br mania', 'ipiranga', 'gasolina', 'etanol', 'alcool', 'diesel', 'posto', 'shell']],
  ['p-button', ['estacionamento', 'zona azul', 'estapar', 'parking']],
  ['oncoming-taxi', ['corrida', 'uber', 'taxi', '99']],
  ['bus', ['transporte publico', 'vale transporte', 'passagem', 'onibus']],
  ['pill', ['pague menos', 'drogaria', 'sao joao', 'farmacia', 'drogasil', 'remedio', 'panvel', 'raia']],
  ['television', ['prime video', 'globoplay', 'streaming', 'netflix', 'disney', 'max', 'hbo', 'tv']],
  ['musical-note', ['youtube music', 'spotify', 'deezer', 'musica']],
  ['mobile-phone', ['plano celular', 'telefone', 'oi movel', 'recarga', 'celular', 'claro', 'vivo', 'tim']],
  ['globe-with-meridians', ['provedor', 'internet', 'fibra', 'wifi']],
  ['high-voltage', ['eletrica', 'energia', 'celesc', 'cemig', 'copel', 'enel', 'luz']],
  ['droplet', ['saneamento', 'sabesp', 'samae', 'casan', 'agua']],
  ['house', ['imobiliaria', 'condominio', 'aluguel', 'iptu', 'casa']],
  ['money-bag', ['pagamento salario', 'renda extra', 'salario', 'freela']],
  ['wrapped-gift', ['amigo secreto', 'aniversario', 'presente', 'natal']],
  ['t-shirt', ['riachuelo', 'camiseta', 'renner', 'hering', 'shein', 'roupa', 'zara', 'c&a', 'cea']],
  ['running-shoe', ['centauro', 'netshoes', 'calcado', 'adidas', 'sapato', 'tenis', 'nike']],
  ['dog-face', ['pet shop', 'petshop', 'cobasi', 'racao', 'petz', 'pet']],
  ['paw-prints', ['veterinario', 'vet']],
  ['books', ['amazon kindle', 'livraria', 'apostila', 'kindle', 'livro']],
  ['graduation-cap', ['universidade', 'mensalidade', 'faculdade', 'univille', 'escola', 'alura', 'udemy', 'curso']],
  ['airplane', ['passagem aerea', 'azul linhas', 'gol linhas', 'aeroporto', 'viagem', 'latam', 'voo']],
  ['hotel', ['hospedagem', 'pousada', 'booking', 'airbnb', 'hotel']],
  ['beer-mug', ['choperia', 'cerveja', 'boteco', 'bebida', 'chopp', 'bar']],
  ['chocolate-bar', ['kopenhagen', 'brigadeiro', 'cacau show', 'chocolate', 'doces', 'doce']],
  ['stethoscope', ['plano de saude', 'laboratorio', 'hospital', 'consulta', 'clinica', 'unimed', 'medico', 'exame']],
  ['tooth', ['aparelho dental', 'dentista', 'ortodont', 'odonto']],
  ['automobile', ['licenciamento', 'seguro auto', 'lava jato', 'lava-jato', 'mecanico', 'pedagio', 'oficina', 'carro', 'ipva']],
  ['motorcycle', ['motocicleta', 'moto']],
  ['steaming-bowl', ['lamen', 'ramen', 'caldo', 'sopa']],
  ['birthday-cake', ['torta', 'festa', 'bolo']],
  ['cookie', ['biscoito', 'bolacha', 'cookie']],
  ['doughnut', ['rosquinha', 'donut']],
  ['tropical-drink', ['festival', 'ingresso', 'balada', 'drink', 'show']],
  ['wine-glass', ['adega', 'vinho']],
  ['cup-with-straw', ['refrigerante', 'bubble tea', 'cha gelado', 'milkshake', 'suco']],
  ['lipstick', ['boticario', 'cosmetico', 'maquiagem', 'perfume', 'sephora', 'natura']],
  ['scissors', ['barbearia', 'manicure', 'barbeiro', 'cabelo', 'corte', 'salao', 'unha']],
  ['ticket', ['ingresso', 'parque', 'evento', 'teatro', 'museu']],
  ['video-game', ['playstation', 'nintendo', 'steam', 'jogo', 'game', 'xbox']],
  ['teddy-bear', ['brinquedo', 'ri happy']],
  ['baby-bottle', ['fralda', 'bebe']],
  ['receipt', ['cartorio', 'imposto', 'das mei', 'boleto', 'tarifa', 'multa', 'darf', 'taxa']],
  ['credit-card', ['anuidade', 'fatura']],
  ['bank', ['financiamento', 'emprestimo', 'juros', 'banco']],
  ['bicycle', ['bicicleta', 'ciclismo', 'bike']],
  ['green-salad', ['saudavel', 'natural', 'salada', 'fit']],
  ['cut-of-meat', ['churrascaria', 'churrasco', 'acougue', 'carne']],
  ['fish', ['frutos do mar', 'peixaria', 'peixe']],
  ['candy', ['bombom', 'candy', 'bala']],
  ['basket', ['cesta basica', 'cesta']],
];
const semAcento = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const REGRAS = LISTA.map(([nome, termos]) => [nome, new RegExp(`(^|[^a-z0-9])(${termos.map(esc).join('|')})($|[^a-z0-9])`)]);
const memo = new Map();
export function emojiDe(texto) {
  const t = semAcento(texto).replace(/\s*-\s*fixo\b/, '');
  if (!t) return null;
  if (memo.has(t)) return memo.get(t);
  const r = REGRAS.find(([, re]) => re.test(t))?.[0] || null;
  memo.set(t, r);
  return r;
}
export const urlEmoji = nome => `/emoji/${nome}.svg`;
