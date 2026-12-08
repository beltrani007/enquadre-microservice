# Plano de reescrita: Clean Architecture e SOLID

07/12/2026 · Revisão do código das fases 1 a 5 e proposta de reescrita incremental, sem mudar o contrato da API.

## Resumo

O motor fiscal (`src/tax-engine`) já é um núcleo de domínio limpo: TypeScript puro, sem NestJS, Prisma ou I/O, com regra de lint que garante isso. O resto do código segue o padrão "service do NestJS que faz tudo". Cada service lê e grava no Prisma, aplica a regra de negócio, lança exceções HTTP e monta a resposta da API. Funciona e está bem testado (180 testes), mas as camadas estão misturadas. Isso dificulta testar regras sem banco, trocar infraestrutura (provedor de e-mail, banco) e extrair módulos depois, como o plano original prevê.

A proposta é reorganizar cada módulo em quatro camadas (domínio, aplicação, infraestrutura e apresentação), com dependências apontando só para dentro e regras de lint que impedem o retrocesso. A reescrita é incremental, um contexto por PR. Os testes ponta a ponta atuais não mudam e servem de prova de que o comportamento ficou igual.

## O que a revisão encontrou

| #   | Onde                                                                     | Problema                                                                                                                                              | Princípio                      |
| --- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| 1   | Todos os services (`auth`, `totp`, `company`, `patients`, `invoices`...) | Usam `PrismaService` direto: regra de negócio e acesso a dados no mesmo lugar; os tipos gerados pelo Prisma (`Company`, `Patient`) vazam até a API    | Inversão de dependência (D)    |
| 2   | Services                                                                 | Lançam `BadRequestException`, `ConflictException` e outras exceções HTTP: a regra de negócio conhece o protocolo                                      | Responsabilidade única (S)     |
| 3   | `CompanyService`, `PatientsService`, `MonthlyRecordsService`             | Montam a resposta da API (`toCompanyResponse`, `toResponse`) dentro do service                                                                        | S                              |
| 4   | `AuthService`                                                            | Gera o token, grava o link, monta o texto do e-mail e envia; recebe o `Env` inteiro só para usar `APP_URL`                                            | S, segregação de interface (I) |
| 5   | `TotpService`                                                            | Gera códigos de recuperação com `randomBytes` direto (aleatoriedade não injetável) e conta falhas de MFA na tabela de sessões, que é de outro service | D, S                           |
| 6   | `MonthlyRecordsService.resolve`                                          | Uma leitura (`GET`) abre o mês dos pacientes e grava linhas: consulta com efeito colateral                                                            | Separação comando/consulta     |
| 7   | Módulos                                                                  | `calculations` depende de `monthly-records`, que depende de `invoices`; não há regra que limite quem importa quem                                     | Acoplamento                    |
| 8   | `ConsoleMailer` (desenvolvimento)                                        | Imprime o e-mail completo do destinatário no log, contra a regra do `CLAUDE.md`                                                                       | Privacidade (bug)              |
| 9   | `ProLaboreService.pay`                                                   | Grava o resultado do motor com `as unknown as Prisma.InputJsonValue`: sem mapeamento explícito do que vai para a auditoria                            | Contrato da auditoria          |
| 10  | Regras soltas                                                            | `resolveInvoiceDay`, `normalizeEmail`, filtros de status do paciente e "mês fechado" moram em services e helpers, não num domínio testável sem banco  | S                              |

O que já está bom e fica:

- motor fiscal puro, com tabelas versionadas e memória de cálculo;
- `Clock` e `Mailer` injetados por token;
- validação com zod gerando o OpenAPI;
- guards de sessão e de empresa;
- criptografia por campo com contexto;
- testes ponta a ponta contra Postgres.

## Arquitetura alvo

Cada contexto de negócio vira uma pasta com as quatro camadas. As dependências só apontam para dentro: apresentação e infraestrutura dependem de aplicação, que depende de domínio.

