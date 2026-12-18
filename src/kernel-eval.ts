import { Array, Number, Predicate, Record } from 'effect'

import type {
  CompactAction,
  CompactKernelModel,
  KernelEvaluator,
  KernelExpr,
  KernelHistoryRun,
  KernelStepResult,
  KernelStmt,
  KernelTypeDecl,
  TestgenStep,
} from './kernel-types.ts'
import {
  asKernelExpr,
  asRecord,
  cloneData,
  deepEqual,
  defaultValueOfType,
  domainValuesOfType,
  normNum,
} from './kernel-validate.ts'

const isTruthy = (value: unknown): boolean => value === true

export const euclideanDiv = (dividend: number, divisor: number): number => {
  // oxlint-disable-next-line no-magic-numbers -- Division by 0 returns 0 in FSL kernel arithmetic.
  if (divisor === 0) {
    // oxlint-disable-next-line no-magic-numbers -- Division by 0 returns 0 in FSL kernel arithmetic.
    return 0
  }
  const quotient = Math.trunc(dividend / divisor)
  const remainder = dividend % divisor
  // oxlint-disable-next-line no-magic-numbers -- Euclidean division adjusts negative remainder toward -infinity/+infinity by 1.
  return remainder < 0 ? normNum(divisor > 0 ? quotient - 1 : quotient + 1) : normNum(quotient)
}

export const euclideanMod = (dividend: number, divisor: number): number => {
  // oxlint-disable-next-line no-magic-numbers -- Modulo by 0 returns 0 in FSL kernel arithmetic.
  if (divisor === 0) {
    // oxlint-disable-next-line no-magic-numbers -- Modulo by 0 returns 0 in FSL kernel arithmetic.
    return 0
  }
  const absDivisor = Math.abs(divisor)
  return normNum(((dividend % absDivisor) + absDivisor) % absDivisor)
}

interface EvalContext {
  state: Record<string, unknown>
  env: Record<string, unknown>
  oldState: Record<string, unknown>
}

interface BoolWithEnv {
  value: boolean
  env: Record<string, unknown>
}

interface EvalRuntime {
  typesByName: Map<string, KernelTypeDecl>
  stateInternalToPublic: Map<string, string>
  baseEnv: Record<string, unknown>
}

// oxlint-disable-next-line no-magic-numbers -- Non-numeric fallback coerces to 0 in kernel arithmetic evaluation.
const toNumber = (value: unknown): number => (Predicate.isNumber(value) ? value : 0)

const ARITHMETIC_OPS: Record<string, (numA: number, numB: number) => number | boolean> = {
  '%': euclideanMod,
  '*': (numA, numB) => normNum(numA * numB),
  '+': (numA, numB) => normNum(numA + numB),
  '-': (numA, numB) => normNum(numA - numB),
  '/': euclideanDiv,
  '<': (numA, numB) => numA < numB,
  '<=': (numA, numB) => numA <= numB,
  '>': (numA, numB) => numA > numB,
  '>=': (numA, numB) => numA >= numB,
}

const evalBinaryArithmetic = (operator: string, left: unknown, right: unknown): unknown => {
  if (operator === '==') {
    return deepEqual(left, right)
  }
  if (operator === '!=') {
    return !deepEqual(left, right)
  }
  const opFn = ARITHMETIC_OPS[operator]
  return Predicate.isNotNullish(opFn) ? opFn(toNumber(left), toNumber(right)) : false
}

type ExprEvalFn = (expr: KernelExpr, ctx: EvalContext) => unknown
type BoolBindFn = (expr: KernelExpr, ctx: EvalContext) => BoolWithEnv

