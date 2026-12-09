import { ShoppingCart, type ItemId, type UserId } from './cart.ts';
import type { Adapter, StepResult } from './generated/level2/shopping_cart.fsl-lib.ts';

export function createCartAdapter(): Adapter {
  let sut = new ShoppingCart();
  return {
    reset() {
      sut = new ShoppingCart();
    },
    step(action: string, params: Record<string, unknown>): StepResult {
      switch (action) {
        case 'add_to_cart':
          return sut.addToCart(params.u as UserId, params.i as ItemId);
        case 'remove_from_cart':
          return sut.removeFromCart(params.u as UserId);
        case 'checkout':
          return sut.checkout(params.u as UserId);
        default:
          throw new Error(`Unknown ShoppingCart action: ${action}`);
      }
    },
    observe(): Record<string, unknown> {
      const snap = sut.snapshot();
      return { stock: snap.stock, cart: snap.cart };
    },
  };
}
