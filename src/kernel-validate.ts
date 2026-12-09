import { Array, Option, Predicate, Record, Schema } from 'effect'

import type {
  FiniteDomain,
  KernelAction,
  KernelDoc,
  KernelExpr,
  KernelStmt,
  KernelTypeDecl,
  KernelTypeNode,
  TestgenInput,
  ValidationOutcome,
} from './kernel-types.ts'

const ZERO = 0
const ONE = 1
const NEG_ZERO = -0
const MAX_PARAM_DEPTH = 8
const MAX_STRUCT_CARTESIAN = 256
const JSON_NULL: unknown = JSON.parse('null')

const RecordSchema = Schema.Record(Schema.String, Schema.Unknown)
const ExprBaseSchema = Schema.Struct({ kind: Schema.String })

const SUPPORTED_EXPR_KINDS = new Set([
  'num',
  'bool',
  'none',
  'some',
  'set_lit',
  'seq_lit',
  'struct_lit',
  'var',
  'index',
  'field',
  'binary',
  'neg',
  'not',
  'ite',
  'is',
  'forall',
  'exists',
  'count',
  'sum',
  'old',
  'abs',
  'min',
  'max',
])

const SUPPORTED_STMT_KINDS = new Set(['assign', 'if', 'forall'])

const SUPPORTED_BINARY_OPS = new Set(['and', 'or', '=>', '==', '!=', '+', '-', '*', '/', '%', '<', '<=', '>', '>='])

export const toPublicSpelling = (name: string): string => name.replace('__', '.').replaceAll('QqDbSepqQ', '__')

export const normNum = (num: number): number => (Object.is(num, NEG_ZERO) ? ZERO : num)

export const isRecord = (value: unknown): boolean =>
  Predicate.isObject(value) && !Array.isArray(value) && Schema.is(RecordSchema)(value)

export const asRecord = (value: unknown): Record<string, unknown> =>
  Schema.is(RecordSchema)(value) && !Array.isArray(value) ? value : Record.empty<string, unknown>()

export const asKernelExpr = (value: unknown): KernelExpr | undefined =>
  Schema.is(ExprBaseSchema)(value) ? value : undefined

export const cloneData = (value: unknown): unknown => {
  if (Predicate.isNullish(value) || !Predicate.isObject(value)) {
    return value
  }
  if (Array.isArray(value)) {
    return value.map((item) => cloneData(item))
  }
  return Object.fromEntries(Object.entries(value).map(([entryKey, entryVal]) => [entryKey, cloneData(entryVal)]))
}

export const deepEqual = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) {
    return true
  }
  if (Predicate.isNumber(left) && Predicate.isNumber(right)) {
    return left === right
  }
  if (
    Predicate.isNullish(left) ||
    Predicate.isNullish(right) ||
    !Predicate.isObject(left) ||
    !Predicate.isObject(right)
  ) {
    return false
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false
    }
    return left.every((item, idx) => deepEqual(item, right[idx]))
  }
  const leftRec = asRecord(left)
  const rightRec = asRecord(right)
  const leftKeys = Object.keys(leftRec)
  if (leftKeys.length !== Object.keys(rightRec).length) {
    return false
  }
  return leftKeys.every((key) => Object.hasOwn(rightRec, key) && deepEqual(leftRec[key], rightRec[key]))
}

export const matchesPartial = (observed: unknown, expected: unknown): boolean => {
  if (!isRecord(expected)) {
    return deepEqual(observed, expected)
  }
  if (!isRecord(observed)) {
    return false
  }
  const obsRec = asRecord(observed)
  return Object.entries(asRecord(expected)).every(([key, expectedVal]) => {
    if (!Object.hasOwn(obsRec, key)) {
      return false
    }
    const seen = obsRec[key]
    return isRecord(expectedVal) && isRecord(seen) ? matchesPartial(seen, expectedVal) : deepEqual(seen, expectedVal)
  })
}

const rangeInclusive = (lo: number, hi: number): number[] =>
  hi < lo ? [] : globalThis.Array.from({ length: hi - lo + ONE }, (_unused, idx) => lo + idx)

const extendRecord = (obj: Record<string, unknown>, key: string, val: unknown): Record<string, unknown> =>
  Object.fromEntries([...Object.entries(obj), [key, val]])

