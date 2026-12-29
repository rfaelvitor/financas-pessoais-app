// conta da pessoa no app aberto: boas-vindas, bancos (Pluggy Passport), importar planilha, excluir conta e o painel do admin
import { confirmar } from './campos.js';
import { conta } from './contas.js';
import { icone } from './icones.js';
import { demoLigado } from './demo.js';
import { montarChamadosAdmin } from './suporte.js';
import { separarChaves } from './chaves.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let ctx = { api: () => ({}), avisar: () => {}, recarregar: async () => {}, categorias: () => [], contas: () => ({}), moeda: v => String(v), investidoHoje: async () => {} };

async function pedir(url, metodo = 'GET', corpo) {
  const r = await fetch(url, { method: metodo, credentials: 'same-origin', headers: corpo ? { 'content-type': 'application/json' } : {}, body: corpo ? JSON.stringify(corpo) : undefined });
  const c = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(c.erro || `erro ${r.status}`);
  return c;
}
const quando = iso => iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';

export function iniciarPerfil(c) {
  ctx = { ...ctx, ...c };
  const { api } = ctx;
  const perfil = api().perfil || {};
  window.FLAGS = perfil.flags || {};
  const aba = document.querySelector('[data-aj-aba="admin"]');
  if (aba) aba.hidden = !perfil.admin || demoLigado();
  document.addEventListener('click', e => {
    if (e.target.closest('[data-boas-vindas]')) abrirBoasVindas();
    else if (e.target.closest('[data-importar]')) abrirImportar();
    else if (e.target.closest('[data-excluir-conta]')) excluirConta();
    else if (e.target.closest('[data-aj-aba="admin"]')) montarAdmin();
    else if (e.target.closest('[data-aj-aba="conta"]')) montarBancos();
    else if (e.target.closest('[data-abrir-habitos]')) abrirHabitos();
    else if (e.target.closest('[data-abrir-listas]')) abrirListas();
  });
  // recado que o admin deixou pra essa conta (aparece uma vez por texto)
  const recado = window.FLAGS.aviso;
  if (recado && !demoLigado()) {
    let visto = '';
    try { visto = localStorage.getItem('recado-visto') || ''; } catch { /* sem storage */ }
    if (visto !== recado) {
      confirmar({ titulo: 'Recado', corpo: `<p>${esc(recado)}</p>`, ok: 'Entendi', semCancelar: true })
        .then(() => { try { localStorage.setItem('recado-visto', recado); } catch { /* sem storage */ } });
    }
  }
}

// o recado embaixo de um banco que precisa de atenção (os que estão em dia não dizem nada)
const PASSPORT = '<a href="https://passport.pluggy.ai/connections" target="_blank" rel="noopener" data-ir-passport>Pluggy Passport</a>';
const diaMes = iso => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const RECADOS = {
  reconectar: () => `Precisa reconectar no ${PASSPORT}`,
  parado: s => `Sem atualizar desde ${diaMes(s.desde)}. Toque em Atualizar no ${PASSPORT}`,
  vence: s => `A autorização vence por volta de ${diaMes(s.ate)}. Renove no ${PASSPORT}`,
};
const recadoDoBanco = s => s ? `<span class="bl-recado">${RECADOS[s.tipo](s)}</span>` : '';

// chamado ao abrir a aba Conta dos Ajustes
let lendo = false;

// lê os bancos na hora (a mesma leitura do botão de atualizar) e mostra o resultado aqui
async function lerAgora(url = '/api/sincronizar') {
  if (lendo) return;
  lendo = true;
  montarBancos();
  let r = {};
  // os bancos desta tela são sempre os da própria pessoa, mesmo com a conta da outra aberta
  try { r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'x-conta': conta.info?.eu?.dono || '' } }).then(x => x.json()); } catch { r = { erro: 'sem resposta do servidor' }; }
  lendo = false;
  if (r.ok) { ctx.avisar(r.conferencia ? `Conferido: ${r.conferencia.conferidos} batem, ${r.conferencia.novos} entraram, ${r.conferencia.sem_par} pra revisar` : r.novos ? `${r.novos} lançamentos novos dos bancos` : 'Bancos lidos', 6000); await ctx.recarregar(); }
  else ctx.avisar(r.reconectar ? 'Um banco precisa ser reconectado no Pluggy Passport' : (r.motivo || `Não leu os bancos: ${r.erro || 'erro'}`), 6000);
  montarBancos();
}

export async function montarBancos() {
  const el = $('#bancos-corpo');
  if (!el) return;
  if (demoLigado()) { el.innerHTML = '<p class="dica">Na demonstração os bancos são de exemplo. Fora dela, é aqui que você conecta os seus pelo Pluggy Passport.</p>'; return; }
  el.innerHTML = '<p class="dica">Carregando…</p>';
  let b;
  try { b = (await pedir('/api/perfil')).bancos; } catch (e) { el.innerHTML = `<p class="dica">Não carregou: ${esc(e.message)}</p>`; return; }
  // as boas-vindas usam isso pra não pedir os bancos de novo
  const setup = ctx.api()?.perfil?.setup;
  if (setup) setup.bancos = b.configurado;
  if (!b.configurado) {
    el.innerHTML = `<p class="dica">Conecte seus bancos pelo Pluggy Passport (antigo Meu Pluggy) e o app lê o extrato, os cartões e os investimentos sozinho, várias vezes por dia.</p>
      <div class="linha-acao"><button type="button" class="botao peq" data-conectar>${icone('plug', 16)}Conectar bancos</button></div>`;
  } else {
    const u = b.ultima;
    const status = lendo || u?.rodando ? 'Lendo seus bancos agora. Pode levar até um minuto…'
      : !u ? 'Ainda não leu. Toque em "Ler agora" (depois disso, o app lê sozinho várias vezes por dia)'
        : u.status === 'ok' ? `Última leitura em ${quando(u.quando)}` : `A última leitura falhou${u.motivo ? `: ${esc(u.motivo)}` : ''}`;
    el.innerHTML = `<ul class="bancos-lista">${b.itens.map(i => `<li data-item="${esc(i.id)}">${icone('building-bank', 16)}<span class="bl-nome">${i.nome ? esc(i.nome) : '<i>Sem nome</i>'}<small>${esc(i.id.slice(0, 8))}…</small>${recadoDoBanco(i.situacao)}</span>
        <button type="button" class="ic-btn" data-renomear aria-label="Dar nome">${icone('pencil', 16)}</button></li>`).join('')}</ul>
      <p class="dica">Toque no lápis pra dar o nome do banco a cada conexão (Nubank, Inter...). É o nome que aparece nos lançamentos e no saldo.</p>
      <p class="dica ${u && u.status !== 'ok' && !u.rodando && !lendo ? 'erro-txt' : ''}">${status}</p>
      ${b.conferencia ? `<p class="dica">Conferência de ${quando(b.conferencia.quando)}: ${b.conferencia.conferidos} lançamentos batem com o banco, ${b.conferencia.novos} faltavam e entraram${b.conferencia.sem_par ? `, ${b.conferencia.sem_par} da sua planilha não apareceram no banco (estão em Lançamentos → Revisar)` : ''}.</p>` : ''}
      <div class="linha-acao"><button type="button" class="botao peq" data-ler ${lendo || u?.rodando ? 'disabled' : ''}>${icone('refresh', 16)}Ler agora</button>
        <button type="button" class="botao claro peq" data-conferir ${lendo || u?.rodando ? 'disabled' : ''}>Conferir 3 meses</button>
        <button type="button" class="botao claro peq" data-conectar>Adicionar banco</button>
        <button type="button" class="botao claro peq perigo-claro" data-desconectar>Desconectar</button></div>`;
    // na volta de lá o app lê o banco e refaz esta lista
    el.querySelectorAll('[data-ir-passport]').forEach(a => a.onclick = () => { try { localStorage.setItem('foi-passport', Date.now()); } catch { /* sem storage */ } });
    el.querySelector('[data-ler]').onclick = () => lerAgora();
    el.querySelector('[data-conferir]').onclick = async () => {
      if (!(await confirmar({ titulo: 'Conferir os últimos 3 meses?', corpo: '<p>O app lê 3 meses dos seus bancos e compara com os lançamentos. O que faltar entra marcado pra você ver, o que está na sua planilha e não aparece no banco fica em Revisar, e o app aprende os nomes e categorias que você usa. Leva até um minuto.</p>', ok: 'Conferir' }))) return;
      lerAgora('/api/bancos/conferir');
    };
    el.querySelectorAll('[data-renomear]').forEach(bt => bt.onclick = () => {
      const li = bt.closest('li'), id = li.dataset.item, atual = b.itens.find(i => i.id === id)?.nome || '';
      li.querySelector('.bl-nome').innerHTML = `<input value="${esc(atual)}" maxlength="40" placeholder="ex: Nubank" aria-label="Nome do banco">`;
      const inp = li.querySelector('input');
      bt.innerHTML = icone('check', 16);
      inp.focus();
      const salvar = async () => {
        try { await pedir('/api/bancos/nomes', 'PUT', { nomes: { [id]: inp.value.trim() } }); ctx.avisar('Nome salvo'); } catch (e) { ctx.avisar(e.message); }
        montarBancos();
      };
      bt.onclick = salvar;
      inp.onkeydown = e => { if (e.key === 'Enter') salvar(); };
    });
  }
  el.querySelector('[data-conectar]').onclick = () => abrirBancos(b.itens.map(i => i.id));
  const des = el.querySelector('[data-desconectar]');
  if (des) des.onclick = async () => {
    if (!(await confirmar({ titulo: 'Desconectar os bancos?', corpo: '<p>O app para de ler os bancos e apaga as chaves guardadas. Os lançamentos que já entraram continuam aqui.</p>', ok: 'Desconectar', perigo: true }))) return;
    try { await pedir('/api/bancos', 'DELETE'); ctx.avisar('Bancos desconectados'); } catch (e) { ctx.avisar(`Não desconectou: ${e.message}`); }
    montarBancos();
  };
}

