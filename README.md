# @totto2727/fsl-testgen-target-tanstack-oracles

[`fsl-testgen`](https://github.com/ymm-oss/fsl-testgen) [Protocol 1](https://github.com/ymm-oss/fsl-testgen/blob/main/docs/PLUGIN.md) target plugin generating [`@tanstack/oracles`](https://www.npmjs.com/package/@tanstack/oracles) Vitest conformance suites from [FSL](https://gitlab.com/fsl-lang/fsl) (`fslc testgen-input`) documents.

## Features

- **Protocol 1 compliant**: Reads one `plugin-request.v1` JSON document from `stdin` and writes one `plugin-response.v1` JSON document to `stdout`, never writing files directly.
- **Model-based (`GeneratedHistories`) by default, with `--traces-only` (`EnumeratedHistories`)**:
  - By default, compiles the normalized FSL Kernel v1 AST (`kernel.v1`) into an independent pure model with `fast-check` shrinkable arbitraries (`canShrinkWithoutContext`-safe), bounded BFS witness synthesis (`maxActionCalls: 512`), `partial_operations` (`rollback`) evaluation, and self-verification against baked traces.
  - Automatically falls back to baked traces (`EnumeratedHistories`) with a warning diagnostic when `kernel` is `null` (compose dialect) or unsupported, or pass `--traces-only` to emit baked traces directly without a warning.
- **Safe regeneration**: `--library-only` emits only `<spec>.fsl-lib.ts` so handwritten `*.oracle.test.ts` files with static literal `owns: [...]` and `makeAdapter` wiring are never overwritten.
- **Strict unwired contract**: Refuses `fsl-testgen --allow-unwired` (`options.unwired == "skip"`) with an `error` diagnostic (exit code `4`) because `@tanstack/oracles` registers `oracleProperty` tests unconditionally (`oracle/no-disabled`) and does not support runtime skipping.
- **Effect-based core**: Implemented with Effect 4 (`effect`, `@effect/platform-node`) and verified with `@effect/vitest`, `@totto2727/oxlint/preset/library`, `fsl-testgen plugin-check`, and self-hosted `@tanstack/oracles` + `oracle-gaps`.

## Prerequisites & installation

1. **Install FSL (`fslc`)** from [gitlab.com/fsl-lang/fsl](https://gitlab.com/fsl-lang/fsl):

   ```bash
   curl -fsSL https://gitlab.com/fsl-lang/fsl/-/raw/main/install.sh | bash
   ```

   Or build from source with Cargo:

   ```bash
   git clone https://gitlab.com/fsl-lang/fsl.git && cd fsl
   cargo build --release --manifest-path rust/Cargo.toml -p fslc-rust --bin fslc
   ```

2. **Install `fsl-testgen`** from [github.com/ymm-oss/fsl-testgen](https://github.com/ymm-oss/fsl-testgen):

   ```bash
   git clone https://github.com/ymm-oss/fsl-testgen.git && cd fsl-testgen
   cargo build --release
   # Place target/release/fsl-testgen on your PATH
   ```

3. **Install this target plugin and test runtime** (requires Node.js >= 24):

   ```bash
   pnpm add -D @totto2727/fsl-testgen-target-tanstack-oracles @tanstack/oracles fast-check vitest
   ```

## CLI usage

### Target resolution

`fsl-testgen` resolves non-built-in targets in two ways:

1. **Automatic `PATH` discovery**: Because this package exposes the `fsl-testgen-target-tanstack-oracles` binary, installing it on `PATH` (or running under `pnpm exec` / `vp exec`) lets you run `--target tanstack-oracles` directly without a config file:

   ```bash
   fslc testgen-input path/to/spec.fsl \
     | pnpm exec fsl-testgen generate --target tanstack-oracles --out-dir tests
   ```

2. **Explicit `fsl-testgen.toml` configuration** (recommended when passing plugin flags such as `--library-only` or `--traces-only`):

   ```toml
   [targets.tanstack-oracles]
   command = ["pnpm", "exec", "fsl-testgen-target-tanstack-oracles"]
   timeout_seconds = 30
   
   [targets.tanstack-oracles-lib]
   command = ["pnpm", "exec", "fsl-testgen-target-tanstack-oracles", "--library-only"]
   timeout_seconds = 30
   
   [targets.tanstack-oracles-traces]
   command = ["pnpm", "exec", "fsl-testgen-target-tanstack-oracles", "--traces-only"]
   timeout_seconds = 30
   ```

   (This repository's own `fsl-testgen.toml` points at `["node", "dist/cli.mjs", ...]` for local development.)

### CLI flags

- `--traces-only`: Emit baked traces only (`EnumeratedHistories`) without model-based generation (default: `false`)
- `--library-only`: Emit only `<spec>.fsl-lib.ts` without the unwired `<spec>.oracle.test.ts` entry stub
- `--runs <n>`: Default `fast-check` runs per model-based campaign (default: `60`)
- `--fixed-seeds <csv>`: Comma-separated fixed seeds for model-based generation (default: `1,2`)
- `--bases <n>`: Default bases per constructed history for model-based generation (default: `3`)

## Repository layout

Plugin source, self-hosting verification, scripts, and standalone examples are separated by responsibility:

```text
src/                              Plugin implementation & Effect unit tests (src/plugin.test.ts)
  planner.ts                      Formal state machine verified by self-hosting/
scripts/
  regenerate.sh                   Regenerate local *.fsl-lib.ts files via fslc + fsl-testgen
self-hosting/                     Self-hosting oracle suite verifying src/planner.ts
  tanstack_oracles_plugin.fsl     FSL 5 specification for the plugin planner
  planner.adapter.ts              Adapter bridging src/planner.ts to the oracle
  tanstack_oracles_plugin.fsl-lib.ts
  tanstack_oracles_plugin.oracle.test.ts
examples/                         Self-contained sample suites (1 directory per topic)
  fizzbuzz/                       fizzbuzz.fsl, fizzbuzz.ts, fizzbuzz.adapter.ts, fizz_buzz.fsl-lib.ts, fizz_buzz.oracle.test.ts
  bst/                            bst.fsl, bst.ts, bst.adapter.ts, binary_search_tree.fsl-lib.ts, binary_search_tree.oracle.test.ts
  json-doc/                       json_doc.fsl, json-doc.ts, json-doc.adapter.ts, json_document.fsl-lib.ts, json_document.oracle.test.ts
  shopping-cart/                  cart.ts, cart.adapter.ts, shopping_cart.fsl-lib.ts, shopping_cart.oracle.test.ts
  forbidden-cancel/               order.ts, order.adapter.ts, forbidden_guarded_cancel.fsl-lib.ts, forbidden_guarded_cancel.oracle.test.ts
```

Each `examples/<sample>/` directory colocates its implementation, adapter, generated `<spec>.fsl-lib.ts`, and `<spec>.oracle.test.ts` entry file. `fizzbuzz`, `bst`, and `json-doc` also colocate their FSL 5 specifications; `shopping-cart` and `forbidden-cancel` are generated from `fsl-testgen`'s golden `testgen-input` JSON fixtures (`kernel/input.json` and `forbidden/input.json`).

## Development

```bash
vp install --frozen-lockfile
vp run ci
```

Run a single oracle suite:

```bash
vp test run self-hosting/tanstack_oracles_plugin.oracle.test.ts
vp test run examples/fizzbuzz/fizz_buzz.oracle.test.ts
```

Verify Protocol 1 compliance against `fsl-testgen` (requires `fsl-testgen` on `PATH`):

```bash
vp run plugin-check
```

Regenerate all local model-based oracle libraries in place without overwriting handwritten `*.oracle.test.ts` or `*.adapter.ts` (requires `fslc` and `fsl-testgen` on `PATH`, or set `FSLC` / `FSL_TESTGEN`):

```bash
vp run regenerate
```

Or regenerate a single spec manually:

```bash
fslc testgen-input self-hosting/tanstack_oracles_plugin.fsl \
  | fsl-testgen generate --target tanstack-oracles-lib --out-dir self-hosting

fslc testgen-input examples/fizzbuzz/fizzbuzz.fsl \
  | fsl-testgen generate --target tanstack-oracles-lib --out-dir examples/fizzbuzz
```

Run mutation-based oracle gap analysis:

```bash
vp exec oracle-gaps --package . --source src/planner.ts
vp exec oracle-gaps --package . --source examples/fizzbuzz/fizzbuzz.ts
vp exec oracle-gaps --package . --source examples/bst/bst.ts
vp exec oracle-gaps --package . --source examples/json-doc/json-doc.ts
vp exec oracle-gaps --package . --source examples/shopping-cart/cart.ts
vp exec oracle-gaps --package . --source examples/forbidden-cancel/order.ts
```
