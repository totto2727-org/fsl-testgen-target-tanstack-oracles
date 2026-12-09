export const LEVEL2_DRIVER_AND_CHECK = `    driver: (history, observe) => {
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

      for (let i = 0; i < history.length; i += 1) {
        const st = history[i]!;
        let resObs: unknown;
        let stateObs: unknown;
        let failed = false;
        try {
          const rawRes = adapter.step(st.action, st.params as Record<string, unknown>);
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
    },
    check: (history, observations: readonly Observation[], expected): Verdict => {
      const byCheckpoint = new Map<string, unknown>();
      for (const obs of observations) {
        byCheckpoint.set(obs.checkpoint, obs.value);
      }

      // 1. Initial state
      const initVal = byCheckpoint.get('init');
      if (initVal === undefined) {
        return violation('init', 'missing initial state observation', 'initial state conformance');
      }
      if (isThrownRecord(initVal)) {
        return violation(
          'init',
          \`unexpected throw during init: \${initVal.name}: \${initVal.message}\`,
          'no unexpected throw',
        );
      }
      const initDiff = differs(
        'init',
        'initial state conformance',
        initVal,
        expected.initialState,
        'observed initial state differs from FSL Kernel init',
      );
      if (initDiff) return initDiff;

      const initInvFailed = evalInvariants(initVal as Record<string, unknown>);
      if (initInvFailed.length > 0) {
        return violation(
          'init',
          \`initial state violated invariant(s): \${initInvFailed.join(', ')}\`,
          'state invariant',
        );
      }

      let prevObservedState = initVal as Record<string, unknown>;

      // 2. Chronological step verification
      for (let i = 0; i < history.length; i += 1) {
        const st = history[i]!;
        const pred = expected.steps[i]!;
        const resKey = \`step:\${i}:result\`;
        const stateKey = \`step:\${i}:state\`;

        const resVal = byCheckpoint.get(resKey);
        if (resVal === undefined) {
          return violation(resKey, \`missing observation for step \${i}\`, 'state transition conformance');
        }
        if (isThrownRecord(resVal)) {
          return violation(
            resKey,
            \`unexpected throw during step \${i} (\${st.action}): \${resVal.name}: \${resVal.message}\`,
            'no unexpected throw',
          );
        }

        if (pred.ok) {
          const resErr = checkEnabledStepResult(resKey, resVal, allowVoidStepOk);
          if (resErr) return resErr;
        } else {
          const rejErr = checkRejectedStepResult(
            resKey,
            resVal,
            pred.kind,
            strictRejectionKind,
          );
          if (rejErr) return rejErr;
        }

        const stVal = byCheckpoint.get(stateKey);
        if (stVal === undefined) {
          return violation(stateKey, \`missing state observation after step \${i}\`, 'state transition conformance');
        }

        if (pred.ok) {
          const stDiff = differs(
            stateKey,
            'state transition conformance',
            stVal,
            pred.postState,
            \`observed state after enabled step \${i} (\${st.action}) differs from FSL Kernel post-state\`,
          );
          if (stDiff) return stDiff;

          // Verify action ensures and spec invariants/transitions on observed post-state
          const obsPost = stVal as Record<string, unknown>;
          const actionDecl = ACTIONS_BY_PUBLIC.get(st.action);
          if (actionDecl) {
            for (let ei = 0; ei < actionDecl.ensures.length; ei += 1) {
              if (!evalExpr(actionDecl.ensures[ei], obsPost, pred.env, prevObservedState)) {
                return violation(
                  stateKey,
                  \`observed state after step \${i} (\${st.action}) violated ensures[\${ei}]\`,
                  'action postcondition',
                );
              }
            }
          }
          const invFailed = evalInvariants(obsPost);
          if (invFailed.length > 0) {
            return violation(
              stateKey,
              \`observed state after step \${i} (\${st.action}) violated invariant(s): \${invFailed.join(', ')}\`,
              'state invariant',
            );
          }
          const trFailed = evalTransitions(prevObservedState, obsPost);
          if (trFailed.length > 0) {
            return violation(
              stateKey,
              \`observed transition at step \${i} (\${st.action}) violated transition property(ies): \${trFailed.join(', ')}\`,
              'transition property',
            );
          }
        } else {
          const rbDiff = differs(
            stateKey,
            'rollback on rejection',
            stVal,
            pred.postState,
            \`state mutated after rejected step \${i} (\${st.action})\`,
          );
          if (rbDiff) return rbDiff;
        }

        prevObservedState = stVal as Record<string, unknown>;
      }

      return pass;
    },`
