// SPDX-License-Identifier: Apache-2.0
// Auto-generated FSL conformance oracle library (@tanstack/oracles, Model-Based: Kernel AST Model + fast-check GeneratedHistories).
// Source: tanstack_oracles_plugin.fsl (sha256:cfd28f1fa095f45978c80466938b05566d3c01d81b31427ad80d244000e7a595)
// Spec: TanstackOraclesPlugin | Dialect: kernel | fslc: 5.5.0
//
// Safe to overwrite on regeneration (--library-only). Keep your handwritten
// makeAdapter() wiring and static literal owns: ['src/...'] in a separate
// *.oracle.test.ts entry file that calls registerTanstackOraclesPluginOracle(...).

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
  { readonly action: "configure"; readonly params: { "mode": "Traces" | "Model"; "lib_only": boolean } }
  | { readonly action: "receive_request"; readonly params: { "unwired": "Fail" | "Skip"; "safe": boolean } }
  | { readonly action: "refuse_unwired_skip"; readonly params: {  } }
  | { readonly action: "refuse_unsafe_int"; readonly params: {  } }
  | { readonly action: "accept_request"; readonly params: {  } }
  | { readonly action: "plan_traces_only"; readonly params: {  } }
  | { readonly action: "plan_model"; readonly params: { "kstatus": "Ready" | "Missing" | "Unsupported" | "ReplayMismatch" } }
  | { readonly action: "emit_response"; readonly params: { "has_state": boolean; "has_enabled": boolean; "has_rejected": boolean } }
  | { readonly action: "finish_cycle"; readonly params: {  } };

export type SpecHistory = readonly SpecStep[];

/** Normalized FSL scenarios represented in fixed/constructed histories. */
export const SCENARIO_MANIFEST = [{"kind":"action_coverage","name":"cover_configure"},{"kind":"action_coverage","name":"cover_receive_request"},{"kind":"action_coverage","name":"cover_refuse_unwired_skip"},{"kind":"action_coverage","name":"cover_refuse_unsafe_int"},{"kind":"action_coverage","name":"cover_accept_request"},{"kind":"action_coverage","name":"cover_plan_traces_only"},{"kind":"action_coverage","name":"cover_plan_model"},{"kind":"action_coverage","name":"cover_emit_response"},{"kind":"action_coverage","name":"cover_finish_cycle"},{"kind":"reachable","name":"reach_ReachFallbackCompose"},{"kind":"reachable","name":"reach_ReachFallbackReplayMismatch"},{"kind":"reachable","name":"reach_ReachFallbackUnsupported"},{"kind":"reachable","name":"reach_ReachModelDefaultTwoFiles"},{"kind":"reachable","name":"reach_ReachModelLibraryOnly"},{"kind":"reachable","name":"reach_ReachModelNoEnabledCalibrations"},{"kind":"reachable","name":"reach_ReachRefusedUnsafeInt"},{"kind":"reachable","name":"reach_ReachRefusedUnwiredSkip"},{"kind":"reachable","name":"reach_ReachTracesDirect"}] as const;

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

