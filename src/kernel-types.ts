import type { Result } from 'effect'

export interface FiniteDomain {
  lo: number
  hi: number
}

export interface KernelTypeNode {
  kind: string
  lo?: number
  hi?: number
  name?: string
  item?: KernelTypeNode
  key?: KernelTypeNode
  value?: KernelTypeNode
}

export interface KernelStructField {
  name: string
  type: KernelTypeNode
}

export interface KernelTypeDef {
  kind: string
  lo?: number
  hi?: number
  members?: string[]
  fields?: KernelStructField[]
}

export interface KernelTypeDecl {
  name: string
  definition: KernelTypeDef
}

export interface KernelBinder {
  name: string
  type: KernelTypeNode
}

export interface KernelPattern {
  kind: string
  binding?: unknown
}

export interface KernelExpr {
  kind: string
  value?: number | boolean | KernelExpr
  name?: string
  operand?: KernelExpr
  collection?: KernelExpr
  index?: KernelExpr
  field?: string
  operator?: string
  left?: KernelExpr
  right?: KernelExpr
  condition?: unknown
  then?: KernelExpr
  else?: KernelExpr
  pattern?: KernelPattern
  items?: KernelExpr[]
  fields?: Record<string, KernelExpr>
  arguments?: KernelExpr[]
  binder?: KernelBinder
  body?: KernelExpr
  binding?: string
  domain?: string
}

export interface KernelAssignTarget {
  kind: string
  name: string
  index?: KernelExpr
}

export interface KernelStmt {
  kind: string
  target?: KernelAssignTarget
  value?: KernelExpr
  condition?: KernelExpr
  then?: KernelStmt[]
  else?: KernelStmt[]
  binder?: KernelBinder
  statements?: KernelStmt[]
}

export interface KernelGuard {
  kind: string
  expression?: KernelExpr
  name?: string
  value?: KernelExpr
}

export interface KernelLet {
  name: string
  value: KernelExpr
}

export interface KernelPartialOp {
  operation: string
  state_effect_on_failure?: string
  failure_condition: KernelExpr
}

export interface KernelAction {
  name: string
  parameters?: { name: string; type: KernelTypeNode; finite_domain?: FiniteDomain }[]
  guards?: KernelGuard[]
  lets?: KernelLet[]
  partial_operations?: KernelPartialOp[]
  updates?: KernelStmt[]
  ensures?: KernelExpr[]
}

export interface KernelProperty {
  name: string
  expression: KernelExpr
}

export interface KernelDoc {
  constants?: { name: string; value: number | boolean }[]
  types?: KernelTypeDecl[]
  state?: { name: string; type: KernelTypeNode }[]
  init?: { statements?: KernelStmt[] }
  actions?: KernelAction[]
  properties?: {
    invariants?: KernelProperty[]
    transitions?: KernelProperty[]
    reachables?: KernelProperty[]
  }
}

export interface TestgenStep {
  action: string
  params: Record<string, unknown>
}

export interface TestgenWalkStep {
  action: string
  params: Record<string, unknown>
  expected: Record<string, unknown>
}

export interface TestgenScenario {
  name: string
  kind?: string
  initial_state: Record<string, unknown>
  steps: TestgenStep[]
  expected_states: Record<string, unknown>[]
  forbidden_step?: TestgenStep | null
  rejected_by?: string | null
}

export interface TestgenInput {
  spec: string
  dialect: string
  fslc_version: string
  source: {
    name: string
    digest: string
  }
  state: string[]
  actions: { name: string; params: string[] }[]
  scenarios: TestgenScenario[]
  walk: {
    initial: Record<string, unknown>
    steps: TestgenWalkStep[]
  }
  kernel?: KernelDoc | null
}

export interface CompactGuard {
  kind: 'requires' | 'let'
  expression?: KernelExpr
  name?: string
  value?: KernelExpr
}

export interface CompactPartialOp {
  operation: string
  failureCondition: KernelExpr
}

export interface CompactAction {
  name: string
  internalName: string
  parameters: { name: string; type: KernelTypeNode; finite_domain: FiniteDomain }[]
  guards: CompactGuard[]
  lets: KernelLet[]
  partialOperations: CompactPartialOp[]
  updates: KernelStmt[]
  ensures: KernelExpr[]
}

export interface CompactKernelModel {
  publicStateOrder: string[]
  constants: { name: string; value: number | boolean }[]
  types: KernelTypeDecl[]
  state: { name: string; internalName: string; type: KernelTypeNode }[]
  init: KernelStmt[]
  actions: CompactAction[]
  properties: {
    invariants: KernelProperty[]
    transitions: KernelProperty[]
    reachables: KernelProperty[]
  }
}

export type ValidationOutcome = Result.Result<void, string>

export interface KernelStepResult {
  ok: boolean
  kind: string | undefined
  failedGuardIndex: number | undefined
  state: Record<string, unknown>
  ensuresFailed: number[]
  invariantsFailed: string[]
  transitionsFailed: string[]
  reachables: string[]
}

export interface KernelHistoryRun {
  initial: Record<string, unknown>
  steps: KernelStepResult[]
  reached: Set<string>
}

export interface KernelEvaluator {
  model: CompactKernelModel
  typesByName: Map<string, KernelTypeDecl>
  initState: () => Record<string, unknown>
  step: (preState: Record<string, unknown>, actionName: string, params: Record<string, unknown>) => KernelStepResult
  runHistory: (steps: TestgenStep[]) => KernelHistoryRun
  evalInvariants: (state: Record<string, unknown>) => string[]
  matchedReachables: (state: Record<string, unknown>) => string[]
}
