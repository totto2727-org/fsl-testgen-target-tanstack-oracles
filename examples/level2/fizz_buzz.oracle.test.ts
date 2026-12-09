import { registerFizzBuzzOracle } from '../generated/level2/fizz_buzz.fsl-lib.ts'
import { createFizzBuzzAdapter } from '../fizzbuzz.adapter.ts'

registerFizzBuzzOracle({
  makeAdapter: createFizzBuzzAdapter,
  owns: ['examples/fizzbuzz.ts'],
})
