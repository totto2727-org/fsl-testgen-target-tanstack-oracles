import { Array, Effect, Layer, Match, Schema, Stdio, Stream, String } from 'effect'
import { CliConfig, CliError, CliOutput, Command, Flag, GlobalFlag } from 'effect/cli'

import { handlePluginRequestJson } from './plugin.ts'

const MIN_POSITIVE_INT = 1
const DEFAULT_RUNS = 60
const DEFAULT_BASES = 3
// oxlint-disable-next-line no-magic-numbers -- Default fixed-seed campaign pair (seeds 1 and 2).
const DEFAULT_FIXED_SEEDS = [1, 2]
const PLUGIN_VERSION = '0.1.0'

const PositiveIntSchema = Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(MIN_POSITIVE_INT)))
const SeedIntFromString = Schema.NumberFromString.pipe(Schema.check(Schema.isInt()))
const decodeSeedInt = Schema.decodeEffect(SeedIntFromString)

const parseFixedSeedsCsv = Effect.fnUntraced(function* (raw: string) {
  const segments = raw.split(',').map((part) => part.trim())
  if (Array.isArrayEmpty(segments) || segments.some((part) => String.isEmpty(part))) {
    return yield* new CliError.InvalidValue({
      expected: 'comma-separated list of integers (e.g. "1,2")',
      kind: 'flag',
      option: 'fixed-seeds',
      value: raw,
    })
  }
  return yield* Effect.forEach(segments, (segment) =>
    decodeSeedInt(segment).pipe(
      Effect.mapError(
        () =>
          new CliError.InvalidValue({
            expected: 'comma-separated list of integers (e.g. "1,2")',
            kind: 'flag',
            option: 'fixed-seeds',
            value: raw,
          }),
      ),
    ),
  )
})

const tracesOnlyFlag = Flag.Boolean('traces-only').pipe(
  Flag.withoutNegation,
  Flag.withDescription('Emit baked traces only (EnumeratedHistories) without model-based generation'),
  Flag.withDefault(false),
)

const libraryOnlyFlag = Flag.Boolean('library-only').pipe(
  Flag.withoutNegation,
  Flag.withDescription('Emit only <spec>.fsl-lib.ts without entry stub'),
  Flag.withDefault(false),
)

const runsFlag = Flag.Int('runs').pipe(
  Flag.withSchema(PositiveIntSchema),
  Flag.withDescription('Default fast-check runs per model-based campaign'),
  Flag.withDefault(DEFAULT_RUNS),
)

const fixedSeedsFlag = Flag.String('fixed-seeds').pipe(
  Flag.withMetavar('csv'),
  Flag.mapEffect(parseFixedSeedsCsv),
  Flag.withDescription('Comma-separated fixed seeds for model-based generation'),
  Flag.withDefault(DEFAULT_FIXED_SEEDS),
)

const basesFlag = Flag.Int('bases').pipe(
  Flag.withSchema(PositiveIntSchema),
  Flag.withDescription('Default bases per constructed history for model-based generation'),
  Flag.withDefault(DEFAULT_BASES),
)

export const pluginCommand = Command.make(
  'fsl-testgen-target-tanstack-oracles',
  {
    bases: basesFlag,
    fixedSeeds: fixedSeedsFlag,
    libraryOnly: libraryOnlyFlag,
    runs: runsFlag,
    tracesOnly: tracesOnlyFlag,
  },
  Effect.fnUntraced(function* (cliOpts) {
    const stdio = yield* Stdio.Stdio
    const rawText = yield* Stream.mkString(Stream.decodeText(stdio.stdin))
    const response = yield* handlePluginRequestJson(rawText, {
      ...cliOpts,
      fixedSeeds: [...cliOpts.fixedSeeds],
    })
    yield* Stream.run(Stream.make(`${JSON.stringify(response)}\n`), stdio.stdout())
  }),
).pipe(Command.withDescription('fsl-testgen Protocol 1 target plugin generating @tanstack/oracles Vitest suites'))

/**
 * Keeps stdout strictly clean on InvalidInvocation so Protocol 1 consumers never
 * receive non-JSON help text on stdout when CLI arguments are invalid.
 */
export const protocolSafePresenterLayer = Layer.effect(
  CliOutput.Presenter,
  Effect.gen(function* () {
    const stdio = yield* Stdio.Stdio
    const formatter = CliOutput.defaultFormatter({ colors: false })
    const writeOut = (text: string): Effect.Effect<void> =>
      Stream.run(Stream.make(`${text}\n`), stdio.stdout()).pipe(Effect.orDie)
    const writeErr = (text: string): Effect.Effect<void> =>
      Stream.run(Stream.make(`${text}\n`), stdio.stderr()).pipe(Effect.orDie)

    return {
      present: (event) =>
        Match.value(event).pipe(
          Match.tagsExhaustive({
            Help: (ev) => writeOut(formatter.formatHelpDoc(ev.helpDoc)),
            InvalidInvocation: (ev) => writeErr(`${formatter.formatErrors(ev.errors)}\n`),
            Version: (ev) => writeOut(formatter.formatVersion(ev.name, ev.version)),
          }),
        ),
    }
  }),
)

export const protocolCliConfigLayer = CliConfig.layer({
  builtIns: [GlobalFlag.Help, GlobalFlag.Version],
})

export const runPluginCli = Command.run(pluginCommand, { version: PLUGIN_VERSION })

export const runPluginCliWithArgs = Command.runWith(pluginCommand, { version: PLUGIN_VERSION })

export const protocolCliSupportLayer = protocolSafePresenterLayer.pipe(
  // oxlint-disable-next-line rules/no-effect-provide -- Compose CLI config and stderr-safe presenter into one support layer.
  Layer.provideMerge(protocolCliConfigLayer),
)
