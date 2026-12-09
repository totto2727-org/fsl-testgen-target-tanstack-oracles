#!/usr/bin/env node
import { NodeRuntime, NodeServices } from '@effect/platform-node'
import { Effect, Layer, Logger } from 'effect'

import { protocolCliSupportLayer, runPluginCli } from './command.ts'

const cliLiveLayer = protocolCliSupportLayer.pipe(
  // oxlint-disable-next-line rules/no-effect-provide -- Provide Node platform services (including Stdio) to the CLI presenter and command.
  Layer.provideMerge(NodeServices.layer),
  // oxlint-disable-next-line rules/no-effect-provide -- Route Effect default logger to stderr so stdout stays strictly Protocol 1 JSON.
  Layer.provideMerge(Layer.succeed(Logger.LogToStderr, true)),
)

// oxlint-disable-next-line rules/no-effect-provide -- Top-level CLI entrypoint provides platform and CLI layers once.
const main = Effect.provide(runPluginCli, cliLiveLayer)

// oxlint-disable-next-line rules/no-effect-runtime-run -- Top-level CLI entrypoint executes the Protocol 1 target plugin.
NodeRuntime.runMain(main)
