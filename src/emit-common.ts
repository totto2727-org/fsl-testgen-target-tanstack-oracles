import { Array, Predicate, String } from 'effect'

import type { FiniteDomain, KernelTypeDecl, KernelTypeNode, TestgenInput } from './kernel-types.ts'

const HEX_RADIX = 16
const HEX_PAD = 2
const CTRL_LIMIT = 32
const DEL_CODE = 127
const SPECIAL_ESCAPE_CHARS = new Set(['\\', "'", '"', '*', '/', '?', '>'])

export const escapedSourceName = (name: string): string =>
  Array.fromIterable(name)
    .map((ch) => {
      // oxlint-disable-next-line no-magic-numbers -- Read Unicode code point of a single-character string at index 0.
      const code = ch.codePointAt(0) ?? 0
      if (code < CTRL_LIMIT || code === DEL_CODE || SPECIAL_ESCAPE_CHARS.has(ch)) {
        return `\\x${code.toString(HEX_RADIX).padStart(HEX_PAD, '0')}`
      }
      return ch
    })
    .join('')

export const toPascalIdent = (name: string): string => {
  const parts = name
    .replaceAll(/(?<left>[a-z0-9])(?<right>[A-Z])/gu, '$<left>_$<right>')
    .split(/[^A-Za-z0-9]+/u)
    .filter((part) => !String.isEmpty(part))
  const joined = parts.map((part) => String.capitalize(part)).join('')
  if (String.isEmpty(joined)) {
    return 'Spec'
  }
  return /^[0-9]/u.test(joined) ? `Spec${joined}` : joined
}

export const toSnakeStem = (name: string): string => {
  const stem = name
    .replaceAll(/(?<left>[a-z0-9])(?<right>[A-Z])/gu, '$<left>_$<right>')
    .replaceAll(/[^A-Za-z0-9]+/gu, '_')
    .replaceAll(/^_+|_+$/gu, '')
    .toLowerCase()
  return String.isEmpty(stem) ? 'spec' : stem
}

export const paramTsType = (typeNode: KernelTypeNode, typesByName: Map<string, KernelTypeDecl>): string => {
  if (typeNode.kind === 'bool') {
    return 'boolean'
  }
  if (typeNode.kind === 'int' || typeNode.kind === 'domain') {
    return 'number'
  }
  if (typeNode.kind === 'option' && Predicate.isNotNullish(typeNode.item)) {
    return `${paramTsType(typeNode.item, typesByName)} | null`
  }
  if (typeNode.kind === 'named' && Predicate.isString(typeNode.name)) {
    const decl = typesByName.get(typeNode.name)
    if (Predicate.isNullish(decl)) {
      return 'unknown'
    }
    const def = decl.definition
    if (def.kind === 'domain') {
      return 'number'
    }
    if (def.kind === 'enum') {
      return (def.members ?? []).map((member) => JSON.stringify(member)).join(' | ')
    }
    if (def.kind === 'struct') {
      const fields = (def.fields ?? [])
        .map((field) => `${JSON.stringify(field.name)}: ${paramTsType(field.type, typesByName)}`)
        .join('; ')
      return `{ ${fields} }`
    }
  }
  return 'unknown'
}

const namedParamFcArb = (
  name: string,
  typesByName: Map<string, KernelTypeDecl>,
  resolveField: (node: KernelTypeNode) => string,
): string => {
  const decl = typesByName.get(name)
  if (Predicate.isNullish(decl)) {
    return 'fc.anything()'
  }
  const def = decl.definition
  if (def.kind === 'domain') {
    // oxlint-disable-next-line no-magic-numbers -- Degenerate domain bounds default to 0..0.
    return `fc.integer({ min: ${def.lo ?? 0}, max: ${def.hi ?? 0} })`
  }
  if (def.kind === 'enum') {
    const members = def.members ?? []
    const [singleMember, ...restMembers] = members
    if (Predicate.isNotNullish(singleMember) && Array.isArrayEmpty(restMembers)) {
      return `fc.constant(${JSON.stringify(singleMember)} as const)`
    }
    return `fc.constantFrom(${members.map((member) => `${JSON.stringify(member)} as const`).join(', ')})`
  }
  if (def.kind === 'struct') {
    const fields = (def.fields ?? [])
      .map((field) => `${JSON.stringify(field.name)}: ${resolveField(field.type)}`)
      .join(', ')
    return `fc.record({ ${fields} })`
  }
  return 'fc.anything()'
}