```
src/
  shared/                        núcleo compartilhado
    domain/                      DomainError, Money (centavos), YearMonth, IsoDate
    application/                 portas comuns: Clock, Cipher, TokenGenerator, UnitOfWork
    infrastructure/              PrismaService, AES-GCM, relógio do sistema, config (env)
    presentation/                filtro DomainError → HTTP, pipe do zod, guards, decorators
  tax-engine/                    domínio fiscal puro (como está hoje)
  modules/
    identity/                    magic link, sessões, TOTP
    company/                     onboarding, ajustes, regras de meses
    patients/
    invoices/                    checklist de notas (meses dos pacientes)
    bookkeeping/                 competências (histórico mensal)
    deadlines/                   prazos e status das obrigações
    calculations/                painel, pró-labore com auditoria, fechamento
    (cada um com)
      domain/                    entidades, value objects e regras puras; erros de domínio
      application/               um caso de uso por classe; portas (repositórios, Mailer)
      infrastructure/            repositórios Prisma e mapeadores linha ↔ entidade
      presentation/              controllers, schemas zod, presenters (entidade → JSON)
```

**Regras de cada camada**

- **Domínio:** TypeScript puro, sem NestJS, Prisma, zod ou I/O. Regras como "o dia de emissão só existe no modo dia fixo", "mês fechado não aceita edição" e "apelido não pode parecer CPF" viram funções ou métodos de entidades, testados sem banco.
- **Aplicação:** um caso de uso por classe (`RequestMagicLink`, `PayProLabore`, `CloseMonth`...), com um método `execute`. Fala só com portas (interfaces) e lança erros de domínio. A transação é uma porta (`UnitOfWork`), não um `prisma.$transaction` no caso de uso.
- **Infraestrutura:** implementa as portas: repositórios Prisma, mapeadores, mailers, cifra AES-GCM e gerador de tokens. É a única camada que importa `src/generated/prisma`.
- **Apresentação:** controllers só validam a entrada com zod, chamam o caso de uso e passam o resultado por um presenter. Um filtro global traduz `DomainError` (`not_found`, `conflict`, `invalid`, `forbidden`) para o status HTTP e o mesmo corpo `{ statusCode, code }` de hoje.

**Como o lint garante isso:** a regra que hoje isola o motor fiscal (`no-restricted-imports` no `eslint.config`) passa a valer por camada:

- o domínio não importa aplicação, infraestrutura, NestJS, Prisma nem zod;
- a aplicação não importa infraestrutura, apresentação nem Prisma;
- um módulo só importa outro pelo `application/` dele (casos de uso e portas públicas), nunca pelo repositório.

**Decisão pendente: NestJS na camada de aplicação.** Opção recomendada: os casos de uso usam só `@Injectable()` e `@Inject(TOKEN)`, que são metadados sem lógica. A alternativa purista (casos de uso sem NestJS, montados com `useFactory` em cada módulo) isola mais, mas dobra o código de ligação.

## Como reescrever

A API não muda: rotas, corpos, códigos de erro e OpenAPI ficam iguais. Os testes ponta a ponta atuais não mudam em nenhum PR da reescrita. Se um deles quebrar, o comportamento mudou e o PR não está pronto.

O TDD continua valendo:

- **Red:** cada caso de uso ganha testes unitários com repositórios em memória, escritos antes da mudança.
- **Green:** o código é movido para o caso de uso até os testes passarem.
- **Refactor:** o código antigo é removido.

As implementações em memória das portas vivem em `test/fakes/` e seguem o mesmo contrato das reais (Liskov). Um teste de contrato compartilhado roda contra as duas.