export const KERNEL_MODEL: KernelModelData = {"actions":[{"ensures":[{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Idle"}},{"kind":"binary","operator":"==","left":{"kind":"var","name":"requested_mode"},"right":{"kind":"var","name":"mode"}},{"kind":"binary","operator":"==","left":{"kind":"var","name":"library_only"},"right":{"kind":"var","name":"lib_only"}}],"guards":[{"kind":"requires","expression":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Idle"}}}],"internalName":"configure","lets":[],"name":"configure","parameters":[{"finite_domain":{"lo":0,"hi":1},"name":"mode","type":{"kind":"named","name":"Mode"}},{"finite_domain":{"lo":0,"hi":1},"name":"lib_only","type":{"kind":"bool"}}],"partialOperations":[],"updates":[{"kind":"assign","target":{"kind":"var","name":"requested_mode"},"value":{"kind":"var","name":"mode"}},{"kind":"assign","target":{"kind":"var","name":"library_only"},"value":{"kind":"var","name":"lib_only"}}]},{"ensures":[{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Received"}}],"guards":[{"kind":"requires","expression":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Idle"}}}],"internalName":"receive_request","lets":[],"name":"receive_request","parameters":[{"finite_domain":{"lo":0,"hi":1},"name":"unwired","type":{"kind":"named","name":"UnwiredMode"}},{"finite_domain":{"lo":0,"hi":1},"name":"safe","type":{"kind":"bool"}}],"partialOperations":[],"updates":[{"kind":"assign","target":{"kind":"var","name":"phase"},"value":{"kind":"var","name":"Received"}},{"kind":"assign","target":{"kind":"var","name":"unwired_mode"},"value":{"kind":"var","name":"unwired"}},{"kind":"assign","target":{"kind":"var","name":"safe_ints"},"value":{"kind":"var","name":"safe"}},{"kind":"assign","target":{"kind":"var","name":"refuse_reason"},"value":{"kind":"var","name":"NoRefusal"}},{"kind":"assign","target":{"kind":"var","name":"fallback_reason"},"value":{"kind":"var","name":"NoFallback"}},{"kind":"assign","target":{"kind":"var","name":"has_warning"},"value":{"kind":"bool","value":false}},{"kind":"assign","target":{"kind":"var","name":"has_error"},"value":{"kind":"bool","value":false}},{"kind":"assign","target":{"kind":"var","name":"file_count"},"value":{"kind":"num","value":0}},{"kind":"assign","target":{"kind":"var","name":"cal_count"},"value":{"kind":"num","value":0}},{"kind":"assign","target":{"kind":"var","name":"unwired_fails"},"value":{"kind":"bool","value":false}}]},{"ensures":[{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Refused"}},{"kind":"binary","operator":"==","left":{"kind":"var","name":"file_count"},"right":{"kind":"num","value":0}}],"guards":[{"kind":"requires","expression":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Received"}}},{"kind":"requires","expression":{"kind":"binary","operator":"==","left":{"kind":"var","name":"unwired_mode"},"right":{"kind":"var","name":"Skip"}}}],"internalName":"refuse_unwired_skip","lets":[],"name":"refuse_unwired_skip","parameters":[],"partialOperations":[],"updates":[{"kind":"assign","target":{"kind":"var","name":"phase"},"value":{"kind":"var","name":"Refused"}},{"kind":"assign","target":{"kind":"var","name":"has_error"},"value":{"kind":"bool","value":true}},{"kind":"assign","target":{"kind":"var","name":"has_warning"},"value":{"kind":"bool","value":false}},{"kind":"assign","target":{"kind":"var","name":"refuse_reason"},"value":{"kind":"var","name":"UnwiredSkipRefused"}},{"kind":"assign","target":{"kind":"var","name":"file_count"},"value":{"kind":"num","value":0}},{"kind":"assign","target":{"kind":"var","name":"cal_count"},"value":{"kind":"num","value":0}},{"kind":"assign","target":{"kind":"var","name":"unwired_fails"},"value":{"kind":"bool","value":false}}]},{"ensures":[{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Refused"}},{"kind":"binary","operator":"==","left":{"kind":"var","name":"file_count"},"right":{"kind":"num","value":0}}],"guards":[{"kind":"requires","expression":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Received"}}},{"kind":"requires","expression":{"kind":"binary","operator":"==","left":{"kind":"var","name":"unwired_mode"},"right":{"kind":"var","name":"Fail"}}},{"kind":"requires","expression":{"kind":"not","operand":{"kind":"var","name":"safe_ints"}}}],"internalName":"refuse_unsafe_int","lets":[],"name":"refuse_unsafe_int","parameters":[],"partialOperations":[],"updates":[{"kind":"assign","target":{"kind":"var","name":"phase"},"value":{"kind":"var","name":"Refused"}},{"kind":"assign","target":{"kind":"var","name":"has_error"},"value":{"kind":"bool","value":true}},{"kind":"assign","target":{"kind":"var","name":"has_warning"},"value":{"kind":"bool","value":false}},{"kind":"assign","target":{"kind":"var","name":"refuse_reason"},"value":{"kind":"var","name":"UnsafeIntegerRefused"}},{"kind":"assign","target":{"kind":"var","name":"file_count"},"value":{"kind":"num","value":0}},{"kind":"assign","target":{"kind":"var","name":"cal_count"},"value":{"kind":"num","value":0}},{"kind":"assign","target":{"kind":"var","name":"unwired_fails"},"value":{"kind":"bool","value":false}}]},{"ensures":[{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Validated"}}],"guards":[{"kind":"requires","expression":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Received"}}},{"kind":"requires","expression":{"kind":"binary","operator":"==","left":{"kind":"var","name":"unwired_mode"},"right":{"kind":"var","name":"Fail"}}},{"kind":"requires","expression":{"kind":"var","name":"safe_ints"}}],"internalName":"accept_request","lets":[],"name":"accept_request","parameters":[],"partialOperations":[],"updates":[{"kind":"assign","target":{"kind":"var","name":"phase"},"value":{"kind":"var","name":"Validated"}}]},{"ensures":[{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Planned"}},{"kind":"binary","operator":"==","left":{"kind":"var","name":"effective_mode"},"right":{"kind":"var","name":"Traces"}}],"guards":[{"kind":"requires","expression":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Validated"}}},{"kind":"requires","expression":{"kind":"binary","operator":"==","left":{"kind":"var","name":"requested_mode"},"right":{"kind":"var","name":"Traces"}}}],"internalName":"plan_traces_only","lets":[],"name":"plan_traces_only","parameters":[],"partialOperations":[],"updates":[{"kind":"assign","target":{"kind":"var","name":"phase"},"value":{"kind":"var","name":"Planned"}},{"kind":"assign","target":{"kind":"var","name":"effective_mode"},"value":{"kind":"var","name":"Traces"}},{"kind":"assign","target":{"kind":"var","name":"fallback_reason"},"value":{"kind":"var","name":"NoFallback"}},{"kind":"assign","target":{"kind":"var","name":"has_warning"},"value":{"kind":"bool","value":false}}]},{"ensures":[{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Planned"}}],"guards":[{"kind":"requires","expression":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Validated"}}},{"kind":"requires","expression":{"kind":"binary","operator":"==","left":{"kind":"var","name":"requested_mode"},"right":{"kind":"var","name":"Model"}}}],"internalName":"plan_model","lets":[],"name":"plan_model","parameters":[{"finite_domain":{"lo":0,"hi":3},"name":"kstatus","type":{"kind":"named","name":"KernelStatus"}}],"partialOperations":[],"updates":[{"kind":"assign","target":{"kind":"var","name":"phase"},"value":{"kind":"var","name":"Planned"}},{"kind":"assign","target":{"kind":"var","name":"kernel_status"},"value":{"kind":"var","name":"kstatus"}},{"else":[{"kind":"assign","target":{"kind":"var","name":"effective_mode"},"value":{"kind":"var","name":"Traces"}},{"kind":"assign","target":{"kind":"var","name":"has_warning"},"value":{"kind":"bool","value":true}},{"else":[{"else":[{"kind":"assign","target":{"kind":"var","name":"fallback_reason"},"value":{"kind":"var","name":"ReplayMismatchFallback"}}],"kind":"if","then":[{"kind":"assign","target":{"kind":"var","name":"fallback_reason"},"value":{"kind":"var","name":"KernelUnsupported"}}],"condition":{"kind":"binary","operator":"==","left":{"kind":"var","name":"kstatus"},"right":{"kind":"var","name":"Unsupported"}}}],"kind":"if","then":[{"kind":"assign","target":{"kind":"var","name":"fallback_reason"},"value":{"kind":"var","name":"KernelNull"}}],"condition":{"kind":"binary","operator":"==","left":{"kind":"var","name":"kstatus"},"right":{"kind":"var","name":"Missing"}}}],"kind":"if","then":[{"kind":"assign","target":{"kind":"var","name":"effective_mode"},"value":{"kind":"var","name":"Model"}},{"kind":"assign","target":{"kind":"var","name":"fallback_reason"},"value":{"kind":"var","name":"NoFallback"}},{"kind":"assign","target":{"kind":"var","name":"has_warning"},"value":{"kind":"bool","value":false}}],"condition":{"kind":"binary","operator":"==","left":{"kind":"var","name":"kstatus"},"right":{"kind":"var","name":"Ready"}}}]},{"ensures":[{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}},{"kind":"var","name":"unwired_fails"}],"guards":[{"kind":"requires","expression":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Planned"}}}],"internalName":"emit_response","lets":[],"name":"emit_response","parameters":[{"finite_domain":{"lo":0,"hi":1},"name":"has_state","type":{"kind":"bool"}},{"finite_domain":{"lo":0,"hi":1},"name":"has_enabled","type":{"kind":"bool"}},{"finite_domain":{"lo":0,"hi":1},"name":"has_rejected","type":{"kind":"bool"}}],"partialOperations":[],"updates":[{"kind":"assign","target":{"kind":"var","name":"phase"},"value":{"kind":"var","name":"Emitted"}},{"kind":"assign","target":{"kind":"var","name":"unwired_fails"},"value":{"kind":"bool","value":true}},{"else":[{"kind":"assign","target":{"kind":"var","name":"file_count"},"value":{"kind":"num","value":2}}],"kind":"if","then":[{"kind":"assign","target":{"kind":"var","name":"file_count"},"value":{"kind":"num","value":1}}],"condition":{"kind":"var","name":"library_only"}},{"else":[{"kind":"assign","target":{"kind":"var","name":"cal_count"},"value":{"kind":"binary","operator":"+","left":{"kind":"binary","operator":"+","left":{"kind":"ite","condition":{"kind":"var","name":"has_state"},"then":{"kind":"num","value":1},"else":{"kind":"num","value":0}},"right":{"kind":"ite","condition":{"kind":"binary","operator":"and","left":{"kind":"var","name":"has_state"},"right":{"kind":"var","name":"has_enabled"}},"then":{"kind":"num","value":1},"else":{"kind":"num","value":0}}},"right":{"kind":"ite","condition":{"kind":"var","name":"has_rejected"},"then":{"kind":"num","value":1},"else":{"kind":"num","value":0}}}}],"kind":"if","then":[{"kind":"assign","target":{"kind":"var","name":"cal_count"},"value":{"kind":"binary","operator":"+","left":{"kind":"ite","condition":{"kind":"var","name":"has_state"},"then":{"kind":"num","value":1},"else":{"kind":"num","value":0}},"right":{"kind":"ite","condition":{"kind":"var","name":"has_rejected"},"then":{"kind":"num","value":1},"else":{"kind":"num","value":0}}}}],"condition":{"kind":"binary","operator":"==","left":{"kind":"var","name":"effective_mode"},"right":{"kind":"var","name":"Traces"}}}]},{"ensures":[{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Idle"}}],"guards":[{"kind":"requires","expression":{"kind":"binary","operator":"or","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Refused"}}}}],"internalName":"finish_cycle","lets":[],"name":"finish_cycle","parameters":[],"partialOperations":[],"updates":[{"kind":"assign","target":{"kind":"var","name":"phase"},"value":{"kind":"var","name":"Idle"}},{"kind":"assign","target":{"kind":"var","name":"unwired_mode"},"value":{"kind":"var","name":"Fail"}},{"kind":"assign","target":{"kind":"var","name":"safe_ints"},"value":{"kind":"bool","value":true}},{"kind":"assign","target":{"kind":"var","name":"kernel_status"},"value":{"kind":"var","name":"Ready"}},{"kind":"assign","target":{"kind":"var","name":"effective_mode"},"value":{"kind":"var","name":"requested_mode"}},{"kind":"assign","target":{"kind":"var","name":"refuse_reason"},"value":{"kind":"var","name":"NoRefusal"}},{"kind":"assign","target":{"kind":"var","name":"fallback_reason"},"value":{"kind":"var","name":"NoFallback"}},{"kind":"assign","target":{"kind":"var","name":"has_warning"},"value":{"kind":"bool","value":false}},{"kind":"assign","target":{"kind":"var","name":"has_error"},"value":{"kind":"bool","value":false}},{"kind":"assign","target":{"kind":"var","name":"file_count"},"value":{"kind":"num","value":0}},{"kind":"assign","target":{"kind":"var","name":"cal_count"},"value":{"kind":"num","value":0}},{"kind":"assign","target":{"kind":"var","name":"unwired_fails"},"value":{"kind":"bool","value":false}}]}],"constants":[],"init":[{"kind":"assign","target":{"kind":"var","name":"phase"},"value":{"kind":"var","name":"Idle"}},{"kind":"assign","target":{"kind":"var","name":"requested_mode"},"value":{"kind":"var","name":"Model"}},{"kind":"assign","target":{"kind":"var","name":"library_only"},"value":{"kind":"bool","value":false}},{"kind":"assign","target":{"kind":"var","name":"unwired_mode"},"value":{"kind":"var","name":"Fail"}},{"kind":"assign","target":{"kind":"var","name":"safe_ints"},"value":{"kind":"bool","value":true}},{"kind":"assign","target":{"kind":"var","name":"kernel_status"},"value":{"kind":"var","name":"Ready"}},{"kind":"assign","target":{"kind":"var","name":"effective_mode"},"value":{"kind":"var","name":"Model"}},{"kind":"assign","target":{"kind":"var","name":"refuse_reason"},"value":{"kind":"var","name":"NoRefusal"}},{"kind":"assign","target":{"kind":"var","name":"fallback_reason"},"value":{"kind":"var","name":"NoFallback"}},{"kind":"assign","target":{"kind":"var","name":"has_warning"},"value":{"kind":"bool","value":false}},{"kind":"assign","target":{"kind":"var","name":"has_error"},"value":{"kind":"bool","value":false}},{"kind":"assign","target":{"kind":"var","name":"file_count"},"value":{"kind":"num","value":0}},{"kind":"assign","target":{"kind":"var","name":"cal_count"},"value":{"kind":"num","value":0}},{"kind":"assign","target":{"kind":"var","name":"unwired_fails"},"value":{"kind":"bool","value":false}}],"properties":{"invariants":[{"expression":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":"or","left":{"kind":"binary","operator":"or","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Validated"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Planned"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}}},"right":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"unwired_mode"},"right":{"kind":"var","name":"Fail"}},"right":{"kind":"var","name":"safe_ints"}}},"name":"AcceptedInputsAreSafe"},{"expression":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"effective_mode"},"right":{"kind":"var","name":"Traces"}}},"right":{"kind":"binary","operator":"<=","left":{"kind":"var","name":"cal_count"},"right":{"kind":"num","value":2}}},"right":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":"!=","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}},"right":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"file_count"},"right":{"kind":"num","value":0}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"cal_count"},"right":{"kind":"num","value":0}}},"right":{"kind":"not","operand":{"kind":"var","name":"unwired_fails"}}}}},"name":"CalibrationAndFileBounds"},{"expression":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":"or","left":{"kind":"binary","operator":"or","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Idle"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Received"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Validated"}}},"right":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"not","operand":{"kind":"var","name":"has_error"}},"right":{"kind":"not","operand":{"kind":"var","name":"has_warning"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"refuse_reason"},"right":{"kind":"var","name":"NoRefusal"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"fallback_reason"},"right":{"kind":"var","name":"NoFallback"}}}},"right":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Planned"}},"right":{"kind":"binary","operator":"and","left":{"kind":"not","operand":{"kind":"var","name":"has_error"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"refuse_reason"},"right":{"kind":"var","name":"NoRefusal"}}}}},"name":"CleanDiagnosticsByPhase"},{"expression":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}},"right":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"not","operand":{"kind":"var","name":"has_error"}},"right":{"kind":"var","name":"unwired_fails"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"refuse_reason"},"right":{"kind":"var","name":"NoRefusal"}}},"right":{"kind":"binary","operator":"or","left":{"kind":"binary","operator":"and","left":{"kind":"var","name":"library_only"},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"file_count"},"right":{"kind":"num","value":1}}},"right":{"kind":"binary","operator":"and","left":{"kind":"not","operand":{"kind":"var","name":"library_only"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"file_count"},"right":{"kind":"num","value":2}}}}}},"name":"EmittedFileContract"},{"expression":{"kind":"not","operand":{"kind":"binary","operator":"and","left":{"kind":"var","name":"has_error"},"right":{"kind":"var","name":"has_warning"}}},"name":"ErrorAndWarningDisjoint"},{"expression":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"or","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Planned"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"requested_mode"},"right":{"kind":"var","name":"Traces"}}},"right":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"effective_mode"},"right":{"kind":"var","name":"Traces"}},"right":{"kind":"not","operand":{"kind":"var","name":"has_warning"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"fallback_reason"},"right":{"kind":"var","name":"NoFallback"}}}},"name":"ExplicitTracesHasNoFallback"},{"expression":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"or","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Planned"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"requested_mode"},"right":{"kind":"var","name":"Model"}}},"right":{"kind":"binary","operator":"!=","left":{"kind":"var","name":"kernel_status"},"right":{"kind":"var","name":"Ready"}}},"right":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"effective_mode"},"right":{"kind":"var","name":"Traces"}},"right":{"kind":"var","name":"has_warning"}},"right":{"kind":"binary","operator":"or","left":{"kind":"binary","operator":"or","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"kernel_status"},"right":{"kind":"var","name":"Missing"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"fallback_reason"},"right":{"kind":"var","name":"KernelNull"}}},"right":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"kernel_status"},"right":{"kind":"var","name":"Unsupported"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"fallback_reason"},"right":{"kind":"var","name":"KernelUnsupported"}}}},"right":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"kernel_status"},"right":{"kind":"var","name":"ReplayMismatch"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"fallback_reason"},"right":{"kind":"var","name":"ReplayMismatchFallback"}}}}}},"name":"FallbackAlwaysDegradesWithWarning"},{"expression":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"or","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Planned"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"effective_mode"},"right":{"kind":"var","name":"Model"}}},"right":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"requested_mode"},"right":{"kind":"var","name":"Model"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"kernel_status"},"right":{"kind":"var","name":"Ready"}}},"right":{"kind":"not","operand":{"kind":"var","name":"has_warning"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"fallback_reason"},"right":{"kind":"var","name":"NoFallback"}}}},"name":"ModelRequiresReadyKernel"},{"expression":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Refused"}},"right":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"file_count"},"right":{"kind":"num","value":0}},"right":{"kind":"var","name":"has_error"}},"right":{"kind":"not","operand":{"kind":"var","name":"has_warning"}}},"right":{"kind":"not","operand":{"kind":"var","name":"unwired_fails"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"cal_count"},"right":{"kind":"num","value":0}}},"right":{"kind":"binary","operator":"or","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"refuse_reason"},"right":{"kind":"var","name":"UnwiredSkipRefused"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"unwired_mode"},"right":{"kind":"var","name":"Skip"}}},"right":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"refuse_reason"},"right":{"kind":"var","name":"UnsafeIntegerRefused"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"unwired_mode"},"right":{"kind":"var","name":"Fail"}}},"right":{"kind":"not","operand":{"kind":"var","name":"safe_ints"}}}}}},"name":"RefusedEmitsNoFiles"}],"reachables":[{"expression":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"fallback_reason"},"right":{"kind":"var","name":"KernelNull"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"effective_mode"},"right":{"kind":"var","name":"Traces"}}},"right":{"kind":"var","name":"has_warning"}},"name":"ReachFallbackCompose"},{"expression":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"fallback_reason"},"right":{"kind":"var","name":"ReplayMismatchFallback"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"effective_mode"},"right":{"kind":"var","name":"Traces"}}},"right":{"kind":"var","name":"has_warning"}},"name":"ReachFallbackReplayMismatch"},{"expression":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"fallback_reason"},"right":{"kind":"var","name":"KernelUnsupported"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"effective_mode"},"right":{"kind":"var","name":"Traces"}}},"right":{"kind":"var","name":"has_warning"}},"name":"ReachFallbackUnsupported"},{"expression":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"effective_mode"},"right":{"kind":"var","name":"Model"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"file_count"},"right":{"kind":"num","value":2}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"cal_count"},"right":{"kind":"num","value":3}}},"name":"ReachModelDefaultTwoFiles"},{"expression":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"effective_mode"},"right":{"kind":"var","name":"Model"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"file_count"},"right":{"kind":"num","value":1}}},"name":"ReachModelLibraryOnly"},{"expression":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"effective_mode"},"right":{"kind":"var","name":"Model"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"cal_count"},"right":{"kind":"num","value":2}}},"name":"ReachModelNoEnabledCalibrations"},{"expression":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Refused"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"refuse_reason"},"right":{"kind":"var","name":"UnsafeIntegerRefused"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"file_count"},"right":{"kind":"num","value":0}}},"name":"ReachRefusedUnsafeInt"},{"expression":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Refused"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"refuse_reason"},"right":{"kind":"var","name":"UnwiredSkipRefused"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"file_count"},"right":{"kind":"num","value":0}}},"name":"ReachRefusedUnwiredSkip"},{"expression":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"and","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"requested_mode"},"right":{"kind":"var","name":"Traces"}}},"right":{"kind":"binary","operator":"==","left":{"kind":"var","name":"effective_mode"},"right":{"kind":"var","name":"Traces"}}},"right":{"kind":"not","operand":{"kind":"var","name":"has_warning"}}},"name":"ReachTracesDirect"}],"transitions":[{"expression":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Emitted"}},"right":{"kind":"binary","operator":"==","left":{"kind":"old","operand":{"kind":"var","name":"phase"}},"right":{"kind":"var","name":"Planned"}}},"name":"EmitOnlyFromPlanned"},{"expression":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Planned"}},"right":{"kind":"binary","operator":"==","left":{"kind":"old","operand":{"kind":"var","name":"phase"}},"right":{"kind":"var","name":"Validated"}}},"name":"PlanOnlyFromValidated"},{"expression":{"kind":"binary","operator":"=>","left":{"kind":"binary","operator":"==","left":{"kind":"var","name":"phase"},"right":{"kind":"var","name":"Refused"}},"right":{"kind":"binary","operator":"==","left":{"kind":"old","operand":{"kind":"var","name":"phase"}},"right":{"kind":"var","name":"Received"}}},"name":"RefusalOnlyFromReceived"}]},"publicStateOrder":["phase","requested_mode","library_only","unwired_mode","safe_ints","kernel_status","effective_mode","refuse_reason","fallback_reason","has_warning","has_error","file_count","cal_count","unwired_fails"],"state":[{"internalName":"phase","name":"phase","type":{"kind":"named","name":"Phase"}},{"internalName":"requested_mode","name":"requested_mode","type":{"kind":"named","name":"Mode"}},{"internalName":"library_only","name":"library_only","type":{"kind":"bool"}},{"internalName":"unwired_mode","name":"unwired_mode","type":{"kind":"named","name":"UnwiredMode"}},{"internalName":"safe_ints","name":"safe_ints","type":{"kind":"bool"}},{"internalName":"kernel_status","name":"kernel_status","type":{"kind":"named","name":"KernelStatus"}},{"internalName":"effective_mode","name":"effective_mode","type":{"kind":"named","name":"Mode"}},{"internalName":"refuse_reason","name":"refuse_reason","type":{"kind":"named","name":"RefuseReason"}},{"internalName":"fallback_reason","name":"fallback_reason","type":{"kind":"named","name":"FallbackReason"}},{"internalName":"has_warning","name":"has_warning","type":{"kind":"bool"}},{"internalName":"has_error","name":"has_error","type":{"kind":"bool"}},{"internalName":"file_count","name":"file_count","type":{"kind":"named","name":"FileCount"}},{"internalName":"cal_count","name":"cal_count","type":{"kind":"named","name":"CalCount"}},{"internalName":"unwired_fails","name":"unwired_fails","type":{"kind":"bool"}}],"types":[{"definition":{"kind":"domain","lo":0,"hi":3},"name":"CalCount"},{"definition":{"kind":"enum","members":["NoFallback","KernelNull","KernelUnsupported","ReplayMismatchFallback"]},"name":"FallbackReason"},{"definition":{"kind":"domain","lo":0,"hi":2},"name":"FileCount"},{"definition":{"kind":"enum","members":["Ready","Missing","Unsupported","ReplayMismatch"]},"name":"KernelStatus"},{"definition":{"kind":"enum","members":["Traces","Model"]},"name":"Mode"},{"definition":{"kind":"enum","members":["Idle","Received","Validated","Planned","Emitted","Refused"]},"name":"Phase"},{"definition":{"kind":"enum","members":["NoRefusal","UnwiredSkipRefused","UnsafeIntegerRefused"]},"name":"RefuseReason"},{"definition":{"kind":"enum","members":["Fail","Skip"]},"name":"UnwiredMode"}]};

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
  fc.record({ action: fc.constant("configure" as const), params: fc.record({ "mode": fc.constantFrom("Traces" as const, "Model" as const), "lib_only": fc.boolean() }) }),
  fc.record({ action: fc.constant("receive_request" as const), params: fc.record({ "unwired": fc.constantFrom("Fail" as const, "Skip" as const), "safe": fc.boolean() }) }),
  fc.record({ action: fc.constant("refuse_unwired_skip" as const), params: fc.record({  }) }),
  fc.record({ action: fc.constant("refuse_unsafe_int" as const), params: fc.record({  }) }),
  fc.record({ action: fc.constant("accept_request" as const), params: fc.record({  }) }),
  fc.record({ action: fc.constant("plan_traces_only" as const), params: fc.record({  }) }),
  fc.record({ action: fc.constant("plan_model" as const), params: fc.record({ "kstatus": fc.constantFrom("Ready" as const, "Missing" as const, "Unsupported" as const, "ReplayMismatch" as const) }) }),
  fc.record({ action: fc.constant("emit_response" as const), params: fc.record({ "has_state": fc.boolean(), "has_enabled": fc.boolean(), "has_rejected": fc.boolean() }) }),
  fc.record({ action: fc.constant("finish_cycle" as const), params: fc.record({  }) }),
);

