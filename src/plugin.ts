import { Array, Effect, Predicate, Schema } from 'effect'

import { emitUnwiredEntryFile, toSnakeStem } from './emit-common.ts'
import { emitLevel1Library } from './emit-level1.ts'
import { emitLevel2Library } from './emit-level2.ts'
import { PluginError } from './errors.ts'
import { verifyKernelAgainstTraces } from './kernel-bfs.ts'
import { compactKernelModel } from './kernel-compact.ts'
import { createKernelEvaluator } from './kernel-eval.ts'
import type {
  CompactKernelModel,
  KernelEvaluator,
  TestgenInput,
  TestgenScenario,
  TestgenWalkStep,
} from './kernel-types.ts'
import { asRecord, validateKernelForLevel2 } from './kernel-validate.ts'
import type { OrderedObject } from './ordered-json.ts'
import { getOrderedField, isOrderedObject, parseOrderedJson, toPlain } from './ordered-json.ts'
import type { EffectPluginPlanner, KernelStatus } from './planner.ts'
import { makeEffectPluginPlanner } from './planner.ts'

const ZERO = 0
const ONE = 1
const TWO = 2
const DEFAULT_RUNS = 60
const DEFAULT_BASES = 3
const PROTOCOL_VERSION = 1

export type GenerationLevel = typeof ONE | typeof TWO

export interface PluginCliOptions {
  level: GenerationLevel
  libraryOnly: boolean
  runs: number
  fixedSeeds: number[]
  bases: number
}

export interface PluginFileOutput {
  path: string
  content: string
}

export interface PluginDiagnostic {
  severity: 'error' | 'warning'
  message: string
}

export interface PluginResponse {
  protocol: typeof PROTOCOL_VERSION
  files: PluginFileOutput[]
  diagnostics: PluginDiagnostic[]
}

export const defaultPluginCliOptions = (): PluginCliOptions => ({
  bases: DEFAULT_BASES,
  fixedSeeds: [ONE, TWO],
  level: TWO,
  libraryOnly: false,
  runs: DEFAULT_RUNS,
})

const parsePositiveInt = (raw: string | undefined, flag: string): Effect.Effect<number, PluginError> => {
  const val = Number(raw)
  if (!Number.isInteger(val) || val < ONE) {
    return Effect.fail(
      new PluginError({ kind: 'CliArgument', message: `${flag} must be a positive integer, got ${raw ?? ''}` }),
    )
  }
  return Effect.succeed(val)
}

const parseSeeds = (raw: string): Effect.Effect<number[], PluginError> => {
  const seeds = raw
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((num) => Number.isInteger(num))
  if (Array.isArrayEmpty(seeds)) {
    return Effect.fail(
      new PluginError({ kind: 'CliArgument', message: `--fixed-seeds requires at least one integer, got ${raw}` }),
    )
  }
  return Effect.succeed(seeds)
}

const parseLevelFlag = (raw: string | undefined): Effect.Effect<GenerationLevel, PluginError> => {
  const val = Number(raw)
  return val === ONE || val === TWO
    ? Effect.succeed(val)
    : Effect.fail(new PluginError({ kind: 'CliArgument', message: `--level must be 1 or 2, got ${raw ?? ''}` }))
}

