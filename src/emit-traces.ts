import { Array, Option, Predicate } from 'effect'

import {
  COMMON_RUNTIME_HELPERS,
  emitCommonHeader,
  escapedSourceName,
  toPascalIdent,
  toSnakeStem,
} from './emit-common.ts'
import type { TestgenInput } from './kernel-types.ts'
import type { OrderedObject } from './ordered-json.ts'
import { getOrderedField, isOrderedObject, stringifyOrdered } from './ordered-json.ts'

const TRACES_DRIVER_AND_CHECK = `    driver: (history, observe) => {
      if (!config.makeAdapter) {
        throw new UnwiredAdapterError(ADAPTER_NOT_WIRED);
      }
      let adapter: Adapter;
      let initObs: unknown;
      try {
        adapter = config.makeAdapter();
        adapter.reset();
        initObs = adapter.observe();
      } catch (err) {
        observe('init', toThrownRecord(err));
        return;
      }
      observe('init', initObs);

      for (let i = 0; i < history.steps.length; i += 1) {
        const st = history.steps[i]!;
        let resObs: unknown;
        let stateObs: unknown;
        let failed = false;
        try {
          const rawRes = adapter.step(st.action, st.params);
          resObs = normalizeStepResult(rawRes);
          stateObs = adapter.observe();
        } catch (err) {
          resObs = toThrownRecord(err);
          failed = true;
        }
        observe(\`step:\${i}:result\`, resObs);
        if (failed) return;
        observe(\`step:\${i}:state\`, stateObs);
      }

      if (history.forbiddenStep !== null) {
        let resObs: unknown;
        let stateObs: unknown;
        let failed = false;
        try {
          const rawRes = adapter.step(
            history.forbiddenStep.action,
            history.forbiddenStep.params,
          );
          resObs = normalizeStepResult(rawRes);
          stateObs = adapter.observe();
        } catch (err) {
          resObs = toThrownRecord(err);
          failed = true;
        }
        observe('forbidden:result', resObs);
        if (failed) return;
        observe('forbidden:state', stateObs);
      }
    },
    check: (history, observations: readonly Observation[]): Verdict => {
      const byCheckpoint = new Map<string, unknown>();
      for (const obs of observations) {
        byCheckpoint.set(obs.checkpoint, obs.value);
      }

      const initVal = byCheckpoint.get('init');
      if (initVal === undefined) {
        return violation('init', 'missing initial state observation', 'state conformance');
      }
      if (isThrownRecord(initVal)) {
        return violation(
          'init',
          \`unexpected throw during init: \${initVal.name}: \${initVal.message}\`,
          'no unexpected throw',
        );
      }
      if (history.kind === 'walk' || history.steps.length === 0) {
        if (!matchesPartial(initVal, history.initialState)) {
          return violation(
            'init',
            'observed initial state differs from FSL spec initial state',
            'state conformance',
            { actual: initVal, expected: history.initialState },
          );
        }
      }

      let lastObservedState: unknown = initVal;

      for (let i = 0; i < history.steps.length; i += 1) {
        const resKey = \`step:\${i}:result\`;
        const stateKey = \`step:\${i}:state\`;
        const resVal = byCheckpoint.get(resKey);
        if (resVal === undefined) {
          return violation(resKey, \`missing observation for step \${i}\`, 'state conformance');
        }
        if (isThrownRecord(resVal)) {
          return violation(
            resKey,
            \`unexpected throw during step \${i} (\${history.steps[i]!.action}): \${resVal.name}: \${resVal.message}\`,
            'no unexpected throw',
          );
        }
        const resErr = checkEnabledStepResult(resKey, resVal, allowVoidStepOk);
        if (resErr) return resErr;

        const stVal = byCheckpoint.get(stateKey);
        if (stVal === undefined) {
          return violation(stateKey, \`missing state observation after step \${i}\`, 'state conformance');
        }
        const expectedState = history.expectedStates[i]!;
        if (!matchesPartial(stVal, expectedState)) {
          return violation(
            stateKey,
            \`observed state after step \${i} (\${history.steps[i]!.action}) differs from FSL expected state\`,
            'state conformance',
            { actual: stVal, expected: expectedState },
          );
        }
        lastObservedState = stVal;
      }

      if (history.forbiddenStep !== null) {
        const resVal = byCheckpoint.get('forbidden:result');
        if (resVal === undefined) {
          return violation('forbidden:result', 'missing observation for forbidden step', 'guard rejection');
        }
        if (isThrownRecord(resVal)) {
          return violation(
            'forbidden:result',
            \`unexpected throw during forbidden step (\${history.forbiddenStep.action}): \${resVal.name}: \${resVal.message}\`,
            'no unexpected throw',
          );
        }
        const rejErr = checkRejectedStepResult(
          'forbidden:result',
          resVal,
          history.rejectedBy,
          strictRejectionKind,
        );
        if (rejErr) return rejErr;

        const stVal = byCheckpoint.get('forbidden:state');
        if (stVal === undefined) {
          return violation('forbidden:state', 'missing state observation after forbidden step', 'forbidden rollback');
        }
        const rollbackErr = differs(
          'forbidden:state',
          'forbidden rollback',
          stVal,
          lastObservedState,
          'state mutated after a rejected forbidden step',
        );
        if (rollbackErr) return rollbackErr;
      }

      return pass;
    },`

