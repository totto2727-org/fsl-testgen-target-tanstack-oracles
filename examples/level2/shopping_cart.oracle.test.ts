import { registerShoppingCartOracle } from '../generated/level2/shopping_cart.fsl-lib.ts'
import { createCartAdapter } from '../cart.adapter.ts'

registerShoppingCartOracle({
  makeAdapter: createCartAdapter,
  owns: ['examples/cart.ts'],
})
