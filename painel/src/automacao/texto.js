// Mesmas funções de texto do financas/modelos.py, pra regra e aprendizado baterem igual nos dois lados

export function normalizar(texto) {
  return String(texto || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
}

const PREFIXOS = /^(CAPPTA|IFD|ZP|MP|IPAG PA|DM|ASA|PAG|PG|EC|SQ|PP)\s*\*\s*(\d+\s+)?/;

// nome do estabelecimento/pessoa sem prefixo de maquininha, números e lixo do banco
const limpos = new Map();
export function nomeLimpo(titulo) {
  const k = String(titulo || '');
  let v = limpos.get(k);
  if (v === undefined) { v = limpar(k); if (limpos.size > 5000) limpos.clear(); limpos.set(k, v); }
  return v;
}
function limpar(titulo) {
  let t = normalizar(titulo);
  t = t.replace(/\s*-?\s*DOCTO:?.*$/, '');
  t = t.replace(/\s+\d{2}\/\d{2}\s*$/, '');
  t = t.replace(/^PIX (QR CODE DINAMICO|ENVIADO|RECEBIDO)\s*-\s*(DES|REM):?\s*/, '');
  t = t.replace(/^(PIX|ENVIO PIX|RECEBIMENTO PIX|TRANSFERENCIA (RECEBIDA|ENVIADA))\s*-?\s*/, '');
  t = t.replace(/^TRANSF\S*( AUTORIZ)?( ENTRE AGS)?\s*-\s*/, '');
  t = t.replace(PREFIXOS, '');
  t = t.replace(/[^A-Z0-9&' ]/g, ' ');
  t = t.replace(/\b\d+\b/g, ' ');
  t = t.replace(/\b(LTDA|ME|EIRELI|SA|S A|EPP)\b/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

// chave do aprendizado: nome normalizado sem números
export const chave = titulo => nomeLimpo(titulo) || normalizar(titulo);

export function parecePessoa(titulo) {
  // nome de gente costuma ter 2+ palavras sem números e sem termos de empresa
  const n = nomeLimpo(titulo);
  if (!n || ['LTDA', 'COMERCIO', 'RESTAURANTE', 'SUPERMERC', 'IFOOD', 'TECNOLOGIA', 'S A'].some(p => n.includes(p))) return false;
  return n.split(' ').length >= 2;
}

// datas como 'AAAA-MM-DD', sem fuso no meio do caminho
export const iso = d => d.toISOString().slice(0, 10);
export const dataDe = s => new Date(`${s}T00:00:00Z`);
export const somarDias = (s, n) => iso(new Date(dataDe(s).getTime() + n * 86400000));
export const difDias = (a, b) => Math.round((dataDe(a) - dataDe(b)) / 86400000);
export const primeiroDia = s => `${s.slice(0, 7)}-01`;
export function proximoMes(s) {
  const d = dataDe(primeiroDia(s));
  d.setUTCMonth(d.getUTCMonth() + 1);
  return iso(d);
}
export const dia = s => Number(s.slice(8, 10));

// transação como o Python enxerga (Transacao do modelos.py)
export function transacao(t) {
  const tx = { id: t.id, data: t.data, valor: t.valor, titulo: t.titulo || '', tipo_mp: t.tipo_mp || '', instituicao: t.instituicao || '', kind: t.kind || '', detail: t.detail || '', parcela: t.parcela || null };
  tx.saida = tx.valor < 0;
  tx.abs = Math.round(Math.abs(tx.valor) * 100) / 100;
  tx.norm = normalizar(tx.titulo);
  const tp = normalizar(tx.tipo_mp);
  tx.eh_transferencia = tx.kind === 'transfer' || tp.includes('PIX ENVIADO') || tp.includes('PIX RECEBIDO') || tp.includes('TRANSFERENCIA')
    || (tp.includes('QR PIX') && parecePessoa(tx.titulo));
  tx.eh_pagamento_cartao = tx.kind === 'payment' && tx.detail === 'cartao';
  return tx;
}