const parseNextArg = (
  argv: string[],
  idx: number,
  opts: PluginCliOptions,
): Effect.Effect<PluginCliOptions, PluginError> =>
  Effect.gen(function* () {
    if (idx >= argv.length) {
      return opts
    }
    const arg = argv[idx] ?? ''
    if (arg === '--library-only') {
      return yield* parseNextArg(argv, idx + ONE, { ...opts, libraryOnly: true })
    }
    if (arg === '--level') {
      const level = yield* parseLevelFlag(argv[idx + ONE])
      return yield* parseNextArg(argv, idx + TWO, { ...opts, level })
    }
    if (arg === '--runs') {
      const val = yield* parsePositiveInt(argv[idx + ONE], '--runs')
      return yield* parseNextArg(argv, idx + TWO, { ...opts, runs: val })
    }
    if (arg === '--bases') {
      const val = yield* parsePositiveInt(argv[idx + ONE], '--bases')
      return yield* parseNextArg(argv, idx + TWO, { ...opts, bases: val })
    }
    if (arg === '--fixed-seeds') {
      const seeds = yield* parseSeeds(argv[idx + ONE] ?? '')
      return yield* parseNextArg(argv, idx + TWO, { ...opts, fixedSeeds: seeds })
    }
    return yield* new PluginError({ kind: 'CliArgument', message: `Unknown plugin argument: ${arg}` })
  })

export const parseCliOptions = Effect.fnUntraced(function* (
  argv: string[],
): Effect.fn.Return<PluginCliOptions, PluginError> {
  return yield* parseNextArg(argv, ZERO, defaultPluginCliOptions())
})

const UnknownRecordSchema = Schema.Record(Schema.String, Schema.Unknown)
const StepSchema = Schema.Struct({ action: Schema.String, params: UnknownRecordSchema })
const WalkStepSchema = Schema.Struct({
  action: Schema.String,
  expected: UnknownRecordSchema,
  params: UnknownRecordSchema,
})
const ScenarioSchema = Schema.Struct({
  expected_states: Schema.mutable(Schema.Array(UnknownRecordSchema)),
  forbidden_step: Schema.optional(Schema.NullOr(StepSchema)),
  initial_state: UnknownRecordSchema,
  kind: Schema.optional(Schema.String),
  name: Schema.String,
  rejected_by: Schema.optional(Schema.NullOr(Schema.String)),
  steps: Schema.mutable(Schema.Array(StepSchema)),
})
const WalkSchema = Schema.Struct({
  initial: UnknownRecordSchema,
  steps: Schema.mutable(Schema.Array(WalkStepSchema)),
})
const ActionDeclSchema = Schema.Struct({
  name: Schema.String,
  params: Schema.mutable(Schema.Array(Schema.String)),
})
const TestgenInputSchema = Schema.Struct({
  actions: Schema.mutable(Schema.Array(ActionDeclSchema)),
  dialect: Schema.String,
  fslc_version: Schema.String,
  kernel: Schema.optional(Schema.Unknown),
  scenarios: Schema.mutable(Schema.Array(ScenarioSchema)),
  source: Schema.Struct({ digest: Schema.String, name: Schema.String }),
  spec: Schema.String,
  state: Schema.mutable(Schema.Array(Schema.String)),
  walk: WalkSchema,
})

// oxlint-disable-next-line rules/prefer-non-unknown-decode -- Protocol payload arrives as untyped parsed JSON.
const decodeRawTestgenInput = Schema.decodeUnknownEffect(TestgenInputSchema)

const decodeTestgenInput = Effect.fnUntraced(function* (
  plainRaw: unknown,
): Effect.fn.Return<TestgenInput, PluginError> {
  const decoded = yield* decodeRawTestgenInput(plainRaw).pipe(
    Effect.mapError(
      (cause) =>
        new PluginError({ kind: 'PluginProtocol', message: `invalid testgen-input.v1 payload: ${String(cause)}` }),
    ),
  )
  const scenarios: TestgenScenario[] = decoded.scenarios.map((sc) => {
    const out: TestgenScenario = {
      expected_states: sc.expected_states.map((st) => asRecord(st)),
      initial_state: asRecord(sc.initial_state),
      name: sc.name,
      steps: sc.steps.map((st) => ({ action: st.action, params: asRecord(st.params) })),
    }
    if (Predicate.isString(sc.kind)) {
      out.kind = sc.kind
    }
    if (Predicate.isNotNullish(sc.forbidden_step)) {
      out.forbidden_step = { action: sc.forbidden_step.action, params: asRecord(sc.forbidden_step.params) }
    }
    if (Predicate.isString(sc.rejected_by)) {
      out.rejected_by = sc.rejected_by
    }
    return out
  })
  const walkSteps: TestgenWalkStep[] = decoded.walk.steps.map((st) => ({
    action: st.action,
    expected: asRecord(st.expected),
    params: asRecord(st.params),
  }))
  const result: TestgenInput = {
    actions: decoded.actions.map((act) => ({ name: act.name, params: [...act.params] })),
    dialect: decoded.dialect,
    fslc_version: decoded.fslc_version,
    scenarios,
    source: { digest: decoded.source.digest, name: decoded.source.name },
    spec: decoded.spec,
    state: [...decoded.state],
    walk: { initial: asRecord(decoded.walk.initial), steps: walkSteps },
  }
  if (Predicate.isObject(decoded.kernel)) {
    result.kernel = decoded.kernel
  }
  return result
})