export const paramFcArb = (
  typeNode: KernelTypeNode,
  typesByName: Map<string, KernelTypeDecl>,
  finiteDomain: FiniteDomain,
): string => {
  if (typeNode.kind === 'bool') {
    return 'fc.boolean()'
  }
  if (typeNode.kind === 'domain') {
    // oxlint-disable-next-line no-magic-numbers -- Degenerate domain bounds default to 0..0.
    return `fc.integer({ min: ${typeNode.lo ?? 0}, max: ${typeNode.hi ?? 0} })`
  }
  if (typeNode.kind === 'int') {
    return `fc.integer({ min: ${finiteDomain.lo}, max: ${finiteDomain.hi} })`
  }
  if (typeNode.kind === 'option' && Predicate.isNotNullish(typeNode.item)) {
    return `fc.oneof(fc.constant(null), ${paramFcArb(typeNode.item, typesByName, finiteDomain)})`
  }
  if (typeNode.kind === 'named' && Predicate.isString(typeNode.name)) {
    return namedParamFcArb(typeNode.name, typesByName, (node) => paramFcArb(node, typesByName, finiteDomain))
  }
  return 'fc.anything()'
}

export const emitCommonHeader = (input: TestgenInput, modeLabel: string): string => {
  const escSrc = escapedSourceName(input.source.name)
  return `// SPDX-License-Identifier: Apache-2.0
// Auto-generated FSL conformance oracle library (@tanstack/oracles, ${modeLabel}).
// Source: ${escSrc} (${input.source.digest})
// Spec: ${input.spec} | Dialect: ${input.dialect} | fslc: ${input.fslc_version}
//
// Safe to overwrite on regeneration (--library-only). Keep your handwritten
// makeAdapter() wiring and static literal owns: ['src/...'] in a separate
// *.oracle.test.ts entry file that calls register${toPascalIdent(input.spec)}Oracle(...).`
}

