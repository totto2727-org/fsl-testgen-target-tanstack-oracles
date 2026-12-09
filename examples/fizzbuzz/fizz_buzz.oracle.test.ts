import { registerFizzBuzzOracle } from './fizz_buzz.fsl-lib.ts'
import { createFizzBuzzAdapter } from './fizzbuzz.adapter.ts'

registerFizzBuzzOracle({
  makeAdapter: createFizzBuzzAdapter,
  owns: ['examples/fizzbuzz/fizzbuzz.ts'],
})
