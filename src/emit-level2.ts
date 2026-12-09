import { Array, Predicate } from 'effect'

import {
  COMMON_RUNTIME_HELPERS,
  emitCommonHeader,
  escapedSourceName,
  paramFcArb,
  paramTsType,
  toPascalIdent,
  toSnakeStem,
} from './emit-common.ts'
import { LEVEL2_DRIVER_AND_CHECK } from './emit-level2-driver.ts'
import { LEVEL2_EMBEDDED_KERNEL_RUNTIME } from './emit-level2-runtime.ts'
import { synthesizeConstructedPrefixes } from './kernel-bfs.ts'
import type { CompactKernelModel, KernelEvaluator, TestgenInput, TestgenStep } from './kernel-types.ts'

const ZERO = 0
const ONE = 1
const DEFAULT_MAX_LEN = 20
const BFS_MAX_STATES = 500
const BFS_MAX_DEPTH = 6

const LEVEL2_MODEL_TYPES = `interface KernelTypeDecl {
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
}`

export interface Level2CliOptions {
  runs: number
  fixedSeeds: number[]
  bases: number
}

interface FixedEntry {
  name: string
  steps: TestgenStep[]
  reached: string[]
  hasEnabled: boolean
  hasRejected: boolean
}

interface ConstructedEntry {
  name: string
  prefix: TestgenStep[]
  enters: string[]
  hasEnabled: boolean
  hasRejected: boolean
}

const buildFixedEntries = (
  plainInput: TestgenInput,
  evaluator: KernelEvaluator,
): { fixedEntries: FixedEntry[]; walkSteps: TestgenStep[]; maxFixedLen: number } => {
  const scenarioEntries: FixedEntry[] = plainInput.scenarios.map((sc, idx) => {
    const steps: TestgenStep[] =
      sc.kind === 'forbidden' && Predicate.isNotNullish(sc.forbidden_step)
        ? [...sc.steps, sc.forbidden_step]
        : [...sc.steps]
    const runRes = evaluator.runHistory(steps)
    return {
      hasEnabled: runRes.steps.some((st) => st.ok),
      hasRejected: runRes.steps.some((st) => !st.ok),
      name: `scenario[${idx}]: ${sc.name}`,
      reached: [...runRes.reached].toSorted(),
      steps,
    }
  })
  const walkSteps: TestgenStep[] = plainInput.walk.steps.map((st) => ({ action: st.action, params: st.params }))
  const walkRun = evaluator.runHistory(walkSteps)
  const walkEntry: FixedEntry = {
    hasEnabled: walkRun.steps.some((st) => st.ok),
    hasRejected: walkRun.steps.some((st) => !st.ok),
    name: 'walk: baked_trace',
    reached: [...walkRun.reached].toSorted(),
    steps: walkSteps,
  }
  const fixedEntries = [...scenarioEntries, walkEntry]
  const maxFixedLen = Array.reduce(fixedEntries, ZERO, (acc, entry) => Math.max(acc, entry.steps.length))
  return { fixedEntries, maxFixedLen, walkSteps }
}

const collectWalkReachables = (
  evaluator: KernelEvaluator,
  walkSteps: TestgenStep[],
  bfsWitnesses: Map<string, TestgenStep[]>,
): void => {
  if (Array.isArrayEmpty(walkSteps)) {
    return
  }
  Array.reduce(walkSteps, evaluator.initState(), (cur, st, idx) => {
    const res = evaluator.step(cur, st.action, st.params)
    res.reachables.forEach((reach) => {
      const tag = `reachable:${reach}`
      if (!bfsWitnesses.has(tag)) {
        bfsWitnesses.set(tag, walkSteps.slice(ZERO, idx + ONE))
      }
    })
    return res.state
  })
}