| Etapa | Conteúdo                                                                                                                                                                                                                                | Pronto quando                                                                                                                                                               |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R0    | Fundação: `shared/` (DomainError, value objects, portas comuns, filtro de erros), regras de lint por camada, seção de arquitetura no `CLAUDE.md` e nesta doc                                                                            | Lint barra uma importação proibida num teste de fixture; todos os testes atuais passam                                                                                      |
| R1    | `identity`: casos de uso de magic link, sessão e TOTP; repositórios de usuário, sessão e token; template de e-mail fora do caso de uso; gerador de aleatoriedade injetável. Corrige o item 8 (e-mail mascarado no `ConsoleMailer`)      | Testes de login com e sem TOTP iguais; unitários dos casos de uso sem banco; nenhum e-mail completo nos logs                                                                |
| R2    | `company` e `patients`: onboarding, ajustes, cadastro de pacientes; regras de meses e de apelido no domínio; presenters                                                                                                                 | Idem, com os testes de cadastros                                                                                                                                            |
| R3    | `invoices` e `bookkeeping`: abrir o mês vira um comando explícito (`OpenPatientMonth`), chamado pelos casos de uso que precisam dele, e as consultas deixam de gravar (item 6)                                                          | Idem; histórico, painel, pró-labore e fechamento não gravam no banco. A tela de notas é a exceção: visitá-la começa o mês e congela as tarifas, como o contrato atual exige |
| R4    | `deadlines` e `calculations`: painel, pró-labore e fechamento como casos de uso; auditoria com mapeamento explícito (item 9); erros do motor fiscal viram `DomainError` 422; `health` e o seed das tabelas fiscais passam para `shared` | Teste de dezembro de 2026 igual; unitários de `PayProLabore` e `CloseMonth` com fakes; nada fora de `shared/`, `modules/` e `tax-engine/`                                   |

Cada etapa é um PR, empilhado como as fases. A fase 6 (prazos e lembretes) começa depois de R4, já na estrutura nova, para não escrever código que seria reescrito logo em seguida.

## Situação

A reescrita está completa em cinco PRs empilhados: R0 (#19), R1 (#20), R2 (#21), R3 (#22) e R4 (#26). Onde cada achado foi tratado:

| #   | Tratado em | Como                                                                                                                                   |
| --- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | R1 a R4    | Casos de uso falam com portas; só `infrastructure/` importa o Prisma, com mapeadores explícitos                                        |
| 2   | R0 a R4    | Regras lançam `DomainError`; o filtro global traduz para HTTP                                                                          |
| 3   | R2 a R4    | Presenters em `presentation/` montam as respostas                                                                                      |
| 4   | R1         | `RequestMagicLink` recebe só a URL do app; o texto do e-mail fica fora do caso de uso                                                  |
| 5   | R1         | Códigos de recuperação por porta injetável; falhas de MFA no repositório de sessões                                                    |
| 6   | R3         | `OpenPatientMonth` é um comando explícito; histórico, painel, pró-labore e fechamento só leem. A tela de notas abre o mês por contrato |
| 7   | R0 a R4    | Lint por camada e entre módulos; grafo sem ciclos (`company → bookkeeping → invoices → patients`)                                      |
| 8   | R1         | `ConsoleMailer` mascara o e-mail                                                                                                       |
| 9   | R4         | `auditEntry` escolhe campo a campo o que vai para a auditoria                                                                          |
| 10  | R1 a R4    | Regras no domínio de cada módulo, com testes unitários sem banco                                                                       |

## Riscos

- **Mais arquivos e mais código de ligação.** É o custo da separação. Os casos de uso pequenos e os presenters compensam na leitura e nos testes.
- **Transações atravessando repositórios.** O `UnitOfWork` usa `prisma.$transaction` interativo, e os repositórios recebem o cliente da transação. Precisa de um teste de rollback (a auditoria do pró-labore e o onboarding já têm casos tudo ou nada).
- **Tempo.** Cinco PRs antes da fase 6. A alternativa é pular a reescrita dos módulos já feitos e só aplicar a estrutura do R0 em diante. Não recomendo: os dois estilos conviveriam no repositório por muito tempo.
