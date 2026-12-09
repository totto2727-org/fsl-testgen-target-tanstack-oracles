import { createJsonDocAdapter } from './json-doc.adapter.ts'
import { registerJsonDocumentOracle } from './json_document.fsl-lib.ts'

registerJsonDocumentOracle({
  makeAdapter: createJsonDocAdapter,
  owns: ['examples/json-doc/json-doc.ts'],
})
