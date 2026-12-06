# Finanças

App de finanças pessoais em português, feito pra rodar inteiro no plano grátis da Cloudflare.
Lê as contas e os cartões pelo [Meu Pluggy](https://meu.pluggy.ai) (Open Finance, cada pessoa com a própria conta grátis),
separa cada gasto por categoria e mostra tudo num PWA que dá pra instalar no celular.

App no ar: https://financas-pessoais-app.pages.dev

## O que tem

- Painel do mês com saldo, gastos por categoria, evolução e previsão até o salário
- Lançamentos lidos dos bancos sozinhos, com regras gerais e da pessoa e sugestão de categoria por IA pro que é novo
- Leitura econômica: a cada 15 minutos só pergunta se o banco atualizou, e lê tudo quando atualizou
- Admin com a saúde de cada conta (quanto entrou sozinho, saldo do app x bancos, formatos de transação novos)
- Contas fixas com aviso de atraso, sugestão de assinatura nova e de assinatura que sumiu
- Objetivos e metas de investimento, simulações e visão de casal (cada um com a sua conta, com lançamento que dá pra esconder)
- Categorias, formas de pagamento e cashback que se atualizam com o uso, e hábitos que o app aprende sozinho
- Chat que responde sobre os próprios números e muda coisas do app quando pedido
- Notificações no celular (Web Push) e resumo da semana
- Suporte dentro do app com o texto anonimizado antes de chegar no admin
- Importar planilha, exportar tudo em Excel e excluir a conta

## Como é feito

- **Cloudflare Workers** (`painel/src`): API, leitura dos bancos agendada e notificações
- **D1** (`painel/migrations`): banco SQLite
- **Workers AI**: modelos abertos pro chat e pra sugerir categoria (sem API paga)
- **Cloudflare Access**: login (Google ou código por e-mail)
- **Front** (`painel/public`): JavaScript puro, sem framework e sem build, com ECharts pros gráficos
- Chaves do Meu Pluggy guardadas criptografadas (AES-GCM) no banco

## Rodar localmente

```
cd painel
npm install
printf 'DEV_EMAIL=voce@exemplo.com\nCHAVE_CRIPTO=%s\n' "$(openssl rand -base64 32)" > .dev.vars
npx wrangler d1 migrations apply DB --local
npx wrangler dev
```

Sem login de verdade: o `DEV_EMAIL` faz o papel do usuário. O modo demonstração (nos Ajustes) usa dados de exemplo.

Testes: `npm test` (unidade), `node e2e/api.mjs` (API, com o servidor local rodando) `python e2e/ui.py` (telas, Playwright) e `python e2e/painel.py` (cada filtro e clique do painel).

## Publicar a sua própria cópia

1. Crie o banco D1 e troque `account_id` e `database_id` em `painel/wrangler.toml`.
2. Crie um app no Cloudflare Access para o endereço e coloque a equipe e o AUD em `ACCESS_EQUIPE` e `ACCESS_AUD`.
3. Ponha o token da Cloudflare no secret `CLOUDFLARE_API_TOKEN` do repositório: o workflow `publicar.yml` testa e publica a cada push.

## Licença

Código aberto para leitura. Todos os direitos reservados: não é permitido copiar, redistribuir ou usar comercialmente sem autorização do autor.
