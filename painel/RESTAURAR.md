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
4. guarda o arquivo `financas-AAAA-MM-DD.sql.gz` nos artefatos da execução, por 30 dias.

Se a cópia não bater, a execução falha e o GitHub manda e-mail.

O repositório é privado e só você tem acesso. As chaves do Meu Pluggy vão na cópia já criptografadas, e a
chave que abre elas (`CHAVE_CRIPTO`) fica só no Worker, fora da cópia.

### Conferir uma cópia na Cloudflare

O workflow **restaurar backup** (rodar à mão em Actions) baixa a última cópia (ou a da execução que você
informar), cria um banco à parte `financas-restauro`, restaura nele e confere os lançamentos. Por padrão
apaga esse banco no fim. Não mexe no banco do app.

### Voltar o app pra uma cópia (só em último caso)

1. Rode **restaurar backup** com `apagar_depois = nao` e confira os dados no `financas-restauro`.
2. Troque o `database_id` em `painel/wrangler.toml` pelo do `financas-restauro` (aparece no log) e publique.
3. Quando estiver tudo certo, o banco antigo pode ser apagado e o restaurado renomeado no painel da Cloudflare.

Prefira o Time Travel quando o problema tiver menos de 7 dias.
