# @totto2727/fsl-testgen-target-tanstack-oracles

`fsl-testgen` Protocol 1 target plugin generating [`@tanstack/oracles`](https://www.npmjs.com/package/@tanstack/oracles) Vitest conformance suites from FSL (`fslc testgen-input`) documents.

## Features

- **Protocol 1 compliant**: Reads one `plugin-request.v1` JSON document from `stdin` and writes one `plugin-response.v1` JSON document to `stdout`, never writing files directly.
- **Model-based (`GeneratedHistories`) by default, with `--traces-only` (`EnumeratedHistories`)**:
  - By default, compiles the normalized FSL Kernel v1 AST into an independent pure model with `fast-check` shrinkable arbitraries (`canShrinkWithoutContext`-safe), bounded BFS witness synthesis (`maxActionCalls: 512`), `partial_operations` (`rollback`) evaluation, and self-verification against baked traces.
  - Automatically falls back to baked traces (`EnumeratedHistories`) with a warning diagnostic when `kernel` is `null` (compose dialect) or unsupported, or pass `--traces-only` to emit baked traces directly without a warning.
- **Safe regeneration**: `--library-only` emits only `<spec>.fsl-lib.ts` so handwritten `*.oracle.test.ts` files with static literal `owns: [...]` and `makeAdapter` wiring are never overwritten.
- **Effect-based core**: Implemented with Effect 4 (`effect`, `@effect/platform-node`) and verified with `@effect/vitest`, `@totto2727/oxlint/preset/library`, `fsl-testgen plugin-check`, and self-hosted `@tanstack/oracles` + `oracle-gaps`.

## CLI usage

Configure the target in `fsl-testgen.toml`:

```toml
[targets.tanstack-oracles]
command = ["node", "dist/cli.mjs"]
timeout_seconds = 30

[targets.tanstack-oracles-lib]
command = ["node", "dist/cli.mjs", "--library-only"]
timeout_seconds = 30

[targets.tanstack-oracles-traces]
command = ["node", "dist/cli.mjs", "--traces-only"]
timeout_seconds = 30
```

CLI flags:

- `--traces-only`: Emit baked traces only (`EnumeratedHistories`) without model-based generation (default: `false`)
- `--library-only`: Emit only `<spec>.fsl-lib.ts`
- `--runs <n>`: Default `fast-check` runs per model-based campaign (default: `60`)
- `--fixed-seeds <csv>`: Comma-separated fixed seeds for model-based generation (default: `1,2`)
- `--bases <n>`: Default bases per constructed history for model-based generation (default: `3`)

## Repository layout

Plugin source, self-hosting verification, and standalone examples are separated by responsibility:

```text
src/                              Plugin implementation & Effect unit tests (src/plugin.test.ts)
  planner.ts                      Formal state machine verified by self-hosting/
self-hosting/                     Self-hosting oracle suite verifying src/planner.ts
  tanstack_oracles_plugin.fsl     FSL specification for the plugin planner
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

Each `examples/<sample>/` directory colocates its implementation, adapter, generated `<spec>.fsl-lib.ts`, and `<spec>.oracle.test.ts` entry file. `fizzbuzz`, `bst`, and `json-doc` also colocate their `.fsl` specifications; `shopping-cart` and `forbidden-cancel` are generated from `fsl-testgen`'s golden `testgen-input` JSON fixtures (`kernel/input.json` and `forbidden/input.json`).

## Development

```bash
vp install
vp run ci
```

Run a single oracle suite:

```bash
vp test run self-hosting/tanstack_oracles_plugin.oracle.test.ts
vp test run examples/fizzbuzz/fizz_buzz.oracle.test.ts
```

Regenerate a model-based oracle library in place without overwriting handwritten `*.oracle.test.ts` or `*.adapter.ts`:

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
