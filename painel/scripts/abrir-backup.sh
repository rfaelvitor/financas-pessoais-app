#!/bin/bash
# Baixa a última cópia do banco (ou a da execução informada) e abre com a chave deste PC. Abre também um arquivo já baixado
# Uso: bash scripts/abrir-backup.sh [número da execução ou arquivo]
set -eo pipefail
PASTA="$HOME/FinancasBackup"
ARQ="$1"
RUN="$1"
[ -n "$RUN" ] || RUN=$(gh run list -w backup.yml -s success -L 1 --json databaseId -q '.[0].databaseId')
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
if [ ! -f "$ARQ" ]; then
  gh run download "$RUN" -D "$TMP"
  ARQ=$(ls "$TMP"/*/*.sql.gz.cms)
fi
SQL="$PASTA/$(basename "$ARQ" .gz.cms)"
read -rsp "Senha da chave do backup: " SENHA; echo
# sem isto o Git Bash mexe em senha que tem barra
export SENHA MSYS2_ENV_CONV_EXCL=SENHA
openssl cms -decrypt -binary -inform DER -in "$ARQ" -inkey "$PASTA/chave.pem" -passin env:SENHA -out "$TMP/financas.gz"
gunzip -c "$TMP/financas.gz" > "$SQL"
echo "$(grep -c '^INSERT INTO "lancamentos"' "$SQL") lançamentos em $SQL. Apague o arquivo quando terminar"