// ---------- bancos ----------
const PASSOS_PLUGGY = `
  <ol class="tutorial">
    <li>Entre em <a href="https://passport.pluggy.ai" target="_blank" rel="noopener">passport.pluggy.ai</a> (é grátis), verifique o seu CPF e conecte lá os seus bancos (Nubank, Inter, cartões...).</li>
    <li>Abra o <a href="https://passport.pluggy.ai/api/auth/login?returnTo=%2Facesso-api" target="_blank" rel="noopener"><b>Acesso via API</b></a>, crie um time pessoal se ele pedir, marque os bancos que quer trazer e toque em <b>Criar acesso</b>.</li>
    <li>Copie o <b>Client ID</b> e o <b>Client Secret</b> e cole no campo abaixo (o secret só aparece uma vez: copie na hora).</li>
    <li>Em <b>Conexões na API</b>, espere cada banco ficar <b>Disponível na API</b>, copie o ID embaixo dele e cole no mesmo campo. Banco conectado depois precisa ser marcado ali também.</li>
  </ol>`;

const PASSOS_BANCO_NOVO = `
  <ol class="tutorial">
    <li>Conecte o banco em <a href="https://passport.pluggy.ai" target="_blank" rel="noopener">passport.pluggy.ai</a>.</li>
    <li>Abra o <a href="https://passport.pluggy.ai/api/auth/login?returnTo=%2Facesso-api" target="_blank" rel="noopener"><b>Acesso via API</b></a>, marque o banco novo e espere ficar <b>Disponível na API</b>.</li>
    <li>Copie o ID embaixo dele e cole aqui. As chaves o app já tem.</li>
  </ol>`;

// novo: as chaves o app já tem, falta só o ID do banco
function formBancos(ids = [], novo = false) {
  const guardada = novo ? 'já guardado' : '';
  return `${novo ? PASSOS_BANCO_NOVO : PASSOS_PLUGGY}
    <label>Cole aqui o que copiou <textarea name="colar" rows="3" autocomplete="off" spellcheck="false" placeholder="um código por vez ou tudo junto: o app separa"></textarea></label>
    <p class="dica" data-achou role="status" hidden></p>
    <details class="bv-det" data-codigos${ids.length ? ' open' : ''}><summary>Ver ou corrigir os códigos</summary>
    <label>Client ID <input name="client_id" autocomplete="off" spellcheck="false" placeholder="${guardada || 'parece com 1a2b3c4d-...'}"></label>
    <label>Client Secret <input name="client_secret" type="password" autocomplete="off" spellcheck="false" placeholder="${guardada}"></label>
    <label>IDs das conexões <textarea name="itens" rows="3" spellcheck="false" placeholder="um por linha">${esc(ids.join('\n'))}</textarea>
      ${ids.length ? `<small class="dica">As conexões de agora já estão na lista. Ponha a nova numa linha a mais; a que você apagar deixa de ser lida.${novo ? '' : ' Se criou um acesso novo no Passport, troque todas pelos IDs de lá.'}</small>` : ''}</label></details>
    <p class="dica">As chaves ficam guardadas criptografadas e só servem pra ler. Ninguém consegue mexer no seu dinheiro com elas.</p>
    <p class="dica erro-txt" data-erro hidden></p>`;
}

// o que for colado sai do campo, vai pro lugar certo e o app diz o que ainda falta
function ligarColar(raiz, novo = false) {
  const [colar, cid, seg, itens] = ['colar', 'client_id', 'client_secret', 'itens'].map(n => raiz.querySelector(`[name="${n}"]`));
  const achou = raiz.querySelector('[data-achou]');
  const lista = () => itens.value.split(/[\s,;]+/).filter(Boolean);
  const dizer = () => {
    const n = lista().length;
    const chaves = novo && !seg.value.trim() ? [] : [[cid.value.trim(), 'Client ID'], [seg.value.trim(), 'Client Secret']];
    const partes = [...chaves, [n, n ? `${n} ${n === 1 ? 'conexão' : 'conexões'}` : 'ID das conexões']];
    const nomes = tem => partes.filter(([v]) => !!v === tem).map(([, nome]) => nome).join(', ');
    achou.hidden = false;
    achou.textContent = [nomes(true) && `Já tem: ${nomes(true)}`, nomes(false) ? `Falta: ${nomes(false)}` : 'Pode conectar'].filter(Boolean).join('. ');
  };
  colar.oninput = () => {
    const r = separarChaves(colar.value, { client_id: cid.value.trim(), client_secret: seg.value.trim(), itens: lista() }, novo);
    if (r.achou) { cid.value = r.client_id; seg.value = r.client_secret; itens.value = r.itens.join('\n'); colar.value = ''; }
    if (r.achou || !colar.value.trim()) dizer();
    else { achou.hidden = false; achou.textContent = 'Não achei nenhum código nesse texto'; }
  };
  for (const c of [cid, seg, itens]) c.oninput = dizer;
}

async function salvarBancos(raiz, botao) {
  const val = n => raiz.querySelector(`[name="${n}"]`).value.trim();
  const erro = raiz.querySelector('[data-erro]');
  erro.hidden = true;
  botao.disabled = true;
  const texto = botao.innerHTML;
  botao.textContent = 'Conferindo…';
  try {
    const r = await pedir('/api/bancos', 'POST', { client_id: val('client_id'), client_secret: val('client_secret'), itens: val('itens') });
    const nomes = r.bancos.itens.map(i => i.nome).filter(Boolean).join(', ');
    ctx.avisar(nomes ? `Conectado: ${nomes}` : 'Bancos conectados');
    return true;
  } catch (e) {
    erro.textContent = e.message; erro.hidden = false;
    raiz.querySelector('[data-codigos]').open = true;
    return false;
  } finally { botao.disabled = false; botao.innerHTML = texto; }
}

function abrirBancos(ids, novo = ids.length > 0) {
  const d = janela('dlg-bancos', `<h2>${novo ? 'Adicionar banco' : 'Conectar bancos'}</h2><div class="bancos-form">${formBancos(ids, novo)}</div>
    <div class="acoes">${novo ? '<button type="button" class="botao claro" data-trocar>Trocar chaves</button>' : ''}<span class="dir"><button type="button" class="botao claro" data-fechar>Cancelar</button><button type="button" class="botao" data-salvar>Conectar</button></span></div>`);
  ligarColar(d, novo);
  // troca o miolo sem fechar: fechar e reabrir na hora confunde o botão voltar do celular
  if (novo) d.querySelector('[data-trocar]').onclick = () => abrirBancos(ids, false);
  d.querySelector('[data-salvar]').onclick = async e => {
    if (await salvarBancos(d, e.currentTarget)) { d.close(); lerAgora(); }
  };
  if (!d.open) d.showModal();
}

function janela(id, html) {
  let d = document.getElementById(id);
  if (!d) { d = document.createElement('dialog'); d.id = id; d.dataset.semDescartar = ''; document.body.append(d); }
  // com a janela já aberta, o X do canto continua
  const x = d.open && d.querySelector(':scope > .dlg-x');
  d.innerHTML = html;
  if (x) d.prepend(x);
  d.querySelector('[data-fechar]')?.addEventListener('click', () => d.close());
  return d;
}

// ---------- importar planilha ----------
let xlsxCarregando = null;
function carregarXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  xlsxCarregando ||= new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = '/vendor/xlsx.mini.min.js';
    s.onload = () => ok(window.XLSX);
    s.onerror = () => { xlsxCarregando = null; falha(new Error('não carregou o leitor de planilhas')); };
    document.head.append(s);
  });
  return xlsxCarregando;
}

const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const COLUNAS = {
  data: ['data', 'dia', 'date'],
  categoria: ['categoria', 'category', 'grupo'],
  tipo: ['tipo', 'entrada/saida', 'natureza'],
  forma: ['forma', 'forma de pagamento', 'pagamento', 'meio', 'conta', 'cartao'],
  descricao: ['descricao', 'historico', 'lancamento', 'detalhe', 'estabelecimento', 'observacao', 'item'],
  valor: ['valor', 'valor (r$)', 'quantia', 'montante', 'amount'],
  cashback: ['cashback'],
};

function lerData(v) {
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5).toISOString().slice(0, 10);
  const t = String(v ?? '').trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const ano = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${ano}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return null;
}
function lerValor(v) {
  if (typeof v === 'number') return v;
  let t = String(v ?? '').replace(/[R$\s]/g, '');
  if (!t) return NaN;
  const neg = /^\(.*\)$/.test(t) || t.startsWith('-');
  t = t.replace(/[()\-+]/g, '');
  t = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  const n = Number(t);
  return neg ? -n : n;
}
function lerTipo(t, valor, temSinal) {
  const x = norm(t);
  if (/entr|receit|credit|ganho|salar/.test(x)) return 'ENTRADA';
  if (/invest|aplica|aporte/.test(x)) return 'INVESTIMENTO';
  if (x) return 'SAÍDA';
  return temSinal && valor > 0 ? 'ENTRADA' : 'SAÍDA';
}

