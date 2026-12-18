#!/usr/bin/env bash
set -euo pipefail

FSLC="${FSLC:-fslc}"
FSL_TESTGEN="${FSL_TESTGEN:-fsl-testgen}"

if ! command -v "$FSLC" >/dev/null 2>&1; then
  echo "Error: '$FSLC' not found on PATH. Install FSL from https://gitlab.com/fsl-lang/fsl or set FSLC=/path/to/fslc." >&2
  exit 1
fi

if ! command -v "$FSL_TESTGEN" >/dev/null 2>&1; then
  echo "Error: '$FSL_TESTGEN' not found on PATH. Build fsl-testgen from https://github.com/ymm-oss/fsl-testgen or set FSL_TESTGEN=/path/to/fsl-testgen." >&2
  exit 1
fi

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

if [ ! -f dist/cli.mjs ]; then
  echo "Error: dist/cli.mjs not found. Run 'vp run build' first." >&2
  exit 1
fi

specs=(
  "self-hosting/tanstack_oracles_plugin.fsl:self-hosting"
  "examples/fizzbuzz/fizzbuzz.fsl:examples/fizzbuzz"
  "examples/bst/bst.fsl:examples/bst"
  "examples/json-doc/json_doc.fsl:examples/json-doc"
)

for entry in "${specs[@]}"; do
  spec="${entry%%:*}"
  out_dir="${entry#*:}"
  echo "Regenerating $spec -> $out_dir"
  "$FSLC" testgen-input "$spec" \
    | "$FSL_TESTGEN" generate --target tanstack-oracles-lib --out-dir "$out_dir"
done