const domainValuesForNamed = (
  name: string,
  typesByName: Map<string, KernelTypeDecl>,
  resolve: (node: KernelTypeNode | undefined) => unknown[] | undefined,
): unknown[] | undefined => {
  const decl = typesByName.get(name)
  if (Predicate.isNullish(decl)) {
    return undefined
  }
  const def = decl.definition
  if (def.kind === 'domain' && Predicate.isNumber(def.lo) && Predicate.isNumber(def.hi)) {
    return rangeInclusive(def.lo, def.hi)
  }
  if (def.kind === 'enum' && Array.isArray(def.members)) {
    return [...def.members]
  }
  if (def.kind === 'struct' && Array.isArray(def.fields)) {
    const product = Array.reduce(
      def.fields,
      Option.some<Record<string, unknown>[]>([Record.empty<string, unknown>()]),
      (acc, field) =>
        Option.flatMap(acc, (objs) => {
          const vals = resolve(field.type)
          if (Predicate.isNullish(vals)) {
            return Option.none()
          }
          const next = objs.flatMap((obj) => vals.map((val) => extendRecord(obj, field.name, val)))
          return next.length > MAX_STRUCT_CARTESIAN ? Option.none() : Option.some(next)
        }),
    )
    return Option.getOrUndefined(product)
  }
  return undefined
}

export const domainValuesOfType = (
  typeNode: KernelTypeNode | undefined,
  typesByName: Map<string, KernelTypeDecl>,
  fallbackDomain?: FiniteDomain,
): unknown[] | undefined => {
  if (Predicate.isNullish(typeNode)) {
    return undefined
  }
  if (typeNode.kind === 'bool') {
    return [false, true]
  }
  if (typeNode.kind === 'domain' && Predicate.isNumber(typeNode.lo) && Predicate.isNumber(typeNode.hi)) {
    return rangeInclusive(typeNode.lo, typeNode.hi)
  }
  if (typeNode.kind === 'int' && Predicate.isNotNullish(fallbackDomain)) {
    return rangeInclusive(fallbackDomain.lo, fallbackDomain.hi)
  }
  if (typeNode.kind === 'option') {
    const inner = domainValuesOfType(typeNode.item, typesByName)
    return Predicate.isNotNullish(inner) ? [JSON_NULL, ...inner] : undefined
  }
  if (typeNode.kind === 'named' && Predicate.isString(typeNode.name)) {
    return domainValuesForNamed(typeNode.name, typesByName, (node) => domainValuesOfType(node, typesByName))
  }
  return undefined
}

const defaultNamedValue = (
  name: string,
  typesByName: Map<string, KernelTypeDecl>,
  resolve: (node: KernelTypeNode) => unknown,
): unknown => {
  const decl = typesByName.get(name)
  if (Predicate.isNullish(decl)) {
    return JSON_NULL
  }
  const def = decl.definition
  if (def.kind === 'domain') {
    return def.lo ?? ZERO
  }
  if (def.kind === 'enum') {
    return def.members?.[ZERO] ?? JSON_NULL
  }
  if (def.kind === 'struct') {
    return Object.fromEntries((def.fields ?? []).map((field) => [field.name, resolve(field.type)]))
  }
  return JSON_NULL
}

export const defaultValueOfType = (typeNode: KernelTypeNode, typesByName: Map<string, KernelTypeDecl>): unknown => {
  if (typeNode.kind === 'bool') {
    return false
  }
  if (typeNode.kind === 'int') {
    return ZERO
  }
  if (typeNode.kind === 'domain') {
    return typeNode.lo ?? ZERO
  }
  if (typeNode.kind === 'option') {
    return JSON_NULL
  }
  if (typeNode.kind === 'seq' || typeNode.kind === 'set') {
    return []
  }
  if (typeNode.kind === 'map') {
    const keys = domainValuesOfType(typeNode.key, typesByName) ?? []
    const valueType = typeNode.value ?? { kind: 'int' }
    return Object.fromEntries(keys.map((key) => [String(key), defaultValueOfType(valueType, typesByName)]))
  }
  if (typeNode.kind === 'named' && Predicate.isString(typeNode.name)) {
    return defaultNamedValue(typeNode.name, typesByName, (node) => defaultValueOfType(node, typesByName))
  }
  return JSON_NULL
}

export const isSupportedParamType = (
  typeNode: KernelTypeNode | undefined,
  typesByName: Map<string, KernelTypeDecl>,
  depth = ZERO,
): boolean => {
  if (depth > MAX_PARAM_DEPTH || Predicate.isNullish(typeNode)) {
    return false
  }
  if (typeNode.kind === 'bool' || typeNode.kind === 'domain' || typeNode.kind === 'int') {
    return true
  }
  if (typeNode.kind === 'option') {
    return isSupportedParamType(typeNode.item, typesByName, depth + ONE)
  }
  if (typeNode.kind === 'named' && Predicate.isString(typeNode.name)) {
    const decl = typesByName.get(typeNode.name)
    if (Predicate.isNullish(decl)) {
      return false
    }
    const def = decl.definition
    if (def.kind === 'domain') {
      return Predicate.isNumber(def.lo) && Predicate.isNumber(def.hi) && def.lo <= def.hi
    }
    if (def.kind === 'enum') {
      return Array.isArray(def.members) && Array.isArrayNonEmpty(def.members)
    }
    if (def.kind === 'struct') {
      return (def.fields ?? []).every((field) => isSupportedParamType(field.type, typesByName, depth + ONE))
    }
  }
  return false
}