const evalQuantifier = (
  expr: KernelExpr,
  ctx: EvalContext,
  meta: { runtime: EvalRuntime; evalFn: ExprEvalFn },
): unknown => {
  if (expr.kind === 'forall' && Predicate.isNotNullish(expr.binder) && Predicate.isNotNullish(expr.body)) {
    const vals = domainValuesOfType(expr.binder.type, meta.runtime.typesByName) ?? []
    const binderName = expr.binder.name
    const bodyExpr = expr.body
    return vals.every((val) => isTruthy(meta.evalFn(bodyExpr, { ...ctx, env: { ...ctx.env, [binderName]: val } })))
  }
  if (expr.kind === 'exists' && Predicate.isNotNullish(expr.binder) && Predicate.isNotNullish(expr.body)) {
    const vals = domainValuesOfType(expr.binder.type, meta.runtime.typesByName) ?? []
    const binderName = expr.binder.name
    const bodyExpr = expr.body
    return vals.some((val) => isTruthy(meta.evalFn(bodyExpr, { ...ctx, env: { ...ctx.env, [binderName]: val } })))
  }
  const vals = domainValuesOfType({ kind: 'named', name: expr.domain ?? '' }, meta.runtime.typesByName) ?? []
  const bindingName = expr.binding ?? ''
  const condExpr = asKernelExpr(expr.condition)
  if (expr.kind === 'count') {
    return vals.filter((val) => {
      const innerCtx = { ...ctx, env: { ...ctx.env, [bindingName]: val } }
      return Predicate.isNullish(condExpr) || isTruthy(meta.evalFn(condExpr, innerCtx))
    }).length
  }
  const valExpr = asKernelExpr(expr.value)
  const total = Number.sumAll(
    vals.map((val) => {
      const innerCtx = { ...ctx, env: { ...ctx.env, [bindingName]: val } }
      if (Predicate.isNotNullish(condExpr) && !isTruthy(meta.evalFn(condExpr, innerCtx))) {
        // oxlint-disable-next-line no-magic-numbers -- Excluded items contribute 0 to sum aggregate.
        return 0
      }
      return Predicate.isNotNullish(valExpr) ? toNumber(meta.evalFn(valExpr, innerCtx)) : toNumber(undefined)
    }),
  )
  return normNum(total)
}

const evalBinaryExpr = (
  expr: KernelExpr,
  ctx: EvalContext,
  fns: { evalFn: ExprEvalFn; evalBoolFn: BoolBindFn },
): unknown => {
  const op = expr.operator ?? ''
  if (Predicate.isNullish(expr.left) || Predicate.isNullish(expr.right)) {
    return false
  }
  if (op === 'and') {
    const leftRes = fns.evalBoolFn(expr.left, ctx)
    return leftRes.value ? isTruthy(fns.evalFn(expr.right, { ...ctx, env: leftRes.env })) : false
  }
  if (op === 'or') {
    return isTruthy(fns.evalFn(expr.left, ctx)) || isTruthy(fns.evalFn(expr.right, ctx))
  }
  if (op === '=>') {
    const leftRes = fns.evalBoolFn(expr.left, ctx)
    return leftRes.value ? isTruthy(fns.evalFn(expr.right, { ...ctx, env: leftRes.env })) : true
  }
  return evalBinaryArithmetic(op, fns.evalFn(expr.left, ctx), fns.evalFn(expr.right, ctx))
}

const evalCompoundExpr = (
  expr: KernelExpr,
  ctx: EvalContext,
  meta: { runtime: EvalRuntime; evalFn: ExprEvalFn; evalBoolFn: BoolBindFn },
): unknown => {
  const condExpr = asKernelExpr(expr.condition)
  if (
    expr.kind === 'ite' &&
    Predicate.isNotNullish(condExpr) &&
    Predicate.isNotNullish(expr.then) &&
    Predicate.isNotNullish(expr.else)
  ) {
    const cond = meta.evalBoolFn(condExpr, ctx)
    return cond.value ? meta.evalFn(expr.then, { ...ctx, env: cond.env }) : meta.evalFn(expr.else, ctx)
  }
  if (expr.kind === 'binary') {
    return evalBinaryExpr(expr, ctx, meta)
  }
  if (expr.kind === 'set_lit' || expr.kind === 'seq_lit') {
    return (expr.items ?? []).map((item) => meta.evalFn(item, ctx))
  }
  if (expr.kind === 'struct_lit') {
    const entries = Object.entries(expr.fields ?? Record.empty<string, KernelExpr>())
    return Object.fromEntries(entries.map(([key, val]) => [key, meta.evalFn(val, ctx)]))
  }
  if (expr.kind === 'min') {
    const args = (expr.arguments ?? []).map((arg) => toNumber(meta.evalFn(arg, ctx)))
    return normNum(Math.min(...args))
  }
  if (expr.kind === 'max') {
    const args = (expr.arguments ?? []).map((arg) => toNumber(meta.evalFn(arg, ctx)))
    return normNum(Math.max(...args))
  }
  return evalQuantifier(expr, ctx, meta)
}

