# Deploy contínuo (CD)

Todo commit na `main` com o CI verde vai para o **staging** sozinho. Depois espera uma aprovação para ir para **produção**. As duas APIs rodam no Render e os dois bancos no Neon, todos em planos gratuitos e nos EUA (leste).

> **Estado:** a pipeline está pronta, mas fica desligada até a variável `DEPLOY_ENABLED` valer `true`. Ligue o CD depois de configurar o Resend ([`operacao.md`](operacao.md), passo 3): com `NODE_ENV=production`, a API só sobe com `MAIL_DRIVER=resend`, `RESEND_API_KEY`, um `MAIL_FROM` do domínio verificado e o `JOBS_SECRET`.

## Como funciona

```
 merge na main
      |
      v
 CI (lint, tipos, testes, build, audit) ---- falhou ----> nada é publicado
      | CI ok
      v
 CD: staging ------------------------------------------------------------+
   1. build do commit exato                                              |
   2. migrations + seed das tabelas fiscais no Neon de staging           |
   3. Render publica o commit (API do Render, commitId)                   |
   4. espera o deploy ficar "live"                                        |
   5. smoke test: /health e /health/db                                    |
   6. smoke falhou? volta para o deploy anterior (rollback)               |
      | ok                                                               |
      v                                                                  |
 CD: produção (espera aprovação no GitHub) ----> mesmos passos 1 a 6 <---+
```

- **Gatilho:** o workflow `cd.yml` roda quando o `CI` termina num push na `main`. Ele só segue se o CI passou e se `DEPLOY_ENABLED` vale `true`.
- **Mesmo commit nos dois ambientes:** produção recebe exatamente o SHA que passou no CI e no staging.
- **Aprovação:** o environment `production` do GitHub exige um revisor, e o job de produção espera na aba Actions até alguém aprovar.
- **Um deploy por vez por ambiente.** Um deploy que já começou nunca é cancelado, porque pode estar entre as migrations e a troca do código.
- **Redeploy manual:** em Actions > CD > _Run workflow_, a partir da `main`. É útil depois de trocar um secret. O workflow só publica se o CI já passou naquele commit.
- **O código do deploy** fica em `scripts/deploy/`, em TypeScript que o Node 22 roda direto, e tem testes em `test/unit/deploy/`.

## Migrations: sempre compatíveis com a versão anterior

As migrations rodam **antes** de o código novo entrar no ar. Se o smoke test falhar, o rollback volta o código, mas não volta o banco. Por isso toda migration precisa funcionar também com o código que está no ar agora:

- **Coluna nova:** crie-a opcional ou com valor padrão, e só depois passe a exigir.
- **Renomear ou remover:** faça em dois deploys. No primeiro, o código para de usar o campo antigo; no segundo, a migration remove o campo.
- **Mudar o tipo de uma coluna:** crie uma coluna nova, copie os dados e remova a antiga num deploy seguinte.

O seed das tabelas fiscais roda em todo deploy. Ele não altera nada se as tabelas já estiverem iguais, e falha se uma tabela já gravada mudou de conteúdo: uma vigência nova é sempre uma tabela nova.

## Configuração (uma vez)

### 1. Neon

1. Crie um projeto na região **AWS US East (N. Virginia)**.
2. Use o branch principal para produção e crie um branch `staging`.
3. Anote duas URLs de cada branch:
   - **pooled**, com `-pooler` no host: é a URL que a API usa (`DATABASE_URL` no Render);
   - **direta**, sem `-pooler`: é a URL das migrations (`MIGRATION_DATABASE_URL` no GitHub).

### 2. Render

1. Em **New > Blueprint**, aponte para este repositório. O `render.yaml` cria `enquadre-api-staging` e `enquadre-api`, no plano gratuito, na região Virginia e com o auto-deploy desligado.
2. Em cada serviço, preencha as variáveis marcadas como `sync: false` (`MAIL_DRIVER=resend` e `TRUST_PROXY_HOPS=1` já vêm do `render.yaml`):

| Variável          | Valor                                                                                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`    | URL **pooled** do branch Neon do ambiente                                                                                                                  |
| `APP_URL`         | URL do front do ambiente                                                                                                                                   |
| `API_URL`         | URL pública da própria API (a do Render ou o domínio próprio)                                                                                              |
| `ENCRYPTION_KEYS` | `1:` + 32 bytes aleatórios em base64, **diferente em cada ambiente**: `node -e "console.log('1:' + require('crypto').randomBytes(32).toString('base64'))"` |
| `JOBS_SECRET`     | 32 bytes aleatórios, diferente em cada ambiente: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`                          |
| `MAIL_FROM`       | Remetente verificado no provedor de e-mail                                                                                                                 |
| `RESEND_API_KEY`  | Chave do Resend só de envio, restrita ao domínio ([`operacao.md`](operacao.md), passo 3)                                                                   |

