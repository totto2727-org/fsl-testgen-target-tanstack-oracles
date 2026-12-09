# @totto2727/fsl-testgen-target-tanstack-oracles

`fsl-testgen` Protocol 1 target plugin generating [`@tanstack/oracles`](https://www.npmjs.com/package/@tanstack/oracles) Vitest conformance suites from FSL (`fslc testgen-input`) documents.

## Features

- **Protocol 1 compliant**: Reads one `plugin-request.v1` JSON document from `stdin` and writes one `plugin-response.v1` JSON document to `stdout`, never writing files directly.
- **Level 1 (`EnumeratedHistories`) and Level 2 (`GeneratedHistories`)**:
  - Level 2 compiles the normalized FSL Kernel v1 AST into an independent pure model with `fast-check` shrinkable arbitraries (`canShrinkWithoutContext`-safe), bounded BFS witness synthesis (`maxActionCalls: 512`), `partial_operations` (`rollback`) evaluation, and self-verification against baked traces.
  - Automatically falls back to Level 1 with a warning diagnostic when `kernel` is `null` (compose dialect) or unsupported.
- **Safe regeneration**: `--library-only` emits only `<spec>.fsl-lib.ts` so handwritten `*.oracle.test.ts` files with static literal `owns: [...]` and `makeAdapter` wiring are never overwritten.
- **Effect-based core**: Implemented with Effect 4 (`effect`, `@effect/platform-node`) and verified with `@effect/vitest`, `@totto2727/oxlint/preset/library`, `fsl-testgen plugin-check`, and self-hosted `@tanstack/oracles` + `oracle-gaps`.

## CLI usage

Configure the target in `fsl-testgen.toml`:

```toml
[targets.tanstack-oracles]
command = ["node", "dist/cli.mjs"]
timeout_seconds = 30

[targets.tanstack-oracles-l2-lib]
command = ["node", "dist/cli.mjs", "--level", "2", "--library-only"]
timeout_seconds = 30
```

CLI flags:

- `--level <1|2>`: Generation level (default: `2`)
- `--library-only`: Emit only `<spec>.fsl-lib.ts`
- `--runs <n>`: Default `fast-check` runs per Level 2 campaign (default: `60`)
- `--fixed-seeds <csv>`: Comma-separated fixed seeds for Level 2 (default: `1,2`)
- `--bases <n>`: Default bases per constructed history for Level 2 (default: `3`)

## Library API

```ts
import { defaultPluginCliOptions, handlePluginRequestJson } from '@totto2727/fsl-testgen-target-tanstack-oracles'
import { Effect } from 'effect'

const response = await Effect.runPromise(handlePluginRequestJson(requestJson, defaultPluginCliOptions()))
```

## Development

```bash
vp install
vp run ci
```
