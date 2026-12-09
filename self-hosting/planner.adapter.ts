import { Effect } from 'effect'

import type { Adapter, StepResult } from './tanstack_oracles_plugin.fsl-lib.ts'
import {
  makeEffectPluginPlanner,
  type EffectPluginPlanner,
  type KernelStatus,
  type Mode,
  type UnwiredMode,
} from '../src/planner.ts'

export function createPluginPlannerAdapter(): Adapter {
  let planner: EffectPluginPlanner = Effect.runSync(makeEffectPluginPlanner())
  return {
    reset() {
      planner = Effect.runSync(makeEffectPluginPlanner())
    },
    step(action: string, params: Record<string, unknown>): StepResult {
      switch (action) {
        case 'configure':
          return Effect.runSync(planner.configure(params.mode as Mode, params.lib_only as boolean))
        case 'receive_request':
          return Effect.runSync(planner.receiveRequest(params.unwired as UnwiredMode, params.safe as boolean))
        case 'refuse_unwired_skip':
          return Effect.runSync(planner.refuseUnwiredSkip())
        case 'refuse_unsafe_int':
          return Effect.runSync(planner.refuseUnsafeInt())
        case 'accept_request':
          return Effect.runSync(planner.acceptRequest())
        case 'plan_traces_only':
          return Effect.runSync(planner.planTracesOnly())
        case 'plan_model':
          return Effect.runSync(planner.planModel(params.kstatus as KernelStatus))
        case 'emit_response':
          return Effect.runSync(
            planner.emitResponse(
              params.has_state as boolean,
              params.has_enabled as boolean,
              params.has_rejected as boolean,
            ),
          )
        case 'finish_cycle':
          return Effect.runSync(planner.finishCycle())
        default:
          throw new Error(`Unknown TanstackOraclesPlugin action: ${action}`)
      }
    },
    observe(): Record<string, unknown> {
      return { ...Effect.runSync(planner.snapshot()) }
    },
  }
}
