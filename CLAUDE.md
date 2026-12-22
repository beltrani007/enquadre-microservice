# CLAUDE.md

Guide for Claude sessions working on this repository: the PSIEnquadre backend (NestJS + Prisma + Postgres). The product context is in `README.md` and the implementation plan in `docs/plano-implementacao.md`.

## Language

- All code is written in English: identifiers, file and folder names, routes, comments, test names, log and error messages, commit messages.
- Brazilian tax terms with no direct translation stay as domain names: `factorR`, `proLabore`, `das`, `inss`, `irrf`, `annexIII`, `cpp`, `rbt12`.
- Human-facing docs (`README.md`, `docs/`) and PR titles and descriptions are in Portuguese (pt-BR).

## Test-driven development

Every behavior change follows red, green, refactor:

1. **Red:** write the tests for one behavior first (unit, or end to end against Postgres) and run them to see them fail for the expected reason.
2. **Green:** write only the code that makes them pass.
3. **Refactor:** clean up with the tests green.

Commit the failing tests (`test: ...`) before the implementation (`feat: ...`/`fix: ...`), so the history shows the test first. A pull request with no tests for its behavior is not ready.

## Commands

| Command           | What it does                                          |
| ----------------- | ----------------------------------------------------- |
| `pnpm test`       | Vitest: unit and end-to-end tests (needs Postgres)    |
| `pnpm lint`       | ESLint, including the tax-engine isolation rule       |
| `pnpm typecheck`  | `tsc --noEmit`                                        |
| `pnpm format`     | Prettier                                              |
| `pnpm build`      | Generates the Prisma client and compiles to `dist/`   |
| `pnpm db:migrate` | Creates and applies a Prisma migration in development |

Run `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build` before every push: it is what CI runs.

## Architecture rules

- `src/tax-engine` is pure TypeScript: no NestJS, Prisma, generated code, I/O or logging. ESLint enforces it. Tax values live in the versioned JSON tables, never in code.
- Money is integer cents everywhere (database, API, engine); decimal.js only for intermediate math. Months are `YYYY-MM`.
- Every query on company data filters by the company of the session; never trust an id from the client alone.
- Patient personal data (name, CPF, payer), the TOTP secret and the calendar token are encrypted with AES-256-GCM before they reach the database, each field with its own cipher context. Tokens are stored only as SHA-256 hashes.
- Patient data follows the LGPD rules in `docs/plano-implementacao.md` ("Dados dos pacientes"): collect only what the NFS-e, the receipt and the DMED need, never clinical data; answer with the CPF masked except in the invoice recipient; keep it out of logs, errors, e-mails and the calendar; a new field of patient data is encrypted and covered by the privacy test.
- Logs, e-mails and the calendar feed never contain patient data, full e-mail addresses, cookies or tokens.

## Deploy

- Every merge to `main` with green CI goes to staging and, after an approval, to production (`.github/workflows/cd.yml`, `docs/deploy.md`). The API runs on Cloud Run and the database on Neon, both in São Paulo (`southamerica-east1`): patient data stays in Brazil. The web app is on Firebase Hosting, which forwards `/v1` to the API and passes only the `__session` cookie.
- Migrations run before the new code goes live and are not undone by a rollback, so every migration must work with the code that is live now: add before you require, stop using before you drop.
- The deploy code lives in `scripts/deploy/` as `.mts` files that Node runs directly; it follows the same TDD rule and is tested in `test/unit/deploy/`.

## Clean architecture

The layout and the migration plan are in `docs/plano-reescrita.md`. Code lives in `src/shared/` (cross-cutting) and `src/modules/<context>/`, each split in four layers; dependencies point inwards and `eslint.architecture.mjs` enforces it:

