// Porte do financas/rateio.py: Pix de pessoa que chega depois de um gasto pode ser a parte dela.
// A nuvem guarda o Pix como pendente e o app mostra os gastos que podem ter sido divididos
import { normalizar, nomeLimpo, chave as chaveDe, parecePessoa, difDias } from './texto.js';

export const JANELA_DIAS = 10, DIAS_DEPOIS = 3, MAX_CANDIDATOS = 4, VALIDADE = 15;
const EMPRESA = new Set(['LTDA', 'EIRELI', 'MEI', 'SA', 'CIA', 'BANCO', 'PAGAMENTOS', 'TECNOLOGIA', 'COMERCIO', 'SERVICOS', 'RESTAURANTE', 'SUPERMERCADO', 'SUPERMERCADOS', 'LOJA', 'PADARIA', 'FARMACIA', 'IFOOD', 'UBER']);
const capitalizar = s => s[0].toUpperCase() + s.slice(1).toLowerCase();

export const nomeBonito = titulo => nomeLimpo(titulo).split(' ').filter(Boolean).slice(0, 3).map(capitalizar).join(' ') || titulo;

function reembolsoConhecido(cfg, tx) {
  // reembolso de gasto fixo (ex: academia de alguém da família) já é esperado, não é divisão
  for (const f of cfg.fixos || []) {
    if (f.reembolso_valor && Math.abs(tx.abs - Number(f.reembolso_valor)) > 1) continue;
    if ((f.reembolso_contem || []).some(t => tx.norm.includes(normalizar(t)))) return true;
  }
  return false;
}
const empresa = tx => tx.norm.replace(/[^A-Z0-9 ]/g, ' ').split(' ').some(p => EMPRESA.has(p));

// das entradas de terceiro do processamento, as que parecem Pix de pessoa
export function pixDePessoas(cfg, naoLancadas, pessoasConhecidas = new Set()) {
  const out = [];
  for (const [tx, motivo] of naoLancadas) {
    if (!motivo.startsWith('entrada de terceiro') || tx.abs <= cfg.valor_minimo) continue;
    if (reembolsoConhecido(cfg, tx) || empresa(tx)) continue;
    const k = chaveDe(tx.titulo);
    if (!(parecePessoa(tx.titulo) || pessoasConhecidas.has(k))) continue;
    out.push({ tx_id: tx.id, data: tx.data, valor: Math.round(tx.abs * 100) / 100, nome: nomeBonito(tx.titulo), chave: k });
  }
  return out;
}

// gastos que podem ter gerado o Pix: até 10 dias antes (ou 3 depois), valor >= Pix, ainda não divididos
export function candidatos(lancs, ent, pessoa = {}, n = MAX_CANDIDATOS) {
  const v = Number(ent.valor);
  const cats = new Set(pessoa.categorias || []), descs = new Set((pessoa.descricoes || []).map(normalizar));
  const out = [];
  for (const l of lancs) {
    if (l.tipo !== 'SAÍDA' || !l.valor || l.nota?.startsWith('Divisão')) continue;
    const dd = difDias(l.data, ent.data);
    if (dd < -JANELA_DIAS || dd > DIAS_DEPOIS) continue;
    if (Number(l.valor) < v - 0.005) continue;
    if (normalizar(l.descricao).toLowerCase().includes('fixo') || l.categoria === 'Moradia') continue;
    const razao = v / Number(l.valor);
    const pontos = (descs.has(normalizar(l.descricao)) ? 2 : 0) + (cats.has(l.categoria) ? 1 : 0)
      + (razao >= 0.25 && razao <= 0.75 ? 1 : 0) + (['Alimentação', 'Lazer', 'Transporte'].includes(l.categoria) ? 1 : 0);
    out.push([-pontos, Math.abs(dd), l]);
  }
  out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return out.slice(0, n).map(x => x[2]);
}

export const novoValor = (gasto, pix) => Math.round(Math.max(Number(gasto) - Number(pix), 0) * 100) / 100;
const brl = v => `R$ ${Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
export const textoNota = (original, pix, nome, dataPix) => `Divisão: o gasto original foi ${brl(original)}. ${nome} devolveu ${brl(pix)} por Pix em ${dataPix.split('-').reverse().join('/')}. Valor ajustado para ${brl(novoValor(original, pix))}.`;
