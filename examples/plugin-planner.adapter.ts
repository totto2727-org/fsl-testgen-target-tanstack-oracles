import { Effect } from 'effect'

import type { Adapter, StepResult } from './generated/level2/tanstack_oracles_plugin.fsl-lib.ts'
import {
  makeEffectPluginPlanner,
  type EffectPluginPlanner,
  type KernelStatus,
  type Level,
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
          return Effect.runSync(planner.configure(params.level as Level, params.lib_only as boolean))
        case 'receive_request':
          return Effect.runSync(planner.receiveRequest(params.unwired as UnwiredMode, params.safe as boolean))
        case 'refuse_unwired_skip':
          return Effect.runSync(planner.refuseUnwiredSkip())
        case 'refuse_unsafe_int':
          return Effect.runSync(planner.refuseUnsafeInt())
        case 'accept_request':
          return Effect.runSync(planner.acceptRequest())
        case 'plan_level1':
          return Effect.runSync(planner.planLevel1())
        case 'plan_level2':
          return Effect.runSync(planner.planLevel2(params.kstatus as KernelStatus))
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
