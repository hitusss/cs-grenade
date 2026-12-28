# CS-Grenade

Name product concepts with the terms in [GLOSSARY.md](GLOSSARY.md), never with the words in their _Avoid_ lists.

Before writing or reviewing TypeScript, read [CODING_STANDARDS.md](CODING_STANDARDS.md) completely.

## Technology stack

Use TypeScript and Effect v4 everywhere, including infrastructure. Before writing Effect code, read `node_modules/effect/AGENTS.md` completely; for APIs it doesn't cover, search `node_modules/effect/src`.

- **Infrastructure** (`infra`): Alchemy v2. Before writing Alchemy code, find the page you need in https://alchemy.run/llms.txt; where it disagrees with the installed version, `infra/node_modules/alchemy/src` and `infra/node_modules/@alchemy.run/*/src` win. Web and Server run on Cloudflare Workers, Postgres is reached through Hyperdrive, media lives in R2, and zero-cache runs in a Cloudflare Container behind a Durable Object. Postgres is Neon when hosted and Docker locally.
- **HTTP API** (`apps/server`): handlers are wired into `src/http/router.ts`.
- **Web UI** (`apps/web`): React, TanStack Start, shadcn/ui, Tailwind CSS.
- **Authentication** (`packages/auth`): Better Auth. Its `user` is the sign-in record and keeps that name; the person becomes a Member only after joining.
- **Contracts** (`packages/contracts`): shared Effect schemas and HTTP endpoint contracts.
- **Database** (`packages/db`): Drizzle schema and migrations.
- **Sync** (`packages/sync`): Rocicorp Zero schema, queries and mutators.
- **Observability** (`packages/observability`): shared Worker telemetry and OTLP export. Each Worker defines its own telemetry policy.
- **Shared utilities** (`packages/utils`): helpers that more than one package needs.
- **Lint rules** (`tools/oxlint-plugin`): project Oxlint rules, enabled in the root `vite.config.ts`. Effect diagnostics are enabled in `tsconfig.base.json`.

## Where changes belong

Group product code by feature, using the same feature name in every app and package. For example, auth lives in `apps/web/src/features/auth/` and `apps/server/src/features/auth/`. HTTP contracts, sync queries and sync mutators are grouped by the feature they serve. Database tables are grouped by the domain that owns them.

## Workflow

- Run `vp install` in a fresh worktree and after pulling; the `node_modules` paths in this file exist only after it.
- `vp <name>` runs a Vite+ built-in and `vp run <name>` runs a `package.json` script, so `vp dev` and `vp run dev` differ. Run TypeScript files with `vpx <file>`. Vite+ docs are in `node_modules/vite-plus/docs`.
- `vp run dev` starts the Alchemy dev stack. It needs Docker and a `.env` copied from `.env.example`. `vp run dev:destroy` deletes that stack and its data.
- After changing `packages/db/src/schema/`, run `vp run db:generate`. It writes the Drizzle migration, then regenerates the Zero schema and adds the publication migration. Generated files (`*.gen.ts`, `packages/db/migrations/`) change only through their generators.
- Before finishing, run `vp run ready`. It skips the Docker stack deploy test, so after changing `infra/src` also run `vp run test:infra`.