const HISTORY_ARBITRARY: fc.Arbitrary<SpecHistory> = fc.oneof(
  { weight: 9, arbitrary: fc.array(STEP_ARBITRARY, { minLength: 0, maxLength: 20, size: 'max' }) },
  { weight: 1, arbitrary: fc.array(STEP_ARBITRARY, { minLength: 0, maxLength: 100, size: 'medium' }) },
);

const FIXED_HISTORIES: readonly FixedHistory<SpecHistory>[] = [
  { name: "scenario[0]: cover_configure", history: [{"action":"configure","params":{"mode":"Traces","lib_only":false}}] as SpecHistory, enters: ["action:configure:enabled"] },
  { name: "scenario[1]: cover_receive_request", history: [{"action":"receive_request","params":{"unwired":"Fail","safe":false}}] as SpecHistory, enters: ["action:receive_request:enabled"] },
  { name: "scenario[2]: cover_refuse_unwired_skip", history: [{"action":"receive_request","params":{"unwired":"Skip","safe":false}},{"action":"refuse_unwired_skip","params":{}}] as SpecHistory, enters: ["action:receive_request:enabled", "action:refuse_unwired_skip:enabled", "reachable:ReachRefusedUnwiredSkip"] },
  { name: "scenario[3]: cover_refuse_unsafe_int", history: [{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"refuse_unsafe_int","params":{}}] as SpecHistory, enters: ["action:receive_request:enabled", "action:refuse_unsafe_int:enabled", "reachable:ReachRefusedUnsafeInt"] },
  { name: "scenario[4]: cover_accept_request", history: [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}}] as SpecHistory, enters: ["action:accept_request:enabled", "action:receive_request:enabled"] },
  { name: "scenario[5]: cover_plan_traces_only", history: [{"action":"configure","params":{"mode":"Traces","lib_only":false}},{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_traces_only","params":{}}] as SpecHistory, enters: ["action:accept_request:enabled", "action:configure:enabled", "action:plan_traces_only:enabled", "action:receive_request:enabled"] },
  { name: "scenario[6]: cover_plan_model", history: [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Ready"}}] as SpecHistory, enters: ["action:accept_request:enabled", "action:plan_model:enabled", "action:receive_request:enabled"] },
  { name: "scenario[7]: cover_emit_response", history: [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Ready"}},{"action":"emit_response","params":{"has_state":false,"has_enabled":false,"has_rejected":false}}] as SpecHistory, enters: ["action:accept_request:enabled", "action:emit_response:enabled", "action:plan_model:enabled", "action:receive_request:enabled"] },
  { name: "scenario[8]: cover_finish_cycle", history: [{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"refuse_unsafe_int","params":{}},{"action":"finish_cycle","params":{}}] as SpecHistory, enters: ["action:finish_cycle:enabled", "action:receive_request:enabled", "action:refuse_unsafe_int:enabled", "reachable:ReachRefusedUnsafeInt"] },
  { name: "scenario[9]: reach_ReachFallbackCompose", history: [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Missing"}},{"action":"emit_response","params":{"has_state":false,"has_enabled":false,"has_rejected":false}}] as SpecHistory, enters: ["action:accept_request:enabled", "action:emit_response:enabled", "action:plan_model:enabled", "action:receive_request:enabled", "reachable:ReachFallbackCompose"] },
  { name: "scenario[10]: reach_ReachFallbackReplayMismatch", history: [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"ReplayMismatch"}},{"action":"emit_response","params":{"has_state":false,"has_enabled":false,"has_rejected":false}}] as SpecHistory, enters: ["action:accept_request:enabled", "action:emit_response:enabled", "action:plan_model:enabled", "action:receive_request:enabled", "reachable:ReachFallbackReplayMismatch"] },
  { name: "scenario[11]: reach_ReachFallbackUnsupported", history: [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Unsupported"}},{"action":"emit_response","params":{"has_state":false,"has_enabled":false,"has_rejected":false}}] as SpecHistory, enters: ["action:accept_request:enabled", "action:emit_response:enabled", "action:plan_model:enabled", "action:receive_request:enabled", "reachable:ReachFallbackUnsupported"] },
  { name: "scenario[12]: reach_ReachModelDefaultTwoFiles", history: [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Ready"}},{"action":"emit_response","params":{"has_state":true,"has_enabled":true,"has_rejected":true}}] as SpecHistory, enters: ["action:accept_request:enabled", "action:emit_response:enabled", "action:plan_model:enabled", "action:receive_request:enabled", "reachable:ReachModelDefaultTwoFiles"] },
  { name: "scenario[13]: reach_ReachModelLibraryOnly", history: [{"action":"configure","params":{"mode":"Model","lib_only":true}},{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Ready"}},{"action":"emit_response","params":{"has_state":false,"has_enabled":false,"has_rejected":false}}] as SpecHistory, enters: ["action:accept_request:enabled", "action:configure:enabled", "action:emit_response:enabled", "action:plan_model:enabled", "action:receive_request:enabled", "reachable:ReachModelLibraryOnly"] },
  { name: "scenario[14]: reach_ReachModelNoEnabledCalibrations", history: [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Ready"}},{"action":"emit_response","params":{"has_state":true,"has_enabled":true,"has_rejected":false}}] as SpecHistory, enters: ["action:accept_request:enabled", "action:emit_response:enabled", "action:plan_model:enabled", "action:receive_request:enabled", "reachable:ReachModelNoEnabledCalibrations"] },
  { name: "scenario[15]: reach_ReachRefusedUnsafeInt", history: [{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"refuse_unsafe_int","params":{}}] as SpecHistory, enters: ["action:receive_request:enabled", "action:refuse_unsafe_int:enabled", "reachable:ReachRefusedUnsafeInt"] },
  { name: "scenario[16]: reach_ReachRefusedUnwiredSkip", history: [{"action":"receive_request","params":{"unwired":"Skip","safe":true}},{"action":"refuse_unwired_skip","params":{}}] as SpecHistory, enters: ["action:receive_request:enabled", "action:refuse_unwired_skip:enabled", "reachable:ReachRefusedUnwiredSkip"] },
  { name: "scenario[17]: reach_ReachTracesDirect", history: [{"action":"configure","params":{"mode":"Traces","lib_only":true}},{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_traces_only","params":{}},{"action":"emit_response","params":{"has_state":false,"has_enabled":false,"has_rejected":true}}] as SpecHistory, enters: ["action:accept_request:enabled", "action:configure:enabled", "action:emit_response:enabled", "action:plan_traces_only:enabled", "action:receive_request:enabled", "reachable:ReachTracesDirect"] },
  { name: "walk: baked_trace", history: [{"action":"receive_request","params":{"unwired":"Skip","safe":false}},{"action":"refuse_unwired_skip","params":{}},{"action":"finish_cycle","params":{}},{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"refuse_unsafe_int","params":{}},{"action":"finish_cycle","params":{}},{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"refuse_unsafe_int","params":{}},{"action":"finish_cycle","params":{}},{"action":"configure","params":{"mode":"Model","lib_only":true}},{"action":"configure","params":{"mode":"Model","lib_only":false}},{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"refuse_unsafe_int","params":{}},{"action":"finish_cycle","params":{}},{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"refuse_unsafe_int","params":{}},{"action":"finish_cycle","params":{}},{"action":"configure","params":{"mode":"Traces","lib_only":true}},{"action":"configure","params":{"mode":"Traces","lib_only":true}},{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_traces_only","params":{}},{"action":"emit_response","params":{"has_state":true,"has_enabled":false,"has_rejected":true}},{"action":"finish_cycle","params":{}},{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_traces_only","params":{}},{"action":"emit_response","params":{"has_state":true,"has_enabled":true,"has_rejected":true}},{"action":"finish_cycle","params":{}},{"action":"configure","params":{"mode":"Traces","lib_only":false}},{"action":"configure","params":{"mode":"Traces","lib_only":false}},{"action":"configure","params":{"mode":"Traces","lib_only":true}},{"action":"receive_request","params":{"unwired":"Skip","safe":false}},{"action":"refuse_unwired_skip","params":{}},{"action":"finish_cycle","params":{}},{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_traces_only","params":{}},{"action":"emit_response","params":{"has_state":false,"has_enabled":false,"has_rejected":true}},{"action":"finish_cycle","params":{}},{"action":"configure","params":{"mode":"Model","lib_only":true}},{"action":"configure","params":{"mode":"Model","lib_only":true}},{"action":"configure","params":{"mode":"Model","lib_only":false}},{"action":"receive_request","params":{"unwired":"Skip","safe":true}},{"action":"refuse_unwired_skip","params":{}},{"action":"finish_cycle","params":{}},{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Ready"}},{"action":"emit_response","params":{"has_state":true,"has_enabled":false,"has_rejected":false}},{"action":"finish_cycle","params":{}},{"action":"configure","params":{"mode":"Traces","lib_only":true}},{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_traces_only","params":{}},{"action":"emit_response","params":{"has_state":true,"has_enabled":true,"has_rejected":true}},{"action":"finish_cycle","params":{}},{"action":"receive_request","params":{"unwired":"Skip","safe":false}},{"action":"refuse_unwired_skip","params":{}},{"action":"finish_cycle","params":{}},{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"refuse_unsafe_int","params":{}},{"action":"finish_cycle","params":{}},{"action":"configure","params":{"mode":"Model","lib_only":false}},{"action":"configure","params":{"mode":"Traces","lib_only":false}},{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"refuse_unsafe_int","params":{}},{"action":"finish_cycle","params":{}},{"action":"configure","params":{"mode":"Traces","lib_only":true}},{"action":"configure","params":{"mode":"Model","lib_only":false}},{"action":"configure","params":{"mode":"Model","lib_only":false}},{"action":"configure","params":{"mode":"Traces","lib_only":false}},{"action":"configure","params":{"mode":"Traces","lib_only":true}},{"action":"receive_request","params":{"unwired":"Skip","safe":false}},{"action":"refuse_unwired_skip","params":{}},{"action":"finish_cycle","params":{}},{"action":"configure","params":{"mode":"Model","lib_only":true}},{"action":"receive_request","params":{"unwired":"Skip","safe":false}},{"action":"refuse_unwired_skip","params":{}},{"action":"finish_cycle","params":{}},{"action":"receive_request","params":{"unwired":"Skip","safe":true}},{"action":"refuse_unwired_skip","params":{}},{"action":"finish_cycle","params":{}},{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"ReplayMismatch"}},{"action":"emit_response","params":{"has_state":true,"has_enabled":false,"has_rejected":true}},{"action":"finish_cycle","params":{}},{"action":"configure","params":{"mode":"Model","lib_only":true}},{"action":"configure","params":{"mode":"Traces","lib_only":false}},{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"refuse_unsafe_int","params":{}},{"action":"finish_cycle","params":{}},{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_traces_only","params":{}},{"action":"emit_response","params":{"has_state":true,"has_enabled":true,"has_rejected":false}},{"action":"finish_cycle","params":{}},{"action":"configure","params":{"mode":"Traces","lib_only":true}},{"action":"configure","params":{"mode":"Model","lib_only":false}}] as SpecHistory, enters: ["action:accept_request:enabled", "action:configure:enabled", "action:emit_response:enabled", "action:finish_cycle:enabled", "action:plan_model:enabled", "action:plan_traces_only:enabled", "action:receive_request:enabled", "action:refuse_unsafe_int:enabled", "action:refuse_unwired_skip:enabled", "reachable:ReachFallbackReplayMismatch", "reachable:ReachRefusedUnsafeInt", "reachable:ReachRefusedUnwiredSkip", "reachable:ReachTracesDirect"] }
];

const CONSTRUCTED_HISTORIES: readonly ConstructedHistory<SpecHistory>[] = [
  {
    name: "scenario_prefix[0]: cover_configure",
    enters: ["action:configure:enabled"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"configure","params":{"mode":"Traces","lib_only":false}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[1]: cover_receive_request",
    enters: ["action:receive_request:enabled"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":false}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[2]: cover_refuse_unwired_skip",
    enters: ["action:receive_request:enabled", "action:refuse_unwired_skip:enabled", "reachable:ReachRefusedUnwiredSkip"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Skip","safe":false}},{"action":"refuse_unwired_skip","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[3]: cover_refuse_unsafe_int",
    enters: ["action:receive_request:enabled", "action:refuse_unsafe_int:enabled", "reachable:ReachRefusedUnsafeInt"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"refuse_unsafe_int","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[4]: cover_accept_request",
    enters: ["action:accept_request:enabled", "action:receive_request:enabled"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[5]: cover_plan_traces_only",
    enters: ["action:accept_request:enabled", "action:configure:enabled", "action:plan_traces_only:enabled", "action:receive_request:enabled"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"configure","params":{"mode":"Traces","lib_only":false}},{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_traces_only","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[6]: cover_plan_model",
    enters: ["action:accept_request:enabled", "action:plan_model:enabled", "action:receive_request:enabled"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Ready"}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[7]: cover_emit_response",
    enters: ["action:accept_request:enabled", "action:emit_response:enabled", "action:plan_model:enabled", "action:receive_request:enabled"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Ready"}},{"action":"emit_response","params":{"has_state":false,"has_enabled":false,"has_rejected":false}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[8]: cover_finish_cycle",
    enters: ["action:finish_cycle:enabled", "action:receive_request:enabled", "action:refuse_unsafe_int:enabled", "reachable:ReachRefusedUnsafeInt"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"refuse_unsafe_int","params":{}},{"action":"finish_cycle","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[9]: reach_ReachFallbackCompose",
    enters: ["action:accept_request:enabled", "action:emit_response:enabled", "action:plan_model:enabled", "action:receive_request:enabled", "reachable:ReachFallbackCompose"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Missing"}},{"action":"emit_response","params":{"has_state":false,"has_enabled":false,"has_rejected":false}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[10]: reach_ReachFallbackReplayMismatch",
    enters: ["action:accept_request:enabled", "action:emit_response:enabled", "action:plan_model:enabled", "action:receive_request:enabled", "reachable:ReachFallbackReplayMismatch"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"ReplayMismatch"}},{"action":"emit_response","params":{"has_state":false,"has_enabled":false,"has_rejected":false}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[11]: reach_ReachFallbackUnsupported",
    enters: ["action:accept_request:enabled", "action:emit_response:enabled", "action:plan_model:enabled", "action:receive_request:enabled", "reachable:ReachFallbackUnsupported"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Unsupported"}},{"action":"emit_response","params":{"has_state":false,"has_enabled":false,"has_rejected":false}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[12]: reach_ReachModelDefaultTwoFiles",
    enters: ["action:accept_request:enabled", "action:emit_response:enabled", "action:plan_model:enabled", "action:receive_request:enabled", "reachable:ReachModelDefaultTwoFiles"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Ready"}},{"action":"emit_response","params":{"has_state":true,"has_enabled":true,"has_rejected":true}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[13]: reach_ReachModelLibraryOnly",
    enters: ["action:accept_request:enabled", "action:configure:enabled", "action:emit_response:enabled", "action:plan_model:enabled", "action:receive_request:enabled", "reachable:ReachModelLibraryOnly"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"configure","params":{"mode":"Model","lib_only":true}},{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Ready"}},{"action":"emit_response","params":{"has_state":false,"has_enabled":false,"has_rejected":false}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[14]: reach_ReachModelNoEnabledCalibrations",
    enters: ["action:accept_request:enabled", "action:emit_response:enabled", "action:plan_model:enabled", "action:receive_request:enabled", "reachable:ReachModelNoEnabledCalibrations"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Ready"}},{"action":"emit_response","params":{"has_state":true,"has_enabled":true,"has_rejected":false}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[15]: reach_ReachRefusedUnsafeInt",
    enters: ["action:receive_request:enabled", "action:refuse_unsafe_int:enabled", "reachable:ReachRefusedUnsafeInt"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"refuse_unsafe_int","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[16]: reach_ReachRefusedUnwiredSkip",
    enters: ["action:receive_request:enabled", "action:refuse_unwired_skip:enabled", "reachable:ReachRefusedUnwiredSkip"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Skip","safe":true}},{"action":"refuse_unwired_skip","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "scenario_prefix[17]: reach_ReachTracesDirect",
    enters: ["action:accept_request:enabled", "action:configure:enabled", "action:emit_response:enabled", "action:plan_traces_only:enabled", "action:receive_request:enabled", "reachable:ReachTracesDirect"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"configure","params":{"mode":"Traces","lib_only":true}},{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_traces_only","params":{}},{"action":"emit_response","params":{"has_state":false,"has_enabled":false,"has_rejected":true}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[0]: action:refuse_unwired_skip:rejected",
    enters: ["action:refuse_unwired_skip:rejected", "guard:refuse_unwired_skip:0:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"refuse_unwired_skip","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[1]: action:refuse_unsafe_int:rejected",
    enters: ["action:refuse_unsafe_int:rejected", "guard:refuse_unsafe_int:0:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"refuse_unsafe_int","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[2]: action:accept_request:rejected",
    enters: ["action:accept_request:rejected", "guard:accept_request:0:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"accept_request","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[3]: action:plan_traces_only:rejected",
    enters: ["action:plan_traces_only:rejected", "guard:plan_traces_only:0:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"plan_traces_only","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[4]: action:plan_model:rejected",
    enters: ["action:plan_model:rejected", "guard:plan_model:0:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"plan_model","params":{"kstatus":"Ready"}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[5]: action:emit_response:rejected",
    enters: ["action:emit_response:rejected", "guard:emit_response:0:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"emit_response","params":{"has_state":false,"has_enabled":false,"has_rejected":false}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[6]: action:finish_cycle:rejected",
    enters: ["action:finish_cycle:rejected", "guard:finish_cycle:0:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"finish_cycle","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[7]: action:configure:rejected",
    enters: ["action:configure:rejected", "action:receive_request:enabled", "guard:configure:0:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"configure","params":{"mode":"Traces","lib_only":false}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[8]: action:receive_request:rejected",
    enters: ["action:receive_request:enabled", "action:receive_request:rejected", "guard:receive_request:0:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"receive_request","params":{"unwired":"Fail","safe":false}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[9]: guard:refuse_unwired_skip:1:failed",
    enters: ["action:receive_request:enabled", "action:refuse_unwired_skip:rejected", "guard:refuse_unwired_skip:1:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"refuse_unwired_skip","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[10]: guard:accept_request:2:failed",
    enters: ["action:accept_request:rejected", "action:receive_request:enabled", "guard:accept_request:2:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":false}},{"action":"accept_request","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[11]: guard:refuse_unsafe_int:2:failed",
    enters: ["action:receive_request:enabled", "action:refuse_unsafe_int:rejected", "guard:refuse_unsafe_int:2:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"refuse_unsafe_int","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[12]: guard:refuse_unsafe_int:1:failed",
    enters: ["action:receive_request:enabled", "action:refuse_unsafe_int:rejected", "guard:refuse_unsafe_int:1:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Skip","safe":false}},{"action":"refuse_unsafe_int","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[13]: guard:accept_request:1:failed",
    enters: ["action:accept_request:rejected", "action:receive_request:enabled", "guard:accept_request:1:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Skip","safe":false}},{"action":"accept_request","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[14]: guard:plan_traces_only:1:failed",
    enters: ["action:accept_request:enabled", "action:plan_traces_only:rejected", "action:receive_request:enabled", "guard:plan_traces_only:1:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_traces_only","params":{}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  },
  {
    name: "synth[15]: guard:plan_model:1:failed",
    enters: ["action:accept_request:enabled", "action:configure:enabled", "action:plan_model:rejected", "action:receive_request:enabled", "guard:plan_model:1:failed"],
    build: (base: SpecHistory): SpecHistory => {
      const prefix: SpecHistory = [{"action":"configure","params":{"mode":"Traces","lib_only":false}},{"action":"receive_request","params":{"unwired":"Fail","safe":true}},{"action":"accept_request","params":{}},{"action":"plan_model","params":{"kstatus":"Ready"}}] as SpecHistory;
      const room = Math.max(0, 100 - prefix.length);
      return [...prefix, ...base.slice(0, room)];
    },
  }
];

const REQUIRED_STATES: readonly string[] = ["action:accept_request:enabled", "action:accept_request:rejected", "action:configure:enabled", "action:configure:rejected", "action:emit_response:enabled", "action:emit_response:rejected", "action:finish_cycle:enabled", "action:finish_cycle:rejected", "action:plan_model:enabled", "action:plan_model:rejected", "action:plan_traces_only:enabled", "action:plan_traces_only:rejected", "action:receive_request:enabled", "action:receive_request:rejected", "action:refuse_unsafe_int:enabled", "action:refuse_unsafe_int:rejected", "action:refuse_unwired_skip:enabled", "action:refuse_unwired_skip:rejected", "guard:accept_request:0:failed", "guard:accept_request:1:failed", "guard:accept_request:2:failed", "guard:configure:0:failed", "guard:emit_response:0:failed", "guard:finish_cycle:0:failed", "guard:plan_model:0:failed", "guard:plan_model:1:failed", "guard:plan_traces_only:0:failed", "guard:plan_traces_only:1:failed", "guard:receive_request:0:failed", "guard:refuse_unsafe_int:0:failed", "guard:refuse_unsafe_int:1:failed", "guard:refuse_unsafe_int:2:failed", "guard:refuse_unwired_skip:0:failed", "guard:refuse_unwired_skip:1:failed", "reachable:ReachFallbackCompose", "reachable:ReachFallbackReplayMismatch", "reachable:ReachFallbackUnsupported", "reachable:ReachModelDefaultTwoFiles", "reachable:ReachModelLibraryOnly", "reachable:ReachModelNoEnabledCalibrations", "reachable:ReachRefusedUnsafeInt", "reachable:ReachRefusedUnwiredSkip", "reachable:ReachTracesDirect"];
const MEASURED_STATES: readonly string[] = [];

export function registerTanstackOraclesPluginOracle(config: RegisterOracleConfig = {}): void {
  const allowVoidStepOk = config.allowVoidStepOk ?? false;
  const strictRejectionKind = config.strictRejectionKind ?? true;
  const id = config.id ?? "fsl:tanstack_oracles_plugin:model";

  const calibrations: readonly Calibration<SpecHistory, SpecHistory>[] = [
    {
      name: 'detects corrupted initial state',
      law: 'initial state conformance',
      history: { fixed: 'walk: baked_trace' },
      corrupt: (trace) =>
        trace.map((obs) =>
          obs.checkpoint === 'init' && isPlainObject(obs.value)
            ? { ...obs, value: { ...obs.value, "phase": '__FSL_CORRUPTED__' } }
            : obs,
        ),
    },
    {
      name: 'detects corrupted post-step state',
      law: 'state transition conformance',
      history: { fixed: "scenario[0]: cover_configure" },
      corrupt: (trace, plan) => {
        const expected = runKernelHistory(plan);
        const idx = expected.steps.findIndex((s) => s.ok);
        if (idx < 0) return undefined;
        const targetCp = `step:${idx}:state`;
        return trace.map((obs) =>
          obs.checkpoint === targetCp && isPlainObject(obs.value)
            ? { ...obs, value: { ...obs.value, "phase": '__FSL_CORRUPTED__' } }
            : obs,
        );
      },
    },
    {
      name: 'detects unrejected guard-failing step',
      law: 'guard rejection',
      history: { constructed: "synth[0]: action:refuse_unwired_skip:rejected" },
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
        'For every sequence of TanstackOraclesPlugin actions over the FSL parameter domains, the implementation matches the pure FSL Kernel v1 transition model: enabled steps return ok:true and match simultaneous post-state plus ensures/invariants, while guard-failing steps return ok:false (requires_failed) and roll back without mutating state.',
      authority:
        'FSL kernel.v1 (tanstack_oracles_plugin.fsl, digest sha256:cfd28f1fa095f45978c80466938b05566d3c01d81b31427ad80d244000e7a595, dialect kernel, fslc 5.5.0)',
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
