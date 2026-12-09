// Clean TypeScript implementation of the ForbiddenGuardedCancel FSL specification
// (fsl-testgen/tests/golden/forbidden/input.json).

export type OrderId = 0 | 1;
export type OrderStatus = 'Cart' | 'Paid' | 'Shipped' | 'Cancelled';

export type OrderActionResult =
  | { ok: true }
  | { ok: false; kind: 'requires_failed' };

export interface OrderSnapshot {
  order: Record<string, OrderStatus>;
}

export class OrderService {
  private order: Record<OrderId, OrderStatus> = { 0: 'Cart', 1: 'Cart' };

  pay(o: OrderId): OrderActionResult {
    if (this.order[o] !== 'Cart') {
      return { ok: false, kind: 'requires_failed' };
    }
    this.order[o] = 'Paid';
    return { ok: true };
  }

  ship(o: OrderId): OrderActionResult {
    if (this.order[o] !== 'Paid') {
      return { ok: false, kind: 'requires_failed' };
    }
    this.order[o] = 'Shipped';
    return { ok: true };
  }

  cancel(o: OrderId): OrderActionResult {
    if (this.order[o] !== 'Paid') {
      return { ok: false, kind: 'requires_failed' };
    }
    this.order[o] = 'Cancelled';
    return { ok: true };
  }

  snapshot(): OrderSnapshot {
    return {
      order: { '0': this.order[0], '1': this.order[1] },
    };
  }
}
