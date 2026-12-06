# enquadre-microservice

Backend do **PSIEnquadre**, app que ajuda psicólogas com CNPJ no Simples Nacional a manter o Anexo III pelo Fator R.

Todo mês, o app responde: "quanto preciso me pagar de pró-labore para continuar pagando 6% e não 15,5%?". Ele também lembra de emitir as notas dos pacientes e de cumprir os prazos fiscais. No MVP, o app calcula, avisa e registra; não emite nota nem transmite declaração.

> **Status:** planejamento. Ainda não há código. O plano de implementação está em [`docs/plano-implementacao.md`](docs/plano-implementacao.md) e a primeira fase é a fundação do projeto.

## O que o backend entrega

- **Pró-labore e Fator R:** Fator R dos últimos 12 meses, anexo, DAS estimado nos Anexos III e V, pró-labore mínimo do mês e o custo dele (INSS, IRRF com o redutor de 2026, valor líquido).
- **Notas do mês:** checklist de NFS-e e recibos por paciente, com pacientes cadastrados só por apelido.
- **Prazos fiscais:** pró-labore, DAS, DARF do INSS e IRRF, DCTFWeb, DMED e DEFIS, com o status de cada um.
- **Lembretes:** feed de agenda (.ics/webcal) e e-mail na véspera e no dia, sem citar pacientes.
- **Conta e LGPD:** login por magic link com 2FA opcional, exportação dos dados em JSON e CSV, exclusão real da conta.

## Stack

| Camada | Escolha |
| --- | --- |
| Linguagem | TypeScript (strict) |
| API | NestJS, REST com contrato OpenAPI |
| Banco | PostgreSQL com Prisma |
| Testes | Vitest, fast-check, Testcontainers, Supertest |
| Hospedagem do piloto | Render (API) e Neon (Postgres), os dois nos EUA (leste), em planos gratuitos |
| Agendamento | GitHub Actions agendado |
| E-mail | Resend ou Brevo, plano gratuito |

O frontend (PWA) fica em outro repositório e consome esta API pelo OpenAPI.

## Arquitetura

Monólito modular: um processo NestJS com módulos separados e um **motor fiscal em TypeScript puro**, que não depende de NestJS, Prisma nem I/O. O motor recebe dados, devolve resultados com a memória de cálculo e é coberto pelos casos de teste CT-01 a CT-11 da PRD.

```
src/
  motor-fiscal/   funções puras + tabelas fiscais versionadas por vigência
  auth/  empresa/  competencias/  pacientes/  notas/
  calculos/  prazos/  agenda/  lembretes/  lgpd/
  common/         cripto, config, guard da empresa, erros
prisma/           schema, migrations, seed das tabelas fiscais
```

## Princípios

- **Correção antes de funcionalidade.** Nenhum valor fiscal fica fixo no código: as tabelas são versionadas por vigência e cada mês é calculado com a tabela vigente nele.
- **Privacidade.** Pacientes só por apelido, cifrado na aplicação (AES-256-GCM). E-mails, agenda e logs nunca citam pacientes.
- **Transparência.** Todo número tem um "como calculamos" com a fórmula e os valores do mês.
- **Dinheiro exato.** Valores em centavos inteiros e arredondamentos explícitos.

## Como rodar

Os comandos de instalação, testes e execução local entram aqui na fase 1, junto com o `docker-compose` do Postgres.

## Documentação

- [Plano de implementação](docs/plano-implementacao.md): decisões, modelo de dados, API, segurança, fases e pendências.

## Aviso

O PSIEnquadre é uma ferramenta de cálculo e organização. Não é serviço de contabilidade e não substitui a escrituração feita por um contador.
