import { createCartAdapter } from './cart.adapter.ts'
import { registerShoppingCartOracle } from './shopping_cart.fsl-lib.ts'

registerShoppingCartOracle({
  makeAdapter: createCartAdapter,
  owns: ['examples/shopping-cart/cart.ts'],
})
