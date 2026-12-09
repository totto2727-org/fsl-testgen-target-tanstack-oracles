import { registerForbiddenGuardedCancelOracle } from './forbidden_guarded_cancel.fsl-lib.ts'
import { createOrderAdapter } from './order.adapter.ts'

registerForbiddenGuardedCancelOracle({
  makeAdapter: createOrderAdapter,
  owns: ['examples/forbidden-cancel/order.ts'],
})