// acha a linha de cabeçalho (a que tem data e valor) em cada aba e monta os lançamentos
function extrair(XLSX, livro) {
  const linhas = [], abas = [];
  for (const nome of livro.SheetNames) {
    const grade = XLSX.utils.sheet_to_json(livro.Sheets[nome], { header: 1, raw: true, defval: '' });
    const ih = grade.slice(0, 30).findIndex(l => { const n = l.map(norm); return n.some(c => COLUNAS.data.includes(c)) && n.some(c => COLUNAS.valor.includes(c)); });
    if (ih < 0) continue;
    const cab = grade[ih].map(norm);
    const col = {};
    for (const [k, nomes] of Object.entries(COLUNAS)) {
      let i = cab.findIndex(c => nomes.includes(c));
      if (i < 0 && k !== 'data' && k !== 'valor') i = cab.findIndex(c => nomes.some(n => c.startsWith(n)));
      if (i >= 0) col[k] = i;
    }
    const brutas = grade.slice(ih + 1).map(l => ({ l, data: lerData(l[col.data]), valor: lerValor(l[col.valor]) })).filter(x => x.data && Number.isFinite(x.valor) && x.valor !== 0);
    const temSinal = col.tipo == null && brutas.some(x => x.valor < 0) && brutas.some(x => x.valor > 0);
    let n = 0;
    for (const { l, data, valor } of brutas) {
      const pega = k => (col[k] != null ? String(l[col[k]] ?? '').trim() : '');
      linhas.push({ data, valor: Math.abs(valor), tipo: lerTipo(pega('tipo'), valor, temSinal), categoria: pega('categoria') || 'Outros', forma: pega('forma'), descricao: pega('descricao'), cashback: Math.abs(lerValor(pega('cashback'))) || 0 });
      n++;
    }
    if (n) abas.push({ nome, n, faltam: ['categoria', 'tipo', 'descricao'].filter(k => col[k] == null) });
  }
  return { linhas, abas };
}

const dinheiro = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBr = d => d.split('-').reverse().join('/');

// monta o importador dentro de qualquer elemento (janela própria ou passo das boas-vindas)
function montarImportador(el, aoTerminar) {
  el.innerHTML = `<label class="arquivo">${icone('upload', 22)}<span><b>Escolher planilha</b><small>Excel (.xlsx, .xls) ou CSV</small></span>
      <input type="file" accept=".xlsx,.xls,.csv,.ods" hidden></label>
    <p class="dica">O app procura as colunas <b>Data</b> e <b>Valor</b> e aproveita as que tiver: Categoria, Tipo, Forma de pagamento, Descrição, Cashback. Linhas que já existem não entram de novo.</p>
    <div data-previa></div>`;
  const prev = el.querySelector('[data-previa]');
  el.querySelector('input[type=file]').onchange = async e => {
    const arq = e.target.files[0];
    if (!arq) return;
    prev.innerHTML = '<p class="dica">Lendo…</p>';
    try {
      const XLSX = await carregarXlsx();
      let livro;
      if (/\.csv$/i.test(arq.name)) {
        const txt = await arq.text();
        const prim = txt.split(/\r?\n/)[0] || '';
        livro = XLSX.read(txt, { type: 'string', FS: (prim.match(/;/g) || []).length > (prim.match(/,/g) || []).length ? ';' : ',', raw: true });
      } else livro = XLSX.read(await arq.arrayBuffer(), { type: 'array' });
      const { linhas, abas } = extrair(XLSX, livro);
      if (!linhas.length) { prev.innerHTML = '<p class="dica erro-txt">Não achei uma tabela com colunas Data e Valor nessa planilha.</p>'; return; }
      linhas.sort((a, b) => a.data.localeCompare(b.data));
      const soma = t => linhas.filter(l => l.tipo === t).reduce((s, l) => s + l.valor, 0);
      const faltam = [...new Set(abas.flatMap(a => a.faltam))];
      prev.innerHTML = `<div class="imp-resumo">
          <p><b>${linhas.length} lançamentos</b> de ${dataBr(linhas[0].data)} a ${dataBr(linhas.at(-1).data)}${abas.length > 1 ? ` em ${abas.length} abas` : ''}</p>
          <p class="dica">Entradas ${dinheiro(soma('ENTRADA'))} · Saídas ${dinheiro(soma('SAÍDA'))}${soma('INVESTIMENTO') ? ` · Investido ${dinheiro(soma('INVESTIMENTO'))}` : ''}</p>
          ${faltam.length ? `<p class="dica">Sem coluna de ${faltam.join(', ')}: ${faltam.includes('categoria') ? 'a categoria fica "Outros", ' : ''}dá pra ajustar depois em Lançamentos.</p>` : ''}
          <div class="tbl-mini"><table><tbody>${linhas.slice(-5).reverse().map(l => `<tr><td>${dataBr(l.data)}</td><td>${esc(l.descricao || l.categoria)}</td><td class="${l.tipo === 'ENTRADA' ? 'pos' : ''}">${dinheiro(l.valor)}</td></tr>`).join('')}</tbody></table></div>
        </div>
        <div class="linha-acao"><button type="button" class="botao" data-enviar>Importar ${linhas.length}</button></div>`;
      prev.querySelector('[data-enviar]').onclick = async ev => {
        const b = ev.currentTarget;
        b.disabled = true; b.textContent = 'Importando…';
        try {
          const r = await pedir('/api/importar', 'POST', { linhas });
          prev.innerHTML = `<p class="imp-ok">${icone('check', 18)}<span><b>${r.importados} lançamentos entraram</b>${r.repetidos ? `, ${r.repetidos} já existiam` : ''}${r.ignorados ? `, ${r.ignorados} linhas sem data ou valor ficaram de fora` : ''}.</span></p>`;
          await ctx.recarregar();
          aoTerminar?.(r);
        } catch (er) { b.disabled = false; b.textContent = 'Tentar de novo'; ctx.avisar(`Não importou: ${er.message}`); }
      };
    } catch (er) { prev.innerHTML = `<p class="dica erro-txt">Não consegui ler o arquivo: ${esc(er.message)}</p>`; }
  };
}

function abrirImportar() {
  if (demoLigado()) { ctx.avisar('Na demonstração não dá pra importar'); return; }
  const d = janela('dlg-importar', `<h2>Importar planilha</h2><div class="imp-corpo"></div>
    <div class="acoes"><span class="dir"><button type="button" class="botao claro" data-fechar>Fechar</button></span></div>`);
  montarImportador(d.querySelector('.imp-corpo'));
  d.showModal();
}

// ---------- excluir conta ----------
async function excluirConta() {
  if (demoLigado()) { ctx.avisar('Na demonstração não dá pra excluir a conta'); return; }
  const email = ctx.api().email || '';
  const resp = await confirmar({
    titulo: 'Excluir a sua conta?',
    corpo: '<p>Apaga de vez os lançamentos, objetivos, anotações, conversas, chaves dos bancos e o vínculo de casal. Se quiser guardar uma cópia, use "Baixar tudo" antes.</p>',
    ok: 'Excluir tudo', perigo: true, campo: { rotulo: 'Digite o seu e-mail pra confirmar', placeholder: email },
  });
  if (!resp) return;
  try {
    await pedir('/api/conta', 'DELETE', { confirmar: resp });
    try { localStorage.clear(); } catch { /* sem storage */ }
    location.href = '/cdn-cgi/access/logout';
  } catch (e) { ctx.avisar(e.message); }
}

// ---------- boas-vindas ----------
const PASSOS = ['voce', 'casal', 'historico', 'bancos', 'dinheiro', 'organizar', 'habitos', 'pronto'];
const TITULOS = { voce: 'Você', casal: 'Casal', historico: 'Histórico', bancos: 'Bancos', dinheiro: 'Dinheiro', organizar: 'Categorias', habitos: 'Seus hábitos', pronto: 'Pronto' };