const buildWalkLiteral = (rawWalk: OrderedObject): string => {
  const rawWalkInitial = getOrderedField(rawWalk, 'initial')
  const rawWalkStepsRaw = getOrderedField(rawWalk, 'steps')
  const rawWalkSteps = Array.isArray(rawWalkStepsRaw) ? rawWalkStepsRaw : []
  const walkStepsArray = rawWalkSteps.map((stepObj) => {
    const act = isOrderedObject(stepObj) ? stringifyOrdered(getOrderedField(stepObj, 'action')) : '""'
    const params = isOrderedObject(stepObj) ? stringifyOrdered(getOrderedField(stepObj, 'params')) : '{}'
    return `{ action: ${act}, params: ${params} }`
  })
  const walkExpectedArray = rawWalkSteps.map((stepObj) =>
    isOrderedObject(stepObj) ? stringifyOrdered(getOrderedField(stepObj, 'expected')) : '{}',
  )
  return `  { kind: 'walk', label: 'walk: baked_trace', scenarioKind: 'walk', initialState: ${stringifyOrdered(rawWalkInitial)}, steps: [${walkStepsArray.join(', ')}], expectedStates: [${walkExpectedArray.join(', ')}], forbiddenStep: null, rejectedBy: null }`
}

const buildScenarioHistoryLiterals = (
  rawScenarios: unknown[],
  plainInput: TestgenInput,
): { literals: string[]; measuredKinds: string[]; firstForbiddenIdx: Option.Option<number> } => {
  const measuredSet = new Set<string>()
  const literals = rawScenarios.map((rawScenario, idx) => {
    const plainSc = plainInput.scenarios[idx]
    const scKind = plainSc?.kind ?? 'scenario'
    measuredSet.add(`scenario_kind:${scKind}`)
    const label = `scenario[${idx}]: ${plainSc?.name ?? ''}`
    const hasForbidden = plainSc?.kind === 'forbidden' && Predicate.isNotNullish(plainSc.forbidden_step)
    const orderedSc = isOrderedObject(rawScenario) ? rawScenario : undefined
    const stepsLit = Predicate.isNotNullish(orderedSc) ? stringifyOrdered(getOrderedField(orderedSc, 'steps')) : '[]'
    const expStatesLit = Predicate.isNotNullish(orderedSc)
      ? stringifyOrdered(getOrderedField(orderedSc, 'expected_states'))
      : '[]'
    const initLit = Predicate.isNotNullish(orderedSc)
      ? stringifyOrdered(getOrderedField(orderedSc, 'initial_state'))
      : '{}'
    const forbStepLit =
      hasForbidden && Predicate.isNotNullish(orderedSc)
        ? stringifyOrdered(getOrderedField(orderedSc, 'forbidden_step'))
        : 'null'
    const rejBy = Predicate.isNotNullish(plainSc) ? plainSc.rejected_by : undefined
    const rejByLit = hasForbidden && Predicate.isNotNullish(rejBy) ? JSON.stringify(rejBy) : 'null'
    return `  { kind: 'scenario', label: ${JSON.stringify(label)}, scenarioKind: ${JSON.stringify(scKind)}, initialState: ${initLit}, steps: ${stepsLit}, expectedStates: ${expStatesLit}, forbiddenStep: ${forbStepLit}, rejectedBy: ${rejByLit} }`
  })
  const firstForbiddenIdx = Array.findFirstIndex(
    plainInput.scenarios,
    (sc) => sc.kind === 'forbidden' && Predicate.isNotNullish(sc.forbidden_step),
  )
  return {
    firstForbiddenIdx,
    literals,
    measuredKinds: [...measuredSet].toSorted(),
  }
}

