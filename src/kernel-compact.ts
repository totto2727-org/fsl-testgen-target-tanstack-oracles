import { Predicate, Record } from 'effect'

import type {
  CompactAction,
  CompactGuard,
  CompactKernelModel,
  KernelAction,
  KernelDoc,
  KernelExpr,
  KernelStmt,
  TestgenInput,
} from './kernel-types.ts'
import { asKernelExpr, toPublicSpelling } from './kernel-validate.ts'

// oxlint-disable-next-line no-magic-numbers -- Degenerate fallback domain bounds when kernel omits finite_domain.
const EMPTY_FINITE_DOMAIN = { hi: 0, lo: 0 }

const stripQuantifierOrAgg = (expr: KernelExpr, strip: (sub: KernelExpr) => KernelExpr): KernelExpr => {
  if (expr.kind === 'forall' || expr.kind === 'exists') {
    const result: KernelExpr = { kind: expr.kind }
    if (Predicate.isNotNullish(expr.binder)) {
      result.binder = { name: expr.binder.name, type: expr.binder.type }
    }
    if (Predicate.isNotNullish(expr.body)) {
      result.body = strip(expr.body)
    }
    return result
  }
  const condExpr = asKernelExpr(expr.condition)
  const valExpr = asKernelExpr(expr.value)
  const result: KernelExpr = {
    // oxlint-disable-next-line unicorn/no-null -- Compact kernel AST schema represents an absent condition as JSON null.
    condition: Predicate.isNotNullish(condExpr) ? strip(condExpr) : null,
    kind: expr.kind,
  }
  if (Predicate.isString(expr.binding)) {
    result.binding = expr.binding
  }
  if (Predicate.isString(expr.domain)) {
    result.domain = expr.domain
  }
  if (expr.kind === 'sum' && Predicate.isNotNullish(valExpr)) {
    result.value = strip(valExpr)
  }
  return result
}

const stripIteExpr = (expr: KernelExpr, strip: (sub: KernelExpr) => KernelExpr): KernelExpr => {
  const result: KernelExpr = { kind: 'ite' }
  const condExpr = asKernelExpr(expr.condition)
  if (Predicate.isNotNullish(condExpr)) {
    result.condition = strip(condExpr)
  }
  if (Predicate.isNotNullish(expr.then)) {
    Reflect.set(result, 'then', strip(expr.then))
  }
  if (Predicate.isNotNullish(expr.else)) {
    result.else = strip(expr.else)
  }
  return result
}

const stripCompoundExpr = (expr: KernelExpr, strip: (sub: KernelExpr) => KernelExpr): KernelExpr => {
  if (expr.kind === 'ite') {
    return stripIteExpr(expr, strip)
  }
  if (expr.kind === 'is') {
    const result: KernelExpr = { kind: 'is' }
    if (Predicate.isNotNullish(expr.operand)) {
      result.operand = strip(expr.operand)
    }
    if (Predicate.isNotNullish(expr.pattern)) {
      result.pattern = {
        // oxlint-disable-next-line unicorn/no-null -- Compact kernel AST schema represents an absent pattern binding as JSON null.
        binding: Predicate.isString(expr.pattern.binding) ? expr.pattern.binding : null,
        kind: expr.pattern.kind,
      }
    }
    return result
  }
  if (expr.kind === 'set_lit' || expr.kind === 'seq_lit') {
    return { items: (expr.items ?? []).map((item) => strip(item)), kind: expr.kind }
  }
  if (expr.kind === 'struct_lit') {
    const entries = Object.entries(expr.fields ?? Record.empty<string, KernelExpr>())
    const result: KernelExpr = {
      fields: Object.fromEntries(entries.map(([key, val]) => [key, strip(val)])),
      kind: 'struct_lit',
    }
    if (Predicate.isString(expr.name)) {
      result.name = expr.name
    }
    return result
  }
  if (expr.kind === 'min' || expr.kind === 'max') {
    return { arguments: (expr.arguments ?? []).map((arg) => strip(arg)), kind: expr.kind }
  }
  return stripQuantifierOrAgg(expr, strip)
}

const stripBasicExpr = (expr: KernelExpr, strip: (sub: KernelExpr) => KernelExpr): KernelExpr | undefined => {
  if (expr.kind === 'num' || expr.kind === 'bool') {
    const result: KernelExpr = { kind: expr.kind }
    if (Predicate.isNotNullish(expr.value)) {
      result.value = expr.value
    }
    return result
  }
  if (expr.kind === 'none') {
    return { kind: 'none' }
  }
  if (expr.kind === 'var') {
    const result: KernelExpr = { kind: 'var' }
    if (Predicate.isString(expr.name)) {
      result.name = expr.name
    }
    return result
  }
  if (
    expr.kind === 'some' ||
    expr.kind === 'neg' ||
    expr.kind === 'not' ||
    expr.kind === 'old' ||
    expr.kind === 'abs'
  ) {
    const result: KernelExpr = { kind: expr.kind }
    if (Predicate.isNotNullish(expr.operand)) {
      result.operand = strip(expr.operand)
    }
    return result
  }
  return undefined
}

const stripAccessExpr = (expr: KernelExpr, strip: (sub: KernelExpr) => KernelExpr): KernelExpr | undefined => {
  if (expr.kind === 'index') {
    const result: KernelExpr = { kind: 'index' }
    if (Predicate.isNotNullish(expr.collection)) {
      result.collection = strip(expr.collection)
    }
    if (Predicate.isNotNullish(expr.index)) {
      result.index = strip(expr.index)
    }
    return result
  }
  if (expr.kind === 'field') {
    const valExpr = asKernelExpr(expr.value)
    const result: KernelExpr = { kind: 'field' }
    if (Predicate.isString(expr.field)) {
      result.field = expr.field
    }
    if (Predicate.isNotNullish(valExpr)) {
      result.value = strip(valExpr)
    }
    return result
  }
  return undefined
}

