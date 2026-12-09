import { Schema } from 'effect'
import { CliError } from 'effect/cli'

// oxlint-disable-next-line unicorn/throw-new-error -- Schema.TaggedError is an Effect class factory, not an Error constructor.
export class PluginProtocolError extends Schema.TaggedError<PluginProtocolError>()('PluginProtocolError', {
  message: Schema.String,
}) {
  public override get [CliError.userMessage](): string {
    return this.message
  }
}
