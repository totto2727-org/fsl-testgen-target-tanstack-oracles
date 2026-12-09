import { Array, Option, Predicate, Record } from 'effect'

import type {
  CompactKernelModel,
  KernelEvaluator,
  TestgenInput,
  TestgenStep,
  ValidationOutcome,
} from './kernel-types.ts'
import { domainValuesOfType, matchesPartial } from './kernel-validate.ts'

const ZERO = 0
const DEFAULT_MAX_STATES = 500
const DEFAULT_MAX_DEPTH = 6
const DEFAULT_MAX_ACTION_CALLS = 512

const verifyScenario = (
  evaluator: KernelEvaluator,
  scenario: TestgenInput['scenarios'][number],
  scenarioIdx: number,
): string | undefined => {
  const init = evaluator.initState()
  if (!matchesPartial(init, scenario.initial_state)) {
    return `scenario[${scenarioIdx}] (${scenario.name}) initial_state mismatch`
  }
  const stepCheck = Array.reduce(
    scenario.steps,
    { cur: init, error: undefined as string | undefined },
    (acc, st, stepIdx) => {
      if (Predicate.isNotNullish(acc.error)) {
        return acc
      }
      const res = evaluator.step(acc.cur, st.action, st.params)
      if (!res.ok) {
        return {
          cur: acc.cur,
          error: `scenario[${scenarioIdx}] (${scenario.name}) step ${stepIdx} (${st.action}) unexpectedly rejected`,
        }
      }
      if (!matchesPartial(res.state, scenario.expected_states[stepIdx])) {
        return {
          cur: acc.cur,
          error: `scenario[${scenarioIdx}] (${scenario.name}) step ${stepIdx} (${st.action}) state mismatch`,
        }
      }
      return { cur: res.state, error: undefined }
    },
  )
  if (Predicate.isNotNullish(stepCheck.error)) {
    return stepCheck.error
  }
  if (scenario.kind === 'forbidden' && Predicate.isNotNullish(scenario.forbidden_step)) {
    const res = evaluator.step(stepCheck.cur, scenario.forbidden_step.action, scenario.forbidden_step.params)
    if (res.ok) {
      return `forbidden scenario[${scenarioIdx}] (${scenario.name}) forbidden_step was unexpectedly enabled`
    }
    if (Predicate.isNotNullish(scenario.rejected_by) && res.kind !== scenario.rejected_by) {
      return `forbidden scenario[${scenarioIdx}] (${scenario.name}) rejected_by mismatch: model=${res.kind ?? ''} expected=${scenario.rejected_by}`
    }
  }
  return undefined
}

export const verifyKernelAgainstTraces = (evaluator: KernelEvaluator, input: TestgenInput): ValidationOutcome => {
  const init = evaluator.initState()
  if (!matchesPartial(init, input.walk.initial)) {
    return {
      ok: false,
      reason: `walk.initial mismatch: model=${JSON.stringify(init)} expected=${JSON.stringify(input.walk.initial)}`,
    }
  }
  const walkCheck = Array.reduce(
    input.walk.steps,
    { cur: init, error: undefined as string | undefined },
    (acc, st, idx) => {
      if (Predicate.isNotNullish(acc.error)) {
        return acc
      }
      const res = evaluator.step(acc.cur, st.action, st.params)
      if (!res.ok) {
        return { cur: acc.cur, error: `walk.steps[${idx}] (${st.action}) unexpectedly rejected by kernel model` }
      }
      if (!matchesPartial(res.state, st.expected)) {
        return {
          cur: acc.cur,
          error: `walk.steps[${idx}] (${st.action}) state mismatch: model=${JSON.stringify(res.state)} expected=${JSON.stringify(st.expected)}`,
        }
      }
      return { cur: res.state, error: undefined }
    },
  )
  if (Predicate.isNotNullish(walkCheck.error)) {
    return { ok: false, reason: walkCheck.error }
  }
  const scenarioErr = Array.reduce(input.scenarios, undefined as string | undefined, (acc, sc, idx) =>
    Predicate.isNotNullish(acc) ? acc : verifyScenario(evaluator, sc, idx),
  )
  return Predicate.isNotNullish(scenarioErr) ? { ok: false, reason: scenarioErr } : { ok: true }
}

const extendRecord = (obj: Record<string, unknown>, key: string, val: unknown): Record<string, unknown> =>
  Object.fromEntries([...Object.entries(obj), [key, val]])

