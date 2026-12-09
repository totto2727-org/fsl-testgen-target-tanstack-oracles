import { BinarySearchTree } from './bst.ts';
import type {
  Adapter,
  StepResult,
} from './generated/level2/binary_search_tree.fsl-lib.ts';

const KEYS = [0, 1, 2, 3, 4, 5] as const;

export function createBstAdapter(): Adapter {
  let sut = new BinarySearchTree();

  return {
    reset() {
      sut = new BinarySearchTree();
    },
    step(action: string, params: Record<string, unknown>): StepResult {
      switch (action) {
        case 'insert': {
          const ok = sut.insert(params.k as number);
          if (ok === true) return { ok: true };
          if (ok === false) return { ok: false, kind: 'requires_failed' };
          throw new Error(`insert returned non-boolean: ${String(ok)}`);
        }
        case 'remove': {
          const ok = sut.remove(params.k as number);
          if (ok === true) return { ok: true };
          if (ok === false) return { ok: false, kind: 'requires_failed' };
          throw new Error(`remove returned non-boolean: ${String(ok)}`);
        }
        default:
          throw new Error(`Unknown BinarySearchTree action: ${action}`);
      }
    },
    observe(): Record<string, unknown> {
      const present: Record<string, boolean> = {};
      const expectedOrder: number[] = [];
      for (const k of KEYS) {
        const hasKey = sut.has(k);
        present[String(k)] = hasKey;
        if (hasKey) expectedOrder.push(k);
      }
      const actualOrder = sut.inOrder();
      const orderMatches =
        actualOrder.length === expectedOrder.length &&
        actualOrder.every((v, i) => v === expectedOrder[i]);

      return {
        present,
        size: sut.size(),
        min_key: sut.min(),
        max_key: sut.max(),
        valid: sut.isValidBst() && orderMatches,
      };
    },
  };
}
