// Backup do banco com conferência: conta as linhas de cada tabela, exporta, conta de novo,
// restaura a cópia num banco local vazio e confere se cada tabela voltou com o mesmo tanto.
// Uso: node scripts/conferir-backup.mjs <arquivo.sql>   (precisa do CLOUDFLARE_API_TOKEN)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const saida = process.argv[2];
if (!saida) { console.error('uso: node scripts/conferir-backup.mjs <arquivo.sql>'); process.exit(2); }

const wr = (args, opts = {}) => execFileSync('npx', ['--yes', 'wrangler@4', ...args], { encoding: 'utf8', maxBuffer: 1 << 28, ...opts });
const consulta = (sql, extra) => {
  const out = wr(['d1', 'execute', ...extra, '--json', '--command', sql]);
  return JSON.parse(out.slice(out.indexOf('[')))[0].results;
};

// CONFERIR_LOCAL=1 testa com o banco do servidor de desenvolvimento em vez do de verdade
const remoto = process.env.CONFERIR_LOCAL ? ['DB', '--local', '-c', 'wrangler.local.toml'] : ['financas', '--remote'];
const TABELAS = "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name";
// uma coluna por tabela, em grupos de 20 (o D1 limita o tamanho da consulta)
const contar = (tabelas, extra) => {
  const n = {};
  for (let i = 0; i < tabelas.length; i += 20) Object.assign(n, consulta(`SELECT ${tabelas.slice(i, i + 20).map(t => `(SELECT COUNT(*) FROM "${t}") AS "${t}"`).join(', ')}`, extra)[0]);
  return n;
};

const tabelas = consulta(TABELAS, remoto).map(r => r.name);
const antes = contar(tabelas, remoto);
// o wrangler mostra um link pro banco aberto, que não pode ficar no log
wr(['d1', 'export', ...remoto, '--output', saida], { stdio: ['ignore', 'ignore', 'inherit'] });
const depois = contar(tabelas, remoto);
console.log(`exportado: ${(statSync(saida).size / 1024).toFixed(0)} KB, ${tabelas.length} tabelas`);

// banco local vazio, só pra restaurar a cópia
const pasta = mkdtempSync(join(tmpdir(), 'restauro-'));
const cfg = join(pasta, 'wrangler.toml');
writeFileSync(cfg, 'name = "restauro"\ncompatibility_date = "2026-11-01"\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "restauro"\ndatabase_id = "restauro-local"\n');
const local = ['restauro', '--local', '-c', cfg, '--persist-to', join(pasta, 'estado')];
wr(['d1', 'execute', ...local, '--yes', '--file', saida], { stdio: ['ignore', 'ignore', 'inherit'] });
const voltou = contar(tabelas, local);

// o app pode gravar durante a exportação (leitura dos bancos a cada 15 min): vale qualquer número entre o antes e o depois
const erros = [];
for (const t of tabelas) {
  const lo = Math.min(antes[t], depois[t]), hi = Math.max(antes[t], depois[t]);
  if (!(voltou[t] >= lo && voltou[t] <= hi)) erros.push(`${t}: no app ${antes[t]}→${depois[t]}, na cópia ${voltou[t]}`);
}
if (!voltou.lancamentos) erros.push('a cópia voltou sem nenhum lançamento');

console.log(tabelas.map(t => `${t.padEnd(24)} ${String(voltou[t]).padStart(7)}`).join('\n'));
if (erros.length) { console.error(`\nA cópia NÃO bate com o app:\n${erros.join('\n')}`); process.exit(1); }
console.log(`\nok: a cópia restaurou ${Object.values(voltou).reduce((a, b) => a + b, 0)} linhas em ${tabelas.length} tabelas, igual ao app`);
