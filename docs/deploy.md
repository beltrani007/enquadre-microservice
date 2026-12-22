# Deploy contínuo (CD)

Todo commit na `main` com o CI verde vai para o **staging** sozinho. Depois espera uma aprovação para ir para **produção**. A API roda no **Google Cloud Run** e o banco no **Neon**, os dois em **São Paulo**: os dados das usuárias e dos pacientes ficam no Brasil. O front (PWA) fica no **Firebase Hosting**, que também encaminha `/v1` para a API (veja [Front e `/v1`](#front-e-v1)).

> **Estado:** a pipeline está pronta, mas fica desligada até a variável `DEPLOY_ENABLED` valer `true`. Com `NODE_ENV=production`, a API só sobe com `MAIL_DRIVER=resend`, `RESEND_API_KEY`, um `MAIL_FROM` do domínio verificado e o `JOBS_SECRET` ([`operacao.md`](operacao.md), passo 3).

## Como funciona

```
 merge na main
      |
      v
 CI (lint, tipos, testes, build, imagem Docker, audit) --- falhou ---> nada é publicado
      | CI ok
      v
 CD: imagem
   build da imagem do commit e push para o Artifact Registry (São Paulo)
      |
      v
 CD: staging ------------------------------------------------------------------+
   1. migrations + seed das tabelas fiscais no Neon de staging                 |
   2. nova revisão no Cloud Run SEM tráfego, com a tag "candidate"             |
   3. smoke test na URL da revisão nova: /health e /health/db                  |
      falhou? a revisão nova nunca recebe tráfego                              |
   4. todo o tráfego vai para a revisão nova                                   |
   5. smoke test na URL do serviço                                             |
      falhou? o tráfego volta para a revisão anterior (rollback em segundos)   |
      | ok                                                                     |
      v                                                                        |
 CD: produção (espera aprovação no GitHub) ----> mesmos passos 1 a 5 <---------+
```

- **Gatilho:** o workflow `cd.yml` roda quando o `CI` termina num push na `main`. Ele só segue se o CI passou e se `DEPLOY_ENABLED` vale `true`.
- **A mesma imagem nos dois ambientes:** a imagem é construída uma vez e os dois ambientes publicam o mesmo digest (`api@sha256:...`). O que passou no staging é, byte a byte, o que vai para produção.
- **Sem chave guardada:** o GitHub Actions entra no Google Cloud pelo Workload Identity Federation (OIDC). Só a `main` deste repositório é aceita.
- **Aprovação:** o environment `production` do GitHub exige um revisor, e o job de produção espera na aba Actions até alguém aprovar.
- **Um deploy por vez por ambiente.** Um deploy que já começou nunca é cancelado, porque pode estar entre as migrations e a troca do código.
- **Redeploy manual:** em Actions > CD > _Run workflow_, a partir da `main`. O workflow só publica se o CI já passou naquele commit. Se a imagem já estiver no ar, ele só repete o smoke test.
- **O código do deploy** fica em `scripts/deploy/`, em TypeScript que o Node 22 roda direto, e tem testes em `test/unit/deploy/`. Ele chama o `gcloud`.

## Migrations: sempre compatíveis com a versão anterior

As migrations rodam **antes** de o código novo entrar no ar. Se o smoke test falhar, o rollback volta o código, mas não volta o banco. Por isso toda migration precisa funcionar também com o código que está no ar agora:

- **Coluna nova:** crie-a opcional ou com valor padrão, e só depois passe a exigir.
- **Renomear ou remover:** faça em dois deploys. No primeiro, o código para de usar o campo antigo; no segundo, a migration remove o campo.
- **Mudar o tipo de uma coluna:** crie uma coluna nova, copie os dados e remova a antiga num deploy seguinte.

O seed das tabelas fiscais roda em todo deploy. Ele não altera nada se as tabelas já estiverem iguais, e falha se uma tabela já gravada mudou de conteúdo: uma vigência nova é sempre uma tabela nova.

## Configuração (uma vez)

Os comandos abaixo rodam no **Cloud Shell** (o terminal do console do Google Cloud, que já tem o `gcloud`). Nenhuma senha ou chave passa por este repositório, por issue ou por chat: elas vão direto para o Secret Manager e para os environments do GitHub.

### 1. Neon (São Paulo)

1. Crie um projeto novo na região **AWS South America East 1 (São Paulo)**. Um projeto existente não muda de região.
2. Use o branch principal para produção e crie um branch `staging`.
3. Anote duas URLs de cada branch, num gerenciador de senhas:
   - **pooled**, com `-pooler` no host: é a URL que a API usa (`DATABASE_URL`, no Secret Manager);
   - **direta**, sem `-pooler`: é a URL das migrations (`MIGRATION_DATABASE_URL`, no GitHub).

### 2. Google Cloud: projeto, APIs e registro de imagens

1. Crie um projeto (por exemplo `enquadre`) e ative o faturamento. O piloto deve caber na camada gratuita do Cloud Run, mas ela exige uma conta de faturamento. Crie um **alerta de orçamento** (Faturamento > Orçamentos e alertas), por exemplo de R$ 20.
2. No Cloud Shell:

```bash
gcloud config set project SEU_PROJETO
```

```bash
gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com iamcredentials.googleapis.com sts.googleapis.com
```

```bash
gcloud artifacts repositories create enquadre --repository-format=docker --location=southamerica-east1
```

3. No console, em **Artifact Registry > enquadre > Políticas de limpeza**, mantenha só as 5 versões mais recentes: cada imagem tem cerca de 250 MB e a camada gratuita do registro é pequena.

### 3. Contas de serviço

Uma conta para cada API (o que a API pode ler em produção) e uma para o GitHub Actions (o que o CD pode fazer):

```bash
gcloud iam service-accounts create enquadre-api-staging --display-name="API PSIEnquadre (staging)"
```

```bash
gcloud iam service-accounts create enquadre-api --display-name="API PSIEnquadre (produção)"
```

```bash
gcloud iam service-accounts create github-deploy --display-name="CD do GitHub Actions"
```

### 4. Segredos (Secret Manager)

Gere os valores como descrito em [`operacao.md`](operacao.md) (passo 4), **diferentes em cada ambiente**. Crie cada segredo com o comando abaixo, cole o valor, aperte Enter e depois **Ctrl+D**. Assim o valor não fica no histórico do terminal.

```bash
gcloud secrets create database-url-staging --data-file=-
```

Repita para os oito segredos:

| Segredo                                      | Valor                                            |
| -------------------------------------------- | ------------------------------------------------ |
| `database-url-staging`, `database-url`       | URL **pooled** do branch Neon do ambiente        |
| `encryption-keys-staging`, `encryption-keys` | `1:` + 32 bytes aleatórios em base64             |
| `jobs-secret-staging`, `jobs-secret`         | 32 bytes aleatórios em base64url                 |
| `resend-api-key-staging`, `resend-api-key`   | Chave do Resend só de envio, restrita ao domínio |

Cada API lê só os segredos do seu ambiente:

```bash
for s in database-url encryption-keys jobs-secret resend-api-key; do
  gcloud secrets add-iam-policy-binding "$s-staging" --role=roles/secretmanager.secretAccessor \
    --member="serviceAccount:enquadre-api-staging@SEU_PROJETO.iam.gserviceaccount.com"
  gcloud secrets add-iam-policy-binding "$s" --role=roles/secretmanager.secretAccessor \
    --member="serviceAccount:enquadre-api@SEU_PROJETO.iam.gserviceaccount.com"
done
```

Guarde as chaves `ENCRYPTION_KEYS` de produção também num cofre fora do Google Cloud. Sem elas, os apelidos dos pacientes e os segredos de TOTP gravados no banco não podem ser lidos.

### 5. Serviços do Cloud Run

Crie cada serviço uma vez com uma imagem de exemplo do Google; o primeiro deploy do CD troca pela API. As variáveis e os segredos ficam no serviço, e os deploys seguintes os mantêm. Staging (troque o domínio):

```bash
gcloud run deploy enquadre-api-staging \
  --image=us-docker.pkg.dev/cloudrun/container/hello \
  --region=southamerica-east1 \
  --service-account=enquadre-api-staging@SEU_PROJETO.iam.gserviceaccount.com \
  --allow-unauthenticated \
  --min-instances=0 --max-instances=2 --cpu=1 --memory=512Mi \
  --set-env-vars="NODE_ENV=production,LOG_LEVEL=info,MAIL_DRIVER=resend,TRUST_PROXY_HOPS=1,APP_URL=https://staging.seudominio.com.br,API_URL=https://staging.seudominio.com.br,MAIL_FROM=PSIEnquadre <no-reply@seudominio.com.br>" \
  --set-secrets="DATABASE_URL=database-url-staging:latest,ENCRYPTION_KEYS=encryption-keys-staging:latest,JOBS_SECRET=jobs-secret-staging:latest,RESEND_API_KEY=resend-api-key-staging:latest"
```

Produção: o mesmo comando com `enquadre-api`, a conta `enquadre-api`, os segredos sem `-staging` e o domínio `app.seudominio.com.br`.

- **`--allow-unauthenticated`:** a API é pública; quem protege as rotas é a sessão. O Firebase Hosting só encaminha para serviços públicos.
- **`--min-instances=0`:** a API desliga sem tráfego e não custa nada parada. O primeiro acesso depois disso leva alguns segundos. Para eliminar essa espera em produção, use `--min-instances=1` (custo mensal fixo; confira na calculadora do Google Cloud).
- **`APP_URL` e `API_URL`** são o domínio do front: o Firebase encaminha `/v1` para a API, então os links da agenda passam por ele também.

### 6. GitHub Actions no Google Cloud (Workload Identity Federation)

O pool aceita tokens do GitHub só deste repositório (id `1485316044`, que não muda se ele for renomeado) e só da `main`:

```bash
gcloud iam workload-identity-pools create github --location=global --display-name="GitHub Actions"
```

```bash
gcloud iam workload-identity-pools providers create-oidc enquadre-microservice \
  --location=global --workload-identity-pool=github \
  --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id,attribute.ref=assertion.ref" \
  --attribute-condition="assertion.repository_id == '1485316044' && assertion.ref == 'refs/heads/main'"
```

Dê à conta `github-deploy` só o que o CD usa:

```bash
PROJECT_NUMBER=$(gcloud projects describe SEU_PROJETO --format='value(projectNumber)')
SA=github-deploy@SEU_PROJETO.iam.gserviceaccount.com

# O GitHub (este repositório) age como a conta github-deploy
gcloud iam service-accounts add-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository_id/1485316044"

# Publica imagens no registro
gcloud artifacts repositories add-iam-policy-binding enquadre --location=southamerica-east1 \
  --role=roles/artifactregistry.writer --member="serviceAccount:$SA"

# Cria revisões e move o tráfego (não muda permissões nem segredos)
gcloud projects add-iam-policy-binding SEU_PROJETO --role=roles/run.developer --member="serviceAccount:$SA"

# Publica revisões que rodam como as contas das APIs
for api in enquadre-api-staging enquadre-api; do
  gcloud iam service-accounts add-iam-policy-binding "$api@SEU_PROJETO.iam.gserviceaccount.com" \
    --role=roles/iam.serviceAccountUser --member="serviceAccount:$SA"
done

echo "projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/enquadre-microservice"
```

O último comando mostra o valor de `GCP_WIF_PROVIDER` para o próximo passo.

### 7. GitHub

Em **Settings > Secrets and variables > Actions > Variables** (do repositório):

| Nome                  | Valor                                                    |
| --------------------- | -------------------------------------------------------- |
| `GCP_PROJECT_ID`      | O id do projeto no Google Cloud                          |
| `GCP_WIF_PROVIDER`    | `projects/.../providers/enquadre-microservice` (passo 6) |
| `GCP_SERVICE_ACCOUNT` | `github-deploy@SEU_PROJETO.iam.gserviceaccount.com`      |

Em **Settings > Environments**, crie `staging` e `production`:

| Onde             | Nome                     | Tipo     | Valor                                     |
| ---------------- | ------------------------ | -------- | ----------------------------------------- |
| Cada environment | `MIGRATION_DATABASE_URL` | secret   | URL **direta** do branch Neon do ambiente |
| Cada environment | `CLOUD_RUN_SERVICE`      | variable | `enquadre-api-staging` ou `enquadre-api`  |
| Cada environment | `APP_URL`                | variable | URL do front do ambiente (link no deploy) |
| `production`     | Required reviewers       | proteção | Quem aprova o deploy em produção          |
| Os dois          | Deployment branches      | proteção | Só `main`                                 |

Por fim, crie a variável `DEPLOY_ENABLED` = `true` no repositório. Para desligar o CD, mude-a para `false`.

## Front e `/v1`

O front e a API precisam estar no mesmo site: a sessão é um cookie `HttpOnly` e `SameSite=Lax`. O Firebase Hosting serve o PWA em `app.seudominio.com.br` e encaminha `/v1/**` para o serviço do Cloud Run. A configuração (`firebase.json`) e o deploy do front ficam no repositório [`enquadre-web-app`](https://github.com/beltrani007/enquadre-web-app).

- O Firebase Hosting só repassa à API o cookie chamado **`__session`**. Por isso o cookie de sessão tem esse nome.
- Os arquivos do PWA não têm dados pessoais e são servidos pela CDN do Firebase. Os dados passam pela API e pelo banco, que ficam em São Paulo.

## Quando algo dá errado

| O que aparece no job     | O que aconteceu                                                                      | O que fazer                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `deploy_failed`          | A revisão nova não subiu (variável faltando, porta, imagem). A anterior segue no ar. | Veja os logs da revisão no Cloud Run: uma variável inválida aparece no início do log.     |
| `smoke_failed`           | A revisão nova subiu, mas falhou no smoke test. Ela nunca recebeu tráfego.           | Veja o motivo no resumo do job, geralmente `/health/db` (segredo `database-url` errado).  |
| `rolled_back`            | A revisão nova recebeu o tráfego e falhou no segundo smoke test. O tráfego voltou.   | Veja o motivo no resumo do job. As migrations já rodaram e ficam.                         |
| `rollback_failed`        | O smoke test falhou e a volta do tráfego também. **Produção pode estar fora do ar.** | Faça o rollback manual abaixo.                                                            |
| Falha no login do Google | O GitHub não conseguiu entrar no Google Cloud.                                       | Confira `GCP_WIF_PROVIDER`, `GCP_SERVICE_ACCOUNT` e a condição do provider (passo 6).     |
| Erro nas migrations      | A migration falhou antes de qualquer troca de código.                                | Corrija a migration. Se ela aplicou só parte das mudanças, veja `prisma migrate resolve`. |

**Rollback manual:** liste as revisões e mande todo o tráfego para uma que estava ok. Isso não desfaz migrations.

```bash
gcloud run revisions list --service=enquadre-api --region=southamerica-east1
```

```bash
gcloud run services update-traffic enquadre-api --region=southamerica-east1 --to-revisions=NOME_DA_REVISAO=100
```

## A confirmar na primeira configuração

Esta pipeline foi escrita sem acesso à documentação do Google Cloud e do Firebase nesta sessão. Os testes cobrem a lógica com um `gcloud` falso, e a imagem foi testada localmente em modo produção. Confira no primeiro deploy de staging:

- o formato JSON de `gcloud run services describe` (`status.traffic`, `status.latestReadyRevisionName`) e a URL da tag `candidate`;
- se o Firebase Hosting encaminha para um serviço em `southamerica-east1`;
- o `TRUST_PROXY_HOPS` quando o pedido passa pelo Firebase: com `1`, todos os pedidos podem parecer vir do mesmo endereço, e o limite de magic links por endereço passa a valer para todo mundo junto. Compare o IP do log da API com o seu;
- se o Firebase guarda em cache alguma resposta de `/v1`: não deveria, porque a API não manda `Cache-Control` público;
- a camada gratuita do Cloud Run em `southamerica-east1` e o tamanho da imagem no Artifact Registry;
- a região do Neon em São Paulo.