const evalUnaryOperand = (
  expr: KernelExpr,
  ctx: EvalContext,
  evalFn: ExprEvalFn,
): { matched: boolean; value: unknown } => {
  if (Predicate.isNullish(expr.operand)) {
    return { matched: false, value: undefined }
  }
  if (expr.kind === 'some') {
    return { matched: true, value: evalFn(expr.operand, ctx) }
  }
  if (expr.kind === 'neg') {
    return { matched: true, value: normNum(-toNumber(evalFn(expr.operand, ctx))) }
  }
  if (expr.kind === 'not') {
    return { matched: true, value: !isTruthy(evalFn(expr.operand, ctx)) }
  }
  if (expr.kind === 'abs') {
    const absVal = toNumber(evalFn(expr.operand, ctx))
    return { matched: true, value: normNum(Math.abs(absVal)) }
  }
  if (expr.kind === 'old') {
    return { matched: true, value: evalFn(expr.operand, { ...ctx, state: ctx.oldState }) }
  }
  if (expr.kind === 'is' && Predicate.isNotNullish(expr.pattern)) {
    const val = evalFn(expr.operand, ctx)
    return {
      matched: true,
      value: expr.pattern.kind === 'none' ? Predicate.isNullish(val) : Predicate.isNotNullish(val),
    }
  }
  return { matched: false, value: undefined }
}

const evalUnaryOrAccess = (
  expr: KernelExpr,
  ctx: EvalContext,
  evalFn: ExprEvalFn,
): { matched: boolean; value: unknown } => {
  if (expr.kind === 'index' && Predicate.isNotNullish(expr.collection) && Predicate.isNotNullish(expr.index)) {
    const coll = evalFn(expr.collection, ctx)
    const idx = evalFn(expr.index, ctx)
    return { matched: true, value: Array.isArray(coll) ? coll[toNumber(idx)] : asRecord(coll)[String(idx)] }
  }
  const valExpr = asKernelExpr(expr.value)
  if (expr.kind === 'field' && Predicate.isNotNullish(valExpr) && Predicate.isString(expr.field)) {
    return { matched: true, value: asRecord(evalFn(valExpr, ctx))[expr.field] }
  }
  return evalUnaryOperand(expr, ctx, evalFn)
}

const evalVarExpr = (name: string, ctx: EvalContext, runtime: EvalRuntime): unknown => {
  if (Object.hasOwn(ctx.env, name)) {
    return ctx.env[name]
  }
  const pubName = runtime.stateInternalToPublic.get(name) ?? name
  if (Object.hasOwn(ctx.state, pubName)) {
    return ctx.state[pubName]
  }
  return runtime.baseEnv[name]
}

const evalBoolHelper = (expr: KernelExpr, ctx: EvalContext, evalFn: ExprEvalFn): BoolWithEnv => {
  if (expr.kind === 'is' && Predicate.isNotNullish(expr.operand) && Predicate.isNotNullish(expr.pattern)) {
    const val = evalFn(expr.operand, ctx)
    if (expr.pattern.kind === 'none') {
      return { env: ctx.env, value: Predicate.isNullish(val) }
    }
    if (Predicate.isNotNullish(val)) {
      const nextEnv = Predicate.isString(expr.pattern.binding) ? { ...ctx.env, [expr.pattern.binding]: val } : ctx.env
      return { env: nextEnv, value: true }
    }
    return { env: ctx.env, value: false }
  }
  if (
    expr.kind === 'binary' &&
    expr.operator === 'and' &&
    Predicate.isNotNullish(expr.left) &&
    Predicate.isNotNullish(expr.right)
  ) {
    const left = evalBoolHelper(expr.left, ctx, evalFn)
    if (!left.value) {
      return { env: ctx.env, value: false }
    }
    const right = evalBoolHelper(expr.right, { ...ctx, env: left.env }, evalFn)
    return right.value ? { env: right.env, value: true } : { env: ctx.env, value: false }
  }
  return { env: ctx.env, value: isTruthy(evalFn(expr, ctx)) }
}

