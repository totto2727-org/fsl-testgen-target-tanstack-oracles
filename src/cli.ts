#!/usr/bin/env node
import { NodeRuntime, NodeStdio } from '@effect/platform-node'
import { Effect, Stdio, Stream } from 'effect'

import { handlePluginRequestJson, parseCliOptions } from './plugin.ts'

export const runPluginCli = Effect.fnUntraced(function* () {
  const stdio = yield* Stdio.Stdio
  const args = yield* stdio.args
  const cliOpts = yield* parseCliOptions([...args])
  const rawText = yield* Stream.mkString(Stream.decodeText(stdio.stdin))
  const response = yield* handlePluginRequestJson(rawText, cliOpts)
  yield* Stream.run(Stream.make(`${JSON.stringify(response)}\n`), stdio.stdout())
})

const program = runPluginCli().pipe(
  Effect.catchTag('PluginError', (pluginError) =>
    Effect.gen(function* () {
      const stdio = yield* Stdio.Stdio
      yield* Stream.run(Stream.make(`${pluginError.message}\n`), stdio.stderr())
      return yield* Effect.fail(pluginError)
    }),
  ),
)

// oxlint-disable-next-line rules/no-effect-provide -- Top-level CLI entrypoint wires NodeStdio.layer to the CLI program.
const provided = Effect.provide(program, NodeStdio.layer)
// oxlint-disable-next-line rules/no-effect-runtime-run -- Top-level CLI entrypoint executes the plugin protocol program.
NodeRuntime.runMain(provided)
