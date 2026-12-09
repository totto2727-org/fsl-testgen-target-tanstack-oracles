import { describe, effect, expect } from '@effect/vitest'
import { Effect } from 'effect'

import {
  defaultPluginCliOptions,
  handlePluginRequestJson,
  makeEffectPluginPlanner,
  parseCliOptions,
  parseOrderedJson,
  stringifyOrdered,
} from './plugin.ts'

const MINIMAL_KERNEL_INPUT = {
  actions: [{ name: 'inc', params: ['delta'] }],
  dialect: 'kernel',
  fslc_version: '5.3.0',
  kernel: {
    actions: [
      {
        ensures: [],
        guards: [
          {
            expression: {
              kind: 'binary',
              left: { kind: 'var', name: 'count' },
              operator: '<',
              right: { kind: 'num', value: 3 },
            },
            kind: 'requires',
          },
        ],
        lets: [],
        name: 'inc',
        parameters: [{ finite_domain: { hi: 2, lo: 1 }, name: 'delta', type: { hi: 2, kind: 'domain', lo: 1 } }],
        partial_operations: [
          {
            failure_condition: {
              kind: 'binary',
              left: { kind: 'var', name: 'delta' },
              operator: '==',
              right: { kind: 'num', value: 2 },
            },
            operation: 'checked_add',
            state_effect_on_failure: 'rollback',
          },
        ],
        updates: [
          {
            kind: 'assign',
            target: { kind: 'var', name: 'count' },
            value: {
              kind: 'binary',
              left: { kind: 'var', name: 'count' },
              operator: '+',
              right: { kind: 'var', name: 'delta' },
            },
          },
        ],
      },
    ],
    constants: [],
    init: {
      statements: [{ kind: 'assign', target: { kind: 'var', name: 'count' }, value: { kind: 'num', value: 0 } }],
    },
    properties: { invariants: [], reachables: [], transitions: [] },
    state: [{ name: 'count', type: { hi: 5, kind: 'domain', lo: 0 } }],
    types: [],
  },
  scenarios: [
    {
      expected_states: [{ count: 1 }],
      initial_state: { count: 0 },
      kind: 'action_coverage',
      name: 'inc_once',
      steps: [{ action: 'inc', params: { delta: 1 } }],
    },
  ],
  source: { digest: 'sha256:test', name: 'counter.fsl' },
  spec: 'CounterSpec',
  state: ['count'],
  walk: {
    initial: { count: 0 },
    steps: [{ action: 'inc', expected: { count: 1 }, params: { delta: 1 } }],
  },
}

describe('ordered-json', () => {
  effect('preserves exact key order including integer-like keys and detects unsafe integers', () =>
    Effect.gen(function* () {
      expect.assertions(3)
      const parsed = yield* parseOrderedJson('{"2": "b", "0": "a", "big": 9007199254740992}')
      expect(stringifyOrdered(parsed.value)).toBe('{"2": "b", "0": "a", "big": 9007199254740992}')
      expect(parsed.unsafeIntegers).toHaveLength(1)
      expect(parsed.unsafeIntegers[0]?.path).toBe('big')
    }),
  )
})

describe('planner', () => {
  effect('enforces protocol state machine transitions and fallback reasons', () =>
    Effect.gen(function* () {
      expect.assertions(4)
      const planner = yield* makeEffectPluginPlanner()
      const cfg = yield* planner.configure('L2', true)
      expect(cfg.ok).toBe(true)
      yield* planner.receiveRequest('Fail', true)
      yield* planner.acceptRequest()
      yield* planner.planLevel2('Missing')
      const planned = yield* planner.snapshot()
      expect(planned).toMatchObject({
        effective_level: 'L1',
        fallback_reason: 'KernelNull',
        has_warning: true,
      })
      yield* planner.emitResponse(true, true, false)
      const emitted = yield* planner.snapshot()
      expect(emitted.file_count).toBe(1)
      expect(emitted.unwired_fails).toBe(true)
    }),
  )
})

describe('cli options and protocol handler', () => {
  effect('parses CLI flags and rejects unknown flags', () =>
    Effect.gen(function* () {
      expect.assertions(5)
      const opts = yield* parseCliOptions(['--level', '1', '--library-only', '--runs', '10', '--fixed-seeds', '3,4'])
      expect(opts.level).toBe(1)
      expect(opts.libraryOnly).toBe(true)
      expect(opts.runs).toBe(10)
      expect(opts.fixedSeeds).toStrictEqual([3, 4])
      const bad = yield* Effect.flip(parseCliOptions(['--unknown']))
      expect(bad.kind).toBe('CliArgument')
    }),
  )

  effect('refuses unwired skip and unsafe integers with error diagnostics', () =>
    Effect.gen(function* () {
      expect.assertions(4)
      const skipReq = JSON.stringify({ input: MINIMAL_KERNEL_INPUT, options: { unwired: 'skip' }, protocol: 1 })
      const skipRes = yield* handlePluginRequestJson(skipReq)
      expect(skipRes.files).toHaveLength(0)
      expect(skipRes.diagnostics[0]?.severity).toBe('error')

      const unsafeReq = '{"protocol":1,"options":{"unwired":"fail"},"input":{"spec":"Bad","big":9007199254740993}}'
      const unsafeRes = yield* handlePluginRequestJson(unsafeReq)
      expect(unsafeRes.files).toHaveLength(0)
      expect(unsafeRes.diagnostics[0]?.severity).toBe('error')
    }),
  )

  effect(
    'generates deterministic Level 2 output with partial_operations rollback and falls back when kernel is null',
    () =>
      Effect.gen(function* () {
        expect.assertions(4)
        const req = JSON.stringify({ input: MINIMAL_KERNEL_INPUT, options: { unwired: 'fail' }, protocol: 1 })
        const first = yield* handlePluginRequestJson(req, defaultPluginCliOptions())
        const second = yield* handlePluginRequestJson(req, defaultPluginCliOptions())
        expect(first).toStrictEqual(second)
        expect(first.files).toHaveLength(2)
        expect(first.files[0]?.content).toContain('partial_operation_failed')

        const composeInput = { ...MINIMAL_KERNEL_INPUT, dialect: 'compose', kernel: JSON.parse('null') as unknown }
        const fallbackReq = JSON.stringify({ input: composeInput, options: { unwired: 'fail' }, protocol: 1 })
        const fallbackRes = yield* handlePluginRequestJson(fallbackReq, {
          ...defaultPluginCliOptions(),
          libraryOnly: true,
        })
        expect(fallbackRes).toMatchObject({
          diagnostics: [{ severity: 'warning' }],
          files: [{ path: 'counter_spec.fsl-lib.ts' }],
        })
      }),
  )
})
