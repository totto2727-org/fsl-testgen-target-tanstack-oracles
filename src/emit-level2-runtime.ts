export const LEVEL2_EMBEDDED_KERNEL_RUNTIME = `// --- Pure Kernel v1 AST independent model (zero dependency on production code) ---

function normNum(n: number): number {
  return Object.is(n, -0) ? 0 : n;
}

function euclideanDiv(a: number, b: number): number {
  if (b === 0) throw new Error('division by zero in kernel model');
  const q = Math.trunc(a / b);
  const r = a % b;
  if (r < 0) return normNum(b > 0 ? q - 1 : q + 1);
  return normNum(q);
}

function euclideanMod(a: number, b: number): number {
  if (b === 0) throw new Error('modulo by zero in kernel model');
  const absB = Math.abs(b);
  return normNum(((a % absB) + absB) % absB);
}

function cloneValue(v: any): any {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(cloneValue);
  const out: Record<string, any> = {};
  for (const [k, val] of Object.entries(v)) out[k] = cloneValue(val);
  return out;
}

const TYPES_BY_NAME = new Map<string, KernelTypeDecl>(
  KERNEL_MODEL.types.map((t) => [t.name, t]),
);
const STATE_INTERNAL_TO_PUBLIC = new Map<string, string>(
  KERNEL_MODEL.state.map((s) => [s.internalName, s.name]),
);
const ACTIONS_BY_PUBLIC = new Map(KERNEL_MODEL.actions.map((a) => [a.name, a]));

const BASE_ENV: Record<string, any> = {};
for (const c of KERNEL_MODEL.constants) BASE_ENV[c.name] = c.value;
for (const t of KERNEL_MODEL.types) {
  if (t.definition.kind === 'enum') {
    for (const m of t.definition.members) BASE_ENV[m] = m;
  }
}

function domainValues(typeNode: any): any[] {
  if (typeNode.kind === 'bool') return [false, true];
  if (typeNode.kind === 'domain') {
    const out: number[] = [];
    for (let v = typeNode.lo; v <= typeNode.hi; v += 1) out.push(v);
    return out;
  }
  if (typeNode.kind === 'named') {
    const decl = TYPES_BY_NAME.get(typeNode.name);
    if (!decl) return [];
    const def = decl.definition;
    if (def.kind === 'domain') {
      const out: number[] = [];
      for (let v = def.lo; v <= def.hi; v += 1) out.push(v);
      return out;
    }
    if (def.kind === 'enum') return [...def.members];
    if (def.kind === 'struct') {
      let acc: Record<string, any>[] = [{}];
      for (const f of def.fields) {
        const vals = domainValues(f.type);
        const next: Record<string, any>[] = [];
        for (const obj of acc) {
          for (const val of vals) next.push({ ...obj, [f.name]: val });
        }
        acc = next;
      }
      return acc;
    }
  }
  if (typeNode.kind === 'option') return [null, ...domainValues(typeNode.item)];
  return [];
}

function defaultValue(typeNode: any): any {
  switch (typeNode.kind) {
    case 'bool':
      return false;
    case 'int':
      return 0;
    case 'domain':
      return typeNode.lo;
    case 'option':
      return null;
    case 'seq':
    case 'set':
      return [];
    case 'map': {
      const obj: Record<string, any> = {};
      for (const k of domainValues(typeNode.key)) {
        obj[String(k)] = defaultValue(typeNode.value);
      }
      return obj;
    }
    case 'named': {
      const decl = TYPES_BY_NAME.get(typeNode.name);
      if (!decl) return null;
      const def = decl.definition;
      if (def.kind === 'domain') return def.lo;
      if (def.kind === 'enum') return def.members[0] ?? null;
      if (def.kind === 'struct') {
        const obj: Record<string, any> = {};
        for (const f of def.fields) obj[f.name] = defaultValue(f.type);
        return obj;
      }
      return null;
    }
    default:
      return null;
  }
}

function evalExpr(
  expr: any,
  state: Record<string, any>,
  env: Record<string, any>,
  oldState: Record<string, any>,
): any {
  switch (expr.kind) {
    case 'num':
      return normNum(expr.value);
    case 'bool':
      return expr.value;
    case 'none':
      return null;
    case 'some':
      return evalExpr(expr.operand, state, env, oldState);
    case 'var': {
      if (Object.prototype.hasOwnProperty.call(env, expr.name)) return env[expr.name];
      const pub = STATE_INTERNAL_TO_PUBLIC.get(expr.name) ?? expr.name;
      if (Object.prototype.hasOwnProperty.call(state, pub)) return state[pub];
      if (Object.prototype.hasOwnProperty.call(BASE_ENV, expr.name)) return BASE_ENV[expr.name];
      throw new Error(\`Unbound identifier: \${expr.name}\`);
    }
    case 'index': {
      const coll = evalExpr(expr.collection, state, env, oldState);
      const idx = evalExpr(expr.index, state, env, oldState);
      return Array.isArray(coll) ? coll[idx] : coll[String(idx)];
    }
    case 'field':
      return evalExpr(expr.value, state, env, oldState)[expr.field];
    case 'neg':
      return normNum(-evalExpr(expr.operand, state, env, oldState));
    case 'not':
      return !evalExpr(expr.operand, state, env, oldState);
    case 'abs':
      return normNum(Math.abs(evalExpr(expr.operand, state, env, oldState)));
    case 'old':
      return evalExpr(expr.operand, oldState, env, oldState);
    case 'is': {
      const val = evalExpr(expr.operand, state, env, oldState);
      return expr.pattern.kind === 'none' ? val === null : val !== null;
    }
    case 'ite': {
      const cond = evalBoolWithBindings(expr.condition, state, env, oldState);
      return cond.value
        ? evalExpr(expr.then, state, cond.env, oldState)
        : evalExpr(expr.else, state, env, oldState);
    }
    case 'binary': {
      const op = expr.operator;
      if (op === 'and') {
        const l = evalBoolWithBindings(expr.left, state, env, oldState);
        return l.value ? Boolean(evalExpr(expr.right, state, l.env, oldState)) : false;
      }
      if (op === 'or') {
        return (
          Boolean(evalExpr(expr.left, state, env, oldState)) ||
          Boolean(evalExpr(expr.right, state, env, oldState))
        );
      }
      if (op === '=>') {
        const l = evalBoolWithBindings(expr.left, state, env, oldState);
        return l.value ? Boolean(evalExpr(expr.right, state, l.env, oldState)) : true;
      }
      const a = evalExpr(expr.left, state, env, oldState);
      const b = evalExpr(expr.right, state, env, oldState);
      switch (op) {
        case '==':
          return deepEqualData(a, b);
        case '!=':
          return !deepEqualData(a, b);
        case '+':
          return normNum(a + b);
        case '-':
          return normNum(a - b);
        case '*':
          return normNum(a * b);
        case '/':
          return euclideanDiv(a, b);
        case '%':
          return euclideanMod(a, b);
        case '<':
          return a < b;
        case '<=':
          return a <= b;
        case '>':
          return a > b;
        case '>=':
          return a >= b;
        default:
          throw new Error(\`Unsupported binary operator: \${op}\`);
      }
    }
    case 'set_lit':
    case 'seq_lit':
      return expr.items.map((item: any) => evalExpr(item, state, env, oldState));
    case 'struct_lit': {
      const obj: Record<string, any> = {};
      for (const [k, v] of Object.entries(expr.fields)) {
        obj[k] = evalExpr(v, state, env, oldState);
      }
      return obj;
    }
    case 'min':
      return normNum(
        Math.min(...expr.arguments.map((a: any) => evalExpr(a, state, env, oldState))),
      );
    case 'max':
      return normNum(
        Math.max(...expr.arguments.map((a: any) => evalExpr(a, state, env, oldState))),
      );
    case 'forall': {
      for (const v of domainValues(expr.binder.type)) {
        if (!evalExpr(expr.body, state, { ...env, [expr.binder.name]: v }, oldState)) {
          return false;
        }
      }
      return true;
    }
    case 'exists': {
      for (const v of domainValues(expr.binder.type)) {
        if (evalExpr(expr.body, state, { ...env, [expr.binder.name]: v }, oldState)) {
          return true;
        }
      }
      return false;
    }
    case 'count': {
      let c = 0;
      for (const v of domainValues({ kind: 'named', name: expr.domain })) {
        const innerEnv = { ...env, [expr.binding]: v };
        if (!expr.condition || evalExpr(expr.condition, state, innerEnv, oldState)) c += 1;
      }
      return c;
    }
    case 'sum': {
      let total = 0;
      for (const v of domainValues({ kind: 'named', name: expr.domain })) {
        const innerEnv = { ...env, [expr.binding]: v };
        if (!expr.condition || evalExpr(expr.condition, state, innerEnv, oldState)) {
          total += evalExpr(expr.value, state, innerEnv, oldState);
        }
      }
      return normNum(total);
    }
    default:
      throw new Error(\`Unsupported expression kind: \${expr.kind}\`);
  }
}

function evalBoolWithBindings(
  expr: any,
  state: Record<string, any>,
  env: Record<string, any>,
  oldState: Record<string, any>,
): { value: boolean; env: Record<string, any> } {
  if (expr.kind === 'is') {
    const val = evalExpr(expr.operand, state, env, oldState);
    if (expr.pattern.kind === 'none') return { value: val === null, env };
    if (val !== null) {
      const nextEnv =
        expr.pattern.binding !== null ? { ...env, [expr.pattern.binding]: val } : env;
      return { value: true, env: nextEnv };
    }
    return { value: false, env };
  }
  if (expr.kind === 'binary' && expr.operator === 'and') {
    const l = evalBoolWithBindings(expr.left, state, env, oldState);
    if (!l.value) return { value: false, env };
    const r = evalBoolWithBindings(expr.right, state, l.env, oldState);
    return r.value ? { value: true, env: r.env } : { value: false, env };
  }
  return { value: Boolean(evalExpr(expr, state, env, oldState)), env };
}

function execStmts(
  stmts: any[],
  readState: Record<string, any>,
  writeState: Record<string, any>,
  env: Record<string, any>,
): void {
  for (const stmt of stmts) {
    if (stmt.kind === 'assign') {
      const val = evalExpr(stmt.value, readState, env, readState);
      const pubName = STATE_INTERNAL_TO_PUBLIC.get(stmt.target.name) ?? stmt.target.name;
      if (stmt.target.kind === 'var') {
        writeState[pubName] = cloneValue(val);
      } else if (stmt.target.kind === 'index') {
        const idx = evalExpr(stmt.target.index, readState, env, readState);
        if (Array.isArray(writeState[pubName])) {
          writeState[pubName][idx] = cloneValue(val);
        } else {
          writeState[pubName][String(idx)] = cloneValue(val);
        }
      }
    } else if (stmt.kind === 'if') {
      const cond = evalBoolWithBindings(stmt.condition, readState, env, readState);
      if (cond.value) execStmts(stmt.then, readState, writeState, cond.env);
      else execStmts(stmt.else, readState, writeState, env);
    } else if (stmt.kind === 'forall') {
      for (const v of domainValues(stmt.binder.type)) {
        execStmts(stmt.statements, readState, writeState, { ...env, [stmt.binder.name]: v });
      }
    }
  }
}

export function initKernelState(): Record<string, unknown> {
  const st: Record<string, any> = {};
  for (const decl of KERNEL_MODEL.state) st[decl.name] = defaultValue(decl.type);
  execStmts(KERNEL_MODEL.init, st, st, {});
  const ordered: Record<string, unknown> = {};
  for (const k of KERNEL_MODEL.publicStateOrder) ordered[k] = st[k];
  return ordered;
}

function evalInvariants(state: Record<string, unknown>): string[] {
  const failed: string[] = [];
  for (const inv of KERNEL_MODEL.properties.invariants) {
    if (!evalExpr(inv.expression, state, {}, state)) failed.push(inv.name);
  }
  return failed;
}

function evalTransitions(
  preState: Record<string, unknown>,
  postState: Record<string, unknown>,
): string[] {
  const failed: string[] = [];
  for (const tr of KERNEL_MODEL.properties.transitions) {
    if (!evalExpr(tr.expression, postState, {}, preState)) failed.push(tr.name);
  }
  return failed;
}

function matchedReachables(state: Record<string, unknown>): string[] {
  const hit: string[] = [];
  for (const prop of KERNEL_MODEL.properties.reachables) {
    if (evalExpr(prop.expression, state, {}, state)) hit.push(prop.name);
  }
  return hit;
}

export interface KernelStepPrediction {
  readonly ok: boolean;
  readonly kind: string | null;
  readonly failedGuardIndex: number | undefined;
  readonly preState: Record<string, unknown>;
  readonly postState: Record<string, unknown>;
  readonly env: Record<string, unknown>;
  readonly ensuresCount: number;
  readonly reachables: readonly string[];
}

export function stepKernelModel(
  preState: Record<string, unknown>,
  actionName: string,
  params: Record<string, unknown>,
): KernelStepPrediction {
  const action = ACTIONS_BY_PUBLIC.get(actionName);
  if (!action) throw new Error(\`Unknown action: \${actionName}\`);

  let env: Record<string, any> = {};
  for (const p of action.parameters) env[p.name] = params[p.name];

  let reqIndex = 0;
  for (const g of action.guards) {
    if (g.kind === 'let') {
      env = { ...env, [g.name]: evalExpr(g.value, preState, env, preState) };
    } else {
      const res = evalBoolWithBindings(g.expression, preState, env, preState);
      if (!res.value) {
        return {
          ok: false,
          kind: 'requires_failed',
          failedGuardIndex: reqIndex,
          preState,
          postState: cloneValue(preState),
          env,
          ensuresCount: 0,
          reachables: matchedReachables(preState),
        };
      }
      env = res.env;
      reqIndex += 1;
    }
  }

  for (const l of action.lets) {
    if (!Object.prototype.hasOwnProperty.call(env, l.name)) {
      env = { ...env, [l.name]: evalExpr(l.value, preState, env, preState) };
    }
  }

  for (const po of action.partialOperations ?? []) {
    if (evalExpr(po.failureCondition, preState, env, preState)) {
      return {
        ok: false,
        kind: 'partial_operation_failed',
        failedGuardIndex: undefined,
        preState,
        postState: cloneValue(preState),
        env,
        ensuresCount: 0,
        reachables: matchedReachables(preState),
      };
    }
  }

  const postState = cloneValue(preState);
  execStmts(action.updates, preState, postState, env);

  return {
    ok: true,
    kind: null,
    failedGuardIndex: undefined,
    preState,
    postState,
    env,
    ensuresCount: action.ensures.length,
    reachables: matchedReachables(postState),
  };
}

export interface KernelHistoryPrediction {
  readonly initialState: Record<string, unknown>;
  readonly steps: readonly KernelStepPrediction[];
  readonly reached: ReadonlySet<string>;
}

export function runKernelHistory(history: SpecHistory): KernelHistoryPrediction {
  const initialState = initKernelState();
  const reached = new Set<string>();
  for (const r of matchedReachables(initialState)) reached.add(\`reachable:\${r}\`);

  let cur = initialState;
  const steps: KernelStepPrediction[] = [];
  for (const st of history) {
    const pred = stepKernelModel(cur, st.action, st.params as Record<string, unknown>);
    if (pred.ok) {
      reached.add(\`action:\${st.action}:enabled\`);
    } else {
      reached.add(\`action:\${st.action}:rejected\`);
      if (pred.failedGuardIndex !== undefined) {
        reached.add(\`guard:\${st.action}:\${pred.failedGuardIndex}:failed\`);
      }
    }
    for (const r of pred.reachables) reached.add(\`reachable:\${r}\`);
    steps.push(pred);
    cur = pred.postState;
  }
  return { initialState, steps, reached };
}`