const buildConstructedEntries = (
  plainInput: TestgenInput,
  evaluator: KernelEvaluator,
  walkSteps: TestgenStep[],
): { constructedEntries: ConstructedEntry[]; coveredStates: Set<string>; maxPrefixLen: number } => {
  const coveredStates = new Set<string>()
  const scenarioConstructed: ConstructedEntry[] = plainInput.scenarios.flatMap((sc, idx) => {
    const prefix: TestgenStep[] =
      sc.kind === 'forbidden' && Predicate.isNotNullish(sc.forbidden_step)
        ? [...sc.steps, sc.forbidden_step]
        : [...sc.steps]
    const runRes = evaluator.runHistory(prefix)
    const enters = [...runRes.reached].toSorted()
    if (Array.isArrayEmpty(enters)) {
      return []
    }
    enters.forEach((tag) => {
      coveredStates.add(tag)
    })
    return [
      {
        enters,
        hasEnabled: runRes.steps.some((st) => st.ok),
        hasRejected: runRes.steps.some((st) => !st.ok),
        name: `scenario_prefix[${idx}]: ${sc.name}`,
        prefix,
      },
    ]
  })

  const bfsWitnesses = synthesizeConstructedPrefixes(evaluator, {
    maxDepth: BFS_MAX_DEPTH,
    maxStates: BFS_MAX_STATES,
  })
  collectWalkReachables(evaluator, walkSteps, bfsWitnesses)

  const synthEntries: ConstructedEntry[] = []
  Array.fromIterable(bfsWitnesses.entries()).forEach(([targetTag, prefix]) => {
    if (coveredStates.has(targetTag)) {
      return
    }
    const runRes = evaluator.runHistory(prefix)
    const enters = [...runRes.reached].toSorted()
    if (!enters.includes(targetTag)) {
      return
    }
    enters.forEach((tag) => {
      coveredStates.add(tag)
    })
    synthEntries.push({
      enters,
      hasEnabled: runRes.steps.some((st) => st.ok),
      hasRejected: runRes.steps.some((st) => !st.ok),
      name: `synth[${synthEntries.length}]: ${targetTag}`,
      prefix,
    })
  })

  const constructedEntries = [...scenarioConstructed, ...synthEntries]
  const maxPrefixLen = Array.reduce(constructedEntries, ZERO, (acc, entry) => Math.max(acc, entry.prefix.length))
  return { constructedEntries, coveredStates, maxPrefixLen }
}

const collectAllPossibleTags = (compactModel: CompactKernelModel, coveredStates: Set<string>): Set<string> => {
  const reachTags = compactModel.properties.reachables.map((prop) => `reachable:${prop.name}`)
  const actionTags = compactModel.actions.flatMap((action) => {
    const reqCount = action.guards.filter((guard) => guard.kind === 'requires').length
    const guardTags = globalThis.Array.from({ length: reqCount }, (_unused, gi) => `guard:${action.name}:${gi}:failed`)
    return [
      `action:${action.name}:enabled`,
      ...(reqCount > ZERO ? [`action:${action.name}:rejected`, ...guardTags] : []),
    ]
  })
  return new Set([...reachTags, ...actionTags, ...coveredStates])
}

const buildLevel2Calibrations = (
  plainInput: TestgenInput,
  fixedEntries: FixedEntry[],
  constructedEntries: ConstructedEntry[],
): string[] => {
  const snippets: string[] = []
  if (Array.isArrayNonEmpty(plainInput.state)) {
    const stateKey = plainInput.state[ZERO]
    snippets.push(`    {
      name: 'detects corrupted initial state',
      law: 'initial state conformance',
      history: { fixed: 'walk: baked_trace' },
      corrupt: (trace) =>
        trace.map((obs) =>
          obs.checkpoint === 'init' && isPlainObject(obs.value)
            ? { ...obs, value: { ...obs.value, ${JSON.stringify(stateKey)}: '__FSL_CORRUPTED__' } }
            : obs,
        ),
    }`)
  }
  const enabledFixed = fixedEntries.find((entry) => entry.hasEnabled)
  const enabledConstructed = Predicate.isNullish(enabledFixed)
    ? constructedEntries.find((entry) => entry.hasEnabled)
    : undefined
  if (
    (Predicate.isNotNullish(enabledFixed) || Predicate.isNotNullish(enabledConstructed)) &&
    Array.isArrayNonEmpty(plainInput.state)
  ) {
    const selector = Predicate.isNotNullish(enabledFixed)
      ? `{ fixed: ${JSON.stringify(enabledFixed.name)} }`
      : `{ constructed: ${JSON.stringify(enabledConstructed?.name ?? '')} }`
    const stateKey = plainInput.state[ZERO]
    snippets.push(`    {
      name: 'detects corrupted post-step state',
      law: 'state transition conformance',
      history: ${selector},
      corrupt: (trace, plan) => {
        const expected = runKernelHistory(plan);
        const idx = expected.steps.findIndex((s) => s.ok);
        if (idx < 0) return undefined;
        const targetCp = \`step:\${idx}:state\`;
        return trace.map((obs) =>
          obs.checkpoint === targetCp && isPlainObject(obs.value)
            ? { ...obs, value: { ...obs.value, ${JSON.stringify(stateKey)}: '__FSL_CORRUPTED__' } }
            : obs,
        );
      },
    }`)
  }
  const rejectedFixed = fixedEntries.find((entry) => entry.hasRejected)
  const rejectedConstructed = Predicate.isNullish(rejectedFixed)
    ? constructedEntries.find((entry) => entry.hasRejected)
    : undefined
  if (Predicate.isNotNullish(rejectedFixed) || Predicate.isNotNullish(rejectedConstructed)) {
    const selector = Predicate.isNotNullish(rejectedFixed)
      ? `{ fixed: ${JSON.stringify(rejectedFixed.name)} }`
      : `{ constructed: ${JSON.stringify(rejectedConstructed?.name ?? '')} }`
    snippets.push(`    {
      name: 'detects unrejected guard-failing step',
      law: 'guard rejection',
      history: ${selector},
      corrupt: (trace, plan) => {
        const expected = runKernelHistory(plan);
        const idx = expected.steps.findIndex((s) => !s.ok);
        if (idx < 0) return undefined;
        const targetCp = \`step:\${idx}:result\`;
        return trace.map((obs) =>
          obs.checkpoint === targetCp
            ? { ...obs, value: { ok: true } }
            : obs,
        );
      },
    }`)
  }
  return snippets
}

