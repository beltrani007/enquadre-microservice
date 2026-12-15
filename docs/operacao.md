# Roteiro de operação

Como pôr a API no ar e mantê-la: contas, primeiro deploy, variáveis, troca de chaves, restauração e incidentes. A pipeline de deploy (staging, aprovação para produção, migrations e rollback) está em [`deploy.md`](deploy.md); este roteiro cobre o resto. Nos exemplos, troque `seudominio.com.br` pelo domínio registrado.

## Peças

| Peça              | Serviço                         | Papel                                                             |
| ----------------- | ------------------------------- | ----------------------------------------------------------------- |
| API               | Render, plano gratuito          | Staging e produção, publicados pelo CD ([`deploy.md`](deploy.md)) |
| Banco             | Neon, plano gratuito, us-east-1 | Postgres com TLS, criptografia de disco e restauração por ponto   |
| E-mail            | Resend                          | Magic links e lembretes, enviados de um domínio verificado        |
| Lembretes diários | GitHub Actions                  | `.github/workflows/reminders.yml` chama o job às 8h de Brasília   |
| Monitor           | UptimeRobot ou similar          | Chama `GET /health` a cada 5 minutos e mantém a API acordada      |
| Domínio           | registro.br                     | `app.` para o front, `api.` para a API e o remetente dos e-mails  |

Os planos gratuitos mudam com frequência. Antes do primeiro deploy, confira no site de cada serviço: as horas mensais do Render (um serviço ligado o mês todo precisa caber), a janela de restauração do Neon e o limite diário de e-mails do Resend.

## Primeiro deploy

### 1. Domínio

1. Registre o domínio no registro.br.
2. Use subdomínios do mesmo domínio para o front (`app.seudominio.com.br`) e para a API (`api.seudominio.com.br`). O cookie de sessão é `SameSite=Lax` e só vai junto quando front e API são do mesmo site.

### 2. Banco, API e pipeline de deploy

Siga [`deploy.md`](deploy.md): projeto no Neon em AWS US East 1 com um branch `staging`, os dois serviços do Render pelo Blueprint e os environments do GitHub. A API usa a URL **pooled** do Neon (`DATABASE_URL`) e as migrations usam a **direta** (`MIGRATION_DATABASE_URL`).

