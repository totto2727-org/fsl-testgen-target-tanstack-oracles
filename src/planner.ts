import { Effect, Ref } from 'effect'

const ZERO = 0
const ONE = 1
const TWO = 2

export type Phase = 'Idle' | 'Received' | 'Validated' | 'Planned' | 'Emitted' | 'Refused'

export type Level = 'L1' | 'L2'

export type UnwiredMode = 'Fail' | 'Skip'

export type KernelStatus = 'Ready' | 'Missing' | 'Unsupported' | 'ReplayMismatch'

export type RefuseReason = 'NoRefusal' | 'UnwiredSkipRefused' | 'UnsafeIntegerRefused'

export type FallbackReason = 'NoFallback' | 'KernelNull' | 'KernelUnsupported' | 'ReplayMismatchFallback'

export type PlannerResult = { ok: true } | { ok: false; kind: 'requires_failed' }

export interface PlannerSnapshot {
  phase: Phase
  requested_level: Level
  library_only: boolean
  unwired_mode: UnwiredMode
  safe_ints: boolean
  kernel_status: KernelStatus
  effective_level: Level
  refuse_reason: RefuseReason
  fallback_reason: FallbackReason
  has_warning: boolean
  has_error: boolean
  file_count: number
  cal_count: number
  unwired_fails: boolean
}

export interface PlannerTransition {
  state: PlannerSnapshot
  result: PlannerResult
}

const REQUIRES_FAILED: PlannerResult = { kind: 'requires_failed', ok: false }
const OK_RESULT: PlannerResult = { ok: true }

export const initialPlannerState = (): PlannerSnapshot => ({
  cal_count: ZERO,
  effective_level: 'L2',
  fallback_reason: 'NoFallback',
  file_count: ZERO,
  has_error: false,
  has_warning: false,
  kernel_status: 'Ready',
  library_only: false,
  phase: 'Idle',
  refuse_reason: 'NoRefusal',
  requested_level: 'L2',
  safe_ints: true,
  unwired_fails: false,
  unwired_mode: 'Fail',
})

export const stepConfigure = (state: PlannerSnapshot, level: Level, libOnly: boolean): PlannerTransition => {
  if (state.phase !== 'Idle') {
    return { result: REQUIRES_FAILED, state }
  }
  return {
    result: OK_RESULT,
    state: { ...state, library_only: libOnly, requested_level: level },
  }
}

export const stepReceiveRequest = (state: PlannerSnapshot, unwired: UnwiredMode, safe: boolean): PlannerTransition => {
  if (state.phase !== 'Idle') {
    return { result: REQUIRES_FAILED, state }
  }
  return {
    result: OK_RESULT,
    state: {
      ...state,
      cal_count: ZERO,
      fallback_reason: 'NoFallback',
      file_count: ZERO,
      has_error: false,
      has_warning: false,
      phase: 'Received',
      refuse_reason: 'NoRefusal',
      safe_ints: safe,
      unwired_fails: false,
      unwired_mode: unwired,
    },
  }
}

export const stepRefuseUnwiredSkip = (state: PlannerSnapshot): PlannerTransition => {
  if (state.phase !== 'Received' || state.unwired_mode !== 'Skip') {
    return { result: REQUIRES_FAILED, state }
  }
  return {
    result: OK_RESULT,
    state: {
      ...state,
      cal_count: ZERO,
      file_count: ZERO,
      has_error: true,
      has_warning: false,
      phase: 'Refused',
      refuse_reason: 'UnwiredSkipRefused',
      unwired_fails: false,
    },
  }
}

export const stepRefuseUnsafeInt = (state: PlannerSnapshot): PlannerTransition => {
  if (state.phase !== 'Received' || state.unwired_mode !== 'Fail' || state.safe_ints) {
    return { result: REQUIRES_FAILED, state }
  }
  return {
    result: OK_RESULT,
    state: {
      ...state,
      cal_count: ZERO,
      file_count: ZERO,
      has_error: true,
      has_warning: false,
      phase: 'Refused',
      refuse_reason: 'UnsafeIntegerRefused',
      unwired_fails: false,
    },
  }
}

export const stepAcceptRequest = (state: PlannerSnapshot): PlannerTransition => {
  if (state.phase !== 'Received' || state.unwired_mode !== 'Fail' || !state.safe_ints) {
    return { result: REQUIRES_FAILED, state }
  }
  return {
    result: OK_RESULT,
    state: { ...state, phase: 'Validated' },
  }
}

export const stepPlanLevel1 = (state: PlannerSnapshot): PlannerTransition => {
  if (state.phase !== 'Validated' || state.requested_level !== 'L1') {
    return { result: REQUIRES_FAILED, state }
  }
  return {
    result: OK_RESULT,
    state: {
      ...state,
      effective_level: 'L1',
      fallback_reason: 'NoFallback',
      has_warning: false,
      phase: 'Planned',
    },
  }
}