const buildArbitraryCode = (
  compactModel: CompactKernelModel,
  evaluator: KernelEvaluator,
  maxLen: number,
): { stepVariantsTs: string; arbitraryCode: string } => {
  const { typesByName } = evaluator
  if (Array.isArrayEmpty(compactModel.actions)) {
    return {
      arbitraryCode: `const HISTORY_ARBITRARY: fc.Arbitrary<SpecHistory> = fc.array(
  fc.constant(null as never),
  { maxLength: 0 },
);`,
      stepVariantsTs: 'never',
    }
  }
  const stepVariantsTs = compactModel.actions
    .map((act) => {
      const fields = act.parameters
        .map((param) => `${JSON.stringify(param.name)}: ${paramTsType(param.type, typesByName)}`)
        .join('; ')
      return `{ readonly action: ${JSON.stringify(act.name)}; readonly params: { ${fields} } }`
    })
    .join('\n  | ')

  const actionArbs = compactModel.actions.map((act) => {
    const paramFields = act.parameters
      .map((param) => `${JSON.stringify(param.name)}: ${paramFcArb(param.type, typesByName, param.finite_domain)}`)
      .join(', ')
    return `  fc.record({ action: fc.constant(${JSON.stringify(act.name)} as const), params: fc.record({ ${paramFields} }) })`
  })
  const stepArbExpr =
    actionArbs.length === ONE ? (actionArbs[ZERO] ?? '').trim() : `fc.oneof(\n${actionArbs.join(',\n')},\n)`
  const historyArbExpr =
    maxLen > DEFAULT_MAX_LEN
      ? `fc.oneof(
  { weight: 9, arbitrary: fc.array(STEP_ARBITRARY, { minLength: 0, maxLength: 20, size: 'max' }) },
  { weight: 1, arbitrary: fc.array(STEP_ARBITRARY, { minLength: 0, maxLength: ${maxLen}, size: 'medium' }) },
)`
      : `fc.array(STEP_ARBITRARY, { minLength: 0, maxLength: ${maxLen}, size: 'max' })`

  return {
    arbitraryCode: `const STEP_ARBITRARY: fc.Arbitrary<SpecStep> = ${stepArbExpr};

const HISTORY_ARBITRARY: fc.Arbitrary<SpecHistory> = ${historyArbExpr};`,
    stepVariantsTs,
  }
}

export interface EmitLevel2Params {
  plainInput: TestgenInput
  compactModel: CompactKernelModel
  evaluator: KernelEvaluator
  cliOpts: Level2CliOptions
}

const formatHistoryArrays = (
  fixedEntries: FixedEntry[],
  constructedEntries: ConstructedEntry[],
  maxLen: number,
): { fixedCode: string; constructedCode: string } => {
  const fixedCode = fixedEntries
    .map((entry) => {
      const entersStr = Array.isArrayNonEmpty(entry.reached)
        ? `, enters: [${entry.reached.map((tag) => JSON.stringify(tag)).join(', ')}]`
        : ''
      return `  { name: ${JSON.stringify(entry.name)}, history: ${JSON.stringify(entry.steps)} as SpecHistory${entersStr} }`
    })
    .join(',\n')
  const constructedCode = constructedEntries
    .map((entry) => {
      const entersStr = entry.enters.map((tag) => JSON.stringify(tag)).join(', ')
      return `  {\n    name: ${JSON.stringify(entry.name)},\n    enters: [${entersStr}],\n    build: (base: SpecHistory): SpecHistory => {\n      const prefix: SpecHistory = ${JSON.stringify(entry.prefix)} as SpecHistory;\n      const room = Math.max(0, ${maxLen} - prefix.length);\n      return [...prefix, ...base.slice(0, room)];\n    },\n  }`
    })
    .join(',\n')
  return { constructedCode, fixedCode }
}

const LEVEL2_IMPORTS = `import fc from 'fast-check';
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
} from '@tanstack/oracles';`