const makeEvalFns = (runtime: EvalRuntime): { evalExpr: ExprEvalFn; evalBoolWithBindings: BoolBindFn } => {
  const evalExpr: ExprEvalFn = (expr, ctx) => {
    if (expr.kind === 'num') {
      return normNum(toNumber(expr.value))
    }
    if (expr.kind === 'bool') {
      return isTruthy(expr.value)
    }
    if (expr.kind === 'none') {
      // oxlint-disable-next-line unicorn/no-null -- FSL Option.none evaluates to JSON null.
      return null
    }
    if (expr.kind === 'var' && Predicate.isString(expr.name)) {
      return evalVarExpr(expr.name, ctx, runtime)
    }
    const unary = evalUnaryOrAccess(expr, ctx, evalExpr)
    if (unary.matched) {
      return unary.value
    }
    const evalBoolFn: BoolBindFn = (sub, subCtx) => evalBoolHelper(sub, subCtx, evalExpr)
    return evalCompoundExpr(expr, ctx, { evalBoolFn, evalFn: evalExpr, runtime })
  }

  const evalBoolWithBindings: BoolBindFn = (expr, ctx) => evalBoolHelper(expr, ctx, evalExpr)
  return { evalBoolWithBindings, evalExpr }
}

const applyAssign = (
  stmt: KernelStmt,
  states: { readState: Record<string, unknown>; writeState: Record<string, unknown> },
  meta: { env: Record<string, unknown>; runtime: EvalRuntime; evalExpr: ExprEvalFn },
): Record<string, unknown> => {
  if (Predicate.isNullish(stmt.target) || Predicate.isNullish(stmt.value)) {
    return states.writeState
  }
  const rawVal = meta.evalExpr(stmt.value, { env: meta.env, oldState: states.readState, state: states.readState })
  const val = cloneData(rawVal)
  const pubName = meta.runtime.stateInternalToPublic.get(stmt.target.name) ?? stmt.target.name
  if (stmt.target.kind === 'var') {
    return { ...states.writeState, [pubName]: val }
  }
  if (stmt.target.kind === 'index' && Predicate.isNotNullish(stmt.target.index)) {
    const idx = meta.evalExpr(stmt.target.index, { env: meta.env, oldState: states.readState, state: states.readState })
    const existing = states.writeState[pubName]
    if (Array.isArray(existing)) {
      const copy = [...existing]
      copy[toNumber(idx)] = val
      return { ...states.writeState, [pubName]: copy }
    }
    return { ...states.writeState, [pubName]: { ...asRecord(existing), [String(idx)]: val } }
  }
  return states.writeState
}

const execStmts = (
  stmts: KernelStmt[],
  states: { readState: Record<string, unknown>; writeState: Record<string, unknown> },
  meta: { env: Record<string, unknown>; runtime: EvalRuntime; evalExpr: ExprEvalFn; evalBoolWithBindings: BoolBindFn },
): Record<string, unknown> =>
  Array.reduce(stmts, states.writeState, (curWrite, stmt) => {
    if (stmt.kind === 'assign') {
      return applyAssign(stmt, { readState: states.readState, writeState: curWrite }, meta)
    }
    if (stmt.kind === 'if' && Predicate.isNotNullish(stmt.condition)) {
      const cond = meta.evalBoolWithBindings(stmt.condition, {
        env: meta.env,
        oldState: states.readState,
        state: states.readState,
      })
      return cond.value
        ? execStmts(stmt.then ?? [], { readState: states.readState, writeState: curWrite }, { ...meta, env: cond.env })
        : execStmts(stmt.else ?? [], { readState: states.readState, writeState: curWrite }, meta)
    }
    if (stmt.kind === 'forall' && Predicate.isNotNullish(stmt.binder)) {
      const vals = domainValuesOfType(stmt.binder.type, meta.runtime.typesByName) ?? []
      const binderName = stmt.binder.name
      return Array.reduce(vals, curWrite, (accWrite, val) =>
        execStmts(
          stmt.statements ?? [],
          { readState: states.readState, writeState: accWrite },
          { ...meta, env: { ...meta.env, [binderName]: val } },
        ),
      )
    }
    return curWrite
  })

interface GuardEvalState {
  failedIndex: number | undefined
  reqIndex: number
  env: Record<string, unknown>
}