3. Anote o **service id** de cada serviço (começa com `srv-`, aparece na URL do painel).
4. Em **Account Settings > API Keys**, crie uma API key para o GitHub Actions.

Guarde as chaves `ENCRYPTION_KEYS` de produção também num cofre fora do Render. Sem elas, os apelidos dos pacientes e os segredos de TOTP gravados no banco não podem ser lidos.

### 3. GitHub

Em **Settings > Environments**, crie `staging` e `production`:

| Onde             | Nome                     | Tipo     | Valor                                     |
| ---------------- | ------------------------ | -------- | ----------------------------------------- |
| Cada environment | `MIGRATION_DATABASE_URL` | secret   | URL **direta** do branch Neon do ambiente |
| Cada environment | `RENDER_API_KEY`         | secret   | API key do Render                         |
| Cada environment | `RENDER_SERVICE_ID`      | variable | `srv-...` do serviço do ambiente          |
| Cada environment | `API_URL`                | variable | URL pública https da API do ambiente      |
| `production`     | Required reviewers       | proteção | Quem aprova o deploy em produção          |
| `production`     | Deployment branches      | proteção | Só `main`                                 |

Por fim, em **Settings > Secrets and variables > Actions > Variables**, crie `DEPLOY_ENABLED` = `true`. Para desligar o CD, mude essa variável para `false`.

## Plano gratuito: cuidados

- **Horas do Render:** o plano gratuito dá um total de horas de instância por mês para a conta inteira, e um serviço ligado o mês todo já usa quase tudo. Só a **produção** fica acordada pelo monitor de disponibilidade (fase 7). O staging dorme quando não é usado e acorda no próximo deploy ou acesso.
- **Primeiro acesso depois de dormir:** pode levar perto de um minuto. O smoke test tenta 12 vezes, com 10 segundos entre elas.
- **Neon:** o banco suspende quando fica sem uso. O `/health` não consulta o banco justamente para não mantê-lo acordado.

## Quando algo dá errado

| O que aparece no job | O que aconteceu                                                              | O que fazer                                                                                            |
| -------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `deploy_failed`      | O build ou a troca falhou no Render. A versão anterior continua no ar.       | Veja o log do deploy no painel do Render, corrija e faça merge de novo.                                |
| `timeout`            | O deploy não terminou em 15 minutos.                                         | Veja o painel do Render. Se o deploy terminar depois, rode o CD manualmente para refazer o smoke test. |
| `rolled_back`        | O código novo subiu, mas o smoke test falhou. A versão anterior voltou.      | Veja o motivo no resumo do job, geralmente `/health/db`. As migrations já rodaram e ficam.             |
| `smoke_failed`       | O smoke test falhou no primeiro deploy, sem versão anterior para voltar.     | Confira as variáveis do serviço no Render e o `DATABASE_URL`.                                          |
| `rollback_failed`    | O smoke test falhou e o rollback também. **Produção pode estar fora do ar.** | No painel do Render, em _Events_, use _Rollback_ num deploy anterior que estava ok.                    |
| Erro nas migrations  | A migration falhou antes de qualquer troca de código.                        | Corrija a migration. Se ela aplicou só parte das mudanças, veja `prisma migrate resolve`.              |

**Rollback manual:** no painel do Render, abra o serviço, vá em _Events_, escolha um deploy anterior e clique em _Rollback_. Isso não desfaz migrations.

## A confirmar na primeira configuração

Esta pipeline foi escrita sem acesso à documentação do Render nesta sessão. Os testes cobrem a lógica com uma API falsa. Confira no primeiro deploy de staging:

- os caminhos da API do Render: `POST /v1/services/{id}/deploys` com `commitId`, `GET /v1/services/{id}/deploys/{deployId}`, `GET /v1/services/{id}/deploys` e `POST /v1/services/{id}/rollback` com `deployId`, além dos nomes dos status (`live`, `build_failed` etc.);
- o campo `autoDeployTrigger: 'off'` no `render.yaml` (versões antigas usavam `autoDeploy: false`);
- `corepack enable` no build do Render (se falhar, troque por `npm install -g pnpm@10.28.0`) e a variável `NODE_VERSION`;
- o limite de horas do plano gratuito com dois serviços.
