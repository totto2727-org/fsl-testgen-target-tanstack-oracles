// Clean TypeScript implementation of the ShoppingCart FSL specification
// (fsl-testgen/tests/golden/kernel/input.json).

export type UserId = 0 | 1;
export type ItemId = 0 | 1;

export type ActionResult =
  | { ok: true }
  | { ok: false; kind: 'requires_failed' };

export interface CartSnapshot {
  stock: Record<string, number>;
  cart: Record<string, ItemId | null>;
}

export class ShoppingCart {
  private stock: Record<ItemId, number> = { 0: 1, 1: 1 };
  private cart: Record<UserId, ItemId | null> = { 0: null, 1: null };

  addToCart(u: UserId, i: ItemId): ActionResult {
    if (this.cart[u] !== null) {
      return { ok: false, kind: 'requires_failed' };
    }
    this.cart[u] = i;
    return { ok: true };
  }

  removeFromCart(u: UserId): ActionResult {
    if (this.cart[u] === null) {
      return { ok: false, kind: 'requires_failed' };
    }
    this.cart[u] = null;
    return { ok: true };
  }

  checkout(u: UserId): ActionResult {
    const item = this.cart[u];
    if (item === null) {
      return { ok: false, kind: 'requires_failed' };
    }
    if (this.stock[item] <= 0) {
      return { ok: false, kind: 'requires_failed' };
    }
    this.stock[item] = this.stock[item] - 1;
    this.cart[u] = null;
    return { ok: true };
  }

  snapshot(): CartSnapshot {
    return {
      stock: { '0': this.stock[0], '1': this.stock[1] },
      cart: { '0': this.cart[0], '1': this.cart[1] },
    };
  }
}
