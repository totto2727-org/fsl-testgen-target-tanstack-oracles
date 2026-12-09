// Standard pure TypeScript FizzBuzz implementation with range generation and summary.

export type FizzBuzzToken = 'Fizz' | 'Buzz' | 'FizzBuzz' | `${number}`;

export interface FizzBuzzSummary {
  readonly fizz: number;
  readonly buzz: number;
  readonly fizzBuzz: number;
  readonly plain: number;
  readonly total: number;
}

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 1) {
    throw new RangeError(`${name} must be a positive integer, got ${value}`);
  }
}

export function fizzBuzz(n: number): FizzBuzzToken {
  assertPositiveInteger(n, 'n');
  const div3 = n % 3 === 0;
  const div5 = n % 5 === 0;
  if (div3 && div5) return 'FizzBuzz';
  if (div3) return 'Fizz';
  if (div5) return 'Buzz';
  return `${n}` as FizzBuzzToken;
}

export function fizzBuzzRange(start: number, end: number): FizzBuzzToken[] {
  assertPositiveInteger(start, 'start');
  assertPositiveInteger(end, 'end');
  if (start > end) {
    throw new RangeError(`start (${start}) must be <= end (${end})`);
  }
  const out: FizzBuzzToken[] = [];
  for (let i = start; i <= end; i += 1) {
    out.push(fizzBuzz(i));
  }
  return out;
}

export function summarizeFizzBuzz(start: number, end: number): FizzBuzzSummary {
  const tokens = fizzBuzzRange(start, end);
  let fizz = 0;
  let buzz = 0;
  let fizzBuzzCount = 0;
  let plain = 0;

  for (const token of tokens) {
    if (token === 'FizzBuzz') {
      fizzBuzzCount += 1;
    } else if (token === 'Fizz') {
      fizz += 1;
    } else if (token === 'Buzz') {
      buzz += 1;
    } else {
      plain += 1;
    }
  }

  return {
    fizz,
    buzz,
    fizzBuzz: fizzBuzzCount,
    plain,
    total: tokens.length,
  };
}
