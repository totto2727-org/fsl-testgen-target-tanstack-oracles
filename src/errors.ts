import type { OrderedJsonParseError } from './error-ordered-json.ts'
import type { PlannerTransitionError } from './error-planner.ts'
import type { PluginProtocolError } from './error-protocol.ts'

export { OrderedJsonParseError } from './error-ordered-json.ts'
export { PlannerTransitionError } from './error-planner.ts'
export { PluginProtocolError } from './error-protocol.ts'

export type PluginDomainError = OrderedJsonParseError | PluginProtocolError | PlannerTransitionError
