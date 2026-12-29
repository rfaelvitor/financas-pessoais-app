// suporte: chamados com texto revisado pela IA e anonimizado antes de chegar no admin.
// O original fica cifrado e só volta pra dona do chamado. Dados da conta só com permissão dela, por 24h, e cada olhada fica registrada
import { cifrar, decifrar, contarUso } from './publico.js';
import { rodarIa } from './automacao/chat.js';
import { avisar } from './push.js';

const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const agora = () => new Date().toISOString();
const TIPOS = { bug: 'Algo não funciona', dado: 'Lançamento ou valor errado', duvida: 'Dúvida', ideia: 'Sugestão' };
const STATUS = new Set(['aberto', 'andamento', 'precisa_voce', 'resolvido', 'fechado']);
const CAMPOS_MUDA = new Set(['categoria', 'forma', 'tipo', 'data', 'valor', 'descricao', 'apagar', 'outro']);
// o que o admin pode ver da correção pedida; valor e descrição novos ficam escondidos
const VISIVEL = new Set(['categoria', 'forma', 'tipo', 'data', 'apagar']);
const ACESSO_HORAS = 24;
const LIMITE_DIA = 40;

// ---------- anonimizar ----------
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const normal = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// troca por etiquetas tudo que identifica a pessoa ou o dinheiro dela; o mesmo valor sempre vira a mesma etiqueta
export function redigir(texto, sensiveis = []) {
  let t = String(texto || '');
  const etiquetas = new Map();
  const cont = {};
  const tag = (tipo, original) => {
    const k = `${tipo}|${normal(original).replace(/\s+/g, ' ').trim()}`;
    if (!etiquetas.has(k)) { cont[tipo] = (cont[tipo] || 0) + 1; etiquetas.set(k, `[${tipo}_${cont[tipo]}]`); }
    return etiquetas.get(k);
  };
  t = t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, m => tag('EMAIL', m));
  t = t.replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, m => tag('DOCUMENTO', m));
  t = t.replace(/\b(?:\d{4}[ .-]?){3}\d{4}\b/g, m => tag('CARTAO', m));
  t = t.replace(/(?:\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}-?\d{4}\b/g, m => (m.replace(/\D/g, '').length >= 10 ? tag('TELEFONE', m) : m));
  // textos conhecidos da conta (descrições anexadas, nomes) antes dos números, pra não picotar
  const lista = [...new Set(sensiveis.map(s => String(s || '').trim()).filter(s => s.length >= 3))].sort((a, b) => b.length - a.length);
  for (const s of lista) t = t.replace(new RegExp(escRe(s), 'gi'), m => tag('TEXTO', m));
  // dinheiro: com R$, com centavos ou número grande solto (datas, parcelas e anos ficam)
  t = t.replace(/R\$\s*-?\d[\d.]*(?:,\d{1,2})?/gi, m => tag('VALOR', m));
  t = t.replace(/(?<![\d/[_])\d{1,3}(?:\.\d{3})*,\d{2}(?![\d/])/g, m => tag('VALOR', m));
  t = t.replace(/(?<![\d/.,:[_])(?!(?:19|20)\d{2}\b)\d{3,}(?![\d/%:_])/g, m => tag('VALOR', m));
  return t;
}

// descrições da própria conta que aparecem no texto (lojas, pessoas, lugares que ela já lançou)
async function citados(env, dono, textos) {
  // tudo vira palavras separadas por espaço: a busca fica um includes simples, barato pro limite de CPU
  const so = t => ` ${normal(t).replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const alvo = so(textos.join(' '));
  if (!alvo.trim()) return [];
  const q = await env.DB.prepare("SELECT DISTINCT descricao FROM lancamentos WHERE dono = ? AND descricao IS NOT NULL AND LENGTH(descricao) >= 4 LIMIT 8000").bind(dono).all();
  const achou = new Set();
  for (const { descricao } of q.results) {
    // tira o "(2/12)" e o " - fixo" do fim pra achar a parte que a pessoa escreve
    for (const parte of new Set([descricao, descricao.replace(/\s*\(\d+\/\d+\)$/, '').replace(/\s+-\s+.*$/, '')])) {
      const n = so(parte);
      if (n.length >= 6 && alvo.includes(n)) achou.add(parte.trim());
    }
  }
  return [...achou];
}

async function sensiveisDe(env, dono, lancs = []) {
  const cfg = await env.DB.prepare("SELECT valor FROM config WHERE dono = ? AND chave IN ('nome', 'nome_completo')").bind(dono).all();
  const nomes = cfg.results.flatMap(r => [r.valor, ...String(r.valor || '').split(/\s+/).filter(p => p.length >= 4)]);
  const parc = await env.DB.prepare(`SELECT c.valor FROM vinculos v JOIN config c ON c.dono = CASE WHEN v.dono_a = ? THEN v.dono_b ELSE v.dono_a END AND c.chave = 'nome'
    WHERE (v.dono_a = ? OR v.dono_b = ?) AND v.status = 'aceito'`).bind(dono, dono, dono).all().catch(() => ({ results: [] }));
  return [...nomes, ...parc.results.map(r => r.valor), ...lancs.map(l => l.descricao)];
}

async function lancamentosDe(env, dono, ids) {
  const ok = ids.map(Number).filter(Number.isInteger).slice(0, 20);
  if (!ok.length) return [];
  const q = await env.DB.prepare(`SELECT id, data, categoria, tipo, forma, descricao, valor, base FROM lancamentos WHERE dono = ? AND id IN (${ok.map(() => '?').join(',')})`).bind(dono, ...ok).all();
  return q.results;
}

function limparRefs(refs) {
  return (Array.isArray(refs) ? refs : []).slice(0, 20).map(r => ({ id: Number(r.id), campo: CAMPOS_MUDA.has(r.campo) ? r.campo : 'outro', novo: String(r.novo ?? '').slice(0, 120) })).filter(r => Number.isInteger(r.id));
}

// ---------- IA: revisar o texto ----------
const SISTEMA = `Você ajuda a escrever chamados de suporte de um app de finanças pessoais em português do Brasil.
O app tem: Painel (saldo, cartões de crédito, investimentos, receitas e despesas), Objetivos, Lançamentos (lista, filtros, revisar), Ajustes, Chat por texto e áudio, conta de casal, avisos no celular.
Os bancos são lidos sozinhos pelo Pluggy Passport (antigo Meu Pluggy); pra saldo na hora, no topo do painel tem o botão "Atualizar saldo", que abre o Pluggy Passport: lá é só tocar em Atualizar no banco e voltar pro app; compras de cartão viram lançamentos, inclusive pendentes; dá pra importar planilha; tem contas fixas, previsão do mês e simulador.
Quem vai resolver é um desenvolvedor (com ajuda de outra IA) que NÃO pode ver os dados da pessoa.
Responda SÓ com JSON: {"titulo": "...", "claro": "...", "perguntas": ["..."], "sensiveis": ["..."]}
- titulo: até 60 caracteres, objetivo.
- claro: reescreva o problema em 2 a 6 frases curtas e claras: o que a pessoa fez, o que esperava, o que aconteceu, em que tela, e qual correção ela quer. Mantenha os fatos e números que ela deu, não invente nada.
- perguntas: no máximo 3, só o que falta de essencial pra reproduzir ou corrigir (tela, quando começou, se acontece sempre, celular ou computador). Lista vazia se já dá pra agir.
- sensiveis: copie exatamente, como aparecem no texto, nomes de pessoas, lojas, empresas, estabelecimentos, endereços e qualquer coisa que identifique a pessoa. Não inclua nomes de bancos, telas do app ou categorias genéricas.`;

// título de reserva quando a IA não responde: a primeira frase, cortada numa palavra
const curto = t => { const f = String(t).split(/[.!?\n]/)[0].trim(); return f.length <= 60 ? f : `${f.slice(0, 58).replace(/\s+\S*$/, '')}…`; };

function lerJson(txt) {
  const m = String(txt || '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

async function revisar(env, dono, c) {
  const texto = String(c.texto || '').trim().slice(0, 3000);
  if (texto.length < 8) return json({ erro: 'Conte um pouco mais do que aconteceu.' }, 400);
  const tipo = TIPOS[c.tipo] ? c.tipo : 'bug';
  const refs = limparRefs(c.refs);
  const lancs = await lancamentosDe(env, dono, refs.map(r => r.id));
  const respostas = (Array.isArray(c.respostas) ? c.respostas : []).filter(r => r?.p && r?.r).slice(0, 6);
  const anexos = refs.map((r, i) => {
    const l = lancs.find(x => x.id === r.id);
    return l ? `Lançamento anexado ${i + 1}: ${l.data}, ${l.descricao}, R$ ${l.valor}, ${l.categoria}, ${l.tipo}, ${l.forma}. Correção pedida: ${r.campo}${r.novo ? ` → ${r.novo}` : ''}` : '';
  }).filter(Boolean).join('\n');
  const usuario = `Tipo: ${TIPOS[tipo]}\nTexto da pessoa: ${texto}${anexos ? `\n${anexos}` : ''}${respostas.length ? `\nRespostas às perguntas:\n${respostas.map(r => `- ${r.p} ${r.r}`).join('\n')}` : ''}`;
  let ia = null;
  try { ia = lerJson(await rodarIa(env, [{ role: 'system', content: SISTEMA }, { role: 'user', content: usuario }], 700, { forte: true })); } catch { /* sem IA, segue com o texto dela */ }
  const claro = String(ia?.claro || [texto, ...respostas.map(r => `${r.p} ${r.r}`)].join('\n')).slice(0, 3000);
  const titulo = String(ia?.titulo || curto(texto)).slice(0, 80);
  const perguntas = respostas.length >= 3 ? [] : (Array.isArray(ia?.perguntas) ? ia.perguntas : []).map(String).filter(p => p.length > 5).slice(0, 3);
  const extras = [...(Array.isArray(ia?.sensiveis) ? ia.sensiveis.map(String).filter(x => x.length >= 3 && x.length <= 80) : []), ...(await citados(env, dono, [texto, claro, ...respostas.map(r => r.r)]))];
  const sens = [...(await sensiveisDe(env, dono, lancs)), ...extras];
  return json({ tipo, titulo, claro, perguntas, extras: [...new Set(extras)].slice(0, 40), anon: { titulo: redigir(titulo, sens), texto: redigir(claro, sens) }, ia: !!ia });
}

// ---------- chamado ----------
const admins = env => ['rafael', ...String(env.ADMINS || '').split(',').map(s => s.trim()).filter(Boolean)];
export async function avisarAdmins(env, chave, titulo, texto, url) {
  for (const a of admins(env)) await avisar(env, a, { tipo: 'suporte', chave: `${chave}-${a}`, titulo, texto, url }).catch(() => {});
}

function refsPraAdmin(refs) {
  return (refs || []).map((r, i) => ({ n: i + 1, id: r.id, campo: r.campo, novo: VISIVEL.has(r.campo) ? (r.campo === 'apagar' ? '' : r.novo) : (r.novo || r.novo_cif ? 'oculto' : ''), aplicado_em: r.aplicado_em || null }));
}

async function criar(env, dono, c) {
  const tipo = TIPOS[c.tipo] ? c.tipo : 'bug';
  const claro = String(c.claro || c.texto || '').trim().slice(0, 3000);
  if (claro.length < 8) return json({ erro: 'Descreva o problema antes de enviar.' }, 400);
  const refs = limparRefs(c.refs);
  const lancs = await lancamentosDe(env, dono, refs.map(r => r.id));
  if (lancs.length !== new Set(refs.map(r => r.id)).size) return json({ erro: 'Algum lançamento anexado não é da sua conta.' }, 400);
  // anonimiza de novo aqui: o servidor não confia no que veio do aparelho (os extras só aumentam o que é escondido)
  const extras = (Array.isArray(c.extras) ? c.extras : []).map(String).filter(x => x.length >= 3 && x.length <= 80).slice(0, 40);
  const sens = [...(await sensiveisDe(env, dono, lancs)), ...extras, ...(await citados(env, dono, [claro, String(c.titulo || '')]))];
  const tituloClaro = String(c.titulo || curto(claro)).slice(0, 80);
  const titulo = redigir(tituloClaro, sens);
  const texto = redigir(claro, sens);
  const ctx = c.contexto && typeof c.contexto === 'object' ? Object.fromEntries(Object.entries(c.contexto).slice(0, 12).map(([k, v]) => [String(k).slice(0, 20), String(v).slice(0, 120)])) : {};
  const refsCif = await Promise.all(refs.map(async r => ({ id: r.id, campo: r.campo, novo: VISIVEL.has(r.campo) ? r.novo : '', novo_cif: r.novo && !VISIVEL.has(r.campo) ? await cifrar(env, r.novo) : null })));
  const quando = agora();
  const r = await env.DB.prepare(`INSERT INTO chamados (dono, tipo, titulo, texto, original, refs, contexto, status, criado_em, atualizado_em, visto_dono_em)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'aberto', ?, ?, ?) RETURNING id`).bind(dono, tipo, titulo, texto, await cifrar(env, { texto: String(c.texto || '').slice(0, 3000), claro, titulo: tituloClaro }), JSON.stringify(refsCif), JSON.stringify(ctx), quando, quando, quando).first();
  await avisarAdmins(env, `chamado-${r.id}`, `Chamado #${r.id}: ${TIPOS[tipo]}`, titulo, '/#admin-suporte');
  return json({ ok: true, id: r.id }, 201);
}

