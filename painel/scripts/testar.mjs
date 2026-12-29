// Roda os testes do app. Os de API e de tela sobem o servidor local sozinhos e desligam no fim.
// Uso: node scripts/testar.mjs [unidade] [api] [telas] [painel]   (sem nada, roda unidade e api; "tudo" roda os quatro)
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const windows = process.platform === 'win32';
const TODOS = ['unidade', 'api', 'telas', 'painel'];
const pedidos = process.argv.slice(2);
const quais = pedidos.includes('tudo') ? TODOS : pedidos.length ? pedidos : ['unidade', 'api'];
const errado = quais.find(q => !TODOS.includes(q));
if (errado) { console.error(`teste desconhecido: ${errado} (use ${TODOS.join(', ')} ou tudo)`); process.exit(2); }

const PORTA = 8799, BASE = `http://127.0.0.1:${PORTA}`;
const python = windows ? 'python' : 'python3';
const COMANDOS = {
  unidade: [process.execPath, '--test'],
  api: [process.execPath, 'e2e/api.mjs', BASE],
  telas: [python, 'e2e/ui.py', BASE, 'ambos'],
  painel: [python, 'e2e/painel.py', BASE],
};

let servidor = null, log = '';
function subir() {
  const wrangler = 'node_modules/wrangler/bin/wrangler.js';
  if (!existsSync(wrangler)) { console.error('falta instalar: rode npm ci dentro de painel/'); process.exit(2); }
  if (!existsSync('.dev.vars')) writeFileSync('.dev.vars', `DEV_EMAIL=teste@exemplo.com\nCHAVE_CRIPTO=${randomBytes(32).toString('base64')}\n`);
  const email = readFileSync('.dev.vars', 'utf8').match(/^DEV_EMAIL=(.*)$/m)?.[1].trim();
  // a mesma configuração de produção, sem a conta da Cloudflare e sem a IA (que só existe lá).
  // A conta de teste vira admin, senão o fluxo do suporte e do admin não é testado
  writeFileSync('wrangler.e2e.toml', readFileSync('wrangler.toml', 'utf8').replace(/^account_id.*\n/m, '').replace(/^\[ai\]\r?\nbinding = "AI"\r?\n/m, '') + `ADMINS = "${email}"\n`);
  // banco à parte e vazio, pra não misturar com o do dia a dia
  const banco = ['--persist-to', '.wrangler/testes'];
  rmSync('.wrangler/testes', { recursive: true, force: true });
  const env = { ...process.env, CLOUDFLARE_API_TOKEN: '', WRANGLER_SEND_METRICS: 'false', CI: '1' };
  execFileSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'DB', '--local', '-c', 'wrangler.e2e.toml', ...banco], { env, stdio: ['ignore', 'ignore', 'inherit'] });
  servidor = spawn(process.execPath, [wrangler, 'dev', '-c', 'wrangler.e2e.toml', '--ip', '127.0.0.1', '--port', String(PORTA), ...banco], { env, detached: !windows });
  for (const s of [servidor.stdout, servidor.stderr]) s.on('data', d => { log = (log + d).slice(-8000); });
}
async function pronto() {
  for (let i = 0; i < 90; i++) {
    if (await fetch(BASE).then(() => true, () => false)) return;
    await new Promise(r => setTimeout(r, 1000));
  }
  console.error(`o servidor de teste não subiu\n${log}`);
  desligar();
  process.exit(1);
}
function desligar() {
  if (!servidor) return;
  try { windows ? spawnSync('taskkill', ['/pid', String(servidor.pid), '/T', '/F']) : process.kill(-servidor.pid); } catch { /* já caiu */ }
}
process.on('SIGINT', () => { desligar(); process.exit(130); });

// assíncrono de propósito: o log do servidor continua sendo lido enquanto o teste roda
const rodar = ([cmd, ...args]) => new Promise(r => spawn(cmd, args, { stdio: 'inherit', env: { ...process.env, PYTHONUTF8: '1' } })
  .on('error', e => { console.error(e.message); r(1); }).on('close', r));

const falhou = [];
for (const q of quais) {
  console.log(`\n== ${q}`);
  if (q !== 'unidade' && !servidor) { subir(); await pronto(); }
  // teste morto pelo sistema sai com null, e não com 0
  if (await rodar(COMANDOS[q]) !== 0) falhou.push(q);
}
desligar();
if (falhou.includes('api')) console.log(`\nfim do log do servidor:\n${log.slice(-3000)}`);
console.log(falhou.length ? `\nFALHOU: ${falhou.join(', ')}` : `\ntudo certo: ${quais.join(', ')}`);
process.exit(falhou.length ? 1 : 0);