export const COMMON_RUNTIME_HELPERS = `export interface StepResult {
  ok: boolean;
  kind?: string;
}

export interface Adapter {
  reset(): void;
  step(action: string, params: Record<string, unknown>): StepResult | void;
  observe(): Record<string, unknown>;
}

export interface RegisterOracleConfig {
  /** Factory creating a fresh (or cleanly resettable) adapter per history. */
  makeAdapter?: () => Adapter;
  /** Forwarded to oracleProperty({ owns }); declare as a literal array in your *.oracle.test.ts file. */
  owns?: readonly string[];
  /** Override the oracle property id (useful when running model-based and traces-only suites in the same process). */
  id?: string;
  /** Override model-based generated runs per campaign. */
  runs?: number;
  /** Override model-based fixed seeds. */
  fixedSeeds?: readonly number[];
  /** Override model-based bases per constructed history. */
  bases?: number;
  /** Optional work bound forwarded to oracleProperty({ work }). */
  work?: { ratio: number };
  /**
   * When false (default), enabled steps must return { ok: true } so return-undefined
   * and field-drop mutants are killed. Set true for void-returning adapters.
   */
  allowVoidStepOk?: boolean;
  /**
   * When true (default), rejected steps in model-based mode must also match kind === 'requires_failed'.
   */
  strictRejectionKind?: boolean;
  /** Optional Vitest test timeout in ms forwarded to oracleProperty({ timeout }). */
  timeout?: number;
}

export class UnwiredAdapterError extends Error {
  override name = 'UnwiredAdapterError';
}

const ADAPTER_NOT_WIRED =
  'adapter not wired: pass makeAdapter to registerOracle({ makeAdapter, owns }) to connect your implementation';

interface ThrownRecord {
  threw: true;
  name: string;
  message: string;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isThrownRecord(v: unknown): v is ThrownRecord {
  return isPlainObject(v) && v.threw === true;
}

function toThrownRecord(err: unknown): ThrownRecord {
  if (err instanceof Error) {
    return { threw: true, name: String(err.name), message: String(err.message) };
  }
  return { threw: true, name: 'NonErrorThrow', message: String(err) };
}

function deepEqualData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) || Number.isNaN(b)) return false;
    return a === b;
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqualData(a[i], b[i])) return false;
    }
    return true;
  }
  const ka = Object.keys(a as Record<string, unknown>);
  const kb = Object.keys(b as Record<string, unknown>);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqualData((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) {
      return false;
    }
  }
  return true;
}

function matchesPartial(observed: unknown, expected: unknown): boolean {
  if (!isPlainObject(expected)) {
    return deepEqualData(observed, expected);
  }
  if (!isPlainObject(observed)) {
    return false;
  }
  for (const [key, val] of Object.entries(expected)) {
    if (!Object.prototype.hasOwnProperty.call(observed, key)) {
      return false;
    }
    const seen = observed[key];
    if (isPlainObject(val) && isPlainObject(seen)) {
      if (!matchesPartial(seen, val)) return false;
    } else if (!deepEqualData(seen, val)) {
      return false;
    }
  }
  return true;
}

function normalizeStepResult(raw: StepResult | void): Record<string, unknown> | null {
  if (raw === undefined) return null;
  if (!isPlainObject(raw)) {
    return { invalidResultType: typeof raw };
  }
  const out: Record<string, unknown> = {};
  if (Object.prototype.hasOwnProperty.call(raw, 'ok')) out.ok = raw.ok;
  if (Object.prototype.hasOwnProperty.call(raw, 'kind') && raw.kind !== undefined) {
    out.kind = raw.kind;
  }
  return out;
}

function checkEnabledStepResult(
  checkpoint: string,
  result: unknown,
  allowVoid: boolean,
): Verdict | undefined {
  if (result === null) {
    if (allowVoid) return undefined;
    return violation(
      checkpoint,
      'enabled step returned undefined; expected { ok: true } (set allowVoidStepOk: true for void adapters)',
      'enabled action accepted',
      { actual: undefined, expected: { ok: true } },
    );
  }
  if (!isPlainObject(result) || result.ok !== true) {
    return violation(
      checkpoint,
      'enabled step was rejected or returned an invalid result; expected { ok: true }',
      'enabled action accepted',
      { actual: result, expected: { ok: true } },
    );
  }
  return undefined;
}

function checkRejectedStepResult(
  checkpoint: string,
  result: unknown,
  expectedKind: string | null,
  strictKind: boolean,
): Verdict | undefined {
  if (!isPlainObject(result) || result.ok !== false) {
    return violation(
      checkpoint,
      'guard-failing / forbidden step was not rejected with { ok: false }',
      'guard rejection',
      { actual: result, expected: expectedKind !== null ? { ok: false, kind: expectedKind } : { ok: false } },
    );
  }
  if (strictKind && expectedKind !== null && result.kind !== expectedKind) {
    return violation(
      checkpoint,
      \`rejected step reported kind \${JSON.stringify(result.kind)}; expected \${JSON.stringify(expectedKind)}\`,
      'guard rejection kind',
      { actual: result.kind, expected: expectedKind },
    );
  }
  return undefined;
}`

export const emitUnwiredEntryFile = (specName: string, libFilename: string): string => {
  const pascal = toPascalIdent(specName)
  const fnName = `register${pascal}Oracle`
  return `// SPDX-License-Identifier: Apache-2.0
// Auto-generated unwired @tanstack/oracles entry stub for ${specName}.
// Until makeAdapter is wired, every test FAILS with "adapter not wired".
// For real projects, wire makeAdapter and literal owns: ['src/...'] in your
// handwritten *.oracle.test.ts and regenerate the library with --library-only.

import { ${fnName} } from './${libFilename}';

${fnName}();
`
}
