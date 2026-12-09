import { Data } from 'effect'

export type PluginErrorKind = 'OrderedJson' | 'CliArgument' | 'PluginProtocol' | 'KernelEvaluation'

export class PluginError extends Data.TaggedError('PluginError')<{
  kind: PluginErrorKind
  message: string
  offset?: number
}> {}
