import { describe, effect, expect } from '@effect/vitest'
import {
  Effect,
  Exit,
  FileSystem,
  Layer,
  Logger,
  Path,
  Predicate,
  Ref,
  Schema,
  Sink,
  Stdio,
  Stream,
  Terminal,
} from 'effect'
import { ChildProcessSpawner } from 'effect/process'

import { protocolCliSupportLayer, runPluginCliWithArgs } from './command.ts'
import { OrderedJsonParseError, PluginProtocolError } from './errors.ts'
import { parseOrderedJson, stringifyOrdered } from './ordered-json.ts'
import { makeEffectPluginPlanner } from './planner.ts'
import { defaultPluginCliOptions, handlePluginRequestJson } from './plugin.ts'

const TERM_COLS = 80
const TERM_ROWS = 24
const LONG_STRING_LEN = 20_000

const DiagnosticSeveritySchema = Schema.Literals(['error', 'warning'])
const PluginDiagnosticSchema = Schema.Struct({
  message: Schema.String,
  severity: DiagnosticSeveritySchema,
})
const PluginFileSchema = Schema.Struct({
  content: Schema.String,
  path: Schema.String,
})
const PluginResponseSchema = Schema.Struct({
  diagnostics: Schema.Array(PluginDiagnosticSchema),
  files: Schema.Array(PluginFileSchema),
  protocol: Schema.Literal(1),
})
const PluginResponseJsonSchema = Schema.fromJsonString(PluginResponseSchema)

const decodePluginResponseJson = Schema.decodeEffect(PluginResponseJsonSchema)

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

const noopTerminalLayer = Layer.succeed(
  Terminal.Terminal,
  Terminal.make({
    columns: Effect.succeed(TERM_COLS),
    display: () => Effect.void,
    readInput: Effect.die('unused in non-interactive plugin test'),
    readLine: Effect.die('unused in non-interactive plugin test'),
    rows: Effect.succeed(TERM_ROWS),
    size: Effect.die('unused in non-interactive plugin test'),
  }),
)

const noopSpawnerLayer = Layer.succeed(
  ChildProcessSpawner.ChildProcessSpawner,
  ChildProcessSpawner.make(() => Effect.die('unused in plugin test')),
)

const decodeChunk = (chunk: string | Uint8Array): string =>
  Predicate.isString(chunk) ? chunk : new TextDecoder().decode(chunk)

const makeCliTestHarness = Effect.fnUntraced(function* (stdinText: string) {
  const stdoutRef = yield* Ref.make('')
  const stderrRef = yield* Ref.make('')

  const stdioLayer = Stdio.layerTest({
    stderr: () => Sink.forEach((chunk) => Ref.update(stderrRef, (prev) => prev + decodeChunk(chunk))),
    stdin: Stream.make(new TextEncoder().encode(stdinText)),
    stdout: () => Sink.forEach((chunk) => Ref.update(stdoutRef, (prev) => prev + decodeChunk(chunk))),
  })

  // oxlint-disable-next-line rules/no-empty-object -- FileSystem.layerNoop requires an explicit partial override object.
  const fsLayer = FileSystem.layerNoop({})

  const testLayer = protocolCliSupportLayer.pipe(
    // oxlint-disable-next-line rules/no-effect-provide -- Provide test Stdio to the CLI presenter and command in single chain.
    Layer.provideMerge(stdioLayer),
    // oxlint-disable-next-line rules/no-effect-provide -- Provide noop FileSystem in single test layer chain.
    Layer.provideMerge(fsLayer),
    // oxlint-disable-next-line rules/no-effect-provide -- Provide pure Path implementation in single test layer chain.
    Layer.provideMerge(Path.layer),
    // oxlint-disable-next-line rules/no-effect-provide -- Provide noop Terminal in single test layer chain.
    Layer.provideMerge(noopTerminalLayer),
    // oxlint-disable-next-line rules/no-effect-provide -- Provide noop ChildProcessSpawner in single test layer chain.
    Layer.provideMerge(noopSpawnerLayer),
    // oxlint-disable-next-line rules/no-effect-provide -- Route Effect logger to stderr in test chain.
    Layer.provideMerge(Layer.succeed(Logger.LogToStderr, true)),
  )

  return { stderrRef, stdoutRef, testLayer }
})

const invokeCli = Effect.fnUntraced(function* (args: string[], stdinText: string) {
  const { stderrRef, stdoutRef, testLayer } = yield* makeCliTestHarness(stdinText)
  // oxlint-disable-next-line rules/no-effect-provide -- Provide test CLI harness layer for in-process CLI E2E test.
  const exit = yield* Effect.exit(Effect.provide(runPluginCliWithArgs(args), testLayer))
  const stdout = yield* Ref.get(stdoutRef)
  const stderr = yield* Ref.get(stderrRef)
  return { exit, stderr, stdout }
})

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

  effect('fails with typed OrderedJsonParseError instead of BigInt defect on malformed numbers', () =>
    Effect.gen(function* () {
      expect.assertions(2)
      const err1 = yield* Effect.flip(parseOrderedJson('{"a":-}'))
      expect(Schema.is(OrderedJsonParseError)(err1)).toBe(true)
      const err2 = yield* Effect.flip(parseOrderedJson('-'))
      expect(Schema.is(OrderedJsonParseError)(err2)).toBe(true)
    }),
  )

  effect('parses very long string literals without stack overflow', () =>
    Effect.gen(function* () {
      expect.assertions(1)
      const longVal = 'a'.repeat(LONG_STRING_LEN)
      const parsed = yield* parseOrderedJson(JSON.stringify({ payload: longVal }))
      expect(stringifyOrdered(parsed.value)).toContain(longVal)
    }),
  )
})