async function chamadoDe(env, id, dono) {
  const c = await env.DB.prepare(`SELECT * FROM chamados WHERE id = ?${dono ? ' AND dono = ?' : ''}`).bind(...(dono ? [id, dono] : [id])).first();
  if (c) c.refs = JSON.parse(c.refs || '[]');
  return c;
}
const acessoAtivo = c => !!c.acesso_ate && c.acesso_ate > agora();

async function mensagem(env, c, autor, textoClaro, sens) {
  const t = String(textoClaro || '').trim().slice(0, 2000);
  if (!t) return null;
  const quando = agora();
  const anon = autor === 'usuario' ? redigir(t, sens) : t;
  const original = autor === 'usuario' && anon !== t ? await cifrar(env, t) : null;
  const r = await env.DB.prepare('INSERT INTO chamado_msgs (chamado_id, dono, autor, texto, original, criado_em) VALUES (?, ?, ?, ?, ?, ?) RETURNING id').bind(c.id, c.dono, autor, anon, original, quando).first();
  return r.id;
}

async function detalheDono(env, c) {
  const [msgs, acessos, lancs] = await Promise.all([
    env.DB.prepare('SELECT id, autor, texto, original, criado_em FROM chamado_msgs WHERE chamado_id = ? ORDER BY id').bind(c.id).all(),
    env.DB.prepare('SELECT o_que, quando FROM suporte_acessos WHERE chamado_id = ? AND dono = ? ORDER BY id DESC').bind(c.id, c.dono).all(),
    lancamentosDe(env, c.dono, c.refs.map(r => r.id)),
  ]);
  let orig = {};
  try { orig = c.original ? await decifrar(env, c.original) : {}; } catch { /* chave trocada */ }
  const refs = await Promise.all(c.refs.map(async r => {
    let novo = r.novo;
    if (r.novo_cif) { try { novo = await decifrar(env, r.novo_cif); } catch { novo = ''; } }
    return { id: r.id, campo: r.campo, novo, aplicado_em: r.aplicado_em || null, lanc: lancs.find(l => l.id === r.id) || null };
  }));
  const ms = await Promise.all(msgs.results.map(async m => {
    let texto = m.texto;
    if (m.original) { try { texto = await decifrar(env, m.original); } catch { /* fica o anonimizado */ } }
    return { id: m.id, autor: m.autor, texto, criado_em: m.criado_em };
  }));
  return {
    id: c.id, tipo: c.tipo, titulo: orig.titulo || c.titulo, anon_titulo: c.titulo, status: c.status, criado_em: c.criado_em, atualizado_em: c.atualizado_em,
    claro: orig.claro || '', escrito: orig.texto || '', anon: c.texto, refs, msgs: ms, acessos: acessos.results,
    acesso: { pedido_em: c.acesso_pedido_em, motivo: c.acesso_motivo, ate: acessoAtivo(c) ? c.acesso_ate : null },
  };
}

