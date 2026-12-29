// Porte do financas/rateio.py: Pix de pessoa que chega depois de um gasto pode ser a parte dela.
// A nuvem guarda o Pix como pendente e o app sugere de qual gasto era (public/divisao.js)
import { normalizar, nomeLimpo, chave as chaveDe, parecePessoa } from './texto.js';

const EMPRESA = new Set(['LTDA', 'EIRELI', 'MEI', 'SA', 'CIA', 'BANCO', 'PAGAMENTOS', 'TECNOLOGIA', 'COMERCIO', 'SERVICOS', 'RESTAURANTE', 'SUPERMERCADO', 'SUPERMERCADOS', 'LOJA', 'PADARIA', 'FARMACIA', 'IFOOD', 'UBER']);
const capitalizar = s => s[0].toUpperCase() + s.slice(1).toLowerCase();

export const nomeBonito = titulo => nomeLimpo(titulo).split(' ').filter(Boolean).slice(0, 3).map(capitalizar).join(' ') || titulo;

function reembolsoConhecido(cfg, tx) {
  // reembolso de gasto fixo (ex: Wellhub do Bia) já é esperado, não é divisão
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
