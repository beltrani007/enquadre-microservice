# enquadre-microservice

Backend do **PSIEnquadre**, app que ajuda psicólogas com CNPJ no Simples Nacional a manter o Anexo III pelo Fator R.

Todo mês, o app responde: "quanto preciso me pagar de pró-labore para continuar pagando 6% e não 15,5%?". Ele também lembra de emitir as notas dos pacientes e de cumprir os prazos fiscais. No MVP, o app calcula, avisa e registra; não emite nota nem transmite declaração.

> **Status:** as 7 fases do plano estão prontas no código (fundação, motor fiscal, dados e conta, cadastros, cálculos das telas, prazos e lembretes, LGPD e deploy). Falta o deploy em produção, descrito em [`docs/operacao.md`](docs/operacao.md). O plano está em [`docs/plano-implementacao.md`](docs/plano-implementacao.md).

## O que o backend entrega

- **Pró-labore e Fator R:** Fator R dos últimos 12 meses, anexo, DAS estimado nos Anexos III e V, pró-labore mínimo do mês e o custo dele (INSS, IRRF com o redutor de 2026, valor líquido).
- **Notas do mês:** checklist de NFS-e e recibos por paciente, com o número da NFS-e. O paciente tem só o que a nota e o recibo pedem: nome, CPF, quem paga, início e frequência.
- **Prazos fiscais:** pró-labore, DAS, DARF do INSS e IRRF, DCTFWeb, DMED e DEFIS, com o status de cada um.
- **Lembretes:** feed de agenda (.ics/webcal) e e-mail na véspera e no dia, sem citar pacientes.
- **Conta e LGPD:** login por magic link com 2FA opcional, exportação dos dados em JSON e CSV, exclusão real da conta.

## Stack

| Camada               | Escolha                                                                            |
| -------------------- | ---------------------------------------------------------------------------------- |
| Linguagem            | TypeScript (strict)                                                                |
| API                  | NestJS, REST com contrato OpenAPI                                                  |
| Banco                | PostgreSQL com Prisma                                                              |
| Testes               | Vitest, fast-check, Testcontainers, Supertest                                      |
| Hospedagem do piloto | Cloud Run (API) e Neon (Postgres), os dois em São Paulo; front no Firebase Hosting |
| Agendamento          | GitHub Actions agendado                                                            |
| E-mail               | Resend ou Brevo, plano gratuito                                                    |

O frontend (PWA) fica em outro repositório e consome esta API pelo OpenAPI.

## Arquitetura

Monólito modular em Clean Architecture: um processo NestJS com um módulo por contexto de negócio e um **motor fiscal em TypeScript puro**, que não depende de NestJS, Prisma nem I/O. O motor recebe dados, devolve resultados com a memória de cálculo e é coberto pelos casos de teste CT-01 a CT-11 da PRD.

```
src/
  tax-engine/        funções puras + tabelas fiscais versionadas por vigência
  shared/            DomainError, portas comuns (Clock, Cipher, UnitOfWork...), Prisma, cripto, config, e-mail
  modules/
    identity/        magic link, sessões, TOTP
    company/         onboarding e ajustes
    patients/        cadastro com nome, CPF e pagador cifrados
    invoices/        checklist de notas do mês
    bookkeeping/     histórico mensal, previsão de receita, mês fechado
    deadlines/       prazos gerados por regra e o que já foi feito
    calculations/    painel, pró-labore com auditoria, fechamento
    reminders/       feed de agenda (.ics) e e-mail diário de lembretes
prisma/              schema e migrations
```

Cada módulo tem quatro camadas, com dependências apontando para dentro:

- **`domain/`:** regras puras;
- **`application/`:** um caso de uso por classe e as portas que ele usa;
- **`infrastructure/`:** repositórios Prisma e adaptadores;
- **`presentation/`:** controllers, schemas zod e presenters.

Um módulo só usa outro pela camada `application/`, e o grafo entre módulos não tem ciclos. Uma regra de lint (`eslint.architecture.mjs`) barra importações fora dessas regras. Detalhes em [`docs/plano-reescrita.md`](docs/plano-reescrita.md).

O código (identificadores, rotas, comentários, testes e mensagens de commit) é escrito em inglês. Termos fiscais brasileiros sem tradução direta ficam como nomes de domínio: `factorR`, `proLabore`, `das`, `inss`, `irrf`, `annexIII`.

## Princípios

