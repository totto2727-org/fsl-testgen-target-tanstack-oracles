// SPDX-License-Identifier: Apache-2.0
// Auto-generated FSL conformance oracle library (@tanstack/oracles, Model-Based: Kernel AST Model + fast-check GeneratedHistories).
// Source: bst.fsl (sha256:d02338133b4c05efe6bba9c530f1ea61a5a5f334c509eab0bbfb2f6d393856d7)
// Spec: BinarySearchTree | Dialect: kernel | fslc: 5.5.0
//
// Safe to overwrite on regeneration (--library-only). Keep your handwritten
// makeAdapter() wiring and static literal owns: ['src/...'] in a separate
// *.oracle.test.ts entry file that calls registerBinarySearchTreeOracle(...).

import fc from 'fast-check';
import {
  differs,
  oracleProperty,
  pass,
  violation,
  type Calibration,
  type ConstructedHistory,
  type FixedHistory,
  type Observation,
  type Verdict,
} from '@tanstack/oracles';

export interface StepResult {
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
      `rejected step reported kind ${JSON.stringify(result.kind)}; expected ${JSON.stringify(expectedKind)}`,
      'guard rejection kind',
      { actual: result.kind, expected: expectedKind },
    );
  }
  return undefined;
}

export type SpecStep =
  { readonly action: "insert"; readonly params: { "k": number } }
  | { readonly action: "remove"; readonly params: { "k": number } };

export type SpecHistory = readonly SpecStep[];

/** Normalized FSL scenarios represented in fixed/constructed histories. */
export const SCENARIO_MANIFEST = [{"kind":"action_coverage","name":"cover_insert"},{"kind":"action_coverage","name":"cover_remove"},{"kind":"reachable","name":"reach_ReachFullTree"},{"kind":"reachable","name":"reach_ReachTwoChildShape"}] as const;

interface KernelTypeDecl {
  name: string;
  definition:
    | { kind: 'domain'; lo: number; hi: number }
    | { kind: 'enum'; members: string[] }
    | { kind: 'struct'; fields: { name: string; type: any }[] };
}

interface KernelModelData {
  publicStateOrder: string[];
  constants: { name: string; value: number | boolean }[];
  types: KernelTypeDecl[];
  state: { name: string; internalName: string; type: any }[];
  init: any[];
  actions: {
    name: string;
    internalName: string;
    parameters: { name: string; type: any; finite_domain: { lo: number; hi: number } }[];
    guards: (
      | { kind: 'requires'; expression: any }
      | { kind: 'let'; name: string; value: any }
    )[];
    lets: { name: string; value: any }[];
    partialOperations?: { operation: string; failureCondition: any }[];
    updates: any[];
    ensures: any[];
  }[];
  properties: {
    invariants: { name: string; expression: any }[];
    transitions: { name: string; expression: any }[];
    reachables: { name: string; expression: any }[];
  };
}