type Level2Resolution =
  | { kind: 'ready'; compactModel: CompactKernelModel; evaluator: KernelEvaluator }
  | { kind: 'fallback'; kstatus: KernelStatus; fallbackDetail: string }

const resolveLevel2 = (plainInput: TestgenInput): Level2Resolution => {
  if (Predicate.isNullish(plainInput.kernel)) {
    return { fallbackDetail: 'kernel is null (compose dialect)', kind: 'fallback', kstatus: 'Missing' }
  }
  const validation = validateKernelForLevel2(plainInput.kernel, plainInput)
  if (!validation.ok) {
    return { fallbackDetail: validation.reason, kind: 'fallback', kstatus: 'Unsupported' }
  }
  const compactModel = compactKernelModel(plainInput.kernel, plainInput)
  const evaluator = createKernelEvaluator(compactModel)
  const replay = verifyKernelAgainstTraces(evaluator, plainInput)
  if (!replay.ok) {
    return {
      fallbackDetail: `kernel self-verification failed (${replay.reason})`,
      kind: 'fallback',
      kstatus: 'ReplayMismatch',
    }
  }
  return { compactModel, evaluator, kind: 'ready' }
}

const emitPlannedFiles = Effect.fnUntraced(function* (
  planner: EffectPluginPlanner,
  rawInput: OrderedObject,
  params: { plainInput: TestgenInput; cliOpts: PluginCliOptions },
): Effect.fn.Return<PluginResponse, PluginError> {
  const { cliOpts, plainInput } = params
  const diagnostics: PluginDiagnostic[] = []
  const level2Res = cliOpts.level === ONE ? undefined : resolveLevel2(plainInput)
  const planEffect = Predicate.isNullish(level2Res)
    ? planner.planLevel1()
    : planner.planLevel2(level2Res.kind === 'ready' ? 'Ready' : level2Res.kstatus)
  yield* planEffect

  const planned = yield* planner.snapshot()
  if (planned.has_warning && Predicate.isNotNullish(level2Res) && level2Res.kind === 'fallback') {
    diagnostics.push({
      message: `falling back to Level 1 (EnumeratedHistories): ${level2Res.fallbackDetail}`,
      severity: 'warning',
    })
  }

  const libFilename = `${toSnakeStem(plainInput.spec)}.fsl-lib.ts`
  const entryFilename = `${toSnakeStem(plainInput.spec)}.oracle.test.ts`
  const libContent =
    planned.effective_level === 'L2' && Predicate.isNotNullish(level2Res) && level2Res.kind === 'ready'
      ? emitLevel2Library({
          cliOpts,
          compactModel: level2Res.compactModel,
          evaluator: level2Res.evaluator,
          plainInput,
        })
      : emitLevel1Library(rawInput, plainInput)

  const hasState = Array.isArrayNonEmpty(plainInput.state)
  const hasEnabled =
    Array.isArrayNonEmpty(plainInput.walk.steps) || plainInput.scenarios.some((sc) => Array.isArrayNonEmpty(sc.steps))
  const hasRejected = plainInput.scenarios.some(
    (sc) => sc.kind === 'forbidden' && Predicate.isNotNullish(sc.forbidden_step),
  )
  yield* planner.emitResponse(hasState, hasEnabled, hasRejected)
  const emitted = yield* planner.snapshot()

  const files: PluginFileOutput[] = [{ content: libContent, path: libFilename }]
  if (emitted.file_count === TWO) {
    files.push({ content: emitUnwiredEntryFile(plainInput.spec, libFilename), path: entryFilename })
  }
  return { diagnostics, files, protocol: PROTOCOL_VERSION }
})

