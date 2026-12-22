# Plano de implementação: backend do PSIEnquadre (MVP)

06/12/2026 · Versão para discussão e comentários: [Claude Doc](https://claude.ai/artifact/8gXHfw2ZGryHdHj6LjcRP8)

## Resumo e decisões

O backend do MVP é uma API NestJS em TypeScript, num monólito modular sobre Postgres (Prisma), com o motor fiscal isolado e testado antes de qualquer endpoint. Tudo roda em planos gratuitos. O único custo previsto é o domínio próprio, que a PRD já pede reservar.

Base: [PRD do MVP](https://claude.ai/artifact/E3yXFVgYsSKprtUbRsLD5U) e as telas do canvas "App psicólogas — telas do MVP" (Painel, Pró-labore, Notas, Prazos e Fechar mês, versões celular e web).

| Tema                    | Decisão                                                                     | Por quê                                                                                                    |
| ----------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Linguagem               | TypeScript (strict)                                                         | O motor de cálculo em TS puro é exigência da PRD (RNF-01)                                                  |
| Framework               | NestJS                                                                      | API separada do front, com módulos, guards de auth e OpenAPI automático                                    |
| Arquitetura             | Monólito modular + endpoint de jobs                                         | Poucas usuárias no piloto; módulos com fronteiras claras permitem extrair serviços depois                  |
| Banco                   | PostgreSQL                                                                  | Dados relacionais, somas em janelas de 12 meses, unicidade por mês, transação na auditoria, dinheiro exato |
| Acesso a dados          | Prisma                                                                      | Migrations versionadas e client tipado                                                                     |
| Autenticação            | Magic link por e-mail + TOTP opcional, implementados no backend             | Sem senha para guardar; 2FA como pede a PRD                                                                |
| Hospedagem              | Render (API, plano gratuito) + Neon (Postgres gratuito)                     | Custo zero, deploy pelo GitHub                                                                             |
| Agendamento             | GitHub Actions agendado chama um endpoint protegido                         | Cron gratuito que funciona mesmo com a API dormindo                                                        |
| Lembretes               | Link de agenda (.ics/webcal) + e-mail no plano gratuito (Resend ou Brevo)   | Push e WhatsApp ficam fora do MVP: WhatsApp tem custo e push não foi escolhido                             |
| Frontend                | Repositório separado                                                        | Este repo é só API; o front gera um client tipado a partir do OpenAPI                                      |
| Padrão fiscal do piloto | Folha sem CPP, meta de Fator R de 28%                                       | Sem CPP já é a escolha conservadora; meta igual ao limite legal, com 29% e 30% como opções nos ajustes     |
| Privacidade             | Apelido do paciente cifrado na aplicação (AES-256-GCM)                      | Um vazamento do banco não expõe quem faz terapia                                                           |
| Dinheiro                | Centavos inteiros no banco e na API; decimal.js nos cálculos intermediários | Sem erro de ponto flutuante; arredondamentos explícitos                                                    |

## Arquitetura

Um só processo NestJS atende o front, o feed de agenda e o job de lembretes. O motor fiscal fica no centro, sem dependências: os módulos Cálculos, Prazos e Lembretes chamam o motor, que só recebe dados e devolve resultados.

```
 Front PWA                 Google/Apple Agenda        GitHub Actions
 (repo separado)           (assina o webcal)          (cron diário, 8h BRT)
      | HTTPS + cookie          | GET feed .ics            | POST /internal/jobs
      v                         v                          v
 +--------------------------------------------------------------------+
 | API NestJS no Render · um processo, módulos separados              |
 |                                                                    |
 |  Auth        Empresa       Pacientes e notas   Prazos e agenda     |
 |  Cálculos    Lembretes     LGPD                Cripto (AES-GCM)    |
 |                                                                    |
 |  +--------------------------------------------------------------+  |
 |  | Motor fiscal (TypeScript puro): Fator R, DAS, pró-labore,    |  |
 |  | INSS e IRRF, dias úteis e prazos · sem NestJS, Prisma ou I/O |  |
 |  +--------------------------------------------------------------+  |
 +--------------------------------------------------------------------+
      | Prisma                                         | lembretes e magic link
      v                                                v
 Postgres (Neon)  <-- seed --  Tabelas fiscais     E-mail (Resend ou Brevo)
 apelidos cifrados             (JSON no repo)      plano gratuito
```

Cada módulo tem controller, service e repositório próprios e só conversa com outro módulo pelo service. Assim, Lembretes ou Prazos podem virar serviços separados depois sem reescrever o motor.

```
src/
  motor-fiscal/   funções puras + tabelas/2026.json
  auth/  empresa/  competencias/  pacientes/  notas/
  calculos/  prazos/  agenda/  lembretes/  lgpd/
  common/         cripto, config, guard da empresa, erros
prisma/           schema.prisma, migrations, seed
```

## Modelo de dados

O modelo segue as seis entidades da PRD e acrescenta cinco tabelas de conta, auditoria e lembretes. Valores calculados (Fator R, DAS, pró-labore mínimo) não são gravados, exceto no CalculoAuditado. Todo valor em dinheiro é inteiro em centavos; todo mês é `AAAA-MM`; datas de vencimento são `date` no fuso America/Sao_Paulo.

| Tabela          | Campos principais                                                                                                                                                                                                                                          | Restrições e observações                                                                           |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Usuario         | id, email, totp_secret_cifrado, totp_ativo, codigos_recuperacao_hash[], criado_em                                                                                                                                                                          | email único. Novo, não está na PRD                                                                 |
| Sessao          | id, usuario_id, token_hash, expira_em, ultimo_uso, user_agent                                                                                                                                                                                              | Token opaco; só o hash fica no banco. Novo                                                         |
| MagicLinkToken  | id, email, token_hash, expira_em (15 min), usado_em                                                                                                                                                                                                        | Uso único. Novo                                                                                    |
| Empresa         | id, usuario_id, nome_fantasia, data_inicio_atividade, meta_fator_r (padrão 0,28), incluir_cpp (padrão false), dia_pro_labore (1 a 28, padrão 5), modo_emissao, dia_emissao, dependentes_ir, lembrete_email (bool), agenda_token_hash, agenda_token_cifrado | Uma por usuária. O token da agenda é cifrado para a tela poder mostrar e copiar o link             |
| Competencia     | empresa_id, mes, faturamento, faturamento_origem (informado, pacientes), pro_labore_bruto, pro_labore_pago_em, outra_folha, das_real, fechada_em                                                                                                           | Chave empresa_id + mes. `fechada_em` é novo, para a tela Fechar o mês                              |
| Paciente        | id, empresa_id, nome_cifrado, cpf_cifrado, pagador_cifrado (nome e CPF de quem paga), inicio_atendimento, frequencia, valor_sessao, sessoes_mes_padrao, tipo_documento (nfse, nfse_recibo), status (ativo, pausado, arquivado), anonimizado_em             | Só os dados que a NFS-e e o recibo exigem; nenhum dado clínico. Ver "Dados dos pacientes" (fase 8) |
| AtendimentoMes  | paciente_id, mes, sessoes, valor_sessao, nota_emitida_em, numero_nota, recibo_emitido_em                                                                                                                                                                   | Chave paciente_id + mes. Criado na primeira abertura do mês, com valor copiado do cadastro         |
| ObrigacaoStatus | empresa_id, tipo, mes_referencia, vencimento, feito_em                                                                                                                                                                                                     | Chave empresa_id + tipo + mes_referencia. Só existe quando a usuária marca "feito"                 |
| TabelaFiscal    | id, vigencia_inicio, vigencia_fim, dados (jsonb: faixas dos Anexos III e V, salário mínimo, teto do INSS, tabela do IRRF, redutor)                                                                                                                         | Nunca editada; uma nova vigência é uma nova linha. Origem: arquivos JSON versionados no repo       |
| CalculoAuditado | id, empresa_id, mes, entradas (jsonb), tabela_fiscal_id, resultado (jsonb), versao_motor, criado_em                                                                                                                                                        | Gravado ao marcar o pró-labore como pago                                                           |
| LembreteEnviado | empresa_id, tipo, mes_referencia, momento (vespera, dia), canal, enviado_em                                                                                                                                                                                | Chave única nos cinco primeiros campos; impede e-mail duplicado. Novo                              |

A exclusão de conta apaga em cascata a partir de Usuario, inclusive CalculoAuditado (RNF-03).

## API REST por tela

Cada tela tem um endpoint de leitura que devolve tudo o que ela mostra, já calculado, com a memória de cálculo (RNF-06). As escritas são pequenas e específicas. Prefixo `/v1`, JSON, valores em centavos, contrato publicado em `/v1/openapi.json`.

| Tela ou fluxo         | Endpoints                                                                                                                            | O que devolve ou faz                                                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Login                 | `POST /auth/magic-link`, `POST /auth/magic-link/verificar`, `POST /auth/totp/verificar`, `POST /auth/sair`                           | Envia o link, troca o token por sessão, pede o TOTP se estiver ativo                                                                                                                |
| 2FA                   | `POST /auth/totp/configurar`, `POST /auth/totp/ativar`, `DELETE /auth/totp`                                                          | QR code (otpauth), ativação com código, códigos de recuperação                                                                                                                      |
| Primeiro acesso       | `POST /onboarding`                                                                                                                   | Empresa + 12 meses anteriores numa transação                                                                                                                                        |
| Ajustes               | `GET /empresa`, `PATCH /empresa`                                                                                                     | Meta, CPP, dia do pró-labore, modo de emissão, dependentes, e-mail                                                                                                                  |
| Histórico             | `GET /competencias?de=&ate=`, `PUT /competencias/{mes}`                                                                              | Faturamento, pró-labore, outra folha, DAS real                                                                                                                                      |
| Painel do mês         | `GET /painel/{mes}`                                                                                                                  | Pró-labore mínimo, Fator R, anexo, DAS estimado e no outro anexo, economia, avisos (RF-08), atrasados + próximos 30 dias, "1 de 5 tarefas", série anual de faturamento e pró-labore |
| Cálculo do pró-labore | `GET /pro-labore/{mes}`, `POST /pro-labore/{mes}/pagamento`                                                                          | Memória de cálculo e custo (INSS, IRRF, líquido, DARF). O POST grava o valor, marca a obrigação e cria o CalculoAuditado numa transação                                             |
| Pacientes             | `GET /pacientes`, `POST /pacientes`, `PATCH /pacientes/{id}`, `GET /pacientes/{id}/tomador`, `DELETE /pacientes/{id}/dados-pessoais` | Cadastro, pausa e arquivamento com o CPF mascarado; o tomador completo só para emitir a nota; anonimização                                                                          |
| Notas do mês          | `GET /notas/{mes}`, `PATCH /notas/{mes}/{pacienteId}`                                                                                | Checklist com totais e "faltam N"; edita sessões e marca nota ou recibo emitido                                                                                                     |
| Prazos                | `GET /prazos/{mes}`, `GET /prazos/anuais`, `PUT /prazos/{tipo}/{mesRef}/feito`, `DELETE` no mesmo caminho                            | Itens gerados por regra com status (RF-13) e data ajustada para dia útil                                                                                                            |
| Agenda                | `GET /agenda/link`, `POST /agenda/link/renovar`, `GET /agenda/{token}.ics` (público)                                                 | Link webcal da usuária e o feed .ics                                                                                                                                                |
| Fechar o mês          | `GET /fechamento/{mes}`, `POST /fechamento/{mes}`                                                                                    | Checklist do mês e Fator R projetado; fechar grava `fechada_em`                                                                                                                     |
| Exportar              | `GET /exportacao?formato=json` ou `csv`                                                                                              | Todos os dados da conta (RNF-07); CSV em .zip, um arquivo por tabela                                                                                                                |
| Conta                 | `DELETE /conta`                                                                                                                      | Exclusão real; exige TOTP ou novo magic link                                                                                                                                        |
| Jobs                  | `POST /internal/jobs/lembretes`                                                                                                      | Chamado pelo GitHub Actions com segredo no cabeçalho                                                                                                                                |

## Autenticação, segurança e LGPD

O login não usa senha, e nada que identifique um paciente sai do backend sem a usuária logada. Isso cobre RNF-03 e RNF-04.

**Login**

- O magic link leva um token aleatório de 32 bytes, guardado como hash SHA-256, válido por 15 minutos e de uso único.
- A resposta de `POST /auth/magic-link` é sempre igual, exista ou não a conta.
- A sessão usa token opaco num cookie `HttpOnly`, `Secure`, `SameSite=Lax`, com validade de 30 dias renovada pelo uso.
- API e front ficam em subdomínios do mesmo domínio (`api.` e `app.`), para o cookie funcionar no Safari. Em desenvolvimento, aceita `Authorization: Bearer`.
- O TOTP é opcional (RFC 6238 implementado no backend, sem dependência extra, janela de ±1 passo; 5 códigos errados encerram a sessão pendente). O segredo fica cifrado e há 10 códigos de recuperação com hash.

**Criptografia**

- O apelido do paciente e os segredos (TOTP, token da agenda) são cifrados com AES-256-GCM, com nonce aleatório por valor.
- A chave fica em variável de ambiente, fora do banco. Um prefixo de versão no texto cifrado permite trocar a chave depois.
- Em trânsito: TLS no Render e no Neon. Em repouso: criptografia de disco do Neon.

**Proteções da API**

- Limite de requisições: 5 pedidos de magic link por hora por e-mail e por IP, e limite geral por sessão (@nestjs/throttler).
- helmet, CORS restrito ao domínio do front e validação de toda entrada com zod (o mesmo schema gera o contrato OpenAPI).
- Todo acesso filtra por `empresa_id` da sessão, num guard único, para uma usuária nunca ler dados de outra.
- Logs em JSON (pino) sem corpo de requisição, sem apelido e sem e-mail completo.

**LGPD**

- Exportação completa em JSON e CSV a qualquer momento (RNF-07).
- A exclusão da conta apaga tudo em cascata, na hora. Os backups do Neon expiram sozinhos pela janela de retenção do plano gratuito.
- E-mails, feed .ics e assuntos nunca citam pacientes: só "você tem 4 notas para emitir". Um teste automatizado garante isso.
- Os termos de uso (papel de operador, aviso legal do RNF-08) são texto do front. O backend registra a data e a versão aceitas.

## Dados dos pacientes (fase 8)

Até a fase 7 o paciente era só um apelido (RF-09). As telas Novo paciente e Como emitir a nota pedem o nome e o CPF de quem recebe a nota, então a fase 8 passa a guardar esses dados, com as regras abaixo. Saber que alguém faz terapia é dado sensível de saúde (LGPD, art. 5º, II), por isso o cuidado vale para todos os campos do paciente.

**Papéis e base legal**

- A psicóloga é a controladora dos dados dos pacientes; o Enquadre é o operador (art. 5º, VI e VII, e art. 39) e só trata os dados para as finalidades dela. Os termos de uso dizem isso.
- Finalidade: emitir a NFS-e e o recibo de saúde e preparar a DMED. A base legal é o cumprimento de obrigação legal ou regulatória da controladora (art. 7º, II, e art. 11, II, a): a nota exige o nome e o CPF do tomador, e a DMED exige o CPF do paciente e de quem paga.
- A base legal e o texto dos termos precisam de revisão jurídica antes de dados reais entrarem.

**Minimização (art. 6º, III)**

- Só entram nome, CPF (opcional), nome e CPF de quem paga (opcional), início do atendimento e frequência. Nada clínico: nem diagnóstico, nem anotação de sessão, nem contato do paciente.
- O nome não aceita texto com cara de CPF ou e-mail, como o apelido já não aceitava.
- O CPF é validado pelos dígitos verificadores e guardado só com os 11 dígitos.

**Segurança (art. 46)**

- Nome, CPF e pagador são cifrados com AES-256-GCM, cada um com o seu contexto (`patient.nickname`, `patient.cpf`, `patient.payer`), como o apelido. O contexto do nome continua `patient.nickname` para não ser preciso cifrar tudo de novo.
- As listas, o cadastro e o checklist devolvem o CPF mascarado (`***.456.789-**`). O CPF completo sai só em `GET /pacientes/{id}/tomador`, que a tela Como emitir a nota chama para a usuária copiar.
- Toda resposta da API leva `Cache-Control: no-store`, para nenhum navegador ou proxy guardar dados de pacientes.
- Logs, erros de validação, e-mails, o feed .ics e os lembretes nunca citam nome, CPF ou pagador. O teste de privacidade procura os três em todos os canais e em todas as tabelas.

**Direitos dos titulares (art. 18) e retenção (art. 16)**

- Acesso e portabilidade: a exportação traz todos os campos decifrados, para a psicóloga atender um pedido do paciente.
- Correção: `PATCH /pacientes/{id}` troca qualquer campo.
- Eliminação: `DELETE /pacientes/{id}/dados-pessoais` apaga nome, CPF e pagador e arquiva o paciente. Ficam só as sessões e os valores dos meses, que o cálculo fiscal dos anos seguintes usa e que a lei manda guardar (art. 16, I). A nota emitida continua no Emissor Nacional, que não depende do app. Os dados apagados ainda ficam nos backups do Neon até a janela de restauração passar, como na exclusão da conta; uma restauração precisa repetir as eliminações feitas depois do backup.
- A exclusão da conta continua apagando tudo em cascata.

## Lembretes, agenda e jobs

Os prazos saem de uma função pura do motor, que recebe a empresa e o mês e devolve os itens do RF-12 já ajustados para dia útil. A mesma lista alimenta a tela de Prazos, o feed .ics e o e-mail, então os três nunca divergem.

**Feed de agenda (RF-14)**

- `GET /agenda/{token}.ics` é público, mas o token tem 32 bytes aleatórios e pode ser renovado na tela, invalidando o anterior.
- O feed lista eventos explícitos dos próximos 15 meses, e não RRULE como diz a PRD. Regras como "dia 20, ou o próximo dia útil" não cabem bem em RRULE; como o feed é gerado a cada consulta, ele sempre reflete os ajustes atuais.
- Cada evento é de dia inteiro, com UID estável (tipo + mês de referência) e alarme na véspera às 9h.
- Os títulos são genéricos ("Emitir as notas do mês"), sem contagem de pacientes nem valores.
- Biblioteca: `ics` (npm) ou geração manual testada por snapshot.

**E-mail (RF-14)**

- O GitHub Actions roda um workflow uma vez por dia, às 8h de Brasília, que chama `POST /internal/jobs/lembretes` com segredo no cabeçalho e tenta de novo se a API estiver acordando.
- O job busca, para cada empresa com e-mail ligado, os itens não feitos que vencem amanhã (véspera) ou hoje (dia). Envia um e-mail por empresa e momento, agrupando os itens.
- LembreteEnviado impede envio duplicado se o job rodar duas vezes.
- O provedor fica atrás de uma interface `EmailSender`: Resend ou Brevo em produção, um registro em memória nos testes e no ambiente local.
- Os mesmos templates servem para o magic link e para os lembretes, em texto simples e HTML, sem nomes de pacientes.

**Servidor que dorme**

O plano gratuito do Render desliga a API após cerca de 15 minutos sem tráfego, e o Google Agenda pode desistir do feed se a primeira resposta demorar. Um monitor gratuito (UptimeRobot ou similar) chamando `GET /health` a cada 5 a 10 minutos mantém a API acordada. Um único serviço ligado o mês todo cabe nas horas gratuitas do Render; confirmar antes do deploy.

## Fases de implementação

São sete fases em sequência, e o motor fiscal vem antes de qualquer tela, como a PRD pede. Cada fase termina num critério verificável e vira um pull request próprio.

1. **Fundação.** Projeto NestJS com TypeScript strict, ESLint e Prettier, Vitest com SWC, Prisma e Postgres no docker-compose, configuração validada com zod, logs pino, `GET /health`, OpenAPI e CI no GitHub Actions.
   - Pronto quando: o CI fica verde e a API sobe localmente com um comando.
2. **Motor fiscal.** Módulo puro em `src/motor-fiscal` com a tabela de 2026 em JSON e as funções de Fator R, anexo, DAS, pró-labore mínimo, custo do pró-labore, avisos, calendário de dias úteis e geração de prazos. Cada função devolve também a memória de cálculo.
   - Pronto quando: CT-01 a CT-11 e os testes de propriedade passam, e uma regra de lint impede o motor de importar NestJS ou Prisma.
3. **Dados e conta.** Schema Prisma e migrations, seed da TabelaFiscal, serviço de criptografia, magic link, sessões, TOTP, interface de e-mail (console em desenvolvimento) e o guard que isola cada empresa.
   - Pronto quando: os testes ponta a ponta de login passam com e sem TOTP.
4. **Cadastros.** Onboarding com os 12 meses, ajustes da empresa, histórico de competências, pacientes e checklist de notas (RF-01, RF-02, RF-09 a RF-11).
   - Pronto quando: o faturamento previsto do mês sai da soma dos pacientes e pode ser sobrescrito.
5. **Cálculos das telas.** Painel, detalhe e pagamento do pró-labore com CalculoAuditado, avisos do RF-08, série anual do gráfico e fechamento do mês.
   - Pronto quando: um teste ponta a ponta de dezembro de 2026 reproduz os números das telas (R$ 3.140, 28,0%, DAS de R$ 672, economia de R$ 1.064, líquido de R$ 2.794,60).
6. **Prazos e lembretes.** Endpoints de prazos (RF-12, RF-13), feed .ics, job diário de e-mail com LembreteEnviado e templates sem dados de pacientes.
   - Pronto quando: os snapshots do .ics de CT-10 e CT-11 e o teste de privacidade passam.
7. **LGPD e deploy.** Exportação, exclusão de conta, limites de requisição e cabeçalhos de segurança. Deploy no Render e no Neon, cron no GitHub Actions, monitor de disponibilidade, domínio, provedor de e-mail e um roteiro de operação (variáveis, troca de chave, restauração).
   - Pronto quando: a psicóloga do piloto entra pelo magic link em produção e recebe o primeiro lembrete.
8. **Dados dos pacientes para a nota.** Nome, CPF, quem paga, início do atendimento e frequência no cadastro, para as telas Novo paciente e Como emitir a nota. Número da NFS-e no checklist. Anonimização de um paciente. Tudo sob as regras de "Dados dos pacientes" abaixo.
   - Pronto quando: o teste de privacidade cobre nome, CPF e pagador (fora de e-mails, .ics, logs e do banco em texto claro), as listas só mostram o CPF mascarado e a exportação devolve tudo decifrado.

## Testes

O motor fiscal tem a cobertura mais rigorosa, porque um erro nele custa 9,5 pontos de alíquota. O CI no GitHub Actions roda lint, checagem de tipos e todos os testes em cada push; a branch principal só aceita código verde.

| Camada            | Ferramenta                              | O que cobre                                                                                                                                                                                                                                                                                         |
| ----------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Motor fiscal      | Vitest                                  | CT-01 a CT-11 da PRD, literalmente; limites de faixa, proporção com menos de 12 meses, arredondamento para múltiplos de R$ 10, piso do salário mínimo, teto do INSS, transições do redutor (R$ 5.000,00 e R$ 7.350,00), escolha da tabela por vigência, dias úteis em todos os meses de 2026 e 2027 |
| Propriedades      | fast-check                              | Pagar o pró-labore mínimo sempre leva o Fator R projetado a pelo menos a meta; o IRRF nunca é negativo; o líquido nunca passa do bruto                                                                                                                                                              |
| Módulos e banco   | Vitest + Testcontainers (Postgres real) | Repositórios, transações da auditoria, unicidade por mês, isolamento entre empresas, cascata da exclusão                                                                                                                                                                                            |
| API ponta a ponta | Supertest                               | Onboarding, mês completo (painel, pagamento, notas, prazos, fechamento), login com e sem TOTP, exportação                                                                                                                                                                                           |
| Privacidade       | Vitest                                  | Nenhum apelido aparece em e-mails, no .ics, nos logs ou em texto claro no banco                                                                                                                                                                                                                     |
| Agenda            | Snapshot                                | Feed .ics de dezembro de 2026 e fevereiro de 2027 (CT-10 e CT-11)                                                                                                                                                                                                                                   |

Os CT da PRD usam meta de 28%, a mesma do piloto.

## Pontos de atenção e decisões pendentes

A meta do piloto é 28%; o que falta decidir é o domínio e a região dos dados. Os números das telas e os CT-01 a CT-11 foram conferidos à mão e batem com as fórmulas da PRD com meta de 28%.

| Ponto                                                  | Proposta                                                                                                                                                                                                                                                                                                                                                                                                                               | Quem decide                  |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Meta do Fator R                                        | 28% no piloto. Subir para 29% no meio do ano cobra a margem dos 12 meses num só mês (no exemplo de dezembro, R$ 4.350 em vez de R$ 3.140); a API devolve esse impacto para a tela de ajustes avisar antes da troca                                                                                                                                                                                                                     | Decidido                     |
| Domínio próprio, cerca de R$ 40 por ano no registro.br | Necessário: o provedor de e-mail exige domínio verificado e o cookie de sessão precisa de API e front no mesmo domínio. A PRD já pede reservar os domínios                                                                                                                                                                                                                                                                             | Você, antes da fase 7        |
| Região dos dados                                       | O Render não tem região no Brasil. API e banco ficam juntos nos EUA (leste) para latência baixa, e os termos de uso declaram a transferência internacional (LGPD, art. 33). API e banco precisam ficar juntos: cada consulta entre EUA e São Paulo custa cerca de 120 ms, e uma tela faz várias. Para ter tudo no Brasil depois, o banco vai para o Neon em São Paulo e a API para o Google Cloud Run em São Paulo, sem mudar o código | Decidido: EUA (leste)        |
| Limites das faixas do IRRF                             | A PRD traz só o primeiro limite. Uso 2.826,65, 3.751,05 e 4.664,68, que fazem CT-07 a CT-09 baterem. Conferir com a tabela oficial de 2026                                                                                                                                                                                                                                                                                             | Conferir com a contadora     |
| Percentuais de CPP da partilha                         | Já está em aberto na PRD. Com o padrão sem CPP, não bloqueia o piloto                                                                                                                                                                                                                                                                                                                                                                  | Conferir com a contadora     |
| Regime de caixa                                        | Já está em aberto na PRD. Afeta o fechamento de dezembro de 2026                                                                                                                                                                                                                                                                                                                                                                       | Conferir com a psicóloga     |
| .ics com eventos explícitos em vez de RRULE            | Mesmo efeito para a usuária e mais simples de acertar nas regras de dia útil                                                                                                                                                                                                                                                                                                                                                           | Decidido aqui; ajustar a PRD |
| Botão "Notificação no celular" na tela web de Prazos   | Push ficou fora do MVP; o front esconde a opção                                                                                                                                                                                                                                                                                                                                                                                        | Ajustar as telas             |
| Planos gratuitos                                       | Render, Neon, Resend ou Brevo e UptimeRobot mudam termos com frequência. Reconferir limites e retenção de backup no deploy (fase 7)                                                                                                                                                                                                                                                                                                    | Fase 7                       |