export const emitLevel2Library = (params: EmitLevel2Params): string => {
  const { cliOpts, compactModel, evaluator, plainInput } = params
  const fnName = `register${toPascalIdent(plainInput.spec)}Oracle`
  const defaultId = `fsl:${toSnakeStem(plainInput.spec)}:level2`
  const escSrc = escapedSourceName(plainInput.source.name)
  const { fixedEntries, maxFixedLen, walkSteps } = buildFixedEntries(plainInput, evaluator)
  const { constructedEntries, coveredStates, maxPrefixLen } = buildConstructedEntries(plainInput, evaluator, walkSteps)
  const maxLen = Math.max(DEFAULT_MAX_LEN, maxFixedLen, maxPrefixLen)
  const allPossibleTags = collectAllPossibleTags(compactModel, coveredStates)
  const requiredStates = [...coveredStates].toSorted()
  const measuredStates = [...allPossibleTags].filter((tag) => !coveredStates.has(tag)).toSorted()
  const calibrationSnippets = buildLevel2Calibrations(plainInput, fixedEntries, constructedEntries)
  const { arbitraryCode, stepVariantsTs } = buildArbitraryCode(compactModel, evaluator, maxLen)
  const { constructedCode, fixedCode } = formatHistoryArrays(fixedEntries, constructedEntries, maxLen)
  const scenarioManifest = plainInput.scenarios.map((sc) => ({ kind: sc.kind ?? 'scenario', name: sc.name }))

  return `${emitCommonHeader(plainInput, 'Level 2: Kernel AST Model + fast-check GeneratedHistories')}

${LEVEL2_IMPORTS}

${COMMON_RUNTIME_HELPERS}

export type SpecStep =
  ${stepVariantsTs};

export type SpecHistory = readonly SpecStep[];

/** Normalized FSL scenarios represented in fixed/constructed histories. */
export const SCENARIO_MANIFEST = ${JSON.stringify(scenarioManifest)} as const;

${LEVEL2_MODEL_TYPES}

export const KERNEL_MODEL: KernelModelData = ${JSON.stringify(compactModel)};

${LEVEL2_EMBEDDED_KERNEL_RUNTIME}

${arbitraryCode}

const FIXED_HISTORIES: readonly FixedHistory<SpecHistory>[] = [
${fixedCode}
];

const CONSTRUCTED_HISTORIES: readonly ConstructedHistory<SpecHistory>[] = [
${constructedCode}
];

const REQUIRED_STATES: readonly string[] = [${requiredStates.map((tag) => JSON.stringify(tag)).join(', ')}];
const MEASURED_STATES: readonly string[] = [${measuredStates.map((tag) => JSON.stringify(tag)).join(', ')}];

export function ${fnName}(config: RegisterOracleConfig = {}): void {
  const allowVoidStepOk = config.allowVoidStepOk ?? false;
  const strictRejectionKind = config.strictRejectionKind ?? true;
  const id = config.id ?? ${JSON.stringify(defaultId)};

  const calibrations: readonly Calibration<SpecHistory, SpecHistory>[] = [
${calibrationSnippets.join(',\n')}
  ];

  oracleProperty({
    id,
    owns: config.owns,
    work: config.work,
    timeout: config.timeout,
    law: {
      statement:
        'For every sequence of ${plainInput.spec} actions over the FSL parameter domains, the implementation matches the pure FSL Kernel v1 transition model: enabled steps return ok:true and match simultaneous post-state plus ensures/invariants, while guard-failing steps return ok:false (requires_failed) and roll back without mutating state.',
      authority:
        'FSL kernel.v1 (${escSrc}, digest ${plainInput.source.digest}, dialect ${plainInput.dialect}, fslc ${plainInput.fslc_version})',
      limits:
        'Level 2 explores finite parameter domains declared in FSL kernel.v1 (histories up to length ${maxLen}, weighted 90% in 0..20 and 10% in 0..${maxLen}). Parameters outside the FSL finite domain and concurrent/async interleavings are outside this spec.',
    },
    histories: {
      arbitrary: HISTORY_ARBITRARY,
      runs: config.runs ?? ${cliOpts.runs},
      fixedSeeds: config.fixedSeeds ?? [${cliOpts.fixedSeeds.join(', ')}],
      bases: config.bases ?? ${cliOpts.bases},
      fixed: FIXED_HISTORIES,
      constructed: CONSTRUCTED_HISTORIES,
      ...(REQUIRED_STATES.length > 0 ? { states: REQUIRED_STATES } : {}),
      ...(MEASURED_STATES.length > 0 ? { measured: MEASURED_STATES } : {}),
    },
    model: (history) => runKernelHistory(history),
    reached: (_history, _trace, expected) => expected.reached,
${LEVEL2_DRIVER_AND_CHECK}
    calibrations,
  });
}
`
}
