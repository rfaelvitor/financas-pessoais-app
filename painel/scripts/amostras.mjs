// junta as amostras de banco que a nuvem guardou (amostras_banco, já sem dado pessoal) em test/bancos/amostras.json
// e calcula o resultado esperado das novas com o código de agora. As que já estavam ficam como estão: é o teste.
// Uso: node scripts/amostras.mjs linhas.json   (saída do D1)   ·   --refazer recalcula todas (mudança de regra de propósito)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { decidirAmostra } from '../src/automacao/amostras.js';

const ARQ = new URL('../test/bancos/amostras.json', import.meta.url);
const args = process.argv.slice(2), refazer = args.includes('--refazer');
const atuais = existsSync(ARQ) ? JSON.parse(readFileSync(ARQ, 'utf8')) : [];
const por = new Map(atuais.map(a => [a.assinatura, a]));
let novas = 0;
for (const f of args.filter(a => !a.startsWith('--'))) {
  const linhas = JSON.parse(readFileSync(f, 'utf8'));
  for (const l of Array.isArray(linhas) ? linhas : linhas.result?.[0]?.results || linhas[0]?.results || []) {
    if (por.has(l.assinatura)) continue;
    const exemplo = typeof l.exemplo === 'string' ? JSON.parse(l.exemplo) : l.exemplo;
    por.set(l.assinatura, { assinatura: l.assinatura, instituicao: l.instituicao, cartao: !!l.cartao, exemplo, esperado: null });
    novas++;
  }
}
const todas = [...por.values()].sort((a, b) => a.assinatura.localeCompare(b.assinatura));
for (const a of todas) if (refazer || a.esperado == null) a.esperado = decidirAmostra(a.exemplo, a.instituicao, a.cartao);
writeFileSync(ARQ, `${JSON.stringify(todas, null, 1)}\n`);
console.log(`${todas.length} amostras (${novas} novas) de ${new Set(todas.map(a => a.instituicao)).size} bancos`);