const extractRequestEnvelope = Effect.fnUntraced(function* (rawText: string) {
  const { unsafeIntegers, value: rawReq } = yield* parseOrderedJson(rawText)
  if (!isOrderedObject(rawReq)) {
    return yield* new PluginError({ kind: 'PluginProtocol', message: 'plugin request must be a JSON object' })
  }
  const protocol = getOrderedField(rawReq, 'protocol')
  if (protocol !== PROTOCOL_VERSION) {
    return yield* new PluginError({
      kind: 'PluginProtocol',
      message: `unsupported protocol ${JSON.stringify(protocol)}`,
    })
  }
  const rawInput = getOrderedField(rawReq, 'input')
  const rawOptions = getOrderedField(rawReq, 'options')
  if (!isOrderedObject(rawInput) || !isOrderedObject(rawOptions)) {
    return yield* new PluginError({
      kind: 'PluginProtocol',
      message: 'plugin request must include object fields "input" and "options"',
    })
  }
  return { rawInput, rawOptions, unsafeIntegers }
})

export const handlePluginRequestJson = Effect.fnUntraced(function* (
  rawText: string,
  cliOpts: PluginCliOptions = defaultPluginCliOptions(),
): Effect.fn.Return<PluginResponse, PluginError> {
  const { rawInput, rawOptions, unsafeIntegers } = yield* extractRequestEnvelope(rawText)
  const unwired = getOrderedField(rawOptions, 'unwired')
  const planner = yield* makeEffectPluginPlanner()
  yield* planner.configure(cliOpts.level === TWO ? 'L2' : 'L1', cliOpts.libraryOnly)
  const inputUnsafe = unsafeIntegers.filter((finding) => finding.path.startsWith('input.'))
  yield* planner.receiveRequest(unwired === 'skip' ? 'Skip' : 'Fail', Array.isArrayEmpty(inputUnsafe))

  if (unwired === 'skip') {
    yield* planner.refuseUnwiredSkip()
    const snap = yield* planner.snapshot()
    return {
      diagnostics: [
        {
          message: `--allow-unwired is not supported for target tanstack-oracles (${snap.refuse_reason}): @tanstack/oracles registers oracleProperty tests unconditionally (oracle/no-disabled) and does not support runtime skipping; wire makeAdapter instead.`,
          severity: 'error',
        },
      ],
      files: [],
      protocol: PROTOCOL_VERSION,
    }
  }

  if (Array.isArrayNonEmpty(inputUnsafe)) {
    yield* planner.refuseUnsafeInt()
    const first = inputUnsafe[ZERO]
    return {
      diagnostics: [
        {
          message: `target tanstack-oracles: integer ${first.lexeme} at ${first.path} is outside JavaScript's exact safe integer range -9007199254740991..9007199254740991`,
          severity: 'error',
        },
      ],
      files: [],
      protocol: PROTOCOL_VERSION,
    }
  }

  yield* planner.acceptRequest()
  const plainInput = yield* decodeTestgenInput(toPlain(rawInput))
  return yield* emitPlannedFiles(planner, rawInput, { cliOpts, plainInput })
})

export { PluginError } from './errors.ts'
export { makeEffectPluginPlanner } from './planner.ts'
export { parseOrderedJson, stringifyOrdered } from './ordered-json.ts'