describe('planner', () => {
  effect('enforces protocol state machine transitions and fallback reasons', () =>
    Effect.gen(function* () {
      expect.assertions(4)
      const planner = yield* makeEffectPluginPlanner()
      const cfg = yield* planner.configure('Model', true)
      expect(cfg.ok).toBe(true)
      yield* planner.receiveRequest('Fail', true)
      yield* planner.acceptRequest()
      yield* planner.planModel('Missing')
      const planned = yield* planner.snapshot()
      expect(planned).toMatchObject({
        effective_mode: 'Traces',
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

describe('effect/cli command and stdout purity', () => {
  effect('runs default model-based CLI and emits single-line Protocol 1 JSON on stdout', () =>
    Effect.gen(function* () {
      expect.assertions(5)
      const req = JSON.stringify({ input: MINIMAL_KERNEL_INPUT, options: { unwired: 'fail' }, protocol: 1 })
      const { exit, stderr, stdout } = yield* invokeCli([], req)
      expect(Exit.isSuccess(exit)).toBe(true)
      expect(stderr).toBe('')
      expect(stdout.endsWith('\n')).toBe(true)
      const parsed = yield* decodePluginResponseJson(stdout)
      expect(parsed.files).toHaveLength(2)
      expect(parsed.files[0]?.content).toContain('"fsl:counter_spec:model"')
    }),
  )

  effect('supports --traces-only --library-only flags', () =>
    Effect.gen(function* () {
      expect.assertions(4)
      const req = JSON.stringify({ input: MINIMAL_KERNEL_INPUT, options: { unwired: 'fail' }, protocol: 1 })
      const traces = yield* invokeCli(['--traces-only', '--library-only'], req)
      expect(traces.stderr).toBe('')
      const tracesRes = yield* decodePluginResponseJson(traces.stdout)
      expect(tracesRes.files).toHaveLength(1)
      expect(tracesRes.files[0]?.path).toBe('counter_spec.fsl-lib.ts')
      expect(tracesRes.files[0]?.content).toContain('"fsl:counter_spec:traces"')
    }),
  )

  effect('supports --runs, --fixed-seeds, and --bases flags in default model-based mode', () =>
    Effect.gen(function* () {
      expect.assertions(4)
      const req = JSON.stringify({ input: MINIMAL_KERNEL_INPUT, options: { unwired: 'fail' }, protocol: 1 })
      const model = yield* invokeCli(['--library-only', '--runs', '10', '--fixed-seeds', '3,4', '--bases', '5'], req)
      expect(model.stderr).toBe('')
      const modelRes = yield* decodePluginResponseJson(model.stdout)
      expect(modelRes.files[0]?.content).toContain('runs: config.runs ?? 10')
      expect(modelRes.files[0]?.content).toContain('fixedSeeds: config.fixedSeeds ?? [3, 4]')
      expect(modelRes.files[0]?.content).toContain('bases: config.bases ?? 5')
    }),
  )

  effect('rejects removed --level flag and invalid --fixed-seeds values with empty stdout and stderr message', () =>
    Effect.gen(function* () {
      expect.assertions(21)
      const req = JSON.stringify({ input: MINIMAL_KERNEL_INPUT, options: { unwired: 'fail' }, protocol: 1 })
      const invalidCases = [
        ['--unknown'],
        ['--fixed-seeds', ''],
        ['--fixed-seeds', '1,'],
        ['--fixed-seeds', 'abc'],
        ['--level', '2'],
        ['--runs', '0'],
        ['--bases', '0'],
      ]
      yield* Effect.forEach(invalidCases, (argv) =>
        Effect.gen(function* () {
          const { exit, stderr, stdout } = yield* invokeCli(argv, req)
          expect(Exit.isFailure(exit)).toBe(true)
          expect(stdout).toBe('')
          expect(stderr.length).toBeGreaterThan(0)
        }),
      )
    }),
  )

  effect('keeps stdout empty when stdin has malformed JSON or unsupported protocol', () =>
    Effect.gen(function* () {
      expect.assertions(4)
      const badJson = yield* invokeCli([], '{"a":-}')
      expect(badJson.stdout).toBe('')
      const badJsonErr = yield* Effect.flip(handlePluginRequestJson('{"a":-}'))
      expect(Schema.is(OrderedJsonParseError)(badJsonErr)).toBe(true)

      const badProtoReq = JSON.stringify({ input: MINIMAL_KERNEL_INPUT, options: { unwired: 'fail' }, protocol: 2 })
      const badProto = yield* invokeCli([], badProtoReq)
      expect(badProto.stdout).toBe('')
      const badProtoErr = yield* Effect.flip(handlePluginRequestJson(badProtoReq))
      expect(Schema.is(PluginProtocolError)(badProtoErr)).toBe(true)
    }),
  )
})

describe('protocol handler', () => {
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
    'generates deterministic model-based output with partial_operations rollback and falls back when kernel is null',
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
