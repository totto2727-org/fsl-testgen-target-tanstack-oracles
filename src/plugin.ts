import { Array, Effect, Predicate, Result, Schema } from 'effect'

import { emitUnwiredEntryFile, toSnakeStem } from './emit-common.ts'
import { emitModelLibrary } from './emit-model.ts'
import { emitTracesLibrary } from './emit-traces.ts'
import type { PluginDomainError } from './errors.ts'
import { PlannerTransitionError, PluginProtocolError } from './errors.ts'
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
import { validateKernelForModel } from './kernel-validate.ts'
import type { OrderedObject } from './ordered-json.ts'
import { getOrderedField, isOrderedObject, parseOrderedJson, toPlain } from './ordered-json.ts'
import type { EffectPluginPlanner, KernelStatus, PlannerResult } from './planner.ts'
import { makeEffectPluginPlanner } from './planner.ts'

const DEFAULT_RUNS = 60
const DEFAULT_BASES = 3
// oxlint-disable-next-line no-magic-numbers -- Default fixed-seed campaign pair (seeds 1 and 2).
const DEFAULT_FIXED_SEEDS = [1, 2]
const FULL_SUITE_FILE_COUNT = 2
const PROTOCOL_VERSION = 1

export interface PluginCliOptions {
  tracesOnly: boolean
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
  fixedSeeds: [...DEFAULT_FIXED_SEEDS],
  libraryOnly: false,
  runs: DEFAULT_RUNS,
  tracesOnly: false,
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
const PluginRequestMetaSchema = Schema.Struct({
  options: Schema.Struct({
    unwired: Schema.optional(Schema.String),
  }),
  protocol: Schema.Literal(PROTOCOL_VERSION),
})

// oxlint-disable-next-line rules/prefer-non-unknown-decode -- Protocol payload arrives as untyped parsed JSON.
const decodeRawTestgenInput = Schema.decodeUnknownEffect(TestgenInputSchema)

// oxlint-disable-next-line rules/prefer-non-unknown-decode -- Protocol envelope arrives as untyped parsed JSON.
const decodePluginRequestMeta = Schema.decodeUnknownEffect(PluginRequestMetaSchema)

const runPlannerStep = (
  step: string,
  effect: Effect.Effect<PlannerResult>,
): Effect.Effect<void, PlannerTransitionError> =>
  effect.pipe(Effect.flatMap((res) => (res.ok ? Effect.void : Effect.fail(new PlannerTransitionError({ step })))))

const decodeTestgenInput = Effect.fnUntraced(function* (
  plainRaw: unknown,
): Effect.fn.Return<TestgenInput, PluginProtocolError> {
  const decoded = yield* decodeRawTestgenInput(plainRaw).pipe(
    Effect.mapError(
      (cause) => new PluginProtocolError({ message: `invalid testgen-input.v1 payload: ${String(cause)}` }),
    ),
  )
  const scenarios: TestgenScenario[] = decoded.scenarios.map((sc) => {
    const out: TestgenScenario = {
      expected_states: sc.expected_states.map((st) => ({ ...st })),
      initial_state: { ...sc.initial_state },
      name: sc.name,
      steps: sc.steps.map((st) => ({ action: st.action, params: { ...st.params } })),
    }
    if (Predicate.isString(sc.kind)) {
      out.kind = sc.kind
    }
    if (Predicate.isNotNullish(sc.forbidden_step)) {
      out.forbidden_step = { action: sc.forbidden_step.action, params: { ...sc.forbidden_step.params } }
    }
    if (Predicate.isString(sc.rejected_by)) {
      out.rejected_by = sc.rejected_by
    }
    return out
  })
  const walkSteps: TestgenWalkStep[] = decoded.walk.steps.map((st) => ({
    action: st.action,
    expected: { ...st.expected },
    params: { ...st.params },
  }))
  const result: TestgenInput = {
    actions: decoded.actions.map((act) => ({ name: act.name, params: [...act.params] })),
    dialect: decoded.dialect,
    fslc_version: decoded.fslc_version,
    scenarios,
    source: { digest: decoded.source.digest, name: decoded.source.name },
    spec: decoded.spec,
    state: [...decoded.state],
    walk: { initial: { ...decoded.walk.initial }, steps: walkSteps },
  }
  if (Predicate.isObject(decoded.kernel)) {
    result.kernel = decoded.kernel
  }
  return result
})

type ModelResolution =
  | { kind: 'ready'; compactModel: CompactKernelModel; evaluator: KernelEvaluator }
  | { kind: 'fallback'; kstatus: KernelStatus; fallbackDetail: string }

const resolveModel = (plainInput: TestgenInput): ModelResolution => {
  if (Predicate.isNullish(plainInput.kernel)) {
    return { fallbackDetail: 'kernel is null (compose dialect)', kind: 'fallback', kstatus: 'Missing' }
  }
  const validation = validateKernelForModel(plainInput.kernel, plainInput)
  if (Result.isFailure(validation)) {
    return { fallbackDetail: validation.failure, kind: 'fallback', kstatus: 'Unsupported' }
  }
  const compactModel = compactKernelModel(plainInput.kernel, plainInput)
  const evaluator = createKernelEvaluator(compactModel)
  const replay = verifyKernelAgainstTraces(evaluator, plainInput)
  if (Result.isFailure(replay)) {
    return {
      fallbackDetail: `kernel self-verification failed (${replay.failure})`,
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
): Effect.fn.Return<PluginResponse, PlannerTransitionError> {
  const { cliOpts, plainInput } = params
  const diagnostics: PluginDiagnostic[] = []
  const modelRes = cliOpts.tracesOnly ? undefined : resolveModel(plainInput)
  const planEffect = Predicate.isNullish(modelRes)
    ? planner.planTracesOnly()
    : planner.planModel(modelRes.kind === 'ready' ? 'Ready' : modelRes.kstatus)
  yield* runPlannerStep(Predicate.isNullish(modelRes) ? 'planTracesOnly' : 'planModel', planEffect)

  const planned = yield* planner.snapshot()
  if (planned.has_warning && Predicate.isNotNullish(modelRes) && modelRes.kind === 'fallback') {
    diagnostics.push({
      message: `falling back to baked traces (EnumeratedHistories): ${modelRes.fallbackDetail}`,
      severity: 'warning',
    })
  }

  const libFilename = `${toSnakeStem(plainInput.spec)}.fsl-lib.ts`
  const entryFilename = `${toSnakeStem(plainInput.spec)}.oracle.test.ts`
  const libContent =
    planned.effective_mode === 'Model' && Predicate.isNotNullish(modelRes) && modelRes.kind === 'ready'
      ? emitModelLibrary({
          cliOpts,
          compactModel: modelRes.compactModel,
          evaluator: modelRes.evaluator,
          plainInput,
        })
      : emitTracesLibrary(rawInput, plainInput)

  const hasState = Array.isArrayNonEmpty(plainInput.state)
  const hasEnabled =
    Array.isArrayNonEmpty(plainInput.walk.steps) || plainInput.scenarios.some((sc) => Array.isArrayNonEmpty(sc.steps))
  const hasRejected = plainInput.scenarios.some(
    (sc) => sc.kind === 'forbidden' && Predicate.isNotNullish(sc.forbidden_step),
  )
  yield* runPlannerStep('emitResponse', planner.emitResponse(hasState, hasEnabled, hasRejected))
  const emitted = yield* planner.snapshot()

  const files: PluginFileOutput[] = [{ content: libContent, path: libFilename }]
  if (emitted.file_count === FULL_SUITE_FILE_COUNT) {
    files.push({ content: emitUnwiredEntryFile(plainInput.spec, libFilename), path: entryFilename })
  }
  return { diagnostics, files, protocol: PROTOCOL_VERSION }
})

const extractRequestEnvelope = Effect.fnUntraced(function* (rawText: string) {
  const { unsafeIntegers, value: rawReq } = yield* parseOrderedJson(rawText)
  if (!isOrderedObject(rawReq)) {
    return yield* new PluginProtocolError({ message: 'plugin request must be a JSON object' })
  }
  const protocol = getOrderedField(rawReq, 'protocol')
  const rawInput = getOrderedField(rawReq, 'input')
  const rawOptions = getOrderedField(rawReq, 'options')
  if (!isOrderedObject(rawInput) || !isOrderedObject(rawOptions)) {
    return yield* new PluginProtocolError({
      message: 'plugin request must include object fields "input" and "options"',
    })
  }
  const meta = yield* decodePluginRequestMeta({ options: toPlain(rawOptions), protocol }).pipe(
    Effect.mapError(
      (cause) => new PluginProtocolError({ message: `invalid plugin request envelope: ${String(cause)}` }),
    ),
  )
  return { rawInput, unsafeIntegers, unwired: meta.options.unwired }
})

export const handlePluginRequestJson = Effect.fnUntraced(function* (
  rawText: string,
  cliOpts: PluginCliOptions = defaultPluginCliOptions(),
): Effect.fn.Return<PluginResponse, PluginDomainError> {
  const { rawInput, unsafeIntegers, unwired } = yield* extractRequestEnvelope(rawText)
  const planner = yield* makeEffectPluginPlanner()
  yield* runPlannerStep('configure', planner.configure(cliOpts.tracesOnly ? 'Traces' : 'Model', cliOpts.libraryOnly))
  const inputUnsafe = unsafeIntegers.filter((finding) => finding.path.startsWith('input.'))
  yield* runPlannerStep(
    'receiveRequest',
    planner.receiveRequest(unwired === 'skip' ? 'Skip' : 'Fail', Array.isArrayEmpty(inputUnsafe)),
  )

  if (unwired === 'skip') {
    yield* runPlannerStep('refuseUnwiredSkip', planner.refuseUnwiredSkip())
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
    yield* runPlannerStep('refuseUnsafeInt', planner.refuseUnsafeInt())
    const [first] = inputUnsafe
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

  yield* runPlannerStep('acceptRequest', planner.acceptRequest())
  const plainInput = yield* decodeTestgenInput(toPlain(rawInput))
  return yield* emitPlannedFiles(planner, rawInput, { cliOpts, plainInput })
})