const buildConcreteCalls = (evaluator: KernelEvaluator, maxActionCalls: number): TestgenStep[] =>
  evaluator.model.actions.flatMap((action) => {
    const combos = Array.reduce(
      action.parameters,
      Option.some<Record<string, unknown>[]>([Record.empty<string, unknown>()]),
      (acc, param) =>
        Option.flatMap(acc, (list) => {
          const vals = domainValuesOfType(param.type, evaluator.typesByName, param.finite_domain)
          if (Predicate.isNullish(vals) || Array.isArrayEmpty(vals)) {
            return Option.none()
          }
          const next = list.flatMap((combo) => vals.map((val) => extendRecord(combo, param.name, val)))
          return next.length > maxActionCalls ? Option.none() : Option.some(next)
        }),
    )
    return Option.match(combos, {
      onNone: () => [],
      onSome: (list) => list.map((params) => ({ action: action.name, params })),
    })
  })

const buildTargetTags = (model: CompactKernelModel): Set<string> => {
  const reachTags = model.properties.reachables.map((prop) => `reachable:${prop.name}`)
  const actionTags = model.actions.flatMap((action) => {
    const reqCount = action.guards.filter((guard) => guard.kind === 'requires').length
    const guardTags = globalThis.Array.from({ length: reqCount }, (_unused, gi) => `guard:${action.name}:${gi}:failed`)
    return [
      `action:${action.name}:enabled`,
      ...(reqCount > ZERO ? [`action:${action.name}:rejected`, ...guardTags] : []),
    ]
  })
  return new Set([...reachTags, ...actionTags])
}

export interface BfsSynthesisOptions {
  maxStates?: number
  maxDepth?: number
  maxActionCalls?: number
}

interface BfsNode {
  state: Record<string, unknown>
  prefix: TestgenStep[]
}

const recordWitness = (
  witnesses: Map<string, TestgenStep[]>,
  targets: Set<string>,
  entry: { tag: string; prefix: TestgenStep[] },
): void => {
  if (targets.has(entry.tag) && !witnesses.has(entry.tag)) {
    witnesses.set(entry.tag, entry.prefix)
  }
}

export const synthesizeConstructedPrefixes = (
  evaluator: KernelEvaluator,
  options?: BfsSynthesisOptions,
): Map<string, TestgenStep[]> => {
  const maxStates = options?.maxStates ?? DEFAULT_MAX_STATES
  const maxDepth = options?.maxDepth ?? DEFAULT_MAX_DEPTH
  const concreteCalls = buildConcreteCalls(evaluator, options?.maxActionCalls ?? DEFAULT_MAX_ACTION_CALLS)
  const targets = buildTargetTags(evaluator.model)
  const witnesses = new Map<string, TestgenStep[]>()
  const init = evaluator.initState()
  evaluator.matchedReachables(init).forEach((reach) => {
    recordWitness(witnesses, targets, { prefix: [], tag: `reachable:${reach}` })
  })
  const visited = new Set<string>([JSON.stringify(init)])

  const exploreLayer = (frontier: BfsNode[]): void => {
    if (Array.isArrayEmpty(frontier) || witnesses.size >= targets.size) {
      return
    }
    const nextFrontier: BfsNode[] = []
    frontier.forEach((node) => {
      if (node.prefix.length >= maxDepth || witnesses.size >= targets.size) {
        return
      }
      concreteCalls.forEach((call) => {
        const res = evaluator.step(node.state, call.action, call.params)
        const nextPrefix = [...node.prefix, call]
        if (res.ok) {
          recordWitness(witnesses, targets, { prefix: nextPrefix, tag: `action:${call.action}:enabled` })
          res.reachables.forEach((reach) => {
            recordWitness(witnesses, targets, { prefix: nextPrefix, tag: `reachable:${reach}` })
          })
          if (visited.size < maxStates && nextPrefix.length < maxDepth) {
            const key = JSON.stringify(res.state)
            if (!visited.has(key)) {
              visited.add(key)
              nextFrontier.push({ prefix: nextPrefix, state: res.state })
            }
          }
        } else {
          recordWitness(witnesses, targets, { prefix: nextPrefix, tag: `action:${call.action}:rejected` })
          if (Predicate.isNotNullish(res.failedGuardIndex)) {
            recordWitness(witnesses, targets, {
              prefix: nextPrefix,
              tag: `guard:${call.action}:${res.failedGuardIndex}:failed`,
            })
          }
        }
      })
    })
    exploreLayer(nextFrontier)
  }

  exploreLayer([{ prefix: [], state: init }])
  return witnesses
}