const evaluateActionGuards = (
  action: CompactAction,
  preState: Record<string, unknown>,
  meta: { initialEnv: Record<string, unknown>; evalExpr: ExprEvalFn; evalBoolWithBindings: BoolBindFn },
): GuardEvalState =>
  Array.reduce(
    action.guards,
    // oxlint-disable-next-line no-magic-numbers -- Requires guard indexing is 0-based.
    { env: meta.initialEnv, failedIndex: undefined as number | undefined, reqIndex: 0 },
    (acc, guard) => {
      if (Predicate.isNotNullish(acc.failedIndex)) {
        return acc
      }
      if (guard.kind === 'let' && Predicate.isString(guard.name) && Predicate.isNotNullish(guard.value)) {
        const val = meta.evalExpr(guard.value, { env: acc.env, oldState: preState, state: preState })
        return { env: { ...acc.env, [guard.name]: val }, failedIndex: undefined, reqIndex: acc.reqIndex }
      }
      if (guard.kind === 'requires' && Predicate.isNotNullish(guard.expression)) {
        const res = meta.evalBoolWithBindings(guard.expression, { env: acc.env, oldState: preState, state: preState })
        return res.value
          ? // oxlint-disable-next-line no-magic-numbers -- Advance 0-based requires guard counter by 1.
            { env: res.env, failedIndex: undefined, reqIndex: acc.reqIndex + 1 }
          : { env: acc.env, failedIndex: acc.reqIndex, reqIndex: acc.reqIndex }
      }
      return acc
    },
  )

const makeRejectedResult = (
  preState: Record<string, unknown>,
  meta: {
    kind: string
    failedGuardIndex: number | undefined
    evalInvariants: (st: Record<string, unknown>) => string[]
    matchedReachables: (st: Record<string, unknown>) => string[]
  },
): KernelStepResult => ({
  ensuresFailed: [],
  failedGuardIndex: meta.failedGuardIndex,
  invariantsFailed: meta.evalInvariants(preState),
  kind: meta.kind,
  ok: false,
  reachables: meta.matchedReachables(preState),
  state: asRecord(cloneData(preState)),
  transitionsFailed: [],
})

const executeActionStep = (
  action: CompactAction,
  preState: Record<string, unknown>,
  meta: {
    params: Record<string, unknown>
    runtime: EvalRuntime
    evalExpr: ExprEvalFn
    evalBoolWithBindings: BoolBindFn
    evalInvariants: (st: Record<string, unknown>) => string[]
    evalTransitions: (pre: Record<string, unknown>, post: Record<string, unknown>) => string[]
    matchedReachables: (st: Record<string, unknown>) => string[]
  },
): KernelStepResult => {
  const initialEnv = Object.fromEntries(action.parameters.map((param) => [param.name, meta.params[param.name]]))
  const guardState = evaluateActionGuards(action, preState, {
    evalBoolWithBindings: meta.evalBoolWithBindings,
    evalExpr: meta.evalExpr,
    initialEnv,
  })
  if (Predicate.isNotNullish(guardState.failedIndex)) {
    return makeRejectedResult(preState, {
      evalInvariants: meta.evalInvariants,
      failedGuardIndex: guardState.failedIndex,
      kind: 'requires_failed',
      matchedReachables: meta.matchedReachables,
    })
  }
  const envWithLets = Array.reduce(action.lets, guardState.env, (curEnv, letDecl) =>
    Object.hasOwn(curEnv, letDecl.name)
      ? curEnv
      : {
          ...curEnv,
          [letDecl.name]: meta.evalExpr(letDecl.value, { env: curEnv, oldState: preState, state: preState }),
        },
  )
  const partialFailed = action.partialOperations.some((po) =>
    isTruthy(meta.evalExpr(po.failureCondition, { env: envWithLets, oldState: preState, state: preState })),
  )
  if (partialFailed) {
    return makeRejectedResult(preState, {
      evalInvariants: meta.evalInvariants,
      failedGuardIndex: undefined,
      kind: 'partial_operation_failed',
      matchedReachables: meta.matchedReachables,
    })
  }
  const postState = execStmts(
    action.updates,
    { readState: preState, writeState: asRecord(cloneData(preState)) },
    {
      env: envWithLets,
      evalBoolWithBindings: meta.evalBoolWithBindings,
      evalExpr: meta.evalExpr,
      runtime: meta.runtime,
    },
  )
  const ensuresFailed = action.ensures.flatMap((ens, idx) =>
    isTruthy(meta.evalExpr(ens, { env: envWithLets, oldState: preState, state: postState })) ? [] : [idx],
  )
  return {
    ensuresFailed,
    failedGuardIndex: undefined,
    invariantsFailed: meta.evalInvariants(postState),
    kind: undefined,
    ok: true,
    reachables: meta.matchedReachables(postState),
    state: postState,
    transitionsFailed: meta.evalTransitions(preState, postState),
  }
}

