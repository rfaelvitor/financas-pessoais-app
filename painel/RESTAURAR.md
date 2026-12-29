# Backup e restauração do banco

São duas proteções, uma independente da outra.

## 1. Time Travel da Cloudflare (últimos 7 dias, plano grátis)

O próprio D1 guarda o histórico minuto a minuto. É o jeito mais rápido de desfazer um estrago recente
(uma migração errada, algo apagado sem querer). Volta o banco inteiro do app, de todo mundo.

```
npx wrangler d1 time-travel info financas --timestamp=2026-12-06T03:00:00-03:00   # confere o ponto
npx wrangler d1 time-travel restore financas --timestamp=2026-12-06T03:00:00-03:00
```

O comando de restore mostra um "bookmark" de antes da volta: com ele dá pra desfazer a restauração.

## 2. Cópia diária no GitHub (últimos 30 dias)

O workflow **backup do banco** (`.github/workflows/backup.yml`) roda todo dia às 03h37 (06h37 UTC):

1. conta as linhas de cada tabela no app;
2. exporta o banco inteiro em SQL (`wrangler d1 export`);
3. restaura a cópia num banco local vazio e confere se cada tabela voltou com o mesmo número de linhas;
4. compacta, criptografa e guarda o arquivo `financas-AAAA-MM-DD.sql.gz.cms` nos artefatos da execução, por 30 dias.

Se a cópia não bater, a execução falha e o GitHub manda e-mail.

As chaves do Pluggy Passport vão na cópia já criptografadas por outra chave (`CHAVE_CRIPTO`), que fica só no Worker.

### A chave do backup

- `painel/backup.pem` só tranca. Por isso fica no repositório e o GitHub não precisa de segredo nenhum
- `FinancasBackup/chave.pem`, na pasta do usuário do PC do administrador, é a que abre, e ainda pede a senha dela

Há uma cópia da `chave.pem` no OneDrive do administrador. A senha não fica escrita em lugar nenhum do projeto. Sem as duas, nenhuma cópia abre.
Foi criada com `bash scripts/chave-backup.sh`.

### Abrir uma cópia

No PC do administrador, dentro de `painel/`, pelo Git Bash:

```
bash scripts/abrir-backup.sh            # a última cópia
bash scripts/abrir-backup.sh 123456789  # a de uma execução do workflow
bash scripts/abrir-backup.sh ~/FinancasBackup/financas-2026-12-06-47613075539.sql.gz.cms  # um arquivo do PC
```

Pede a senha e deixa o `financas-AAAA-MM-DD.sql` em `FinancasBackup`, sem criptografia. Apague quando terminar.

As 25 cópias de 06/12 a 28/12/2026 ficam só em `FinancasBackup`, trancadas com a mesma chave. A primeira é a única com as linhas da planilha antiga.

### Voltar o app pra uma cópia (só em último caso)

1. Abra a cópia e ponha num banco à parte, sem mexer no do app:

```
npx wrangler login
npx wrangler d1 create financas-restauro
npx wrangler d1 execute financas-restauro --remote --file ~/FinancasBackup/financas-AAAA-MM-DD.sql
npx wrangler d1 execute financas-restauro --remote --command "SELECT COUNT(*) FROM lancamentos"
```

2. Troque o `database_id` em `painel/wrangler.toml` pelo do `financas-restauro` e publique.
3. Quando estiver tudo certo, o banco antigo pode ser apagado e o restaurado renomeado no painel da Cloudflare.

Prefira o Time Travel quando o problema tiver menos de 7 dias.