// inicio: o passo pra abrir direto (a faixa "falta configurar" abre no primeiro que falta)
export function abrirBoasVindas(inicio) {
  if (demoLigado()) { ctx.avisar('Saia da demonstração pra rever as boas-vindas'); return; }
  const perfil = ctx.api().perfil || {};
  const feito = { ...(perfil.setup || {}) };
  let passo = Math.max(0, PASSOS.indexOf(inicio));
  const d = janela('dlg-boas', `<div class="bv-topo"><ol class="bv-passos">${PASSOS.map(p => `<li title="${TITULOS[p]}"></li>`).join('')}</ol><p class="bv-rot"></p></div>
    <div class="bv-corpo"></div>
    <div class="acoes"><button type="button" class="botao claro" data-voltar>Voltar</button>
      <span class="dir"><button type="button" class="botao claro" data-pular>Pular</button><button type="button" class="botao" data-seguir>Continuar</button></span></div>`);
  d.classList.add('dlg-boas');
  const corpo = d.querySelector('.bv-corpo');
  const [bVoltar, bPular, bSeguir] = ['[data-voltar]', '[data-pular]', '[data-seguir]'].map(s => d.querySelector(s));

  const desenhar = () => {
    const p = PASSOS[passo];
    d.querySelectorAll('.bv-passos li').forEach((li, i) => { li.classList.toggle('feito', i < passo); li.classList.toggle('atual', i === passo); });
    d.querySelector('.bv-rot').textContent = `Passo ${passo + 1} de ${PASSOS.length} · ${TITULOS[p]}`;
    bVoltar.style.visibility = passo && p !== 'pronto' ? '' : 'hidden';
    bPular.hidden = p === 'voce' || p === 'pronto';
    bSeguir.textContent = p === 'pronto' ? 'Começar' : 'Continuar';
    corpo.oninput = corpo.onchange = null; bSeguir.disabled = false;
    corpo.classList.remove('bv-entra'); void corpo.offsetWidth; corpo.classList.add('bv-entra');
    ({ voce, casal, historico, bancos, dinheiro, organizar, habitos, pronto })[p]();
  };
  const ir = n => { passo = Math.max(0, Math.min(PASSOS.length - 1, n)); desenhar(); };

  const cfg = ctx.api().config || {};
  function voce() {
    corpo.innerHTML = `<div class="bv-ic">${icone('sparkles', 28)}</div>
      <h2>Vamos deixar o app com a sua cara</h2>
      <p class="dica">Leva uns 3 minutos. Tudo dá pra mudar depois em Ajustes.</p>
      <label>Como quer ser chamado(a) <input name="nome" maxlength="40" autocomplete="given-name" value="${esc(cfg.nome || '')}"></label>
      <label>Seu nome completo, como aparece no banco <input name="completo" maxlength="80" autocomplete="name" value="${esc(cfg.nome_completo || '')}">
        <small class="dica">Serve pra reconhecer quando você manda dinheiro de uma conta sua pra outra, e não contar isso como gasto.</small></label>
      ${perfil.termos_em ? '' : `<label class="bv-aceite"><input type="checkbox" name="termos"><span>Li e aceito os <a href="/termos.html" target="_blank" rel="noopener">termos e a privacidade</a></span></label>`}`;
    const conferir = () => { bSeguir.disabled = !corpo.querySelector('[name=nome]').value.trim() || (!perfil.termos_em && !corpo.querySelector('[name=termos]').checked); };
    corpo.oninput = conferir; corpo.onchange = conferir; conferir();
    bSeguir.onclick = async () => {
      bSeguir.disabled = true;
      try {
        if (!perfil.termos_em) { await pedir('/api/perfil/termos', 'POST', {}); perfil.termos_em = new Date().toISOString(); }
        const nome = corpo.querySelector('[name=nome]').value.trim(), completo = corpo.querySelector('[name=completo]').value.trim();
        await pedir('/api/perfil/boas-vindas', 'POST', { nome, nome_completo: completo });
        cfg.nome = nome; cfg.nome_completo = completo;
        feito.voce = true; ir(passo + 1);
      } catch (e) { ctx.avisar(`Não salvou: ${e.message}`); bSeguir.disabled = false; }
    };
  }

  function casal() {
    const i = conta.info || {};
    corpo.onchange = corpo.oninput = null;
    bSeguir.disabled = false;
    let miolo;
    if (i.parceiro) miolo = `<p class="imp-ok">${icone('check', 18)}<span>Já vinculada com <b>${esc(i.parceiro.nome)}</b>.</span></p>`;
    else if (i.convite) miolo = `<p><b>${esc(i.convite.nome)}</b> convidou você pra conta de casal.</p><div class="linha-acao"><button type="button" class="botao" data-aceitar>Aceitar convite</button></div>`;
    else if (i.conviteEnviado) miolo = `<p class="imp-ok">${icone('send', 18)}<span>Convite enviado pra <b>${esc(i.conviteEnviado)}</b>. Quando a pessoa entrar no app com esse e-mail, é só aceitar.</span></p>`;
    else miolo = `<label>E-mail da outra pessoa <input name="email" type="email" autocomplete="off" placeholder="o e-mail que ela usa pra entrar"></label>
      <div class="linha-acao"><button type="button" class="botao claro" data-convidar>Convidar</button></div>`;
    corpo.innerHTML = `<div class="bv-ic">${icone('heart', 28)}</div>
      <h2>Usa o app com alguém?</h2>
      <p class="dica">Com a conta de casal, cada um continua com a sua conta, mas vocês veem o painel um do outro, somam tudo e criam objetivos juntos.</p>${miolo}`;
    corpo.querySelector('[data-convidar]')?.addEventListener('click', async e => {
      const email = corpo.querySelector('[name=email]').value.trim();
      if (!/.+@.+\..+/.test(email)) { ctx.avisar('Confira o e-mail'); return; }
      e.currentTarget.disabled = true;
      try { await pedir('/api/casal/convite', 'POST', { email }); i.conviteEnviado = email; feito.casal = true; casal(); } catch (er) { ctx.avisar(`Não convidou: ${er.message}`); e.currentTarget.disabled = false; }
    });
    corpo.querySelector('[data-aceitar]')?.addEventListener('click', async () => {
      try { await pedir('/api/casal/aceitar', 'POST'); await ctx.recarregar(); feito.casal = true; casal(); } catch (er) { ctx.avisar(`Não aceitou: ${er.message}`); }
    });
    bSeguir.onclick = () => ir(passo + 1);
  }

  function historico() {
    bSeguir.disabled = false;
    corpo.innerHTML = `<div class="bv-ic">${icone('table', 28)}</div>
      <h2>Tem uma planilha com seus gastos?</h2>
      <p class="dica">Traga o histórico e o painel já abre com os seus meses passados. Se não tiver, pule: o app começa a partir de agora.</p>
      <div class="bv-imp"></div>`;
    montarImportador(corpo.querySelector('.bv-imp'), () => { feito.historico = true; });
    // sem planilha também conta como resolvido: a faixa de configuração não fica cobrando
    bSeguir.onclick = () => { if (!feito.historico) pedir('/api/config', 'PUT', { chave: 'historico_pulado', valor: '1' }).catch(() => {}); ir(passo + 1); };
    bPular.onclick = bSeguir.onclick;
  }

  function bancos() {
    bSeguir.disabled = false;
    corpo.innerHTML = `<div class="bv-ic">${icone('building-bank', 28)}</div>
      <h2>Conecte seus bancos</h2>
      <p class="dica">O app lê o extrato, os cartões (até as compras pendentes) e os investimentos pelo Pluggy Passport, que é gratuito pra uso pessoal. Os lançamentos entram sozinhos.</p>${feito.bancos ? `<p class="imp-ok">${icone('check', 18)}<span>Seus bancos já estão conectados. Pra adicionar outro: Ajustes → Conta.</span></p>` : `
      <details class="bv-det"><summary>Como pegar as chaves</summary>${PASSOS_PLUGGY}</details>
      <div class="bancos-form">${formBancos().replace(PASSOS_PLUGGY, '')}</div>`}`;
    if (feito.bancos) { bSeguir.onclick = () => ir(passo + 1); return; }
    ligarColar(corpo);
    bSeguir.onclick = async () => {
      const preenchido = ['colar', 'client_id', 'client_secret', 'itens'].some(n => corpo.querySelector(`[name="${n}"]`).value.trim());
      if (!preenchido) { ir(passo + 1); return; }
      if (await salvarBancos(corpo, bSeguir)) { feito.bancos = true; ir(passo + 1); lerAgora(); }
    };
  }

  function dinheiro() {
    const C = ctx.contas();
    const temCarteira = !!ctx.api().investimentos?.some(x => x.subtipo !== 'Cofrinho');
    corpo.innerHTML = `<div class="bv-ic">${icone('pig-money', 28)}</div>
      <h2>Seu dinheiro guardado</h2>
      <p class="dica">Com isso o painel mostra o total certo, quanto rende por mês e quanto falta pros seus objetivos.</p>
      ${temCarteira ? `<p class="imp-ok">${icone('check', 18)}<span>Seus investimentos já vêm dos bancos: <b>${ctx.moeda(C.investimento)}</b>.</span></p>`
        : `<label>Quanto você tem investido hoje, com os rendimentos <input name="inv" inputmode="decimal" placeholder="o saldo que aparece no app do banco" value="${C.investimento > 0 ? ctx.moeda(C.investimento).replace('R$', '').trim() : ''}">
        <small class="dica">Some cofrinho, CDB, poupança... Daqui pra frente os rendimentos que o banco mostrar somam sozinhos.</small></label>`}
      <label>Seu investimento rende quantos % do CDI? <input name="cdi" inputmode="decimal" placeholder="ex: 100, 115, 120" value="${esc(cfg.cdi_percentual || '')}">
        <small class="dica">Aparece no app do banco (cofrinho do Mercado Pago, Nubank e Inter costumam ser 100% a 120%).</small></label>
      <label>FGTS <small class="dica">(opcional)</small><input name="fgts" inputmode="decimal" value="${esc(cfg.fgts || '')}"></label>`;
    const num = n => { const v = corpo.querySelector(`[name=${n}]`)?.value.trim(); return v ? Number(v.replace(/[R$\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) : null; };
    bSeguir.onclick = async () => {
      const inv = num('inv'), cdi = num('cdi'), fgts = num('fgts');
      if ([inv, cdi, fgts].some(v => v != null && (!Number.isFinite(v) || v < 0))) { ctx.avisar('Confira os valores'); return; }
      bSeguir.disabled = true;
      try {
        if (cdi != null) { await pedir('/api/config', 'PUT', { chave: 'cdi_percentual', valor: String(cdi) }); cfg.cdi_percentual = String(cdi); }
        if (fgts != null) { await pedir('/api/config', 'PUT', { chave: 'fgts', valor: String(fgts) }); cfg.fgts = String(fgts); }
        if (inv != null && !temCarteira) await ctx.investidoHoje(inv);
        feito.dinheiro = (inv != null || temCarteira) && cdi != null;
        ir(passo + 1);
      } catch (e) { ctx.avisar(`Não salvou: ${e.message}`); bSeguir.disabled = false; }
    };
  }

  function organizar() {
    corpo.innerHTML = `<div class="bv-ic">${icone('layout-grid', 28)}</div>
      <h2>Do seu jeito</h2>
      <p class="dica">Já vêm categorias e formas de pagamento comuns. Renomeie, tire e crie as suas. O painel se ajusta sozinho.</p>
      <label>Quanto quer guardar por mês <small class="dica">(opcional)</small><input name="meta" inputmode="decimal" placeholder="ex: 500">
        <small class="dica">Vira a meta de investimento dos meses que faltam no ano. Dá pra ajustar mês a mês em Objetivos.</small></label>
      <div class="lst-corpo"></div>`;
    const ed = montarListas(corpo.querySelector('.lst-corpo'));
    bSeguir.onclick = async () => {
      bSeguir.disabled = true;
      const bruto = corpo.querySelector('[name=meta]').value.trim();
      const meta = bruto ? Number(bruto.replace(/[R$\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) : null;
      if (meta != null && !(meta >= 0)) { ctx.avisar('Confira a meta'); bSeguir.disabled = false; return; }
      try {
        if (meta != null) {
          const h = new Date(), ano = h.getFullYear();
          await pedir('/api/plano', 'PUT', { ano, meses: Array.from({ length: 12 - h.getMonth() }, (_, i) => h.getMonth() + 1 + i), meta });
        }
        if (await ed.salvar()) ir(passo + 1); else bSeguir.disabled = false;
      } catch (e) { ctx.avisar(`Não salvou: ${e.message}`); bSeguir.disabled = false; }
    };
  }

  function habitos() {
    corpo.innerHTML = `<div class="bv-ic">${icone('list-check', 28)}</div>
      <h2>Seus hábitos</h2>
      <p class="dica">O app aprende com o uso: cada correção sua vira regra, e salário e contas fixas aparecem aqui sozinhos. Se quiser adiantar, preencha o que já sabe. Nada aqui é obrigatório.</p>
      <div class="hab-corpo"></div>`;
    const ed = montarHabitos(corpo.querySelector('.hab-corpo'));
    bSeguir.onclick = async () => {
      bSeguir.disabled = true;
      if (await ed.salvar()) { feito.habitos = true; ir(passo + 1); } else bSeguir.disabled = false;
    };
  }

  function pronto() {
    bSeguir.disabled = false;
    const item = (ok, txt, dica) => `<li class="${ok ? 'ok' : ''}">${icone(ok ? 'check' : 'circle', 16)}<span>${txt}${dica ? `<small>${dica}</small>` : ''}</span></li>`;
    corpo.innerHTML = `<div class="bv-ic">${icone('confetti', 28)}</div>
      <h2>Tudo pronto${cfg.nome ? `, ${esc(cfg.nome)}` : ''}!</h2>
      <ul class="bv-resumo">
        ${item(feito.voce, 'Seu perfil')}
        ${item(feito.casal || conta.info?.parceiro, 'Conta de casal', feito.casal || conta.info?.parceiro ? '' : 'Dá pra ligar depois em Ajustes → Conta')}
        ${item(feito.historico, 'Histórico importado', feito.historico ? '' : 'Ajustes → Conta → Importar planilha')}
        ${item(feito.bancos, 'Bancos conectados', feito.bancos ? 'O app lê sozinho várias vezes por dia' : 'Ajustes → Conta → Seus bancos')}
        ${item(feito.dinheiro, 'Dinheiro guardado', feito.dinheiro ? '' : 'Ajustes → Dinheiro')}
        ${item(feito.habitos, 'Seus hábitos', feito.habitos ? '' : 'Ajustes → Dinheiro → Seus hábitos')}
      </ul>
      <p class="dica">Dicas: o botão <b>+</b> lança um gasto na hora (dá até por áudio), o de atualizar lê os bancos, e em Ajustes → Ajuda tem um modo demonstração pra ver o app cheio.</p>`;
    bSeguir.onclick = async () => {
      try { await pedir('/api/perfil/boas-vindas', 'POST', { final: true }); perfil.boas_vindas_em = new Date().toISOString(); } catch { /* tenta de novo na próxima */ }
      d.close();
      await ctx.recarregar();
    };
  }

  bVoltar.onclick = () => ir(passo - 1);
  bPular.onclick = () => ir(passo + 1);
  desenhar();
  d.showModal();
}

// ---------- seus hábitos (regras da automação) ----------
const FORMAS = ['Débito', 'Crédito', 'Pix', 'Boleto'];

// editor dentro de qualquer elemento (passo das boas-vindas ou janela dos Ajustes); salvar() devolve true se gravou
export function montarHabitos(el) {
  const cats = ctx.categorias();
  const st = { lugares: [], pessoas: [], fixos: [], salario: null, titular: [], aprendido: null, salEditar: false, abertas: {}, carregado: false };
  const opt = (lista, sel) => [...new Set([...(sel ? [sel] : []), ...lista])].map(c => `<option${c === sel ? ' selected' : ''}>${esc(c)}</option>`).join('');
  const linhaLP = (tipo, x, i) => `<li data-tipo="${tipo}" data-i="${i}">
      <input data-k="texto" value="${esc(x.texto)}" placeholder="${tipo === 'pessoas' ? 'nome como aparece no Pix' : 'como aparece no extrato (vírgula separa)'}" aria-label="Texto no extrato">
      <select data-k="categoria" aria-label="Categoria">${opt(cats, x.categoria || (tipo === 'pessoas' ? 'Outros' : ''))}</select>
      <input data-k="descricao" value="${esc(x.descricao)}" placeholder="${tipo === 'pessoas' ? 'ex: aluguel, diarista, dividir conta' : 'ex: mercado, posto'}" aria-label="Como chamar">
      <button type="button" class="ic-btn" data-tirar aria-label="Tirar">${icone('x', 16)}</button>
      ${x.pergunta ? '<small class="hab-obs">o app pergunta o que foi</small>' : ''}</li>`;
  const linhaF = (x, i) => `<li data-tipo="fixos" data-i="${i}">
      <input data-k="nome" value="${esc(x.nome)}" placeholder="ex: aluguel, internet" aria-label="Nome">
      <input data-k="valor" inputmode="decimal" value="${x.valor ? String(x.valor).replace('.', ',') : ''}" placeholder="cobrado" aria-label="Valor cobrado">
      <input data-k="parte" inputmode="decimal" value="${x.parte != null && x.parte !== x.valor ? String(x.parte).replace('.', ',') : ''}" placeholder="sua parte" aria-label="Sua parte">
      <select data-k="categoria" aria-label="Categoria">${opt(cats, x.categoria || 'Moradia')}</select>
      <select data-k="forma" aria-label="Forma">${opt(FORMAS, x.forma || 'Débito')}</select>
      <input data-k="texto" value="${esc(x.texto || '')}" placeholder="como aparece no extrato (se souber)" aria-label="Texto no extrato" class="hab-largo">
      <label class="hab-chk"><input type="checkbox" data-k="sem_lancar"${x.sem_lancar ? ' checked' : ''}>É de outra pessoa (você paga e recebe de volta): não lançar</label>
      <button type="button" class="ic-btn" data-tirar aria-label="Tirar">${icone('x', 16)}</button></li>`;
  const ler = () => {
    for (const li of el.querySelectorAll('li[data-tipo]')) {
      const x = st[li.dataset.tipo][Number(li.dataset.i)];
      li.querySelectorAll('[data-k]').forEach(i => { x[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.value; });
    }
    const sal = el.querySelector('[data-sal]');
    if (sal) {
      const v = k => sal.querySelector(`[data-s="${k}"]`).value.trim();
      st.salario = v('texto') || v('valor') ? { texto: v('texto'), valor: v('valor'), ate_dia: v('ate_dia'), descricao: v('descricao') } : null;
    }
    st.titular = el.querySelector('[data-titular]')?.value.split(/[,;\n]/).map(t => t.trim()).filter(Boolean) || st.titular;
  };
  let sugestoes = { lugares: [], pessoas: [] };
  const desenhar = () => {
    if (!st.carregado) { el.innerHTML = '<p class="dica">Carregando…</p>'; return; }
    const ja = tipo => st[tipo].flatMap(x => String(x.texto).toUpperCase().split(/\s*,\s*/));
    const chips = tipo => sugestoes[tipo].filter(t => !ja(tipo).some(j => j && t.toUpperCase().includes(j))).slice(0, 12)
      .map(t => `<button type="button" class="hab-chip" data-sug="${tipo}" data-t="${esc(t)}">${icone('plus', 14)}${esc(t)}</button>`).join('');
    const ch = { lugares: chips('lugares'), pessoas: chips('pessoas') };
    // listas grandes ficam recolhidas: a tela mostra o resumo e abre quando a pessoa quer mexer
    const lista = (tipo, linhas, nome, cls = '') => {
      const ul = `<ul class="hab-lista ${cls}">${linhas}</ul>`;
      return st[tipo].length > 3 ? `<details class="hab-mais" data-lista="${tipo}"${st.abertas[tipo] ? ' open' : ''}><summary>Ver ${st[tipo].length} ${nome}</summary>${ul}</details>` : ul;
    };
    const apr = st.aprendido || {}, salAp = !st.salario && !st.salEditar ? apr.salario : null;
    const sl = st.salario || (st.salEditar && apr.salario ? { valor: apr.salario.valor, descricao: apr.salario.descricao } : {});
    const sabe = [
      salAp && `Salário de <b>${ctx.moeda(salAp.valor)}</b>, visto em ${salAp.meses} ${salAp.meses === 1 ? 'mês' : 'meses'}`,
      apr.correcoes?.n && `<b>${apr.correcoes.n}</b> ${apr.correcoes.n === 1 ? 'lugar ou pessoa aprendido' : 'lugares e pessoas aprendidos'} com as suas correções`,
      st.fixos.length && `<b>${st.fixos.length}</b> ${st.fixos.length === 1 ? 'conta fixa' : 'contas fixas'}`,
      apr.gerais && `<b>${apr.gerais}</b> tipos de lugar comuns pra todo mundo (mercado, posto, farmácia, streaming, delivery)`,
    ].filter(Boolean);
    el.innerHTML = `
      ${sabe.length ? `<section class="hab-sabe"><h3>${icone('sparkles', 18)}O que o app já sabe</h3><ul>${sabe.map(t => `<li>${icone('check', 15)}<span>${t}</span></li>`).join('')}</ul>
        ${apr.correcoes?.exemplos?.length ? `<details class="hab-apr"><summary>Ver o que aprendeu</summary><ul>${apr.correcoes.exemplos.map(x => `<li><code>${esc(x.texto)}</code><span>${esc(x.descricao || x.categoria)} · ${esc(x.categoria)}</span></li>`).join('')}</ul>${apr.correcoes.n > apr.correcoes.exemplos.length ? `<p class="dica">e mais ${apr.correcoes.n - apr.correcoes.exemplos.length}</p>` : ''}</details>` : ''}</section>` : ''}
      <section class="hab-sec"><h3>${icone('cash', 18)}Seu salário</h3>
        ${salAp ? `<p class="hab-ok">${icone('check', 16)}<span>O app já reconhece sozinho pelos seus lançamentos.</span><button type="button" class="botao claro peq" data-sal-editar>Ajustar</button></p>` : `<p class="dica">Só precisa se a empresa paga no seu nome e parece transferência.</p>
        <div class="hab-sal" data-sal>
          <input data-s="texto" value="${esc(sl.texto || '')}" placeholder="como aparece no extrato" aria-label="Como aparece">
          <input data-s="valor" inputmode="decimal" value="${sl.valor ? String(sl.valor).replace('.', ',') : ''}" placeholder="valor" aria-label="Valor">
          <input data-s="ate_dia" inputmode="numeric" value="${sl.ate_dia || ''}" placeholder="até o dia" aria-label="Até o dia">
          <input data-s="descricao" value="${esc(sl.descricao || '')}" placeholder="nome (ex: salário)" aria-label="Descrição"></div>`}</section>
      <section class="hab-sec"><h3>${icone('building-store', 18)}Lugares onde você mais gasta</h3>
        <p class="dica">Um pedaço do nome como vem no extrato (ex: GIASSI, POSTO). Vários jeitos? Separe com vírgula.</p>
        ${ch.lugares ? `<p class="dica hab-sug-t">Do seu extrato, ainda sem regra:</p><div class="hab-chips">${ch.lugares}</div>` : ''}
        ${lista('lugares', st.lugares.map((x, i) => linhaLP('lugares', x, i)).join(''), 'lugares')}
        <button type="button" class="botao claro peq" data-mais="lugares">${icone('plus', 16)}Lugar</button></section>
      <section class="hab-sec"><h3>${icone('users', 18)}Pessoas pra quem você faz Pix</h3>
        <p class="dica">Quem você paga sempre: diarista, aluguel, dividir conta.</p>
        ${ch.pessoas ? `<div class="hab-chips">${ch.pessoas}</div>` : ''}
        ${lista('pessoas', st.pessoas.map((x, i) => linhaLP('pessoas', x, i)).join(''), 'pessoas')}
        <button type="button" class="botao claro peq" data-mais="pessoas">${icone('plus', 16)}Pessoa</button></section>
      <section class="hab-sec"><h3>${icone('calendar-due', 18)}Contas fixas todo mês</h3>
        <p class="dica">O app sugere sozinho o que se repete todo mês. Se divide a conta, ponha só a sua parte.</p>
        ${lista('fixos', st.fixos.map(linhaF).join(''), 'contas fixas', 'hab-fixos')}
        <button type="button" class="botao claro peq" data-mais="fixos">${icone('plus', 16)}Conta fixa</button></section>
      <section class="hab-sec"><h3>${icone('id', 18)}Outros nomes seus no banco</h3>
        <p class="dica">MEI ou nome abreviado. Transferência entre contas suas não conta como gasto.</p>
        <input data-titular value="${esc(st.titular.join(', '))}" placeholder="ex: MARIA S SILVA, MARIA DOCES MEI"></section>`;
    el.querySelector('[data-sal-editar]')?.addEventListener('click', () => { ler(); st.salEditar = true; desenhar(); el.querySelector('[data-s="texto"]')?.focus(); });
    el.querySelectorAll('[data-lista]').forEach(dt => dt.addEventListener('toggle', () => { st.abertas[dt.dataset.lista] = dt.open; }));
    el.querySelectorAll('[data-mais]').forEach(b => b.onclick = () => { ler(); const t = b.dataset.mais; st.abertas[t] = true; st[t].push(t === 'fixos' ? { nome: '', valor: '', texto: '' } : { texto: '', categoria: '', descricao: '' }); desenhar(); el.querySelector(`li[data-tipo="${t}"]:last-of-type input`)?.focus(); });
    el.querySelectorAll('[data-tirar]').forEach(b => b.onclick = () => { ler(); const li = b.closest('li'); st[li.dataset.tipo].splice(Number(li.dataset.i), 1); desenhar(); });
    el.querySelectorAll('[data-sug]').forEach(b => b.onclick = () => { ler(); st.abertas[b.dataset.sug] = true; st[b.dataset.sug].push({ texto: b.dataset.t, categoria: b.dataset.sug === 'pessoas' ? 'Outros' : '', descricao: '' }); desenhar(); el.querySelector(`li[data-tipo="${b.dataset.sug}"]:last-of-type [data-k="descricao"]`)?.focus(); });
  };
  (async () => {
    try {
      const h = await pedir('/api/habitos');
      Object.assign(st, h, { carregado: true });
      // sugestões: o que está pra revisar e veio do banco (o texto do extrato é a "chave")
      const ls = (await pedir('/api/lancamentos?base=app')).lancamentos.filter(l => l.revisar && l.origem === 'pluggy' && l.chave);
      const uniq = a => [...new Set(a)];
      sugestoes = { pessoas: uniq(ls.filter(l => /^pix para/i.test(l.descricao)).map(l => l.chave)), lugares: uniq(ls.filter(l => !/^pix para/i.test(l.descricao)).map(l => l.chave)) };
    } catch (e) { st.carregado = true; ctx.avisar(e.message); }
    desenhar();
  })();
  return {
    async salvar() {
      if (!st.carregado) return false;
      ler();
      try {
        const r = await pedir('/api/habitos', 'PUT', { lugares: st.lugares, pessoas: st.pessoas, fixos: st.fixos, titular: st.titular, salario: st.salario });
        ctx.avisar(r.resolvidos ? `Hábitos salvos. ${r.resolvidos} lançamentos pra revisar já se resolveram` : 'Hábitos salvos');
        await ctx.recarregar();
        return true;
      } catch (e) { ctx.avisar(`Não salvou: ${e.message}`); return false; }
    },
  };
}

export function abrirHabitos() {
  const d = janela('dlg-habitos', `<h2>Seus hábitos</h2><p class="dica">O app aprende com o uso. Aqui você adianta ou corrige o que quiser.</p><div class="hab-corpo"></div>
    <div class="acoes"><span class="dir"><button type="button" class="botao claro" data-fechar>Cancelar</button><button type="button" class="botao" data-salvar>Salvar</button></span></div>`);
  d.classList.add('dlg-sup-largo');
  const ed = montarHabitos(d.querySelector('.hab-corpo'));
  d.querySelector('[data-salvar]').onclick = async e => { e.currentTarget.disabled = true; if (await ed.salvar()) d.close(); else e.currentTarget.disabled = false; };
  d.showModal();
}

// ---------- categorias, formas de pagamento e cashback ----------
// cada linha guarda o nome original: renomear muda os lançamentos e as regras junto
export function montarListas(el) {
  const cfg = ctx.api().config || {};
  const PADRAO_FORMAS = ['Pix', 'Débito', 'Crédito', 'Dinheiro', 'Boleto', 'Vale Benefício'];
  const P = { despesas: ctx.categorias(), formas: Array.isArray(cfg.lista_formas) && cfg.lista_formas.length ? cfg.lista_formas : PADRAO_FORMAS };
  let cb = {};
  try { cb = typeof cfg.cashback_formas === 'string' ? JSON.parse(cfg.cashback_formas) : (cfg.cashback_formas || { 'InfinitePay Crédito': 1.5 }); } catch { cb = {}; }
  const st = {
    despesas: (P.despesas || cfg.lista_despesas || []).map(n => ({ orig: n, nome: n })),
    // as listas já vêm do servidor com o que a pessoa usa de verdade (planilha, banco e lançamentos)
    entradas: (cfg.lista_entradas || []).map(n => ({ orig: n, nome: n })),
    formas: (P.formas || cfg.lista_formas || []).map(n => ({ orig: n, nome: n, cb: cb[n] ?? '' })),
  };
  const linha = (tipo, x, i) => `<li data-tipo="${tipo}" data-i="${i}"><input data-k="nome" value="${esc(x.nome)}" maxlength="50" aria-label="Nome">
    ${tipo === 'formas' ? `<span class="lst-cb"><input data-k="cb" inputmode="decimal" value="${esc(String(x.cb ?? '').replace('.', ','))}" placeholder="0" aria-label="Cashback em %"><small>% cashback</small></span>` : ''}
    <button type="button" class="ic-btn peq" data-subir title="Subir" aria-label="Subir"${i ? '' : ' disabled'}>${icone('arrow-up', 15)}</button>
    <button type="button" class="ic-btn peq" data-tirar title="Tirar" aria-label="Tirar">${icone('trash', 15)}</button></li>`;
  const bloco = (tipo, titulo, dica, antes = '') => `<section class="lst-bloco"><h3>${titulo}</h3><p class="dica">${dica}</p>${antes}
    <ul class="lst">${st[tipo].map((x, i) => linha(tipo, x, i)).join('')}</ul>
    <button type="button" class="botao claro peq" data-mais="${tipo}">${icone('plus', 15)} Adicionar</button></section>`;
  const ler = () => el.querySelectorAll('li[data-tipo]').forEach(li => { const x = st[li.dataset.tipo][Number(li.dataset.i)]; x.nome = li.querySelector('[data-k=nome]').value.trim(); const c = li.querySelector('[data-k=cb]'); if (c) x.cb = c.value.trim(); });
  const desenhar = () => {
    el.innerHTML = bloco('despesas', 'Categorias de gasto', 'É assim que o painel separa os gastos. Renomear muda também os lançamentos antigos e as regras.')
      + bloco('entradas', 'Categorias de entrada', 'As do app sempre existem. Abaixo, as suas.', `<div class="lst-fixas">${['Salário', 'Investimento', 'Resgate', 'Rendimentos'].map(n => `<span>${icone('lock', 13)}${n}</span>`).join('')}</div>`)
      + bloco('formas', 'Formas de pagamento', 'Com cashback, o app calcula o quanto volta em cada compra feita com ela.');
    el.querySelectorAll('[data-mais]').forEach(b => b.onclick = () => { ler(); st[b.dataset.mais].push({ orig: null, nome: '', cb: '' }); desenhar(); el.querySelector(`li[data-tipo="${b.dataset.mais}"]:last-of-type input`)?.focus(); });
    el.querySelectorAll('[data-tirar]').forEach(b => b.onclick = () => { ler(); const li = b.closest('li'); st[li.dataset.tipo].splice(Number(li.dataset.i), 1); desenhar(); });
    el.querySelectorAll('[data-subir]').forEach(b => b.onclick = () => { ler(); const li = b.closest('li'), a = st[li.dataset.tipo], i = Number(li.dataset.i); [a[i - 1], a[i]] = [a[i], a[i - 1]]; desenhar(); });
  };
  desenhar();
  return {
    async salvar() {
      ler();
      const nomes = t => st[t].map(x => x.nome).filter(Boolean);
      const renomear = { categoria: {}, forma: {} };
      for (const x of [...st.despesas, ...st.entradas]) if (x.orig && x.nome && x.orig !== x.nome) renomear.categoria[x.orig] = x.nome;
      for (const x of st.formas) if (x.orig && x.nome && x.orig !== x.nome) renomear.forma[x.orig] = x.nome;
      const cashback = Object.fromEntries(st.formas.filter(x => x.nome && x.cb).map(x => [x.nome, x.cb]));
      try {
        await pedir('/api/listas', 'PUT', { despesas: nomes('despesas'), entradas: nomes('entradas'), formas: nomes('formas'), cashback, renomear });
        await ctx.recarregar();
        ctx.avisar('Categorias e formas salvas');
        return true;
      } catch (e) { ctx.avisar(`Não salvou: ${e.message}`); return false; }
    },
  };
}
export function abrirListas() {
  const d = janela('dlg-listas', `<h2>Categorias e formas de pagamento</h2><div class="lst-corpo"></div>
    <div class="acoes"><span class="dir"><button type="button" class="botao claro" data-fechar>Cancelar</button><button type="button" class="botao" data-salvar>Salvar</button></span></div>`);
  d.classList.add('dlg-sup-largo');
  const ed = montarListas(d.querySelector('.lst-corpo'));
  d.querySelector('[data-salvar]').onclick = async e => { e.currentTarget.disabled = true; if (await ed.salvar()) d.close(); else e.currentTarget.disabled = false; };
  d.showModal();
}

// ---------- faixa "falta configurar" no painel ----------
const SETUP = [['voce', 'Seu perfil'], ['historico', 'Histórico'], ['bancos', 'Bancos'], ['dinheiro', 'Dinheiro guardado'], ['habitos', 'Seus hábitos']];
export function desenharFaixaSetup() {
  const el = document.getElementById('faixa-setup');
  if (!el) return;
  const st = ctx.api().perfil?.setup;
  let oculta = '';
  try { oculta = localStorage.getItem('setup-oculto') || ''; } catch { /* sem storage */ }
  const faltam = st ? SETUP.filter(([k]) => !st[k]) : [];
  // escondida por 3 dias quando a pessoa fecha
  if (!st || !faltam.length || demoLigado() || (oculta && Date.now() - Number(oculta) < 3 * 864e5)) { el.hidden = true; return; }
  const feitos = SETUP.length - faltam.length;
  el.hidden = false;
  el.innerHTML = `<div class="fs-txt"><b>Configuração ${feitos} de ${SETUP.length}</b><span>Falta: ${faltam.map(([, n]) => n).join(', ')}</span>
      <i class="fs-barra"><i style="width:${(feitos / SETUP.length * 100).toFixed(0)}%"></i></i></div>
    <button type="button" class="botao peq" data-continuar-setup>Continuar</button>
    <button type="button" class="ic-btn" data-fechar-setup aria-label="Esconder por 3 dias">${icone('x', 16)}</button>`;
  el.querySelector('[data-continuar-setup]').onclick = () => abrirBoasVindas(faltam[0][0]);
  el.querySelector('[data-fechar-setup]').onclick = () => { try { localStorage.setItem('setup-oculto', String(Date.now())); } catch { /* sem storage */ } el.hidden = true; };
}

// ---------- admin ----------
export async function montarAdmin() {
  const el = $('#admin-corpo');
  if (!el) return;
  montarChamadosAdmin();
  el.innerHTML = '<p class="dica">Carregando…</p>';
  let us;
  try { us = (await pedir('/api/admin/usuarios')).usuarios; } catch (e) { el.innerHTML = `<p class="dica">Não carregou: ${esc(e.message)}</p>`; return; }
  const semana = Date.now() - 7 * 864e5;
  const ativos = us.filter(u => u.ultimo_acesso && new Date(u.ultimo_acesso) > semana).length;
  const lim = { chat: 80, audio: 20 };
  let ia = null;
  try { ia = await pedir('/api/admin/ia'); } catch { ia = null; }
  // a cota vira à meia-noite UTC (21h de Brasília): "hoje" é o dia de UTC
  const hojeIa = ia?.dias?.find(d => d.dia === new Date().toISOString().slice(0, 10)) || { neurons: 0, chamadas: 0, cota: 0, modelos: {}, real: null };
  const gasto = d => Math.max(d.neurons || 0, d.real || 0);
  const pctIa = ia ? Math.min(100, Math.round(gasto(hojeIa) / ia.cota * 100)) : 0;
  const acabou = hojeIa.cota || gasto(hojeIa) >= (ia?.cota || 1e9);
  const fonte = hojeIa.real != null && hojeIa.real >= hojeIa.neurons ? `medido pela Cloudflare${hojeIa.medido_em ? ` às ${new Date(hojeIa.medido_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}` : 'estimativa do app';
  const cartaoIa = ia ? `<div class="adm-ia"><div class="adm-ia-topo"><b>IA grátis desde as 21h</b><span>${pctIa}% da cota${acabou ? ' · <span class="erro-txt">acabou</span>' : ''}</span></div>
      <span class="adm-ia-barra"><i style="width:${pctIa}%"></i></span>
      <small title="${esc(fonte)}">${gasto(hojeIa).toLocaleString('pt-BR')} de ${ia.cota.toLocaleString('pt-BR')} neurons · volta às 21h</small>
      ${ia.dias.filter(d => d !== hojeIa).length ? `<small>Dias anteriores: ${ia.dias.filter(d => d !== hojeIa).slice(0, 7).map(d => `${d.dia.slice(8)}/${d.dia.slice(5, 7)} ${Math.min(100, Math.round(gasto(d) / ia.cota * 100))}%`).join(' · ')}</small>` : ''}</div>` : '';
  el.innerHTML = `${cartaoIa}<p class="dica">${us.length} ${us.length === 1 ? 'conta' : 'contas'} · ${ativos} ${ativos === 1 ? 'ativa' : 'ativas'} na semana</p>
    <ul class="adm-lista">${[...us].sort((a, b) => atencao(b) - atencao(a)).map(u => {
      const leu = u.leitura ? (u.leitura.status === 'ok' ? `leu ${quando(u.leitura.quando)}` : `<span class="erro-txt">leitura ${esc(u.leitura.status)}</span>`) : 'sem leitura';
      const lc = u.flags?.limite_chat ?? lim.chat, la = u.flags?.limite_audio ?? lim.audio;
      const sd = u.saude || {};
      const alerta = (u.leitura && u.leitura.status !== 'ok') || sd.saldo_fora || sd.formatos_novos;
      return `<li class="adm-u${u.bloqueado ? ' pausada' : ''}" data-dono="${esc(u.dono)}"><details>
        <summary><span class="adm-u-nome"><b>${esc(u.nome || u.email)}</b><small>${esc(u.email)}</small></span>
          <span class="adm-u-sinais">${u.bloqueado ? '<span class="pill-p">pausada</span>' : ''}${sd.observacao ? '<span class="pill-p obs">observação</span>' : ''}${alerta ? '<i class="ponto" title="precisa de atenção"></i>' : ''}${icone('chevron-down', 16)}</span></summary>
        <div class="adm-num"><span>${u.lancamentos} lançamentos</span><span>${u.bancos} bancos${u.bancos && !u.tem_chave && u.dono !== 'rafael' ? ' (sem chave)' : ''}</span><span>${u.aparelhos} aparelhos</span><span>IA hoje ${u.chat_hoje}/${lc}</span><span>áudio ${u.audio_hoje}/${la}</span></div>
        <div class="adm-num"><span>entrou ${quando(u.criado_em) || '-'}</span><span>último acesso ${quando(u.ultimo_acesso) || '-'}</span><span>${leu}</span>${u.boas_vindas_em ? '' : '<span>boas-vindas pendentes</span>'}</div>
        ${linhaSaude(u.saude)}
        <div class="linha-acao"><button type="button" class="botao claro peq" data-ajustar>Ajustar</button>
          ${u.dono === conta.info?.eu?.dono ? '' : `<button type="button" class="botao claro peq ${u.bloqueado ? '' : 'perigo-claro'}" data-pausar>${u.bloqueado ? 'Reativar' : 'Pausar'}</button>`}</div></details></li>`;
    }).join('')}</ul><div id="adm-formatos"></div>`;
  montarFormatos();
  for (const li of el.querySelectorAll('.adm-u')) {
    const u = us.find(x => x.dono === li.dataset.dono);
    const salvar = async (mud, msg) => {
      try { await pedir(`/api/admin/usuarios/${u.dono}`, 'PUT', { bloqueado: !!u.bloqueado, flags: u.flags || {}, ...mud }); ctx.avisar(msg); montarAdmin(); } catch (e) { ctx.avisar(e.message); }
    };
    const bp = li.querySelector('[data-pausar]');
    if (bp) bp.onclick = async () => {
      if (!u.bloqueado && !(await confirmar({ titulo: `Pausar ${u.nome || u.email}?`, corpo: '<p>A pessoa vê um aviso de conta pausada e para de usar o app e a leitura dos bancos. Nada é apagado.</p>', ok: 'Pausar', perigo: true }))) return;
      salvar({ bloqueado: !u.bloqueado }, u.bloqueado ? 'Conta reativada' : 'Conta pausada');
    };
    li.querySelector('[data-ajustar]').onclick = () => ajustarUsuario(u, salvar);
  }
}

// conta com leitura falhando, saldo que não fecha ou formato novo vem primeiro na lista
const atencao = u => ((u.leitura && u.leitura.status !== 'ok') || u.saude?.saldo_fora || u.saude?.formatos_novos ? 2 : 0) + (u.saude?.observacao ? 1 : 0);

// saúde da leitura de uma conta: quanto entrou sozinho, o que espera revisão, se o saldo acompanha o banco e formatos novos
function linhaSaude(sd) {
  if (!sd || !(sd.total || sd.saldo_fora || sd.formatos_novos || sd.observacao)) return '';
  const auto = sd.total ? Math.round((1 - sd.pendentes / sd.total) * 100) : null;
  const itens = [
    auto != null ? `<span>${auto}% sozinho em 30 dias</span>` : '',
    sd.pendentes ? `<span>${sd.pendentes} pra revisar</span>` : '',
    sd.saldo_fora ? '<span class="erro-txt">saldo não fecha com o extrato há 3 dias ou mais</span>' : sd.dias >= 2 ? '<span>saldo acompanhando o banco</span>' : '',
    sd.formatos_novos ? `<span class="erro-txt">${sd.formatos_novos} ${sd.formatos_novos === 1 ? 'formato novo' : 'formatos novos'}</span>` : '',
  ].filter(Boolean);
  return `<div class="adm-num adm-saude">${itens.join('')}</div>`;
}

// formatos de transação de cada banco, agrupados e recolhidos; o novo ganha um ponto
async function montarFormatos() {
  const el = document.getElementById('adm-formatos');
  if (!el) return;
  let f;
  try { f = await pedir('/api/admin/formatos'); } catch { el.innerHTML = ''; return; }
  const bancos = new Map();
  for (const x of f.formatos) (bancos.get(x.instituicao) || bancos.set(x.instituicao, []).get(x.instituicao)).push(x);
  const item = x => `<li${x.novo ? ' class="novo"' : ''}><code>${esc(x.exemplo.description || '(sem descrição)')}</code>
    <small>${x.cartao ? 'cartão' : 'conta'} · ${x.exemplo.amount < 0 ? 'saída' : 'entrada'} → ${esc(x.decisao || '?')}</small></li>`;
  el.innerHTML = `<details class="adm-formatos"><summary><b>Formatos dos bancos</b><small>${f.total} · ${f.novos} ${f.novos === 1 ? 'novo' : 'novos'}</small>${icone('chevron-down', 16)}</summary>
    ${[...bancos].map(([b, xs]) => { const n = xs.filter(x => x.novo).length; return `<details class="adm-fmt-banco"><summary>${esc(b)} <small>${xs.length}${n ? ` · ${n} ${n === 1 ? 'novo' : 'novos'}` : ''}</small></summary><ul class="adm-fmt">${xs.map(item).join('')}</ul></details>`; }).join('') || '<p class="dica">Nenhum ainda.</p>'}</details>`;
}

function ajustarUsuario(u, salvar) {
  const f = { ...(u.flags || {}) };
  const extras = { ...f }; delete extras.limite_chat; delete extras.limite_audio; delete extras.aviso; delete extras.esconder;
  const d = janela('dlg-adm', `<h2>${esc(u.nome || u.email)}</h2>
    <p class="dica">Vale só pra essa conta. O resto do app continua igual pra todo mundo.</p>
    <label>Mensagens de IA por dia <input name="limite_chat" inputmode="numeric" placeholder="80" value="${f.limite_chat ?? ''}"></label>
    <label>Áudios por dia <input name="limite_audio" inputmode="numeric" placeholder="20" value="${f.limite_audio ?? ''}"></label>
    <label>Cartões do painel escondidos <input name="esconder" placeholder="ex: fgts, cartoes" value="${esc((f.esconder || []).join(', '))}">
      <small class="dica">IDs dos cartões do painel, separados por vírgula</small></label>
    <label>Recado pra pessoa <textarea name="aviso" rows="2" maxlength="300" placeholder="aparece uma vez quando ela abrir o app">${esc(f.aviso || '')}</textarea></label>
    <label>Outros ajustes (JSON) <textarea name="extras" rows="3" spellcheck="false">${esc(Object.keys(extras).length ? JSON.stringify(extras, null, 1) : '')}</textarea></label>
    <p class="dica erro-txt" data-erro hidden></p>
    <div class="acoes"><span class="dir"><button type="button" class="botao claro" data-fechar>Cancelar</button><button type="button" class="botao" data-salvar>Salvar</button></span></div>`);
  d.querySelector('[data-salvar]').onclick = () => {
    const v = n => d.querySelector(`[name="${n}"]`).value.trim();
    let novo;
    try { novo = v('extras') ? JSON.parse(v('extras')) : {}; } catch { const e = d.querySelector('[data-erro]'); e.textContent = 'O JSON de outros ajustes não está válido'; e.hidden = false; return; }
    for (const k of ['limite_chat', 'limite_audio']) if (v(k) !== '' && Number.isFinite(Number(v(k)))) novo[k] = Math.max(0, Math.round(Number(v(k))));
    if (v('aviso')) novo.aviso = v('aviso');
    const esc2 = v('esconder').split(/[\s,;]+/).filter(Boolean);
    if (esc2.length) novo.esconder = esc2;
    d.close();
    salvar({ flags: novo }, 'Ajustes salvos');
  };
  d.showModal();
}
