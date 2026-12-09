import { registerTanstackOraclesPluginOracle } from '../generated/level2/tanstack_oracles_plugin.fsl-lib.ts'
import { createPluginPlannerAdapter } from '../plugin-planner.adapter.ts'

registerTanstackOraclesPluginOracle({
  makeAdapter: createPluginPlannerAdapter,
  owns: ['src/planner.ts'],
})
