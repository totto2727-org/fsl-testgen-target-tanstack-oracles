# @totto2727/fsl-testgen-target-tanstack-oracles

## Repository structure

```text
src/cli.ts            Node CLI entry point (fsl-testgen-target-tanstack-oracles)
src/command.ts        effect/cli command, flags, and Protocol 1 stderr-safe presenter
src/plugin.ts         Protocol 1 request handler and generation pipeline
src/errors.ts         Schema.TaggedError domain error definitions
src/planner.ts        Formal state machine implementing self-hosting/tanstack_oracles_plugin.fsl
src/ordered-json.ts   Order-preserving JSON parser/serializer with safe-integer checks
src/kernel-*.ts       Kernel v1 AST validation, compaction, evaluation, and BFS synthesis
src/emit-*.ts         Model-based and traces-only @tanstack/oracles TypeScript code generators
src/plugin.test.ts    @effect/vitest unit tests for the plugin core
self-hosting/         Plugin self-hosting verification (FSL spec, adapter, generated *.fsl-lib.ts, *.oracle.test.ts)
examples/<sample>/    Self-contained examples (FSL spec when local, implementation, adapter, *.fsl-lib.ts, *.oracle.test.ts)
fsl-testgen.toml      Local fsl-testgen target configuration pointing at dist/cli.mjs
vite.config.ts        Vite+ formatter, linter (@totto2727/oxlint library preset), tests, and pack config
```

## Development commands

- `vp install --frozen-lockfile`: Install locked dependencies.
- `vp run fix`: Format and apply supported lint fixes (`vp check --fix`).
- `vp run check`: Verify formatting, Oxlint (`@totto2727/oxlint/preset/library`), and strictest TypeScript types.
- `vp run test`: Run Effect unit tests (`src/**/*.test.ts`), self-hosting oracle suite (`self-hosting/**/*.oracle.test.ts`), and example oracle suites (`examples/**/*.oracle.test.ts`).
- `vp run build`: Build executable `dist/cli.mjs` via `vp pack`.
- `vp run ci`: Run `check`, `test`, and `build`.
- `vp exec oracle-gaps --package . --source <file>`: Run mutation-based oracle gap analysis.

## Conventions

- Keep all `src/` modules Effect-based and passing `@totto2727/oxlint/preset/library` without relaxing `rules/no-readonly` or `rules/prefer-is-nullish`.
- Generated `*.fsl-lib.ts` files and consumer-contract oracle suites under `self-hosting/` and `examples/` follow the external `@tanstack/oracles` + Vitest contract and are excluded from Oxlint/oxfmt at the directory level.
- Keep `pnpm-workspace.yaml`'s `minimumReleaseAge: 1440` and `minimumReleaseAgeStrict: true` intact.
- Keep `private: true` and `.github/workflows/publish.yml.disabled` until npm trusted publishing is configured.