const firstError = <Item>(items: Item[], check: (item: Item) => string | undefined): string | undefined =>
  Array.reduce(items, undefined as string | undefined, (acc, item) => (Predicate.isNotNullish(acc) ? acc : check(item)))

const checkQuantifierExpr = (
  expr: KernelExpr,
  typesByName: Map<string, KernelTypeDecl>,
  checkSub: (sub: KernelExpr | undefined) => string | undefined,
): string | undefined => {
  if (expr.kind === 'forall' || expr.kind === 'exists') {
    const vals = domainValuesOfType(expr.binder?.type, typesByName)
    return Predicate.isNullish(vals)
      ? `non-enumerable quantifier binder "${expr.binder?.name ?? ''}"`
      : checkSub(expr.body)
  }
  const domainName = expr.domain ?? ''
  if (Predicate.isNullish(domainValuesOfType({ kind: 'named', name: domainName }, typesByName))) {
    return `non-enumerable ${expr.kind} domain "${domainName}"`
  }
  const condExpr = asKernelExpr(expr.condition)
  if (expr.kind === 'count') {
    return Predicate.isNotNullish(condExpr) ? checkSub(condExpr) : undefined
  }
  const valueErr = checkSub(asKernelExpr(expr.value))
  if (Predicate.isNotNullish(valueErr)) {
    return valueErr
  }
  return Predicate.isNotNullish(condExpr) ? checkSub(condExpr) : undefined
}

const checkCompoundExpr = (
  expr: KernelExpr,
  typesByName: Map<string, KernelTypeDecl>,
  checkSub: (sub: KernelExpr | undefined) => string | undefined,
): string | undefined => {
  if (expr.kind === 'binary') {
    if (!Predicate.isString(expr.operator) || !SUPPORTED_BINARY_OPS.has(expr.operator)) {
      return `unsupported binary operator "${expr.operator ?? ''}"`
    }
    return checkSub(expr.left) ?? checkSub(expr.right)
  }
  if (expr.kind === 'ite') {
    return checkSub(asKernelExpr(expr.condition)) ?? checkSub(expr.then) ?? checkSub(expr.else)
  }
  if (expr.kind === 'set_lit' || expr.kind === 'seq_lit') {
    return firstError(expr.items ?? [], checkSub)
  }
  if (expr.kind === 'struct_lit') {
    return firstError(Object.values(expr.fields ?? Record.empty<string, KernelExpr>()), checkSub)
  }
  if (expr.kind === 'min' || expr.kind === 'max') {
    return firstError(expr.arguments ?? [], checkSub)
  }
  return checkQuantifierExpr(expr, typesByName, checkSub)
}

const checkExpr = (expr: KernelExpr | undefined, typesByName: Map<string, KernelTypeDecl>): string | undefined => {
  if (Predicate.isNullish(expr)) {
    return 'missing expression node'
  }
  if (!SUPPORTED_EXPR_KINDS.has(expr.kind)) {
    return `unsupported expression kind "${expr.kind}"`
  }
  if (expr.kind === 'num' || expr.kind === 'bool' || expr.kind === 'none' || expr.kind === 'var') {
    return undefined
  }
  const checkSub = (sub: KernelExpr | undefined): string | undefined => checkExpr(sub, typesByName)
  if (
    expr.kind === 'some' ||
    expr.kind === 'neg' ||
    expr.kind === 'not' ||
    expr.kind === 'old' ||
    expr.kind === 'abs'
  ) {
    return checkSub(expr.operand)
  }
  if (expr.kind === 'is') {
    const patKind = expr.pattern?.kind
    return patKind !== 'none' && patKind !== 'some'
      ? `unsupported is-pattern "${patKind ?? ''}"`
      : checkSub(expr.operand)
  }
  if (expr.kind === 'index') {
    return checkSub(expr.collection) ?? checkSub(expr.index)
  }
  if (expr.kind === 'field') {
    return checkSub(asKernelExpr(expr.value))
  }
  return checkCompoundExpr(expr, typesByName, checkSub)
}

