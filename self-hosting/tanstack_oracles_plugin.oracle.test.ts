import { createPluginPlannerAdapter } from './planner.adapter.ts'
import { registerTanstackOraclesPluginOracle } from './tanstack_oracles_plugin.fsl-lib.ts'

registerTanstackOraclesPluginOracle({
  makeAdapter: createPluginPlannerAdapter,
  owns: ['src/planner.ts'],
})