export const KERNEL_MODEL: KernelModelData = {"actions":[{"ensures":[{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"var","name":"k"}},{"kind":"binary","operator":"==","left":{"kind":"var","name":"size"},"right":{"kind":"binary","operator":"+","left":{"kind":"old","operand":{"kind":"var","name":"size"}},"right":{"kind":"num","value":1}}},{"kind":"var","name":"valid"}],"guards":[{"kind":"requires","expression":{"kind":"not","operand":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"var","name":"k"}}}}],"internalName":"insert","lets":[],"name":"insert","parameters":[{"finite_domain":{"lo":0,"hi":5},"name":"k","type":{"kind":"named","name":"Key"}}],"partialOperations":[],"updates":[{"kind":"assign","target":{"index":{"kind":"var","name":"k"},"kind":"index","name":"present"},"value":{"kind":"bool","value":true}},{"kind":"assign","target":{"kind":"var","name":"size"},"value":{"kind":"binary","operator":"+","left":{"kind":"var","name":"size"},"right":{"kind":"num","value":1}}},{"else":[{"else":[],"kind":"if","then":[{"kind":"assign","target":{"kind":"var","name":"min_key"},"value":{"kind":"some","operand":{"kind":"var","name":"k"}}}],"condition":{"kind":"binary","operator":"and","left":{"kind":"is","operand":{"kind":"var","name":"min_key"},"pattern":{"binding":"cur_min","kind":"some"}},"right":{"kind":"binary","operator":"<","left":{"kind":"var","name":"k"},"right":{"kind":"var","name":"cur_min"}}}}],"kind":"if","then":[{"kind":"assign","target":{"kind":"var","name":"min_key"},"value":{"kind":"some","operand":{"kind":"var","name":"k"}}}],"condition":{"kind":"binary","operator":"==","left":{"kind":"var","name":"min_key"},"right":{"kind":"none"}}},{"else":[{"else":[],"kind":"if","then":[{"kind":"assign","target":{"kind":"var","name":"max_key"},"value":{"kind":"some","operand":{"kind":"var","name":"k"}}}],"condition":{"kind":"binary","operator":"and","left":{"kind":"is","operand":{"kind":"var","name":"max_key"},"pattern":{"binding":"cur_max","kind":"some"}},"right":{"kind":"binary","operator":">","left":{"kind":"var","name":"k"},"right":{"kind":"var","name":"cur_max"}}}}],"kind":"if","then":[{"kind":"assign","target":{"kind":"var","name":"max_key"},"value":{"kind":"some","operand":{"kind":"var","name":"k"}}}],"condition":{"kind":"binary","operator":"==","left":{"kind":"var","name":"max_key"},"right":{"kind":"none"}}},{"kind":"assign","target":{"kind":"var","name":"valid"},"value":{"kind":"bool","value":true}}]},{"ensures":[{"kind":"not","operand":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"var","name":"k"}}},{"kind":"binary","operator":"==","left":{"kind":"var","name":"size"},"right":{"kind":"binary","operator":"-","left":{"kind":"old","operand":{"kind":"var","name":"size"}},"right":{"kind":"num","value":1}}},{"kind":"var","name":"valid"}],"guards":[{"kind":"requires","expression":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"var","name":"k"}}}],"internalName":"remove","lets":[],"name":"remove","parameters":[{"finite_domain":{"lo":0,"hi":5},"name":"k","type":{"kind":"named","name":"Key"}}],"partialOperations":[],"updates":[{"kind":"assign","target":{"index":{"kind":"var","name":"k"},"kind":"index","name":"present"},"value":{"kind":"bool","value":false}},{"kind":"assign","target":{"kind":"var","name":"size"},"value":{"kind":"binary","operator":"-","left":{"kind":"var","name":"size"},"right":{"kind":"num","value":1}}},{"else":[{"else":[],"kind":"if","then":[{"kind":"assign","target":{"kind":"var","name":"min_key"},"value":{"kind":"ite","condition":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"<","left":{"kind":"var","name":"k"},"right":{"kind":"num","value":1}},"right":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"num","value":1}}},"then":{"kind":"some","operand":{"kind":"num","value":1}},"else":{"kind":"ite","condition":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"<","left":{"kind":"var","name":"k"},"right":{"kind":"num","value":2}},"right":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"num","value":2}}},"then":{"kind":"some","operand":{"kind":"num","value":2}},"else":{"kind":"ite","condition":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"<","left":{"kind":"var","name":"k"},"right":{"kind":"num","value":3}},"right":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"num","value":3}}},"then":{"kind":"some","operand":{"kind":"num","value":3}},"else":{"kind":"ite","condition":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"<","left":{"kind":"var","name":"k"},"right":{"kind":"num","value":4}},"right":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"num","value":4}}},"then":{"kind":"some","operand":{"kind":"num","value":4}},"else":{"kind":"some","operand":{"kind":"num","value":5}}}}}}}],"condition":{"kind":"binary","operator":"==","left":{"kind":"var","name":"min_key"},"right":{"kind":"some","operand":{"kind":"var","name":"k"}}}},{"else":[],"kind":"if","then":[{"kind":"assign","target":{"kind":"var","name":"max_key"},"value":{"kind":"ite","condition":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":">","left":{"kind":"var","name":"k"},"right":{"kind":"num","value":4}},"right":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"num","value":4}}},"then":{"kind":"some","operand":{"kind":"num","value":4}},"else":{"kind":"ite","condition":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":">","left":{"kind":"var","name":"k"},"right":{"kind":"num","value":3}},"right":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"num","value":3}}},"then":{"kind":"some","operand":{"kind":"num","value":3}},"else":{"kind":"ite","condition":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":">","left":{"kind":"var","name":"k"},"right":{"kind":"num","value":2}},"right":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"num","value":2}}},"then":{"kind":"some","operand":{"kind":"num","value":2}},"else":{"kind":"ite","condition":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":">","left":{"kind":"var","name":"k"},"right":{"kind":"num","value":1}},"right":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"num","value":1}}},"then":{"kind":"some","operand":{"kind":"num","value":1}},"else":{"kind":"some","operand":{"kind":"num","value":0}}}}}}}],"condition":{"kind":"binary","operator":"==","left":{"kind":"var","name":"max_key"},"right":{"kind":"some","operand":{"kind":"var","name":"k"}}}}],"kind":"if","then":[{"kind":"assign","target":{"kind":"var","name":"min_key"},"value":{"kind":"none"}},{"kind":"assign","target":{"kind":"var","name":"max_key"},"value":{"kind":"none"}}],"condition":{"kind":"binary","operator":"==","left":{"kind":"var","name":"size"},"right":{"kind":"num","value":1}}},{"kind":"assign","target":{"kind":"var","name":"valid"},"value":{"kind":"bool","value":true}}]}],"constants":[],"init":[{"kind":"forall","statements":[{"kind":"assign","target":{"index":{"kind":"var","name":"k"},"kind":"index","name":"present"},"value":{"kind":"bool","value":false}}],"binder":{"name":"k","type":{"kind":"named","name":"Key"}}},{"kind":"assign","target":{"kind":"var","name":"size"},"value":{"kind":"num","value":0}},{"kind":"assign","target":{"kind":"var","name":"min_key"},"value":{"kind":"none"}},{"kind":"assign","target":{"kind":"var","name":"max_key"},"value":{"kind":"none"}},{"kind":"assign","target":{"kind":"var","name":"valid"},"value":{"kind":"bool","value":true}}],"properties":{"invariants":[{"expression":{"kind":"var","name":"valid"},"name":"AlwaysValidBst"},{"expression":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"size"},"right":{"kind":"num","value":0}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"max_key"},"right":{"kind":"none"}}},"right":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":">","left":{"kind":"var","name":"size"},"right":{"kind":"num","value":0}},"right":{"kind":"binary","operator":"!=","left":{"kind":"var","name":"max_key"},"right":{"kind":"none"}}}},"right":{"kind":"binary","operator":"=>","left":{"kind":"is","operand":{"kind":"var","name":"max_key"},"pattern":{"binding":"m","kind":"some"}},"right":{"kind":"binary","operator":"and","left":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"var","name":"m"}},"right":{"kind":"forall","binder":{"name":"k","type":{"kind":"named","name":"Key"}},"body":{"kind":"binary","operator":"=>","left":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"var","name":"k"}},"right":{"kind":"binary","operator":"<=","left":{"kind":"var","name":"k"},"right":{"kind":"var","name":"m"}}}}}}},"name":"MaxKeySound"},{"expression":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"size"},"right":{"kind":"num","value":0}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"min_key"},"right":{"kind":"none"}}},"right":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":">","left":{"kind":"var","name":"size"},"right":{"kind":"num","value":0}},"right":{"kind":"binary","operator":"!=","left":{"kind":"var","name":"min_key"},"right":{"kind":"none"}}}},"right":{"kind":"binary","operator":"=>","left":{"kind":"is","operand":{"kind":"var","name":"min_key"},"pattern":{"binding":"m","kind":"some"}},"right":{"kind":"binary","operator":"and","left":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"var","name":"m"}},"right":{"kind":"forall","binder":{"name":"k","type":{"kind":"named","name":"Key"}},"body":{"kind":"binary","operator":"=>","left":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"var","name":"k"}},"right":{"kind":"binary","operator":"<=","left":{"kind":"var","name":"m"},"right":{"kind":"var","name":"k"}}}}}}},"name":"MinKeySound"},{"expression":{"kind":"binary","operator":"==","left":{"kind":"var","name":"size"},"right":{"condition":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"var","name":"k"}},"kind":"count","binding":"k","domain":"Key"}},"name":"SizeMatchesPresentCount"}],"reachables":[{"expression":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"size"},"right":{"kind":"num","value":6}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"min_key"},"right":{"kind":"some","operand":{"kind":"num","value":0}}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"max_key"},"right":{"kind":"some","operand":{"kind":"num","value":5}}}},"name":"ReachFullTree"},{"expression":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"num","value":2}},"right":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"num","value":0}}},"right":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"num","value":4}}},"right":{"kind":"index","collection":{"kind":"var","name":"present"},"index":{"kind":"num","value":3}}},"name":"ReachTwoChildShape"}],"transitions":[{"expression":{"kind":"binary","operator":"or","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"size"},"right":{"kind":"binary","operator":"+","left":{"kind":"old","operand":{"kind":"var","name":"size"}},"right":{"kind":"num","value":1}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"size"},"right":{"kind":"binary","operator":"-","left":{"kind":"old","operand":{"kind":"var","name":"size"}},"right":{"kind":"num","value":1}}}},"name":"SizeStepBound"}]},"publicStateOrder":["present","size","min_key","max_key","valid"],"state":[{"internalName":"present","name":"present","type":{"kind":"map","key":{"kind":"named","name":"Key"},"value":{"kind":"bool"}}},{"internalName":"size","name":"size","type":{"kind":"named","name":"Size"}},{"internalName":"min_key","name":"min_key","type":{"kind":"option","item":{"kind":"named","name":"Key"}}},{"internalName":"max_key","name":"max_key","type":{"kind":"option","item":{"kind":"named","name":"Key"}}},{"internalName":"valid","name":"valid","type":{"kind":"bool"}}],"types":[{"definition":{"kind":"domain","lo":0,"hi":5},"name":"Key"},{"definition":{"kind":"domain","lo":0,"hi":6},"name":"Size"}]};

// --- Pure Kernel v1 AST independent model (zero dependency on production code) ---

function normNum(n: number): number {
  return Object.is(n, -0) ? 0 : n;
}

function euclideanDiv(a: number, b: number): number {
  if (b === 0) throw new Error('division by zero in kernel model');
  const q = Math.trunc(a / b);
  const r = a % b;
  if (r < 0) return normNum(b > 0 ? q - 1 : q + 1);
  return normNum(q);
}

function euclideanMod(a: number, b: number): number {
  if (b === 0) throw new Error('modulo by zero in kernel model');
  const absB = Math.abs(b);
  return normNum(((a % absB) + absB) % absB);
}

function cloneValue(v: any): any {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(cloneValue);
  const out: Record<string, any> = {};
  for (const [k, val] of Object.entries(v)) out[k] = cloneValue(val);
  return out;
}

const TYPES_BY_NAME = new Map<string, KernelTypeDecl>(
  KERNEL_MODEL.types.map((t) => [t.name, t]),
);
const STATE_INTERNAL_TO_PUBLIC = new Map<string, string>(
  KERNEL_MODEL.state.map((s) => [s.internalName, s.name]),
);
const ACTIONS_BY_PUBLIC = new Map(KERNEL_MODEL.actions.map((a) => [a.name, a]));

const BASE_ENV: Record<string, any> = {};
for (const c of KERNEL_MODEL.constants) BASE_ENV[c.name] = c.value;
for (const t of KERNEL_MODEL.types) {
  if (t.definition.kind === 'enum') {
    for (const m of t.definition.members) BASE_ENV[m] = m;
  }
}

function domainValues(typeNode: any): any[] {
  if (typeNode.kind === 'bool') return [false, true];
  if (typeNode.kind === 'domain') {
    const out: number[] = [];
    for (let v = typeNode.lo; v <= typeNode.hi; v += 1) out.push(v);
    return out;
  }
  if (typeNode.kind === 'named') {
    const decl = TYPES_BY_NAME.get(typeNode.name);
    if (!decl) return [];
    const def = decl.definition;
    if (def.kind === 'domain') {
      const out: number[] = [];
      for (let v = def.lo; v <= def.hi; v += 1) out.push(v);
      return out;
    }
    if (def.kind === 'enum') return [...def.members];
    if (def.kind === 'struct') {
      let acc: Record<string, any>[] = [{}];
      for (const f of def.fields) {
        const vals = domainValues(f.type);
        const next: Record<string, any>[] = [];
        for (const obj of acc) {
          for (const val of vals) next.push({ ...obj, [f.name]: val });
        }
        acc = next;
      }
      return acc;
    }
  }
  if (typeNode.kind === 'option') return [null, ...domainValues(typeNode.item)];
  return [];
}

function defaultValue(typeNode: any): any {
  switch (typeNode.kind) {
    case 'bool':
      return false;
    case 'int':
      return 0;
    case 'domain':
      return typeNode.lo;
    case 'option':
      return null;
    case 'seq':
    case 'set':
      return [];
    case 'map': {
      const obj: Record<string, any> = {};
      for (const k of domainValues(typeNode.key)) {
        obj[String(k)] = defaultValue(typeNode.value);
      }
      return obj;
    }
    case 'named': {
      const decl = TYPES_BY_NAME.get(typeNode.name);
      if (!decl) return null;
      const def = decl.definition;
      if (def.kind === 'domain') return def.lo;
      if (def.kind === 'enum') return def.members[0] ?? null;
      if (def.kind === 'struct') {
        const obj: Record<string, any> = {};
        for (const f of def.fields) obj[f.name] = defaultValue(f.type);
        return obj;
      }
      return null;
    }
    default:
      return null;
  }
}

function evalExpr(
  expr: any,
  state: Record<string, any>,
  env: Record<string, any>,
  oldState: Record<string, any>,
): any {
  switch (expr.kind) {
    case 'num':
      return normNum(expr.value);
    case 'bool':
      return expr.value;
    case 'none':
      return null;
    case 'some':
      return evalExpr(expr.operand, state, env, oldState);
    case 'var': {
      if (Object.prototype.hasOwnProperty.call(env, expr.name)) return env[expr.name];
      const pub = STATE_INTERNAL_TO_PUBLIC.get(expr.name) ?? expr.name;
      if (Object.prototype.hasOwnProperty.call(state, pub)) return state[pub];
      if (Object.prototype.hasOwnProperty.call(BASE_ENV, expr.name)) return BASE_ENV[expr.name];
      throw new Error(`Unbound identifier: ${expr.name}`);
    }
    case 'index': {
      const coll = evalExpr(expr.collection, state, env, oldState);
      const idx = evalExpr(expr.index, state, env, oldState);
      return Array.isArray(coll) ? coll[idx] : coll[String(idx)];
    }
    case 'field':
      return evalExpr(expr.value, state, env, oldState)[expr.field];
    case 'neg':
      return normNum(-evalExpr(expr.operand, state, env, oldState));
    case 'not':
      return !evalExpr(expr.operand, state, env, oldState);
    case 'abs':
      return normNum(Math.abs(evalExpr(expr.operand, state, env, oldState)));
    case 'old':
      return evalExpr(expr.operand, oldState, env, oldState);
    case 'is': {
      const val = evalExpr(expr.operand, state, env, oldState);
      return expr.pattern.kind === 'none' ? val === null : val !== null;
    }
    case 'ite': {
      const cond = evalBoolWithBindings(expr.condition, state, env, oldState);
      return cond.value
        ? evalExpr(expr.then, state, cond.env, oldState)
        : evalExpr(expr.else, state, env, oldState);
    }
    case 'binary': {
      const op = expr.operator;
      if (op === 'and') {
        const l = evalBoolWithBindings(expr.left, state, env, oldState);
        return l.value ? Boolean(evalExpr(expr.right, state, l.env, oldState)) : false;
      }
      if (op === 'or') {
        return (
          Boolean(evalExpr(expr.left, state, env, oldState)) ||
          Boolean(evalExpr(expr.right, state, env, oldState))
        );
      }
      if (op === '=>') {
        const l = evalBoolWithBindings(expr.left, state, env, oldState);
        return l.value ? Boolean(evalExpr(expr.right, state, l.env, oldState)) : true;
      }
      const a = evalExpr(expr.left, state, env, oldState);
      const b = evalExpr(expr.right, state, env, oldState);
      switch (op) {
        case '==':
          return deepEqualData(a, b);
        case '!=':
          return !deepEqualData(a, b);
        case '+':
          return normNum(a + b);
        case '-':
          return normNum(a - b);
        case '*':
          return normNum(a * b);
        case '/':
          return euclideanDiv(a, b);
        case '%':
          return euclideanMod(a, b);
        case '<':
          return a < b;
        case '<=':
          return a <= b;
        case '>':
          return a > b;
        case '>=':
          return a >= b;
        default:
          throw new Error(`Unsupported binary operator: ${op}`);
      }
    }
    case 'set_lit':
    case 'seq_lit':
      return expr.items.map((item: any) => evalExpr(item, state, env, oldState));
    case 'struct_lit': {
      const obj: Record<string, any> = {};
      for (const [k, v] of Object.entries(expr.fields)) {
        obj[k] = evalExpr(v, state, env, oldState);
      }
      return obj;
    }
    case 'min':
      return normNum(
        Math.min(...expr.arguments.map((a: any) => evalExpr(a, state, env, oldState))),
      );
    case 'max':
      return normNum(
        Math.max(...expr.arguments.map((a: any) => evalExpr(a, state, env, oldState))),
      );
    case 'forall': {
      for (const v of domainValues(expr.binder.type)) {
        if (!evalExpr(expr.body, state, { ...env, [expr.binder.name]: v }, oldState)) {
          return false;
        }
      }
      return true;
    }
    case 'exists': {
      for (const v of domainValues(expr.binder.type)) {
        if (evalExpr(expr.body, state, { ...env, [expr.binder.name]: v }, oldState)) {
          return true;
        }
      }
      return false;
    }
    case 'count': {
      let c = 0;
      for (const v of domainValues({ kind: 'named', name: expr.domain })) {
        const innerEnv = { ...env, [expr.binding]: v };
        if (!expr.condition || evalExpr(expr.condition, state, innerEnv, oldState)) c += 1;
      }
      return c;
    }
    case 'sum': {
      let total = 0;
      for (const v of domainValues({ kind: 'named', name: expr.domain })) {
        const innerEnv = { ...env, [expr.binding]: v };
        if (!expr.condition || evalExpr(expr.condition, state, innerEnv, oldState)) {
          total += evalExpr(expr.value, state, innerEnv, oldState);
        }
      }
      return normNum(total);
    }
    default:
      throw new Error(`Unsupported expression kind: ${expr.kind}`);
  }
}

function evalBoolWithBindings(
  expr: any,
  state: Record<string, any>,
  env: Record<string, any>,
  oldState: Record<string, any>,
): { value: boolean; env: Record<string, any> } {
  if (expr.kind === 'is') {
    const val = evalExpr(expr.operand, state, env, oldState);
    if (expr.pattern.kind === 'none') return { value: val === null, env };
    if (val !== null) {
      const nextEnv =
        expr.pattern.binding !== null ? { ...env, [expr.pattern.binding]: val } : env;
      return { value: true, env: nextEnv };
    }
    return { value: false, env };
  }
  if (expr.kind === 'binary' && expr.operator === 'and') {
    const l = evalBoolWithBindings(expr.left, state, env, oldState);
    if (!l.value) return { value: false, env };
    const r = evalBoolWithBindings(expr.right, state, l.env, oldState);
    return r.value ? { value: true, env: r.env } : { value: false, env };
  }
  return { value: Boolean(evalExpr(expr, state, env, oldState)), env };
}

function execStmts(
  stmts: any[],
  readState: Record<string, any>,
  writeState: Record<string, any>,
  env: Record<string, any>,
): void {
  for (const stmt of stmts) {
    if (stmt.kind === 'assign') {
      const val = evalExpr(stmt.value, readState, env, readState);
      const pubName = STATE_INTERNAL_TO_PUBLIC.get(stmt.target.name) ?? stmt.target.name;
      if (stmt.target.kind === 'var') {
        writeState[pubName] = cloneValue(val);
      } else if (stmt.target.kind === 'index') {
        const idx = evalExpr(stmt.target.index, readState, env, readState);
        if (Array.isArray(writeState[pubName])) {
          writeState[pubName][idx] = cloneValue(val);
        } else {
          writeState[pubName][String(idx)] = cloneValue(val);
        }
      }
    } else if (stmt.kind === 'if') {
      const cond = evalBoolWithBindings(stmt.condition, readState, env, readState);
      if (cond.value) execStmts(stmt.then, readState, writeState, cond.env);
      else execStmts(stmt.else, readState, writeState, env);
    } else if (stmt.kind === 'forall') {
      for (const v of domainValues(stmt.binder.type)) {
        execStmts(stmt.statements, readState, writeState, { ...env, [stmt.binder.name]: v });
      }
    }
  }
}

export function initKernelState(): Record<string, unknown> {
  const st: Record<string, any> = {};
  for (const decl of KERNEL_MODEL.state) st[decl.name] = defaultValue(decl.type);
  execStmts(KERNEL_MODEL.init, st, st, {});
  const ordered: Record<string, unknown> = {};
  for (const k of KERNEL_MODEL.publicStateOrder) ordered[k] = st[k];
  return ordered;
}

function evalInvariants(state: Record<string, unknown>): string[] {
  const failed: string[] = [];
  for (const inv of KERNEL_MODEL.properties.invariants) {
    if (!evalExpr(inv.expression, state, {}, state)) failed.push(inv.name);
  }
  return failed;
}

function evalTransitions(
  preState: Record<string, unknown>,
  postState: Record<string, unknown>,
): string[] {
  const failed: string[] = [];
  for (const tr of KERNEL_MODEL.properties.transitions) {
    if (!evalExpr(tr.expression, postState, {}, preState)) failed.push(tr.name);
  }
  return failed;
}

function matchedReachables(state: Record<string, unknown>): string[] {
  const hit: string[] = [];
  for (const prop of KERNEL_MODEL.properties.reachables) {
    if (evalExpr(prop.expression, state, {}, state)) hit.push(prop.name);
  }
  return hit;
}

export interface KernelStepPrediction {
  readonly ok: boolean;
  readonly kind: string | null;
  readonly failedGuardIndex: number | undefined;
  readonly preState: Record<string, unknown>;
  readonly postState: Record<string, unknown>;
  readonly env: Record<string, unknown>;
  readonly ensuresCount: number;
  readonly reachables: readonly string[];
}

export function stepKernelModel(
  preState: Record<string, unknown>,
  actionName: string,
  params: Record<string, unknown>,
): KernelStepPrediction {
  const action = ACTIONS_BY_PUBLIC.get(actionName);
  if (!action) throw new Error(`Unknown action: ${actionName}`);

  let env: Record<string, any> = {};
  for (const p of action.parameters) env[p.name] = params[p.name];

  let reqIndex = 0;
  for (const g of action.guards) {
    if (g.kind === 'let') {
      env = { ...env, [g.name]: evalExpr(g.value, preState, env, preState) };
    } else {
      const res = evalBoolWithBindings(g.expression, preState, env, preState);
      if (!res.value) {
        return {
          ok: false,
          kind: 'requires_failed',
          failedGuardIndex: reqIndex,
          preState,
          postState: cloneValue(preState),
          env,
          ensuresCount: 0,
          reachables: matchedReachables(preState),
        };
      }
      env = res.env;
      reqIndex += 1;
    }
  }

  for (const l of action.lets) {
    if (!Object.prototype.hasOwnProperty.call(env, l.name)) {
      env = { ...env, [l.name]: evalExpr(l.value, preState, env, preState) };
    }
  }

  for (const po of action.partialOperations ?? []) {
    if (evalExpr(po.failureCondition, preState, env, preState)) {
      return {
        ok: false,
        kind: 'partial_operation_failed',
        failedGuardIndex: undefined,
        preState,
        postState: cloneValue(preState),
        env,
        ensuresCount: 0,
        reachables: matchedReachables(preState),
      };
    }
  }

  const postState = cloneValue(preState);
  execStmts(action.updates, preState, postState, env);

  return {
    ok: true,
    kind: null,
    failedGuardIndex: undefined,
    preState,
    postState,
    env,
    ensuresCount: action.ensures.length,
    reachables: matchedReachables(postState),
  };
}

export interface KernelHistoryPrediction {
  readonly initialState: Record<string, unknown>;
  readonly steps: readonly KernelStepPrediction[];
  readonly reached: ReadonlySet<string>;
}

export function runKernelHistory(history: SpecHistory): KernelHistoryPrediction {
  const initialState = initKernelState();
  const reached = new Set<string>();
  for (const r of matchedReachables(initialState)) reached.add(`reachable:${r}`);

  let cur = initialState;
  const steps: KernelStepPrediction[] = [];
  for (const st of history) {
    const pred = stepKernelModel(cur, st.action, st.params as Record<string, unknown>);
    if (pred.ok) {
      reached.add(`action:${st.action}:enabled`);
    } else {
      reached.add(`action:${st.action}:rejected`);
      if (pred.failedGuardIndex !== undefined) {
        reached.add(`guard:${st.action}:${pred.failedGuardIndex}:failed`);
      }
    }
    for (const r of pred.reachables) reached.add(`reachable:${r}`);
    steps.push(pred);
    cur = pred.postState;
  }
  return { initialState, steps, reached };
}

const STEP_ARBITRARY: fc.Arbitrary<SpecStep> = fc.oneof(
  fc.record({ action: fc.constant("insert" as const), params: fc.record({ "k": fc.integer({ min: 0, max: 5 }) }) }),
  fc.record({ action: fc.constant("remove" as const), params: fc.record({ "k": fc.integer({ min: 0, max: 5 }) }) }),
);

const HISTORY_ARBITRARY: fc.Arbitrary<SpecHistory> = fc.oneof(
  { weight: 9, arbitrary: fc.array(STEP_ARBITRARY, { minLength: 0, maxLength: 20, size: 'max' }) },
  { weight: 1, arbitrary: fc.array(STEP_ARBITRARY, { minLength: 0, maxLength: 100, size: 'medium' }) },
);

const FIXED_HISTORIES: readonly FixedHistory<SpecHistory>[] = [
  { name: "scenario[0]: cover_insert", history: [{"action":"insert","params":{"k":0}}] as SpecHistory, enters: ["action:insert:enabled"] },
  { name: "scenario[1]: cover_remove", history: [{"action":"insert","params":{"k":0}},{"action":"remove","params":{"k":0}}] as SpecHistory, enters: ["action:insert:enabled", "action:remove:enabled"] },
  { name: "scenario[2]: reach_ReachFullTree", history: [{"action":"insert","params":{"k":3}},{"action":"insert","params":{"k":4}},{"action":"insert","params":{"k":2}},{"action":"insert","params":{"k":1}},{"action":"insert","params":{"k":0}},{"action":"insert","params":{"k":5}}] as SpecHistory, enters: ["action:insert:enabled", "reachable:ReachFullTree", "reachable:ReachTwoChildShape"] },
  { name: "scenario[3]: reach_ReachTwoChildShape", history: [{"action":"insert","params":{"k":0}},{"action":"insert","params":{"k":3}},{"action":"insert","params":{"k":2}},{"action":"insert","params":{"k":4}}] as SpecHistory, enters: ["action:insert:enabled", "reachable:ReachTwoChildShape"] },
  { name: "walk: baked_trace", history: [{"action":"insert","params":{"k":3}},{"action":"insert","params":{"k":4}},{"action":"insert","params":{"k":0}},{"action":"insert","params":{"k":5}},{"action":"remove","params":{"k":4}},{"action":"remove","params":{"k":0}},{"action":"insert","params":{"k":4}},{"action":"insert","params":{"k":2}},{"action":"remove","params":{"k":3}},{"action":"insert","params":{"k":3}},{"action":"remove","params":{"k":4}},{"action":"insert","params":{"k":1}},{"action":"remove","params":{"k":3}},{"action":"insert","params":{"k":3}},{"action":"remove","params":{"k":1}},{"action":"insert","params":{"k":1}},{"action":"insert","params":{"k":0}},{"action":"remove","params":{"k":3}},{"action":"remove","params":{"k":0}},{"action":"remove","params":{"k":2}},{"action":"remove","params":{"k":5}},{"action":"insert","params":{"k":5}},{"action":"insert","params":{"k":2}},{"action":"insert","params":{"k":4}},{"action":"insert","params":{"k":0}},{"action":"remove","params":{"k":5}},{"action":"insert","params":{"k":3}},{"action":"remove","params":{"k":4}},{"action":"remove","params":{"k":0}},{"action":"remove","params":{"k":1}},{"action":"remove","params":{"k":2}},{"action":"insert","params":{"k":0}},{"action":"insert","params":{"k":4}},{"action":"remove","params":{"k":0}},{"action":"insert","params":{"k":2}},{"action":"remove","params":{"k":3}},{"action":"remove","params":{"k":4}},{"action":"insert","params":{"k":1}},{"action":"remove","params":{"k":1}},{"action":"insert","params":{"k":4}},{"action":"insert","params":{"k":5}},{"action":"remove","params":{"k":4}},{"action":"insert","params":{"k":3}},{"action":"insert","params":{"k":0}},{"action":"remove","params":{"k":3}},{"action":"insert","params":{"k":1}},{"action":"insert","params":{"k":3}},{"action":"remove","params":{"k":5}},{"action":"remove","params":{"k":1}},{"action":"remove","params":{"k":3}},{"action":"remove","params":{"k":2}},{"action":"remove","params":{"k":0}},{"action":"insert","params":{"k":0}},{"action":"insert","params":{"k":5}},{"action":"insert","params":{"k":4}},{"action":"insert","params":{"k":3}},{"action":"insert","params":{"k":2}},{"action":"remove","params":{"k":5}},{"action":"remove","params":{"k":0}},{"action":"remove","params":{"k":4}},{"action":"insert","params":{"k":0}},{"action":"insert","params":{"k":4}},{"action":"remove","params":{"k":3}},{"action":"insert","params":{"k":3}},{"action":"insert","params":{"k":5}},{"action":"remove","params":{"k":0}},{"action":"remove","params":{"k":4}},{"action":"remove","params":{"k":2}},{"action":"insert","params":{"k":0}},{"action":"insert","params":{"k":1}},{"action":"remove","params":{"k":0}},{"action":"remove","params":{"k":3}},{"action":"insert","params":{"k":4}},{"action":"insert","params":{"k":0}},{"action":"remove","params":{"k":0}},{"action":"remove","params":{"k":4}},{"action":"insert","params":{"k":3}},{"action":"remove","params":{"k":5}},{"action":"insert","params":{"k":0}},{"action":"remove","params":{"k":1}},{"action":"insert","params":{"k":4}},{"action":"remove","params":{"k":3}},{"action":"insert","params":{"k":2}},{"action":"remove","params":{"k":2}},{"action":"remove","params":{"k":0}},{"action":"insert","params":{"k":5}},{"action":"insert","params":{"k":2}},{"action":"remove","params":{"k":2}},{"action":"insert","params":{"k":0}},{"action":"remove","params":{"k":4}},{"action":"insert","params":{"k":4}},{"action":"insert","params":{"k":3}},{"action":"remove","params":{"k":4}},{"action":"insert","params":{"k":2}},{"action":"remove","params":{"k":0}},{"action":"insert","params":{"k":1}},{"action":"insert","params":{"k":4}},{"action":"remove","params":{"k":1}},{"action":"insert","params":{"k":0}},{"action":"remove","params":{"k":4}}] as SpecHistory, enters: ["action:insert:enabled", "action:remove:enabled", "reachable:ReachTwoChildShape"] }
];

const CONSTRUCTED_HISTORIES: readonly ConstructedHistory<SpecHistory>[] = [
  {
    name: "scenario_prefix[0]: cover_insert",
    enters: ["action:insert:enabled"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"insert","params":{"k":0}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[1]: cover_remove",
    enters: ["action:insert:enabled", "action:remove:enabled"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"insert","params":{"k":0}},{"action":"remove","params":{"k":0}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[2]: reach_ReachFullTree",
    enters: ["action:insert:enabled", "reachable:ReachFullTree", "reachable:ReachTwoChildShape"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"insert","params":{"k":3}},{"action":"insert","params":{"k":4}},{"action":"insert","params":{"k":2}},{"action":"insert","params":{"k":1}},{"action":"insert","params":{"k":0}},{"action":"insert","params":{"k":5}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[3]: reach_ReachTwoChildShape",
    enters: ["action:insert:enabled", "reachable:ReachTwoChildShape"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"insert","params":{"k":0}},{"action":"insert","params":{"k":3}},{"action":"insert","params":{"k":2}},{"action":"insert","params":{"k":4}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[0]: action:remove:rejected",
    enters: ["action:remove:rejected", "guard:remove:0:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"remove","params":{"k":0}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[1]: action:insert:rejected",
    enters: ["action:insert:enabled", "action:insert:rejected", "guard:insert:0:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"insert","params":{"k":0}},{"action":"insert","params":{"k":0}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  }
];

const REQUIRED_STATES: readonly string[] = ["action:insert:enabled", "action:insert:rejected", "action:remove:enabled", "action:remove:rejected", "guard:insert:0:failed", "guard:remove:0:failed", "reachable:ReachFullTree", "reachable:ReachTwoChildShape"];
const MEASURED_STATES: readonly string[] = [];

export function registerBinarySearchTreeOracle(config: RegisterOracleConfig = {}): void {
  const allowVoidStepOk = config.allowVoidStepOk ?? false;
  const strictRejectionKind = config.strictRejectionKind ?? true;
  const id = config.id ?? "fsl:binary_search_tree:model";

  const calibrations: readonly Calibration<SpecHistory, SpecHistory>[] = [
    {
      name: 'detects corrupted initial state',
      law: 'initial state conformance',
      history: { fixed: 'walk: baked_trace' },
      corrupt: (trace) =>
        trace.map((obs) =>
          obs.checkpoint === 'init' && isPlainObject(obs.value)
            ? { ...obs, value: { ...obs.value, "present": '__FSL_CORRUPTED__' } }
            : obs,
        ),
    },
    {
      name: 'detects corrupted post-step state',
      law: 'state transition conformance',
      history: { fixed: "scenario[0]: cover_insert" },
      corrupt: (trace, plan) => {
        const expected = runKernelHistory(plan);
        const idx = expected.steps.findIndex((s) => s.ok);
        if (idx < 0) return undefined;
        const targetCp = `step:${idx}:state`;
        return trace.map((obs) =>
          obs.checkpoint === targetCp && isPlainObject(obs.value)
            ? { ...obs, value: { ...obs.value, "present": '__FSL_CORRUPTED__' } }
            : obs,
        );
      },
    },
    {
      name: 'detects unrejected guard-failing step',
      law: 'guard rejection',
      history: { constructed: "synth[0]: action:remove:rejected" },
      corrupt: (trace, plan) => {
        const expected = runKernelHistory(plan);
        const idx = expected.steps.findIndex((s) => !s.ok);
        if (idx < 0) return undefined;
        const targetCp = `step:${idx}:result`;
        return trace.map((obs) =>
          obs.checkpoint === targetCp
            ? { ...obs, value: { ok: true } }
            : obs,
        );
      },
    }
  ];

  oracleProperty({
    id,
    owns: config.owns,
    work: config.work,
    timeout: config.timeout,
    law: {
      statement:
        'For every sequence of BinarySearchTree actions over the FSL parameter domains, the implementation matches the pure FSL Kernel v1 transition model: enabled steps return ok:true and match simultaneous post-state plus ensures/invariants, while guard-failing steps return ok:false (requires_failed) and roll back without mutating state.',
      authority:
        'FSL kernel.v1 (bst.fsl, digest sha256:d02338133b4c05efe6bba9c530f1ea61a5a5f334c509eab0bbfb2f6d393856d7, dialect kernel, fslc 5.5.0)',
      limits:
        'Model-based mode explores finite parameter domains declared in FSL kernel.v1 (histories up to length 100, weighted 90% in 0..20 and 10% in 0..100). Parameters outside the FSL finite domain and concurrent/async interleavings are outside this spec.',
    },
    histories: {
      arbitrary: HISTORY_ARBITRARY,
      runs: config.runs ?? 60,
      fixedSeeds: config.fixedSeeds ?? [1, 2],
      bases: config.bases ?? 3,
      fixed: FIXED_HISTORIES,
      constructed: CONSTRUCTED_HISTORIES,
      ...(REQUIRED_STATES.length > 0 ? { states: REQUIRED_STATES } : {}),
      ...(MEASURED_STATES.length > 0 ? { measured: MEASURED_STATES } : {}),
    },
    model: (history) => runKernelHistory(history),
    reached: (_history, _trace, expected) => expected.reached,
    driver: (history, observe) => {
      if (!config.makeAdapter) {
        throw new UnwiredAdapterError(ADAPTER_NOT_WIRED);
      }
      let adapter: Adapter;
      let initObs: unknown;
      try {
        adapter = config.makeAdapter();
        adapter.reset();
        initObs = adapter.observe();
      } catch (err) {
        observe('init', toThrownRecord(err));
        return;
      }
      observe('init', initObs);

      for (let i = 0; i < history.length; i += 1) {
        const st = history[i]!;
        let resObs: unknown;
        let stateObs: unknown;
        let failed = false;
        try {
          const rawRes = adapter.step(st.action, st.params as Record<string, unknown>);
          resObs = normalizeStepResult(rawRes);
          stateObs = adapter.observe();
        } catch (err) {
          resObs = toThrownRecord(err);
          failed = true;
        }
        observe(`step:${i}:result`, resObs);
        if (failed) return;
        observe(`step:${i}:state`, stateObs);
      }
    },
    check: (history, observations: readonly Observation[], expected): Verdict => {
      const byCheckpoint = new Map<string, unknown>();
      for (const obs of observations) {
        byCheckpoint.set(obs.checkpoint, obs.value);
      }

      // 1. Initial state
      const initVal = byCheckpoint.get('init');
      if (initVal === undefined) {
        return violation('init', 'missing initial state observation', 'initial state conformance');
      }
      if (isThrownRecord(initVal)) {
        return violation(
          'init',
          `unexpected throw during init: ${initVal.name}: ${initVal.message}`,
          'no unexpected throw',
        );
      }
      const initDiff = differs(
        'init',
        'initial state conformance',
        initVal,
        expected.initialState,
        'observed initial state differs from FSL Kernel init',
      );
      if (initDiff) return initDiff;

      const initInvFailed = evalInvariants(initVal as Record<string, unknown>);
      if (initInvFailed.length > 0) {
        return violation(
          'init',
          `initial state violated invariant(s): ${initInvFailed.join(', ')}`,
          'state invariant',
        );
      }

      let prevObservedState = initVal as Record<string, unknown>;

      // 2. Chronological step verification
      for (let i = 0; i < history.length; i += 1) {
        const st = history[i]!;
        const pred = expected.steps[i]!;
        const resKey = `step:${i}:result`;
        const stateKey = `step:${i}:state`;

        const resVal = byCheckpoint.get(resKey);
        if (resVal === undefined) {
          return violation(resKey, `missing observation for step ${i}`, 'state transition conformance');
        }
        if (isThrownRecord(resVal)) {
          return violation(
            resKey,
            `unexpected throw during step ${i} (${st.action}): ${resVal.name}: ${resVal.message}`,
            'no unexpected throw',
          );
        }

        if (pred.ok) {
          const resErr = checkEnabledStepResult(resKey, resVal, allowVoidStepOk);
          if (resErr) return resErr;
        } else {
          const rejErr = checkRejectedStepResult(
            resKey,
            resVal,
            pred.kind,
            strictRejectionKind,
          );
          if (rejErr) return rejErr;
        }

        const stVal = byCheckpoint.get(stateKey);
        if (stVal === undefined) {
          return violation(stateKey, `missing state observation after step ${i}`, 'state transition conformance');
        }

        if (pred.ok) {
          const stDiff = differs(
            stateKey,
            'state transition conformance',
            stVal,
            pred.postState,
            `observed state after enabled step ${i} (${st.action}) differs from FSL Kernel post-state`,
          );
          if (stDiff) return stDiff;

          // Verify action ensures and spec invariants/transitions on observed post-state
          const obsPost = stVal as Record<string, unknown>;
          const actionDecl = ACTIONS_BY_PUBLIC.get(st.action);
          if (actionDecl) {
            for (let ei = 0; ei < actionDecl.ensures.length; ei += 1) {
              if (!evalExpr(actionDecl.ensures[ei], obsPost, pred.env, prevObservedState)) {
                return violation(
                  stateKey,
                  `observed state after step ${i} (${st.action}) violated ensures[${ei}]`,
                  'action postcondition',
                );
              }
            }
          }
          const invFailed = evalInvariants(obsPost);
          if (invFailed.length > 0) {
            return violation(
              stateKey,
              `observed state after step ${i} (${st.action}) violated invariant(s): ${invFailed.join(', ')}`,
              'state invariant',
            );
          }
          const trFailed = evalTransitions(prevObservedState, obsPost);
          if (trFailed.length > 0) {
            return violation(
              stateKey,
              `observed transition at step ${i} (${st.action}) violated transition property(ies): ${trFailed.join(', ')}`,
              'transition property',
            );
          }
        } else {
          const rbDiff = differs(
            stateKey,
            'rollback on rejection',
            stVal,
            pred.postState,
            `state mutated after rejected step ${i} (${st.action})`,
          );
          if (rbDiff) return rbDiff;
        }

        prevObservedState = stVal as Record<string, unknown>;
      }

      return pass;
    },
    calibrations,
  });
}