Além das variáveis listadas lá, cada serviço do Render precisa de `MAIL_DRIVER=resend`, `RESEND_API_KEY` (passo 3) e `TRUST_PROXY_HOPS=1`. A tabela completa está em [Variáveis de ambiente](#variáveis-de-ambiente).

Depois do primeiro deploy:

1. Em **Settings > Custom Domains** do serviço de produção, adicione `api.seudominio.com.br` e crie o CNAME no registro.br. O Render emite o certificado TLS.
2. Confira `https://api.seudominio.com.br/health` (status `ok`) e `/health/db` (banco alcançável).

### 3. E-mail (Resend)

1. Em **Domains**, adicione `seudominio.com.br`.
2. Crie no registro.br os registros DNS que o Resend mostrar (SPF e DKIM) e espere o status **Verified**. Um registro DMARC (`_dmarc`, `v=DMARC1; p=none;`) ajuda a entrega.
3. Em **API Keys**, crie uma chave com permissão **Sending access**, restrita ao domínio. Esse é o `RESEND_API_KEY`.
4. O remetente é o `MAIL_FROM`, por exemplo `PSIEnquadre <no-reply@seudominio.com.br>`.

### 4. Segredos

Gere localmente (Node 22), um de cada para staging e para produção, e guarde num gerenciador de senhas. Nada disso entra no repositório, em issue ou em chat.

```bash
node -e "console.log('1:' + require('crypto').randomBytes(32).toString('base64'))"
```

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

O primeiro comando gera o `ENCRYPTION_KEYS`; o segundo, o `JOBS_SECRET`. Use valores diferentes em staging e em produção. **Perder o `ENCRYPTION_KEYS` torna ilegíveis os apelidos dos pacientes, os segredos do TOTP e os links da agenda.**

### 5. Lembretes diários (GitHub Actions)

1. Em **Settings > Environments**, crie o environment `reminders`. Em **Deployment branches and tags**, escolha **Selected branches** e permita só a `main`: assim nenhum outro branch lê os secrets.
2. Nesse environment, crie os secrets `API_URL` (`https://api.seudominio.com.br`) e `JOBS_SECRET` (o mesmo do serviço de produção no Render). Os lembretes rodam só em produção.
3. Em **Actions > Lembretes diários > Run workflow**, rode uma vez à mão. A resposta esperada é `{"sent":0,"failed":0}` enquanto nenhum prazo estiver na véspera ou no dia.
4. O GitHub só roda agendamentos do branch padrão e pode atrasar alguns minutos. Repetir a execução não duplica e-mails: cada lembrete é registrado antes do envio.

### 6. Monitor (UptimeRobot)

1. Crie um monitor **HTTP(s)** para `https://api.seudominio.com.br/health`, a cada 5 minutos, com alerta por e-mail.
2. `/health` não toca no banco nem conta no limite de requisições, então o monitor não acorda o Neon nem é bloqueado.

### 7. Pronto quando

- A usuária piloto pede o magic link em `app.seudominio.com.br`, recebe o e-mail e entra.
- Ela recebe o primeiro lembrete por e-mail às 8h da véspera do próximo prazo (por exemplo, o DAS do dia 20), ou assina a agenda pelo link de `GET /v1/calendar/link`.

## Variáveis de ambiente

| Variável                | Produção                                   | Observação                                                                |
| ----------------------- | ------------------------------------------ | ------------------------------------------------------------------------- |
| `NODE_ENV`              | `production`                               | Liga o cookie `Secure` e as regras abaixo                                 |
| `PORT`                  | definida pelo Render                       | Padrão 3000                                                               |
| `LOG_LEVEL`             | `info`                                     | Os logs nunca têm pacientes, e-mails completos, cookies ou tokens         |
| `DATABASE_URL`          | secreta                                    | URL pooled do Neon, com `sslmode=require`                                 |
| `APP_URL`               | `https://app.seudominio.com.br`            | Destino dos magic links e única origem aceita pelo CORS                   |
| `API_URL`               | `https://api.seudominio.com.br`            | Base dos links da agenda                                                  |
| `ENCRYPTION_KEYS`       | secreta                                    | `versão:base64`, separadas por vírgula; a maior versão cifra              |
| `JOBS_SECRET`           | secreta, obrigatória                       | Ao menos 32 caracteres; igual ao do environment `reminders`               |
| `MAIL_DRIVER`           | `resend`                                   | `console` e `memory` são recusados em produção                            |
| `RESEND_API_KEY`        | secreta                                    | Obrigatória com `resend`                                                  |
| `MAIL_FROM`             | `PSIEnquadre <no-reply@seudominio.com.br>` | Precisa ser do domínio verificado; o padrão de desenvolvimento é recusado |
| `RATE_LIMIT_PER_MINUTE` | `300` (padrão)                             | Por sessão, ou por endereço IP sem sessão                                 |
| `MAGIC_LINKS_PER_HOUR`  | `5` (padrão)                               | Por e-mail e por endereço IP                                              |
| `TRUST_PROXY_HOPS`      | `1`                                        | O proxy do Render; sem isso todos os pedidos parecem vir do mesmo IP      |

A API não sobe com uma variável faltando ou inválida e diz qual é no log.

## Troca de chaves e segredos

### Chave de criptografia (`ENCRYPTION_KEYS`)

Cada valor cifrado guarda a versão da chave que o cifrou (`v1.…`). A maior versão cifra o que é novo; as outras só decifram.

1. Gere uma chave nova com o comando da seção 4 e troque o prefixo `1:` pelo próximo número.
2. No Render, ponha a nova **antes** das antigas: `2:<nova>,1:<antiga>`. Salve; o Render publica de novo.
3. Daí em diante, todo valor gravado usa a versão 2. Os antigos continuam legíveis com a chave 1.
4. **Não remova a chave antiga** enquanto houver valores dela. Para contar, no SQL Editor do Neon:

```sql
SELECT
  (SELECT count(*) FROM patients  WHERE nickname_encrypted       LIKE 'v1.%') AS patients,
  (SELECT count(*) FROM users     WHERE totp_secret_encrypted    LIKE 'v1.%') AS totp,
  (SELECT count(*) FROM companies WHERE calendar_token_encrypted LIKE 'v1.%') AS calendar;
```

Ainda não há um comando que recifre tudo com a chave nova. Até existir, a chave antiga fica na lista. Se ela vazou, trate como incidente: troque também os segredos do TOTP (cada usuária desativa e ativa de novo) e renove os links da agenda.

### Outros segredos

| Segredo          | Como trocar                                                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `JOBS_SECRET`    | Gere um novo, troque no Render e no environment `reminders` do GitHub. Até os dois baterem, o job responde 401 e o lembrete sai no dia seguinte |
| `RESEND_API_KEY` | Crie uma chave nova no Resend, troque no Render e revogue a antiga                                                                              |
| `DATABASE_URL`   | Troque a senha do papel no Neon (**Roles > Reset password**) e atualize no Render e no `MIGRATION_DATABASE_URL` do GitHub                       |
| Sessões          | Para desconectar todo mundo, no SQL Editor do Neon: `DELETE FROM sessions;`                                                                     |

## Backup e restauração (Neon)

O Neon guarda o histórico do banco por uma janela que depende do plano; confira a atual no painel.

1. Em **Branches**, crie um branch a partir de um ponto no tempo anterior ao problema.
2. Confira os dados nele pelo SQL Editor.
3. Para voltar o banco principal, use **Restore** nesse ponto no tempo, ou aponte o `DATABASE_URL` do Render (e o `MIGRATION_DATABASE_URL` do GitHub) para o branch restaurado.
4. Um banco restaurado de antes de uma migration recebe a migration de novo no próximo deploy, sem perda.

Contas excluídas somem na hora do banco principal e saem dos backups quando a janela de restauração passa (LGPD; ver o plano de implementação).

## Rotina e incidentes

| Sintoma                             | O que olhar                                                                                                                          |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Monitor acusa a API fora            | **Logs** do serviço no Render. Uma variável inválida aparece no início do log                                                        |
| O workflow de lembretes falhou      | O GitHub avisa por e-mail. Veja o log do workflow e rode de novo à mão: lembretes já enviados não se repetem                         |
| `failed` maior que zero na resposta | O Resend recusou e-mails. Veja **Logs** no painel do Resend (domínio, limite diário). A próxima execução tenta de novo               |
| Magic link não chega                | Painel do Resend e caixa de spam. Cada e-mail pede no máximo 5 links por hora; passar disso não gera erro, só não envia              |
| Deploy quebrou a API                | O CD volta o código sozinho se o smoke test falhar ([`deploy.md`](deploy.md)). Migrations não voltam: corrija com uma migration nova |