const checkStmt = (stmt: KernelStmt | undefined, typesByName: Map<string, KernelTypeDecl>): string | undefined => {
  if (Predicate.isNullish(stmt)) {
    return 'missing statement node'
  }
  if (!SUPPORTED_STMT_KINDS.has(stmt.kind)) {
    return `unsupported statement kind "${stmt.kind}"`
  }
  if (stmt.kind === 'assign') {
    if (Predicate.isNullish(stmt.target)) {
      return 'missing assign target'
    }
    if (stmt.target.kind === 'index') {
      return checkExpr(stmt.target.index, typesByName) ?? checkExpr(stmt.value, typesByName)
    }
    if (stmt.target.kind !== 'var') {
      return `unsupported assign target kind "${stmt.target.kind}"`
    }
    return checkExpr(stmt.value, typesByName)
  }
  if (stmt.kind === 'if') {
    return (
      checkExpr(stmt.condition, typesByName) ??
      firstError(stmt.then ?? [], (sub) => checkStmt(sub, typesByName)) ??
      firstError(stmt.else ?? [], (sub) => checkStmt(sub, typesByName))
    )
  }
  if (Predicate.isNullish(domainValuesOfType(stmt.binder?.type, typesByName))) {
    return `non-enumerable forall statement binder "${stmt.binder?.name ?? ''}"`
  }
  return firstError(stmt.statements ?? [], (sub) => checkStmt(sub, typesByName))
}

const checkAction = (action: KernelAction, typesByName: Map<string, KernelTypeDecl>): string | undefined => {
  const poErr = firstError(action.partial_operations ?? [], (po) => {
    if (po.state_effect_on_failure !== 'rollback') {
      return `action "${action.name}" partial_operation "${po.operation}" has unsupported state_effect_on_failure "${po.state_effect_on_failure ?? ''}"`
    }
    const condErr = checkExpr(po.failure_condition, typesByName)
    return Predicate.isNotNullish(condErr)
      ? `action "${action.name}" partial_operation "${po.operation}": ${condErr}`
      : undefined
  })
  const paramErr = firstError(action.parameters ?? [], (param) =>
    isSupportedParamType(param.type, typesByName)
      ? undefined
      : `action "${action.name}" parameter "${param.name}" has unsupported type "${param.type.kind}"`,
  )
  return (
    poErr ??
    paramErr ??
    firstError(action.guards ?? [], (guard) => {
      const err = checkExpr(guard.kind === 'requires' ? guard.expression : guard.value, typesByName)
      return Predicate.isNotNullish(err) ? `action "${action.name}" guard: ${err}` : undefined
    }) ??
    firstError(action.lets ?? [], (letDecl) => {
      const err = checkExpr(letDecl.value, typesByName)
      return Predicate.isNotNullish(err) ? `action "${action.name}" let: ${err}` : undefined
    }) ??
    firstError(action.updates ?? [], (upd) => {
      const err = checkStmt(upd, typesByName)
      return Predicate.isNotNullish(err) ? `action "${action.name}" update: ${err}` : undefined
    }) ??
    firstError(action.ensures ?? [], (ens) => {
      const err = checkExpr(ens, typesByName)
      return Predicate.isNotNullish(err) ? `action "${action.name}" ensures: ${err}` : undefined
    })
  )
}

const checkKernelProperties = (
  props: KernelDoc['properties'],
  typesByName: Map<string, KernelTypeDecl>,
): string | undefined =>
  firstError(props?.invariants ?? [], (prop) => {
    const err = checkExpr(prop.expression, typesByName)
    return Predicate.isNotNullish(err) ? `invariant "${prop.name}": ${err}` : undefined
  }) ??
  firstError(props?.transitions ?? [], (prop) => {
    const err = checkExpr(prop.expression, typesByName)
    return Predicate.isNotNullish(err) ? `transition "${prop.name}": ${err}` : undefined
  }) ??
  firstError(props?.reachables ?? [], (prop) => {
    const err = checkExpr(prop.expression, typesByName)
    return Predicate.isNotNullish(err) ? `reachable "${prop.name}": ${err}` : undefined
  })

export const validateKernelForLevel2 = (
  kernel: KernelDoc | null | undefined,
  input: TestgenInput,
): ValidationOutcome => {
  if (Predicate.isNullish(kernel)) {
    return { ok: false, reason: 'kernel is null (compose dialect)' }
  }
  const typesByName = new Map((kernel.types ?? []).map((decl) => [decl.name, decl]))
  const bodyErr =
    firstError(kernel.init?.statements ?? [], (stmt) => {
      const err = checkStmt(stmt, typesByName)
      return Predicate.isNotNullish(err) ? `init: ${err}` : undefined
    }) ??
    firstError(kernel.actions ?? [], (act) => checkAction(act, typesByName)) ??
    checkKernelProperties(kernel.properties, typesByName)
  if (Predicate.isNotNullish(bodyErr)) {
    return { ok: false, reason: bodyErr }
  }
  const kernelActionsByPublic = new Map((kernel.actions ?? []).map((act) => [toPublicSpelling(act.name), act]))
  const missingAct = input.actions.find((pubAct) => !kernelActionsByPublic.has(pubAct.name))
  if (Predicate.isNotNullish(missingAct)) {
    return { ok: false, reason: `public action "${missingAct.name}" not found in kernel.actions` }
  }
  return { ok: true }
}
