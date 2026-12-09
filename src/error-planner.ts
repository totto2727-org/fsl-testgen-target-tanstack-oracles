import { Schema } from 'effect'
import { CliError } from 'effect/cli'

// oxlint-disable-next-line unicorn/throw-new-error -- Schema.TaggedError is an Effect class factory, not an Error constructor.
export class PlannerTransitionError extends Schema.TaggedError<PlannerTransitionError>()('PlannerTransitionError', {
  step: Schema.String,
}) {
  public override get message(): string {
    return `internal plugin planner invariant failed at step "${this.step}"`
  }

  public override get [CliError.userMessage](): string {
    return this.message
  }
}
