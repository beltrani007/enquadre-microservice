# Política de segurança

O PSIEnquadre guarda dados de psicólogas e, pelo apelido, de pacientes. Relatos de vulnerabilidade são bem-vindos e tratados com prioridade.

## Como relatar

Use **Security > Report a vulnerability** neste repositório: o relato fica privado entre você e a mantenedora até a correção sair. Não abra issue pública, PR ou comentário sobre uma falha ainda não corrigida.

Inclua o que for possível:

- a rota, o arquivo ou a configuração afetada;
- os passos para reproduzir e o impacto (o que um atacante lê, altera ou derruba);
- a versão (commit) em que você testou.

## Prazos

| Etapa                              | Prazo            |
| ---------------------------------- | ---------------- |
| Confirmar o recebimento            | até 3 dias úteis |
| Avaliar a severidade e responder   | até 7 dias úteis |
| Corrigir uma falha crítica ou alta | até 30 dias      |

Quem relatar recebe crédito no aviso de segurança, se quiser.

## Escopo

Entram o código deste repositório e a API em produção. Ficam de fora: ataques de negação de serviço por volume, engenharia social, falhas só em dependências já corrigidas numa versão que o projeto ainda não adotou (avise mesmo assim) e relatórios automáticos sem prova de impacto.

Teste só com contas suas. Não acesse, altere nem apague dados de outras pessoas.

## O que o projeto já faz

- Os apelidos dos pacientes, os segredos do TOTP e o token da agenda são cifrados com AES-256-GCM. Os tokens ficam só como hash SHA-256.
- Limites de requisição, cabeçalhos de segurança (helmet) e CORS restrito ao front.
- Em todo PR: CodeQL com as consultas `security-extended`, revisão de dependências, `pnpm audit` em qualquer severidade, ESLint com `eslint-plugin-security` e as regras estritas do typescript-eslint, e zizmor nos workflows.
- Dependências só depois de 3 dias publicadas, sem scripts de instalação fora da lista aprovada e sem queda na proveniência; actions fixadas por commit.