- **Correção antes de funcionalidade.** Nenhum valor fiscal fica fixo no código: as tabelas são versionadas por vigência e cada mês é calculado com a tabela vigente nele.
- **Privacidade (LGPD).** Nome, CPF e pagador do paciente são cifrados na aplicação (AES-256-GCM). As respostas mostram o CPF mascarado, exceto o tomador da nota; toda resposta leva `Cache-Control: no-store`. E-mails, agenda e logs nunca citam pacientes, e os dados pessoais de um paciente podem ser apagados sem perder o histórico fiscal. As regras estão em [`docs/plano-implementacao.md`](docs/plano-implementacao.md#dados-dos-pacientes-fase-8).
- **Transparência.** Todo número tem um "como calculamos" com a fórmula e os valores do mês.
- **Dinheiro exato.** Valores em centavos inteiros e arredondamentos explícitos.

## Como rodar

Requisitos: Node 22 (`.nvmrc`), pnpm 10 e Docker (ou um Postgres 16 local).

```bash
cp .env.example .env   # e preencha ENCRYPTION_KEYS e JOBS_SECRET (os comandos para gerar estão no arquivo)
pnpm install
pnpm db:up             # Postgres do docker-compose
pnpm db:migrate        # aplica as migrations
pnpm build && pnpm db:seed   # grava as tabelas fiscais no banco
pnpm dev               # API em http://localhost:3000; os e-mails (magic link) saem no terminal
```

| Comando          | O que faz                                                                                |
| ---------------- | ---------------------------------------------------------------------------------------- |
| `pnpm test`      | Testes unitários e ponta a ponta (Vitest); os de ponta a ponta usam o Postgres do `.env` |
| `pnpm lint`      | ESLint, inclusive a regra que impede o motor fiscal de importar NestJS, Prisma ou I/O    |
| `pnpm typecheck` | Checagem de tipos sem gerar arquivos                                                     |
| `pnpm format`    | Prettier                                                                                 |
| `pnpm build`     | Gera o client do Prisma e compila para `dist/`                                           |
| `pnpm db:deploy` | Aplica as migrations e o seed das tabelas fiscais (usado no deploy)                      |

Rotas úteis: `GET /health` (não toca no banco), `GET /health/db`, documentação em `/v1/docs` e contrato em `/v1/openapi.json`.

Login: `POST /v1/auth/magic-link`, `POST /v1/auth/magic-link/verify`, `POST /v1/auth/totp/verify`, `GET /v1/auth/me` e `POST /v1/auth/logout`. 2FA: `POST /v1/auth/totp/setup`, `POST /v1/auth/totp/enable` e `DELETE /v1/auth/totp`. Toda rota exige sessão, exceto as marcadas como públicas.

Cadastros: `POST /v1/onboarding`, `GET` e `PATCH /v1/company`, `GET`, `POST` e `PATCH /v1/patients`, `GET /v1/patients/{id}/invoice-recipient` (nome e CPF completos de quem recebe a nota), `DELETE /v1/patients/{id}/personal-data` (apaga nome, CPF e pagador e mantém os meses), `GET /v1/invoices/{mes}` e `PATCH /v1/invoices/{mes}/{pacienteId}`, `GET /v1/monthly-records?from=&to=` e `PUT /v1/monthly-records/{mes}`. Sem faturamento informado, o mês usa a previsão pela soma dos pacientes (sessões × valor).

Telas calculadas: `GET /v1/dashboard/{mes}` (Fator R, anexo, DAS nos dois anexos, economia, pró-labore mínimo, avisos do RF-08, prazos atrasados e dos próximos 30 dias, tarefas do mês e série anual), `GET /v1/pro-labore/{mes}` e `POST /v1/pro-labore/{mes}/payment` (grava o valor pago, marca o prazo como feito e guarda o cálculo auditado numa transação), `GET` e `POST /v1/closing/{mes}` (checklist e Fator R projetado; fechar congela a receita prevista e bloqueia edições do mês).

Prazos (RF-12 e RF-13): `GET /v1/deadlines/{mes}` (itens que vencem no mês, com a data nominal, o ajuste para dia útil e o status), `GET /v1/deadlines/annual?year=` (DMED e DEFIS do ano) e `PUT` ou `DELETE /v1/deadlines/{tipo}/{referencia}/done` (marca ou desmarca como feito; a referência é `AAAA-MM`, ou `AAAA` nos anuais).

Lembretes (RF-14):

- `GET /v1/calendar/link` e `POST /v1/calendar/link/renew` mostram ou renovam o link da agenda. Renovar invalida o link anterior.
- `GET /v1/calendar/{token}.ics` é público e lista os prazos dos próximos 15 meses, com alarme às 9h da véspera. O token tem 32 bytes aleatórios; no banco ficam só o hash e uma cópia cifrada, e os logs mostram `***` no lugar dele.
- `POST /v1/internal/jobs/reminders` é o job diário, chamado pelo agendador com o cabeçalho `X-Job-Secret` (igual a `JOBS_SECRET`). Ele manda um e-mail por empresa e momento (véspera ou dia) com os prazos ainda não feitos. Cada lembrete é registrado antes do envio, então rodar o job duas vezes não repete e-mails; se o envio falha, o registro é desfeito e a próxima execução tenta de novo.

Conta e LGPD:

- `GET /v1/export?format=json` baixa todos os dados da conta num JSON; `format=csv` baixa um zip com um CSV por tabela (UTF-8 com BOM, abre direto no Excel). Nome, CPF e pagador dos pacientes saem decifrados; segredos, hashes e sessões ficam de fora.
- `DELETE /v1/account` apaga a conta e tudo dela na hora. Exige um login dos últimos 15 minutos ou o código do TOTP no corpo (`{ "code": "123456" }`); sem isso responde 403 `reauthentication_required` com os métodos aceitos.

Segurança: limite de requisições por sessão (ou por IP sem sessão) e de magic links por e-mail e por IP, com 429 `too_many_requests` e `Retry-After`; cabeçalhos do helmet (CSP fechada, HSTS, `frame-ancestors 'none'`); CORS só para o `APP_URL`, com cookies.

Títulos da agenda e e-mails são genéricos ("Pagar o DAS de 11/2026"): sem pacientes, valores ou nome fantasia.

O desenvolvimento segue TDD e as convenções do [`CLAUDE.md`](CLAUDE.md).

## Documentação

- [Plano de implementação](docs/plano-implementacao.md): decisões, modelo de dados, API, segurança, fases e pendências.
- [Deploy contínuo](docs/deploy.md): como um merge chega ao staging e à produção, configuração do Google Cloud, do Neon e do GitHub, e o que fazer quando um deploy falha.
- [Roteiro de operação](docs/operacao.md): domínio, e-mail, lembretes diários, monitor, variáveis, troca de chaves e restauração.

## Aviso

O PSIEnquadre é uma ferramenta de cálculo e organização. Não é serviço de contabilidade e não substitui a escrituração feita por um contador.
