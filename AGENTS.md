# CS-Grenade

Read [GLOSSARY.md](GLOSSARY.md), and name product concepts with its terms, in code and in copy. Copy capitalizes them: "Add Grenade Lineup". An _Avoid_ word is wrong only as a name for its concept, so Effect's `Layer` keeps its name.

## Read first

In a fresh worktree and after pulling, run `vp install`. The `node_modules` paths in these files exist only after it.

Before you write or review TypeScript, read the shared part of [CODING_STANDARDS.md](CODING_STANDARDS.md), which `sed '/^## Web$/q' CODING_STANDARDS.md` prints. Then read every section below whose trigger matches the change. `sed -n '/^## Tests$/,/^## /p' CODING_STANDARDS.md` prints one.

- **Web**: `apps/web`
- **Data and sync**: `packages/db`, `packages/sync`, a contract they use, a database transaction, or who may do what
- **Server and telemetry**: `apps/server`, `packages/auth`, `packages/observability`, an HTTP contract, a Worker's bindings, a dashboard, or a metric, log message, span or infrastructure error that you add or change
- **Tests**: a test or test helper, or behavior that needs a test

Before you write code with these libraries, read their guides too:

- **Effect v4**, used everywhere, including infrastructure: run `sed '/^## Managing resources/q' node_modules/effect/AGENTS.md`. The rest of that file is an index of examples; open the ones for your topic, and search `node_modules/effect/src` for anything else. Where the guide and our standards differ, such as on how errors are declared, our standards win.
- **Alchemy v2** (`infra`): find the page you need in https://alchemy.run/llms.txt. Where it disagrees with the installed version, `infra/node_modules/alchemy/src` and `infra/node_modules/@alchemy.run/*/src` win.

## Architecture

- Web and Server are Cloudflare Workers. Web renders the app, receives browser telemetry and forwards every other `/api/*` request to Server. Only Server reaches the data: Postgres through Hyperdrive, and media in R2. It also runs Zero-cache, in a Cloudflare Container behind a Durable Object. Postgres is Neon when hosted and Docker locally.
- Members read and write product data through Zero queries and mutators in `packages/sync`. HTTP endpoints serve what Zero can't: people who haven't joined, file uploads and downloads, sign-in and health.
- Group product code by feature and give the feature the same name in every app and package: `apps/web/src/features/media/`, `apps/server/src/features/media/`, `packages/contracts/src/media.ts`. Group database tables by the domain that owns them.

## Workflow

- `vp <name>` runs a Vite+ built-in and `vp run <name>` runs a `package.json` script: `vp run dev` starts the whole stack, and `vp dev` only a Vite server. Run TypeScript files with `vpx <file>`. Vite+ docs are in `node_modules/vite-plus/docs`.
- `vp run dev` needs Docker and a `.env` copied from `.env.example`. `vp run dev:destroy` deletes that stack and its data.
- `vp check --fix` formats, lints, and checks types and Effect rules. A warning fails it. For an `unstableApiUsage` warning, add the API to `allowedUnstableApis` in `tsconfig.base.json`.
- `vp check` gets its Effect rules from a patch that `vp install` applies to Vite+'s type checker. If it reports `unknown rule: effecttsgo/…`, run `vp install` again. `vp run typecheck` suggests fewer rules, so it can't replace `vp check`. When you change an Effect rule, change it in both `vite.config.ts` and `tsconfig.base.json`.
- `vp run unused` runs Knip, which fails on files, exports and dependencies that nothing uses. Delete what it finds. If a tool outside our imports uses it, declare that in `knip.json`.
- Change `*.gen.ts` files only through their generators.
- Before finishing a change, run `vp run ready`, as CI does. Its tests need Docker and Playwright's Chromium. It skips the stack deploy test, so after changing `infra/alchemy.run.ts` or `infra/src` also run `vp run test:infra`.