export const createKernelEvaluator = (model: CompactKernelModel): KernelEvaluator => {
  const typesByName = new Map(model.types.map((decl) => [decl.name, decl]))
  const stateInternalToPublic = new Map(model.state.map((st) => [st.internalName, st.name]))
  const actionsByPublic = new Map(model.actions.map((act) => [act.name, act]))
  const enumEntries = model.types.flatMap((decl) =>
    decl.definition.kind === 'enum'
      ? (decl.definition.members ?? []).map((member): [string, unknown] => [member, member])
      : [],
  )
  const baseEnv: Record<string, unknown> = Object.fromEntries([
    ...model.constants.map((constant): [string, unknown] => [constant.name, constant.value]),
    ...enumEntries,
  ])
  const runtime: EvalRuntime = { baseEnv, stateInternalToPublic, typesByName }
  const { evalBoolWithBindings, evalExpr } = makeEvalFns(runtime)
  const emptyEnv = Record.empty<string, unknown>()

  const evalInvariants = (state: Record<string, unknown>): string[] =>
    model.properties.invariants
      .filter((inv) => !isTruthy(evalExpr(inv.expression, { env: emptyEnv, oldState: state, state })))
      .map((inv) => inv.name)

  const evalTransitions = (preState: Record<string, unknown>, postState: Record<string, unknown>): string[] =>
    model.properties.transitions
      .filter((tr) => !isTruthy(evalExpr(tr.expression, { env: emptyEnv, oldState: preState, state: postState })))
      .map((tr) => tr.name)

  const matchedReachables = (state: Record<string, unknown>): string[] =>
    model.properties.reachables
      .filter((prop) => isTruthy(evalExpr(prop.expression, { env: emptyEnv, oldState: state, state })))
      .map((prop) => prop.name)

  const initState = (): Record<string, unknown> => {
    const defaults = Object.fromEntries(
      model.state.map((decl) => [decl.name, defaultValueOfType(decl.type, typesByName)]),
    )
    const initialized = execStmts(
      model.init,
      { readState: defaults, writeState: defaults },
      { env: emptyEnv, evalBoolWithBindings, evalExpr, runtime },
    )
    return Object.fromEntries(model.publicStateOrder.map((key) => [key, initialized[key]]))
  }

  const step = (
    preState: Record<string, unknown>,
    actionName: string,
    params: Record<string, unknown>,
  ): KernelStepResult => {
    const action = actionsByPublic.get(actionName)
    if (Predicate.isNullish(action)) {
      return makeRejectedResult(preState, {
        evalInvariants,
        failedGuardIndex: undefined,
        kind: 'unknown_action',
        matchedReachables,
      })
    }
    return executeActionStep(action, preState, {
      evalBoolWithBindings,
      evalExpr,
      evalInvariants,
      evalTransitions,
      matchedReachables,
      params,
      runtime,
    })
  }

  const runHistory = (steps: TestgenStep[]): KernelHistoryRun => {
    const initial = initState()
    const reached = new Set<string>(matchedReachables(initial).map((reach) => `reachable:${reach}`))
    const outcomes: KernelStepResult[] = []
    Array.reduce(steps, initial, (cur, st) => {
      const res = step(cur, st.action, st.params)
      if (res.ok) {
        reached.add(`action:${st.action}:enabled`)
      } else {
        reached.add(`action:${st.action}:rejected`)
        if (Predicate.isNotNullish(res.failedGuardIndex)) {
          reached.add(`guard:${st.action}:${res.failedGuardIndex}:failed`)
        }
      }
      res.reachables.forEach((reach) => {
        reached.add(`reachable:${reach}`)
      })
      outcomes.push(res)
      return res.state
    })
    return { initial, reached, steps: outcomes }
  }

  return { evalInvariants, initState, matchedReachables, model, runHistory, step, typesByName }
}