const fallbackReasonFor = (kstatus: KernelStatus): FallbackReason => {
  if (kstatus === 'Missing') {
    return 'KernelNull'
  }
  if (kstatus === 'Unsupported') {
    return 'KernelUnsupported'
  }
  return 'ReplayMismatchFallback'
}

export const stepPlanLevel2 = (state: PlannerSnapshot, kstatus: KernelStatus): PlannerTransition => {
  if (state.phase !== 'Validated' || state.requested_level !== 'L2') {
    return { result: REQUIRES_FAILED, state }
  }
  if (kstatus === 'Ready') {
    return {
      result: OK_RESULT,
      state: {
        ...state,
        effective_level: 'L2',
        fallback_reason: 'NoFallback',
        has_warning: false,
        kernel_status: kstatus,
        phase: 'Planned',
      },
    }
  }
  return {
    result: OK_RESULT,
    state: {
      ...state,
      effective_level: 'L1',
      fallback_reason: fallbackReasonFor(kstatus),
      has_warning: true,
      kernel_status: kstatus,
      phase: 'Planned',
    },
  }
}

export interface EmitResponseFlags {
  hasState: boolean
  hasEnabled: boolean
  hasRejected: boolean
}

export const stepEmitResponse = (state: PlannerSnapshot, flags: EmitResponseFlags): PlannerTransition => {
  if (state.phase !== 'Planned') {
    return { result: REQUIRES_FAILED, state }
  }
  const initCal = flags.hasState ? ONE : ZERO
  const rejCal = flags.hasRejected ? ONE : ZERO
  const stepCal = state.effective_level === 'L2' && flags.hasState && flags.hasEnabled ? ONE : ZERO
  return {
    result: OK_RESULT,
    state: {
      ...state,
      cal_count: initCal + stepCal + rejCal,
      file_count: state.library_only ? ONE : TWO,
      phase: 'Emitted',
      unwired_fails: true,
    },
  }
}

export const stepFinishCycle = (state: PlannerSnapshot): PlannerTransition => {
  if (state.phase !== 'Emitted' && state.phase !== 'Refused') {
    return { result: REQUIRES_FAILED, state }
  }
  return {
    result: OK_RESULT,
    state: {
      ...state,
      cal_count: ZERO,
      effective_level: state.requested_level,
      fallback_reason: 'NoFallback',
      file_count: ZERO,
      has_error: false,
      has_warning: false,
      kernel_status: 'Ready',
      phase: 'Idle',
      refuse_reason: 'NoRefusal',
      safe_ints: true,
      unwired_fails: false,
      unwired_mode: 'Fail',
    },
  }
}

export interface EffectPluginPlanner {
  configure: (level: Level, libOnly: boolean) => Effect.Effect<PlannerResult>
  receiveRequest: (unwired: UnwiredMode, safe: boolean) => Effect.Effect<PlannerResult>
  refuseUnwiredSkip: () => Effect.Effect<PlannerResult>
  refuseUnsafeInt: () => Effect.Effect<PlannerResult>
  acceptRequest: () => Effect.Effect<PlannerResult>
  planLevel1: () => Effect.Effect<PlannerResult>
  planLevel2: (kstatus: KernelStatus) => Effect.Effect<PlannerResult>
  emitResponse: (hasState: boolean, hasEnabled: boolean, hasRejected: boolean) => Effect.Effect<PlannerResult>
  finishCycle: () => Effect.Effect<PlannerResult>
  snapshot: () => Effect.Effect<PlannerSnapshot>
}

const applyTransition = (
  ref: Ref.Ref<PlannerSnapshot>,
  transition: (state: PlannerSnapshot) => PlannerTransition,
): Effect.Effect<PlannerResult> =>
  Ref.modify(ref, (current) => {
    const next = transition(current)
    return [next.result, next.state]
  })

export const makeEffectPluginPlanner = Effect.fnUntraced(function* (): Effect.fn.Return<EffectPluginPlanner> {
  const ref = yield* Ref.make(initialPlannerState())
  return {
    acceptRequest: () => applyTransition(ref, stepAcceptRequest),
    configure: (level, libOnly) => applyTransition(ref, (state) => stepConfigure(state, level, libOnly)),
    emitResponse: (hasState, hasEnabled, hasRejected) =>
      applyTransition(ref, (state) => stepEmitResponse(state, { hasEnabled, hasRejected, hasState })),
    finishCycle: () => applyTransition(ref, stepFinishCycle),
    planLevel1: () => applyTransition(ref, stepPlanLevel1),
    planLevel2: (kstatus) => applyTransition(ref, (state) => stepPlanLevel2(state, kstatus)),
    receiveRequest: (unwired, safe) => applyTransition(ref, (state) => stepReceiveRequest(state, unwired, safe)),
    refuseUnsafeInt: () => applyTransition(ref, stepRefuseUnsafeInt),
    refuseUnwiredSkip: () => applyTransition(ref, stepRefuseUnwiredSkip),
    snapshot: () => Ref.get(ref),
  }
})