const buildTracesCalibrations = (
  plainInput: TestgenInput,
  walkIdx: number,
  firstForbiddenIdx: Option.Option<number>,
): string[] => {
  const snippets: string[] = []
  if (Array.isArrayNonEmpty(plainInput.state)) {
    const [stateKey] = plainInput.state
    snippets.push(`    {
      name: 'detects corrupted initial state',
      law: 'state conformance',
      history: { enumerated: ${walkIdx} },
      corrupt: (trace) =>
        trace.map((obs) =>
          obs.checkpoint === 'init' && isPlainObject(obs.value)
            ? { ...obs, value: { ...obs.value, ${JSON.stringify(stateKey)}: '__FSL_CORRUPTED__' } }
            : obs,
        ),
    }`)
  }
  if (Option.isSome(firstForbiddenIdx)) {
    snippets.push(`    {
      name: 'detects accepted forbidden step',
      law: 'guard rejection',
      history: { enumerated: ${firstForbiddenIdx.value} },
      corrupt: (trace) =>
        trace.map((obs) =>
          obs.checkpoint === 'forbidden:result'
            ? { ...obs, value: { ok: true } }
            : obs,
        ),
    }`)
  }
  return snippets
}

export const emitTracesLibrary = (rawInput: OrderedObject, plainInput: TestgenInput): string => {
  const pascal = toPascalIdent(plainInput.spec)
  const fnName = `register${pascal}Oracle`
  const defaultId = `fsl:${toSnakeStem(plainInput.spec)}:traces`
  const escSrc = escapedSourceName(plainInput.source.name)

  const rawScenariosField = getOrderedField(rawInput, 'scenarios')
  const rawScenarios = Array.isArray(rawScenariosField) ? rawScenariosField : []
  const rawWalkField = getOrderedField(rawInput, 'walk')
  const { firstForbiddenIdx, literals, measuredKinds } = buildScenarioHistoryLiterals(rawScenarios, plainInput)

  const walkIdx = literals.length
  const walkLit = isOrderedObject(rawWalkField) ? buildWalkLiteral(rawWalkField) : ''
  const historyLiterals = [...literals, walkLit]
  const calibrationSnippets = buildTracesCalibrations(plainInput, walkIdx, firstForbiddenIdx)
  const measuredArr = measuredKinds.map((kind) => JSON.stringify(kind))

  return `${emitCommonHeader(plainInput, 'Traces-Only: EnumeratedHistories')}

import {
  differs,
  oracleProperty,
  pass,
  violation,
  type Calibration,
  type Observation,
  type Verdict,
} from '@tanstack/oracles';

${COMMON_RUNTIME_HELPERS}

export interface TraceStep {
  readonly action: string;
  readonly params: Record<string, unknown>;
}

export interface TraceHistory {
  readonly kind: 'scenario' | 'walk';
  readonly label: string;
  readonly scenarioKind: string;
  readonly initialState: Record<string, unknown>;
  readonly steps: readonly TraceStep[];
  readonly expectedStates: readonly Record<string, unknown>[];
  readonly forbiddenStep: TraceStep | null;
  readonly rejectedBy: string | null;
}

export const ENUMERATED_HISTORIES: readonly TraceHistory[] = [
${historyLiterals.join(',\n')},
];

export function ${fnName}(config: RegisterOracleConfig = {}): void {
  const allowVoidStepOk = config.allowVoidStepOk ?? false;
  const strictRejectionKind = config.strictRejectionKind ?? true;
  const id = config.id ?? ${JSON.stringify(defaultId)};

  const calibrations: readonly Calibration<TraceHistory, TraceHistory>[] = [
${calibrationSnippets.join(',\n')}
  ];

  oracleProperty({
    id,
    owns: config.owns,
    work: config.work,
    timeout: config.timeout,
    law: {
      statement:
        'For every FSL scenario and baked conformance walk of ${plainInput.spec}, the implementation starts in the spec initial state, accepts enabled steps with matching projected states, and rejects forbidden steps without mutating state.',
      authority:
        'FSL testgen-input.v1 (${escSrc}, digest ${plainInput.source.digest}, dialect ${plainInput.dialect}, fslc ${plainInput.fslc_version})',
      limits:
        'Traces-only mode checks only the enumerated FSL scenarios and the single baked random walk; it does not explore unbaked step sequences or guard-failing inputs beyond declared forbidden scenarios.',
    },
    histories: {
      enumerated: ENUMERATED_HISTORIES,
      states: ['walk'],
      measured: [${measuredArr.join(', ')}],
    },
    label: (history) => history.label,
    model: (history) => history,
    reached: (history, trace) => {
      if (trace.length === 0) return [];
      return history.kind === 'walk'
        ? ['walk']
        : [\`scenario_kind:\${history.scenarioKind}\`];
    },
${TRACES_DRIVER_AND_CHECK}
    calibrations,
  });
}
`
}