const stripBinaryExpr = (expr: KernelExpr, strip: (sub: KernelExpr) => KernelExpr): KernelExpr | undefined => {
  if (expr.kind !== 'binary') {
    return undefined
  }
  const result: KernelExpr = { kind: 'binary' }
  if (Predicate.isString(expr.operator)) {
    result.operator = expr.operator
  }
  if (Predicate.isNotNullish(expr.left)) {
    result.left = strip(expr.left)
  }
  if (Predicate.isNotNullish(expr.right)) {
    result.right = strip(expr.right)
  }
  return result
}

const stripExpr = (expr: KernelExpr): KernelExpr =>
  stripBasicExpr(expr, stripExpr) ??
  stripAccessExpr(expr, stripExpr) ??
  stripBinaryExpr(expr, stripExpr) ??
  stripCompoundExpr(expr, stripExpr)

const stripStmt = (stmt: KernelStmt): KernelStmt => {
  if (stmt.kind === 'assign' && Predicate.isNotNullish(stmt.target)) {
    const target =
      stmt.target.kind === 'index' && Predicate.isNotNullish(stmt.target.index)
        ? { index: stripExpr(stmt.target.index), kind: 'index', name: stmt.target.name }
        : { kind: 'var', name: stmt.target.name }
    const result: KernelStmt = { kind: 'assign', target }
    if (Predicate.isNotNullish(stmt.value)) {
      result.value = stripExpr(stmt.value)
    }
    return result
  }
  if (stmt.kind === 'if') {
    const result: KernelStmt = {
      else: (stmt.else ?? []).map((sub) => stripStmt(sub)),
      kind: 'if',
    }
    Reflect.set(
      result,
      'then',
      (stmt.then ?? []).map((sub) => stripStmt(sub)),
    )
    if (Predicate.isNotNullish(stmt.condition)) {
      result.condition = stripExpr(stmt.condition)
    }
    return result
  }
  const result: KernelStmt = {
    kind: 'forall',
    statements: (stmt.statements ?? []).map((sub) => stripStmt(sub)),
  }
  if (Predicate.isNotNullish(stmt.binder)) {
    result.binder = { name: stmt.binder.name, type: stmt.binder.type }
  }
  return result
}

const compactAction = (pubAct: { name: string; params: string[] }, kernelAction: KernelAction): CompactAction => {
  const paramByName = new Map((kernelAction.parameters ?? []).map((param) => [param.name, param]))
  const guards: CompactGuard[] = (kernelAction.guards ?? []).map((guard) => {
    if (guard.kind === 'requires') {
      const out: CompactGuard = { kind: 'requires' }
      if (Predicate.isNotNullish(guard.expression)) {
        out.expression = stripExpr(guard.expression)
      }
      return out
    }
    const out: CompactGuard = { kind: 'let' }
    if (Predicate.isString(guard.name)) {
      out.name = guard.name
    }
    if (Predicate.isNotNullish(guard.value)) {
      out.value = stripExpr(guard.value)
    }
    return out
  })
  return {
    ensures: (kernelAction.ensures ?? []).map((ens) => stripExpr(ens)),
    guards,
    internalName: kernelAction.name,
    lets: (kernelAction.lets ?? []).map((letDecl) => ({ name: letDecl.name, value: stripExpr(letDecl.value) })),
    name: pubAct.name,
    parameters: pubAct.params.map((pName) => {
      const param = paramByName.get(pName)
      return {
        finite_domain: param?.finite_domain ?? EMPTY_FINITE_DOMAIN,
        name: param?.name ?? pName,
        type: param?.type ?? { kind: 'int' },
      }
    }),
    partialOperations: (kernelAction.partial_operations ?? []).map((po) => ({
      failureCondition: stripExpr(po.failure_condition),
      operation: po.operation,
    })),
    updates: (kernelAction.updates ?? []).map((upd) => stripStmt(upd)),
  }
}

export const compactKernelModel = (kernel: KernelDoc, input: TestgenInput): CompactKernelModel => {
  const kernelActionByPub = new Map((kernel.actions ?? []).map((act) => [toPublicSpelling(act.name), act]))
  const orderedActions = input.actions.flatMap((pubAct) => {
    const found = kernelActionByPub.get(pubAct.name)
    return Predicate.isNotNullish(found) ? [compactAction(pubAct, found)] : []
  })
  const kernelStateByPub = new Map((kernel.state ?? []).map((st) => [toPublicSpelling(st.name), st]))
  const orderedState = input.state.map((pubName) => {
    const found = kernelStateByPub.get(pubName)
    return { internalName: found?.name ?? pubName, name: pubName, type: found?.type ?? { kind: 'int' } }
  })
  return {
    actions: orderedActions,
    constants: (kernel.constants ?? []).map((constant) => ({ name: constant.name, value: constant.value })),
    init: (kernel.init?.statements ?? []).map((stmt) => stripStmt(stmt)),
    properties: {
      invariants: (kernel.properties?.invariants ?? []).map((prop) => ({
        expression: stripExpr(prop.expression),
        name: prop.name,
      })),
      reachables: (kernel.properties?.reachables ?? []).map((prop) => ({
        expression: stripExpr(prop.expression),
        name: prop.name,
      })),
      transitions: (kernel.properties?.transitions ?? []).map((prop) => ({
        expression: stripExpr(prop.expression),
        name: prop.name,
      })),
    },
    publicStateOrder: [...input.state],
    state: orderedState,
    types: (kernel.types ?? []).map((decl) => ({ definition: decl.definition, name: decl.name })),
  }
}
