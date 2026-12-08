# CS-Grenade

Name product concepts with the terms in [GLOSSARY.md](GLOSSARY.md) (Map, Grenade Lineup, Throw Position, Landing Spot, Tactic).

## Technology stack

Use TypeScript and Effect v4 everywhere, including infrastructure. Tests use Vitest (unit and browser) and Playwright (web end-to-end).

- **Infrastructure** (`infra`): Alchemy. Web and Server run on Cloudflare Workers, Postgres is reached through Hyperdrive, media lives in R2, and zero-cache runs in a Cloudflare Container behind a Durable Object. Postgres is Neon when hosted and Docker locally.
- **HTTP API** (`apps/server`): handlers live in feature folders and are wired into `src/http/router.ts`.
- **Web UI** (`apps/web`): React, TanStack Start, shadcn/ui, Tailwind CSS. File-based routes go in `src/routes/`.
- **Authentication** (`packages/auth`): Better Auth.
- **Contracts** (`packages/contracts`): shared Effect schemas and HTTP endpoint contracts.
- **Database** (`packages/db`): Drizzle schema and migrations.
- **Sync** (`packages/sync`): Rocicorp Zero schema, queries and mutators.
- **Shared utilities** (`packages/utils`): helpers that more than one workspace needs.

## Where changes belong

Group product code by feature, using the same feature name in every workspace. For example, auth lives in `apps/web/src/features/auth/` and `apps/server/src/features/auth/`. HTTP contracts, sync queries and sync mutators are grouped by the feature they serve. Database tables are grouped by the domain that owns them.

## Workflow

- `vp run dev` starts the Alchemy dev stack. It needs Docker and a `.env` copied from `.env.example`.
- After changing `packages/db/src/schema/`, run `vp run @cs-grenade/db#generate`, then `vp run @cs-grenade/sync#generate`. The second step regenerates the Zero schema and adds the publication migration. Generated files (`*.gen.ts`, `packages/db/migrations/`) change only through their generators.
- Before finishing, run `vp run ready`. It runs check, the Effect type check, all tests including Playwright, and the builds.

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at <https://viteplus.dev/guide/>.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->

<!--EFFECT-TS START-->

# Learning more about Effect

Before writing any Effect code, first read `node_modules/effect/AGENTS.md`
**completely**, and follow the links in the file when required.

If you need to learn more about particular Effect apis and concepts that the
guide doesn't cover, search through the source code in `node_modules/effect/src`.

<!--EFFECT-TS END-->
