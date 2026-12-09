import { registerForbiddenGuardedCancelOracle } from '../generated/level2/forbidden_guarded_cancel.fsl-lib.ts'
import { createOrderAdapter } from '../order.adapter.ts'

registerForbiddenGuardedCancelOracle({
  makeAdapter: createOrderAdapter,
  owns: ['examples/order.ts'],
})
