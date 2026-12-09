import { registerBinarySearchTreeOracle } from './binary_search_tree.fsl-lib.ts'
import { createBstAdapter } from './bst.adapter.ts'

registerBinarySearchTreeOracle({
  makeAdapter: createBstAdapter,
  owns: ['examples/bst/bst.ts'],
})