- **`domain/`:** entities, value objects and pure rules. No NestJS, Prisma, zod or I/O. Rules throw `DomainError(kind, code, details)`.
- **`application/`:** one use case per class with an `execute` method, plus the ports it needs (repository interfaces, `Mailer`, `Clock`, `Cipher`, `TokenGenerator`, `UnitOfWork`). Only `Injectable` and `Inject` from `@nestjs/common`; never an HTTP exception.
- **`infrastructure/`:** adapters for the ports: Prisma repositories with explicit mappers (the only place that imports `src/generated/prisma`), crypto, mailers. Repositories read the client from `PrismaTransactionHost`, so they join the current `UnitOfWork`.
- **`presentation/`:** controllers validate input with zod, call one use case and pass the result to a presenter. `DomainErrorFilter` turns a `DomainError` into `{ statusCode, code, ...details }`.
- A module reaches another one only through its `application/` layer. The `<context>.module.ts` at the module root is the composition root that binds ports to adapters.
- Use cases are unit tested with the in-memory fakes in `test/fakes/`; the end-to-end tests stay black-box and must not change during the rewrite.

## SOLID

- **Single responsibility:** one class per file, one reason to change. Controllers only validate input and delegate; a service owns one screen or one domain concept; only the module that owns a table writes to it (others call its service).
- **Open/closed:** extend by adding a provider, a table or a strategy (a new mailer, a new tax table JSON), not by editing a `switch` in existing code.
- **Liskov substitution:** every implementation of a port (`Clock`, `Mailer`, the test fakes) honours the same contract, so tests and production run the same code paths.
- **Interface segregation:** depend on the narrowest type you need (`Pick<Company, ...>`, a port with only the methods used), not on whole records or services.
- **Dependency inversion:** side effects (time, e-mail, randomness, the database seen from the application layer) are reached through injected abstractions, never instantiated inside a service.

## Dependencies

- Use the latest stable version of every library and GitHub Action that is at least 3 days old (`minimumReleaseAge` in `pnpm-workspace.yaml`, `cooldown` in Dependabot). Pre-releases (rc, beta) stay out. An urgent security fix may skip the wait through `minimumReleaseAgeExclude`; remove the entry once the version is old enough.
- `pnpm audit --audit-level low` must report nothing; CI fails otherwise. A vulnerable transitive dependency is pinned to a fixed version in `pnpm.overrides` until its parent updates; remove the override once it is no longer needed.
- A dependency held below its latest major needs a reason written here:
  - `typescript` 6.0: typescript-eslint supports only `<6.1`. Move to 7 when it does.
  - `prisma` and `@prisma/*` 7.10: 8.0 is still a release candidate.
- Dependabot opens weekly update PRs for npm packages and GitHub Actions.

## Security checks

Security is a merge requirement, not a follow-up:

- Every pull request passes CodeQL (`security-extended`, for TypeScript and for the workflows), the dependency review (any severity), `pnpm audit --audit-level low`, ESLint with `strictTypeChecked` and `eslint-plugin-security`, and zizmor on `.github/workflows`. A finding is fixed, not suppressed; a suppression needs a comment with the reason and the user's agreement.
- No non-null assertions (`!`) in `src`: use `required()` from `src/shared/domain/required.ts`, which throws instead of letting `undefined` through.
- GitHub Actions are pinned by full commit SHA with the version in a comment (`uses: owner/action@<sha> # v1.2.3`), checkouts use `persist-credentials: false`, and each job declares only the permissions it needs, each with a comment. Container images are pinned by digest.
- Dependencies install only from the registry (`blockExoticSubdeps`), never weaken their provenance (`trustPolicy: no-downgrade`), and run build scripts only when listed in `pnpm.onlyBuiltDependencies` (`strictDepBuilds`).
- Before adding a dependency, prefer the standard library or an existing one. If it is needed, check that it is maintained, widely used and published with provenance, and say why in the pull request.
- Secrets only in Google Secret Manager, in GitHub environments or in a local `.env`: never in code, tests, logs, issues or pull requests. Vulnerabilities are reported as `SECURITY.md` describes.

## Git and pull requests

- Commit and open pull requests as the GitHub account **beltrani007**, never p-beltrani. Commits are signed.
- Conventional commits in English (`feat:`, `fix:`, `test:`, `chore:`, `docs:`, `refactor:`).
- Branches are named by the kind of change: `feat/<topic>`, `fix/<topic>` or `refact/<topic>` (for example `feat/phase-7-lgpd-deploy`), never `claude/...`.
- One pull request per phase of the plan. Phases are stacked: each phase branch starts from the previous one and its pull request targets it until the previous one is merged, then it is retargeted to `main`.