// ---------- rotas ----------
// editar: (dono, id, metodo, corpo) => Response, a mesma regra de edição de lançamento do app
export async function rotasSuporte(req, env, url, { eu, perfil, admin, editar }) {
  const p = url.pathname, m = req.method;
  if (!p.startsWith('/api/suporte') && !p.startsWith('/api/admin/chamados')) return null;
  const corpo = m === 'POST' || m === 'PUT' ? await req.json().catch(() => ({})) : {};

  if (p.startsWith('/api/suporte')) {
    if (m === 'POST' && (p === '/api/suporte/revisar' || p === '/api/suporte')) {
      const barrado = await contarUso(env, { ...perfil, flags: { ...perfil.flags, limite_suporte: perfil.flags?.limite_suporte ?? LIMITE_DIA } }, 'suporte', admin);
      if (barrado) return json({ erro: 'Muitos envios hoje. Tente de novo amanhã.' }, 429);
      return p === '/api/suporte/revisar' ? revisar(env, eu, corpo) : criar(env, eu, corpo);
    }
    if (p === '/api/suporte' && m === 'GET') {
      const q = await env.DB.prepare(`SELECT c.id, c.tipo, c.titulo, c.original, c.status, c.criado_em, c.atualizado_em, c.visto_dono_em, c.acesso_pedido_em, c.acesso_ate,
          (SELECT autor || '|' || texto FROM chamado_msgs WHERE chamado_id = c.id AND autor = 'admin' ORDER BY id DESC LIMIT 1) AS resposta
        FROM chamados c WHERE c.dono = ? ORDER BY CASE WHEN c.status = 'fechado' THEN 1 ELSE 0 END, c.atualizado_em DESC LIMIT 50`).bind(eu).all();
      // a dona vê o próprio título, não o anonimizado; da conversa, só a última resposta do Rafael
      for (const c of q.results) {
        try { c.titulo = (await decifrar(env, c.original)).titulo || c.titulo; } catch { /* fica o anonimizado */ }
        delete c.original;
        c.resposta = c.resposta ? c.resposta.slice(6, 140) : null;
      }
      return json({ chamados: q.results.map(c => ({ ...c, novo: !!c.visto_dono_em && c.atualizado_em > c.visto_dono_em, pede_acesso: !!c.acesso_pedido_em && !c.acesso_ate && c.status !== 'fechado' })) });
    }
    const mm = p.match(/^\/api\/suporte\/(\d+)(?:\/(msg|acesso|fechar|resolveu|reabrir))?$/);
    if (!mm) return json({ erro: 'não encontrado' }, 404);
    const c = await chamadoDe(env, Number(mm[1]), eu);
    if (!c) return json({ erro: 'chamado não encontrado' }, 404);
    if (!mm[2] && m === 'GET') {
      await env.DB.prepare('UPDATE chamados SET visto_dono_em = ? WHERE id = ?').bind(agora(), c.id).run();
      return json(await detalheDono(env, c));
    }
    if (mm[2] === 'msg' && m === 'POST') {
      const sensMsg = [...(await sensiveisDe(env, eu, await lancamentosDe(env, eu, c.refs.map(r => r.id)))), ...(await citados(env, eu, [String(corpo.texto || '')]))];
      const id = await mensagem(env, c, 'usuario', corpo.texto, sensMsg);
      if (!id) return json({ erro: 'mensagem vazia' }, 400);
      const status = ['resolvido', 'precisa_voce'].includes(c.status) ? 'aberto' : c.status;
      await env.DB.prepare('UPDATE chamados SET atualizado_em = ?, visto_dono_em = ?, status = ? WHERE id = ?').bind(agora(), agora(), status, c.id).run();
      await avisarAdmins(env, `chamado-msg-${id}`, `Chamado #${c.id}: nova mensagem`, c.titulo, '/#admin-suporte');
      return json({ ok: true });
    }
    if (mm[2] === 'acesso' && m === 'POST') {
      const permitir = !!corpo.permitir;
      const ate = permitir ? new Date(Date.now() + ACESSO_HORAS * 3600000).toISOString() : null;
      await env.DB.prepare('UPDATE chamados SET acesso_ate = ?, acesso_pedido_em = CASE WHEN ? THEN acesso_pedido_em ELSE NULL END, status = ?, atualizado_em = ?, visto_dono_em = ? WHERE id = ?')
        .bind(ate, permitir ? 1 : 0, 'andamento', agora(), agora(), c.id).run();
      await mensagem(env, c, 'sistema', permitir ? `Acesso aos dados anexados liberado por ${ACESSO_HORAS} horas.` : 'Acesso aos dados recusado ou encerrado.');
      await avisarAdmins(env, `chamado-acesso-${c.id}-${Date.now()}`, `Chamado #${c.id}`, permitir ? 'Acesso liberado por 24h' : 'Acesso recusado', '/#admin-suporte');
      return json({ ok: true, ate });
    }
    // depois do "resolvido": a pessoa confirma (encerra) ou diz que não resolveu (volta pra fila)
    if (mm[2] === 'resolveu' && m === 'POST') {
      if (c.status !== 'resolvido') return json({ erro: 'o chamado não está como resolvido' }, 409);
      if (corpo.sim) {
        await env.DB.prepare("UPDATE chamados SET status = 'fechado', acesso_ate = NULL, atualizado_em = ?, visto_dono_em = ? WHERE id = ?").bind(agora(), agora(), c.id).run();
        await mensagem(env, c, 'sistema', 'Você confirmou que resolveu. Chamado encerrado.');
        await avisarAdmins(env, `chamado-ok-${c.id}`, `Chamado #${c.id}`, 'Confirmado como resolvido', '/#admin-suporte');
      } else {
        await env.DB.prepare("UPDATE chamados SET status = 'aberto', atualizado_em = ?, visto_dono_em = ? WHERE id = ?").bind(agora(), agora(), c.id).run();
        await mensagem(env, c, 'sistema', 'Você disse que ainda não resolveu. Chamado reaberto.');
        if (String(corpo.texto || '').trim()) {
          const sensMsg = [...(await sensiveisDe(env, eu, await lancamentosDe(env, eu, c.refs.map(r => r.id)))), ...(await citados(env, eu, [String(corpo.texto)]))];
          await mensagem(env, c, 'usuario', corpo.texto, sensMsg);
        }
        await avisarAdmins(env, `chamado-nao-${c.id}-${Date.now()}`, `Chamado #${c.id}: ainda não resolveu`, c.titulo, '/#admin-suporte');
      }
      return json({ ok: true });
    }
    if (mm[2] === 'reabrir' && m === 'POST') {
      if (c.status !== 'fechado') return json({ erro: 'o chamado já está aberto' }, 409);
      if (Date.now() - new Date(c.atualizado_em).getTime() > 30 * 864e5) return json({ erro: 'Esse chamado é antigo. Abra um novo.' }, 409);
      await env.DB.prepare("UPDATE chamados SET status = 'aberto', atualizado_em = ?, visto_dono_em = ? WHERE id = ?").bind(agora(), agora(), c.id).run();
      await mensagem(env, c, 'sistema', 'Reaberto por você.');
      await avisarAdmins(env, `chamado-reab-${c.id}-${Date.now()}`, `Chamado #${c.id} reaberto`, c.titulo, '/#admin-suporte');
      return json({ ok: true });
    }
    if (mm[2] === 'fechar' && m === 'POST') {
      await env.DB.prepare("UPDATE chamados SET status = 'fechado', acesso_ate = NULL, atualizado_em = ?, visto_dono_em = ? WHERE id = ?").bind(agora(), agora(), c.id).run();
      await mensagem(env, c, 'sistema', 'Chamado encerrado por você.');
      return json({ ok: true });
    }
    return json({ erro: 'não encontrado' }, 404);
  }

  // ---------- admin ----------
  if (!admin) return json({ erro: 'só o administrador' }, 403);
  if (p === '/api/admin/chamados' && m === 'GET') {
    const q = await env.DB.prepare(`SELECT c.id, c.dono, c.tipo, c.titulo, c.texto, c.refs, c.contexto, c.status, c.acesso_pedido_em, c.acesso_motivo, c.acesso_ate, c.criado_em, c.atualizado_em, c.visto_admin_em,
        (SELECT valor FROM config WHERE dono = c.dono AND chave = 'nome') AS nome
      FROM chamados c ORDER BY CASE WHEN c.status IN ('resolvido', 'fechado') THEN 1 ELSE 0 END, c.atualizado_em DESC LIMIT 100`).all();
    const ids = q.results.map(c => c.id);
    const msgs = ids.length ? (await env.DB.prepare(`SELECT chamado_id, autor, texto, criado_em FROM chamado_msgs WHERE chamado_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).bind(...ids).all()).results : [];
    return json({ chamados: q.results.map(c => ({
      ...c, refs: refsPraAdmin(JSON.parse(c.refs || '[]')), contexto: JSON.parse(c.contexto || '{}'), acesso_ativo: acessoAtivo(c),
      novo: !c.visto_admin_em || c.atualizado_em > c.visto_admin_em, msgs: msgs.filter(x => x.chamado_id === c.id),
      // a vez é sua quando a pessoa falou por último (ou ninguém respondeu ainda)
      sua_vez: !['resolvido', 'fechado'].includes(c.status) && (msgs.filter(x => x.chamado_id === c.id && x.autor !== 'sistema').pop()?.autor || 'usuario') === 'usuario',
    })) });
  }
  const ma = p.match(/^\/api\/admin\/chamados\/(\d+)\/(msg|status|pedir-acesso|dados|aplicar|visto)$/);
  if (!ma) return json({ erro: 'não encontrado' }, 404);
  const c = await chamadoDe(env, Number(ma[1]));
  if (!c) return json({ erro: 'chamado não encontrado' }, 404);
  const acao = ma[2];
  const notificar = (texto, chave) => avisar(env, c.dono, { tipo: 'suporte', chave, titulo: `Suporte: ${c.titulo.slice(0, 40)}`, texto, url: `/#suporte-${c.id}` }).catch(() => {});

  if (acao === 'visto' && m === 'POST') { await env.DB.prepare('UPDATE chamados SET visto_admin_em = ? WHERE id = ?').bind(agora(), c.id).run(); return json({ ok: true }); }
  if (acao === 'msg' && m === 'POST') {
    const id = await mensagem(env, c, 'admin', corpo.texto);
    if (!id) return json({ erro: 'mensagem vazia' }, 400);
    const status = STATUS.has(corpo.status) ? corpo.status : (c.status === 'aberto' ? 'andamento' : c.status);
    const fecha = ['resolvido', 'fechado'].includes(status) && status !== c.status;
    await env.DB.prepare(`UPDATE chamados SET status = ?, atualizado_em = ?, visto_admin_em = ?${fecha ? ', acesso_ate = NULL' : ''} WHERE id = ?`).bind(status, agora(), agora(), c.id).run();
    if (fecha) await mensagem(env, c, 'sistema', status === 'resolvido' ? 'Marcado como resolvido. Confirme aqui se ficou certo.' : 'Chamado encerrado.');
    await notificar(status === 'resolvido' && fecha ? 'Seu chamado foi resolvido. Confirma pra gente?' : 'Nova resposta no seu chamado', `chamado-resp-${id}`);
    return json({ ok: true });
  }
  if (acao === 'status' && m === 'POST') {
    if (!STATUS.has(corpo.status)) return json({ erro: 'status inválido' }, 400);
    const fecha = ['resolvido', 'fechado'].includes(corpo.status);
    await env.DB.prepare(`UPDATE chamados SET status = ?, atualizado_em = ?, visto_admin_em = ?${fecha ? ', acesso_ate = NULL' : ''} WHERE id = ?`).bind(corpo.status, agora(), agora(), c.id).run();
    await mensagem(env, c, 'sistema', { andamento: 'Em andamento.', resolvido: 'Marcado como resolvido. Confirme aqui se ficou certo.', fechado: 'Chamado encerrado.', aberto: 'Reaberto.', precisa_voce: 'Precisa de uma resposta sua.' }[corpo.status]);
    if (corpo.status === 'resolvido') await notificar('Seu chamado foi resolvido. Confirma pra gente?', `chamado-ok-${c.id}-${Date.now()}`);
    return json({ ok: true });
  }
  if (acao === 'pedir-acesso' && m === 'POST') {
    const motivo = String(corpo.motivo || '').trim().slice(0, 300) || 'Pra conferir os lançamentos anexados.';
    await env.DB.prepare("UPDATE chamados SET acesso_pedido_em = ?, acesso_motivo = ?, status = 'precisa_voce', atualizado_em = ?, visto_admin_em = ? WHERE id = ?").bind(agora(), motivo, agora(), agora(), c.id).run();
    await mensagem(env, c, 'sistema', `Pedido de acesso aos dados anexados por ${ACESSO_HORAS} horas: ${motivo}`);
    await notificar('Pedido de acesso aos dados anexados', `chamado-pede-${c.id}-${Date.now()}`);
    return json({ ok: true });
  }
  if (acao === 'dados' && m === 'GET') {
    if (!acessoAtivo(c)) return json({ erro: 'Sem permissão da pessoa. Peça acesso no chamado.' }, 403);
    const lancs = await lancamentosDe(env, c.dono, c.refs.map(r => r.id));
    await env.DB.prepare('INSERT INTO suporte_acessos (dono, chamado_id, quem, o_que, quando) VALUES (?, ?, ?, ?, ?)').bind(c.dono, c.id, eu, `viu os ${lancs.length} lançamentos anexados`, agora()).run();
    const refs = await Promise.all(c.refs.map(async r => {
      let novo = r.novo;
      if (r.novo_cif) { try { novo = await decifrar(env, r.novo_cif); } catch { novo = ''; } }
      return { ...r, novo_cif: undefined, novo, lanc: lancs.find(l => l.id === r.id) || null };
    }));
    let orig = {};
    try { orig = c.original ? await decifrar(env, c.original) : {}; } catch { /* sem original */ }
    return json({ refs, claro: orig.claro || '', ate: c.acesso_ate });
  }
  if (acao === 'aplicar' && m === 'POST') {
    const i = Number(corpo.i);
    const r = c.refs[i];
    if (!r) return json({ erro: 'correção não encontrada' }, 404);
    if (r.aplicado_em) return json({ erro: 'já aplicada' }, 409);
    let novo = r.novo;
    if (r.novo_cif) { try { novo = await decifrar(env, r.novo_cif); } catch { return json({ erro: 'não deu pra ler a correção' }, 500); } }
    let resp;
    if (r.campo === 'apagar') resp = await editar(c.dono, r.id, 'DELETE');
    else if (r.campo === 'outro') return json({ erro: 'Essa correção não é automática: veja o texto do chamado' }, 400);
    else {
      let v = novo;
      if (r.campo === 'valor') v = Number(String(novo).replace(/[R$\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
      if (r.campo === 'data' && /^\d{2}\/\d{2}\/\d{4}$/.test(novo)) v = novo.split('/').reverse().join('-');
      if (r.campo === 'tipo') v = String(novo).toUpperCase().replace('SAIDA', 'SAÍDA');
      resp = await editar(c.dono, r.id, 'PUT', { [r.campo]: v });
    }
    if (!resp.ok) { const e = await resp.json().catch(() => ({})); return json({ erro: e.erro || `não aplicou (${resp.status})` }, 400); }
    c.refs[i] = { ...r, aplicado_em: agora() };
    await env.DB.prepare('UPDATE chamados SET refs = ?, status = CASE WHEN status = \'aberto\' THEN \'andamento\' ELSE status END, atualizado_em = ?, visto_admin_em = ? WHERE id = ?').bind(JSON.stringify(c.refs), agora(), agora(), c.id).run();
    await mensagem(env, c, 'sistema', `Correção ${i + 1} aplicada (${r.campo === 'apagar' ? 'lançamento apagado' : r.campo}).`);
    await notificar('Uma correção foi aplicada na sua conta', `chamado-apl-${c.id}-${i}`);
    return json({ ok: true });
  }
  return json({ erro: 'não encontrado' }, 404);
}

// resolvido e sem resposta da pessoa em 7 dias: encerra sozinho (roda junto com a leitura agendada)
export async function fecharResolvidos(env) {
  const limite = new Date(Date.now() - 7 * 864e5).toISOString();
  const q = await env.DB.prepare("SELECT id, dono FROM chamados WHERE status = 'resolvido' AND atualizado_em < ? LIMIT 20").bind(limite).all();
  for (const c of q.results) {
    await env.DB.prepare("UPDATE chamados SET status = 'fechado', acesso_ate = NULL, atualizado_em = ? WHERE id = ?").bind(agora(), c.id).run();
    await mensagem(env, c, 'sistema', 'Encerrado sozinho: 7 dias depois de resolvido, sem resposta.');
  }
  return q.results.length;
}
