import { registerJsonDocumentOracle } from '../generated/level2/json_document.fsl-lib.ts'
import { createJsonDocAdapter } from '../json_doc.adapter.ts'

registerJsonDocumentOracle({
  makeAdapter: createJsonDocAdapter,
  owns: ['examples/json-doc.ts'],
})
