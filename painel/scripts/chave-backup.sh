#!/bin/bash
# Cria as chaves do backup. Roda uma vez, no PC do administrador, que escolhe a senha
# backup.pem só tranca e vai pro Git. A que abre fica em ~/FinancasBackup e nunca sai do PC
# Uso: bash scripts/chave-backup.sh
set -eo pipefail
cd "$(dirname "$0")/.."
PASTA="$HOME/FinancasBackup"
CHAVE="$PASTA/chave.pem"
[ ! -e "$CHAVE" ] || { echo "Já existe uma chave em $CHAVE. Sem ela os backups antigos não abrem, então não troquei"; exit 1; }

echo "Escolha a senha da chave do backup: 12 caracteres ou mais, sem acento."
echo "Sem essa senha ninguém abre o backup, nem você. Guarde num lugar seguro."
while true; do
  read -rsp "Senha: " SENHA; echo
  # acento muda de um computador pra outro e a chave não abriria
  LC_ALL=C; [[ "$SENHA" =~ ^[\ -~]{12,}$ ]] || { echo "Precisa de 12 caracteres ou mais, sem acento"; continue; }
  read -rsp "De novo: " OUTRA; echo
  [ "$SENHA" = "$OUTRA" ] && break
  echo "As duas não bateram"
done
# sem isto o Git Bash mexe em senha que tem barra
export SENHA MSYS2_ENV_CONV_EXCL=SENHA

mkdir -p "$PASTA"
trap 'rm -f "$CHAVE.nova"' EXIT
openssl genpkey -quiet -algorithm RSA -pkeyopt rsa_keygen_bits:4096 | openssl pkcs8 -topk8 -v2 aes-256-cbc -iter 600000 -passout env:SENHA -out "$CHAVE.nova"
MSYS2_ARG_CONV_EXCL="/CN" openssl req -x509 -new -key "$CHAVE.nova" -passin env:SENHA -days 36500 -subj "/CN=backup financas" -out backup.pem
# tranca e abre um texto antes de valer
[ "$(echo teste | openssl cms -encrypt -binary -aes-256-gcm -outform DER -recip backup.pem | openssl cms -decrypt -binary -inform DER -inkey "$CHAVE.nova" -passin env:SENHA)" = teste ]
mv "$CHAVE.nova" "$CHAVE"
echo "Pronto. A chave está em $CHAVE. Guarde uma cópia fora deste PC"
