import { OrderService, type OrderId } from './order.ts';
import type { Adapter, StepResult } from './generated/level2/forbidden_guarded_cancel.fsl-lib.ts';

export function createOrderAdapter(): Adapter {
  let sut = new OrderService();
  return {
    reset() {
      sut = new OrderService();
    },
    step(action: string, params: Record<string, unknown>): StepResult {
      switch (action) {
        case 'pay':
          return sut.pay(params.o as OrderId);
        case 'ship':
          return sut.ship(params.o as OrderId);
        case 'cancel':
          return sut.cancel(params.o as OrderId);
        default:
          throw new Error(`Unknown ForbiddenGuardedCancel action: ${action}`);
      }
    },
    observe(): Record<string, unknown> {
      const snap = sut.snapshot();
      return { order: snap.order };
    },
  };
}
