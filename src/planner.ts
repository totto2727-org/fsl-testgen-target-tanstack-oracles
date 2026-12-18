import { Effect, Ref } from 'effect'

const NO_FILES = 0
const LIBRARY_ONLY_FILE_COUNT = 1
const FULL_SUITE_FILE_COUNT = 2
const NO_CALIBRATIONS = 0

export type Phase = 'Idle' | 'Received' | 'Validated' | 'Planned' | 'Emitted' | 'Refused'

export type Mode = 'Traces' | 'Model'

export type UnwiredMode = 'Fail' | 'Skip'

export type KernelStatus = 'Ready' | 'Missing' | 'Unsupported' | 'ReplayMismatch'

export type RefuseReason = 'NoRefusal' | 'UnwiredSkipRefused' | 'UnsafeIntegerRefused'

export type FallbackReason = 'NoFallback' | 'KernelNull' | 'KernelUnsupported' | 'ReplayMismatchFallback'

export type PlannerResult = { ok: true } | { ok: false; kind: 'requires_failed' }

export interface PlannerSnapshot {
  phase: Phase
  requested_mode: Mode
  library_only: boolean
  unwired_mode: UnwiredMode
  safe_ints: boolean
  kernel_status: KernelStatus
  effective_mode: Mode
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
  cal_count: NO_CALIBRATIONS,
  effective_mode: 'Model',
  fallback_reason: 'NoFallback',
  file_count: NO_FILES,
  has_error: false,
  has_warning: false,
  kernel_status: 'Ready',
  library_only: false,
  phase: 'Idle',
  refuse_reason: 'NoRefusal',
  requested_mode: 'Model',
  safe_ints: true,
  unwired_fails: false,
  unwired_mode: 'Fail',
})

export const stepConfigure = (state: PlannerSnapshot, mode: Mode, libOnly: boolean): PlannerTransition => {
  if (state.phase !== 'Idle') {
    return { result: REQUIRES_FAILED, state }
  }
  return {
    result: OK_RESULT,
    state: { ...state, library_only: libOnly, requested_mode: mode },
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
      cal_count: NO_CALIBRATIONS,
      fallback_reason: 'NoFallback',
      file_count: NO_FILES,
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
      cal_count: NO_CALIBRATIONS,
      file_count: NO_FILES,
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
      cal_count: NO_CALIBRATIONS,
      file_count: NO_FILES,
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

export const stepPlanTracesOnly = (state: PlannerSnapshot): PlannerTransition => {
  if (state.phase !== 'Validated' || state.requested_mode !== 'Traces') {
    return { result: REQUIRES_FAILED, state }
  }
  return {
    result: OK_RESULT,
    state: {
      ...state,
      effective_mode: 'Traces',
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

export const stepPlanModel = (state: PlannerSnapshot, kstatus: KernelStatus): PlannerTransition => {
  if (state.phase !== 'Validated' || state.requested_mode !== 'Model') {
    return { result: REQUIRES_FAILED, state }
  }
  const isReady = kstatus === 'Ready'
  return {
    result: OK_RESULT,
    state: {
      ...state,
      effective_mode: isReady ? 'Model' : 'Traces',
      fallback_reason: isReady ? 'NoFallback' : fallbackReasonFor(kstatus),
      has_warning: !isReady,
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
  const calCount = [
    flags.hasState,
    state.effective_mode === 'Model' && flags.hasState && flags.hasEnabled,
    flags.hasRejected,
  ].filter(Boolean).length
  return {
    result: OK_RESULT,
    state: {
      ...state,
      cal_count: calCount,
      file_count: state.library_only ? LIBRARY_ONLY_FILE_COUNT : FULL_SUITE_FILE_COUNT,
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
      cal_count: NO_CALIBRATIONS,
      effective_mode: state.requested_mode,
      fallback_reason: 'NoFallback',
      file_count: NO_FILES,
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
  configure: (mode: Mode, libOnly: boolean) => Effect.Effect<PlannerResult>
  receiveRequest: (unwired: UnwiredMode, safe: boolean) => Effect.Effect<PlannerResult>
  refuseUnwiredSkip: () => Effect.Effect<PlannerResult>
  refuseUnsafeInt: () => Effect.Effect<PlannerResult>
  acceptRequest: () => Effect.Effect<PlannerResult>
  planTracesOnly: () => Effect.Effect<PlannerResult>
  planModel: (kstatus: KernelStatus) => Effect.Effect<PlannerResult>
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
    configure: (mode, libOnly) => applyTransition(ref, (state) => stepConfigure(state, mode, libOnly)),
    emitResponse: (hasState, hasEnabled, hasRejected) =>
      applyTransition(ref, (state) => stepEmitResponse(state, { hasEnabled, hasRejected, hasState })),
    finishCycle: () => applyTransition(ref, stepFinishCycle),
    planModel: (kstatus) => applyTransition(ref, (state) => stepPlanModel(state, kstatus)),
    planTracesOnly: () => applyTransition(ref, stepPlanTracesOnly),
    receiveRequest: (unwired, safe) => applyTransition(ref, (state) => stepReceiveRequest(state, unwired, safe)),
    refuseUnsafeInt: () => applyTransition(ref, stepRefuseUnsafeInt),
    refuseUnwiredSkip: () => applyTransition(ref, stepRefuseUnwiredSkip),
    snapshot: () => Ref.get(ref),
  }
})
