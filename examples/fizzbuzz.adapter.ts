import {
  fizzBuzz,
  fizzBuzzRange,
  summarizeFizzBuzz,
} from './fizzbuzz.ts';
import type {
  Adapter,
  StepResult,
} from './generated/level2/fizz_buzz.fsl-lib.ts';

type Label = 'Unset' | 'Plain' | 'Fizz' | 'Buzz' | 'FizzBuzz';

interface ObservedFizzBuzzState {
  last_input: number;
  last_label: Label;
  last_plain: number;
  range_total: number;
  fizz_count: number;
  buzz_count: number;
  fizzbuzz_count: number;
  plain_count: number;
}

function initialState(): ObservedFizzBuzzState {
  return {
    last_input: 0,
    last_label: 'Unset',
    last_plain: 0,
    range_total: 0,
    fizz_count: 0,
    buzz_count: 0,
    fizzbuzz_count: 0,
    plain_count: 0,
  };
}

export function createFizzBuzzAdapter(): Adapter {
  let state = initialState();

  return {
    reset() {
      state = initialState();
    },
    step(action: string, params: Record<string, unknown>): StepResult {
      switch (action) {
        case 'eval_one': {
          const n = params.n as number;
          try {
            const token = fizzBuzz(n);
            if (token === 'FizzBuzz' || token === 'Fizz' || token === 'Buzz') {
              state = {
                ...state,
                last_input: n,
                last_label: token,
                last_plain: 0,
              };
            } else {
              const parsed = Number(token);
              state = {
                ...state,
                last_input: n,
                last_label: 'Plain',
                last_plain: parsed,
              };
            }
            return { ok: true };
          } catch (err) {
            if (err instanceof RangeError) {
              return { ok: false, kind: 'requires_failed' };
            }
            throw err;
          }
        }
        case 'eval_range': {
          const start = params.start as number;
          const end = params.end as number;
          try {
            const tokens = fizzBuzzRange(start, end);
            const summary = summarizeFizzBuzz(start, end);
            // Cross-check token list consistency against summary total
            const total = tokens.length === summary.total ? summary.total : -1;
            state = {
              ...state,
              range_total: total,
              fizz_count: summary.fizz,
              buzz_count: summary.buzz,
              fizzbuzz_count: summary.fizzBuzz,
              plain_count: summary.plain,
            };
            return { ok: true };
          } catch (err) {
            if (err instanceof RangeError) {
              return { ok: false, kind: 'requires_failed' };
            }
            throw err;
          }
        }
        default:
          throw new Error(`Unknown FizzBuzz action: ${action}`);
      }
    },
    observe(): Record<string, unknown> {
      return { ...state };
    },
  };
}
