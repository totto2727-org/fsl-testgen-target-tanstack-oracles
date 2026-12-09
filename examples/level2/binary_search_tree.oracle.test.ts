import { registerBinarySearchTreeOracle } from '../generated/level2/binary_search_tree.fsl-lib.ts'
import { createBstAdapter } from '../bst.adapter.ts'

registerBinarySearchTreeOracle({
  makeAdapter: createBstAdapter,
  owns: ['examples/bst.ts'],
})
