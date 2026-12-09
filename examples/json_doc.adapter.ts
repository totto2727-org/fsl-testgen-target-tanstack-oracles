import {
  applyJsonPatch,
  deepEqualJson,
  getByPointer,
  isJsonObject,
  JsonPatchError,
  parseJson,
  stringifyJson,
  type JsonPatchOp,
  type JsonValue,
} from './json-doc.ts';
import type {
  Adapter,
  StepResult,
} from './generated/level2/json_document.fsl-lib.ts';

type PrimVal = 'PNull' | 'PFalse' | 'PTrue' | 'PNum' | 'PStr';
type SlotVal = 'Missing' | 'VNull' | 'VFalse' | 'VTrue' | 'VNum' | 'VStr' | '__CORRUPTED__';

const NUM_SAMPLE = -42.5;
const STR_SAMPLE = 'a"b\\c\nd\re\tf';
const ESCAPED_B_POINTER = '/a~1b~0c';

function toConcretePrim(v: PrimVal): JsonValue {
  switch (v) {
    case 'PNull':
      return null;
    case 'PFalse':
      return false;
    case 'PTrue':
      return true;
    case 'PNum':
      return NUM_SAMPLE;
    case 'PStr':
      return STR_SAMPLE;
  }
}

function projectSlot(val: JsonValue | undefined): SlotVal {
  if (val === undefined) return 'Missing';
  if (val === null) return 'VNull';
  if (val === false) return 'VFalse';
  if (val === true) return 'VTrue';
  if (val === NUM_SAMPLE) return 'VNum';
  if (val === STR_SAMPLE) return 'VStr';
  return '__CORRUPTED__';
}

export function createJsonDocAdapter(): Adapter {
  let doc: JsonValue = {};

  const runPatch = (ops: readonly JsonPatchOp[]): StepResult => {
    try {
      doc = applyJsonPatch(doc, ops);
      return { ok: true };
    } catch (err) {
      if (err instanceof JsonPatchError) {
        return { ok: false, kind: 'requires_failed' };
      }
      throw err;
    }
  };

  return {
    reset() {
      doc = {};
    },
    step(action: string, params: Record<string, unknown>): StepResult {
      switch (action) {
        case 'add_a':
          return runPatch([
            { op: 'add', path: '/a', value: toConcretePrim(params.v as PrimVal) },
          ]);
        case 'replace_a':
          return runPatch([
            { op: 'replace', path: '/a', value: toConcretePrim(params.v as PrimVal) },
          ]);
        case 'remove_a':
          return runPatch([{ op: 'remove', path: '/a' }]);
        case 'move_a_to_b':
          return runPatch([{ op: 'move', from: '/a', path: ESCAPED_B_POINTER }]);
        case 'init_nested': {
          if (getByPointer(doc, '/nested') !== undefined) {
            return { ok: false, kind: 'requires_failed' };
          }
          return runPatch([{ op: 'add', path: '/nested', value: {} }]);
        }
        case 'remove_nested':
          return runPatch([{ op: 'remove', path: '/nested' }]);
        case 'add_nested_x':
          return runPatch([
            {
              op: 'add',
              path: '/nested/x',
              value: toConcretePrim(params.v as PrimVal),
            },
          ]);
        case 'replace_nested_x':
          return runPatch([
            {
              op: 'replace',
              path: '/nested/x',
              value: toConcretePrim(params.v as PrimVal),
            },
          ]);
        case 'init_arr': {
          if (getByPointer(doc, '/items') !== undefined) {
            return { ok: false, kind: 'requires_failed' };
          }
          return runPatch([{ op: 'add', path: '/items', value: [] }]);
        }
        case 'arr_append': {
          const curArr = getByPointer(doc, '/items');
          if (Array.isArray(curArr) && curArr.length >= 3) {
            return { ok: false, kind: 'requires_failed' };
          }
          return runPatch([
            {
              op: 'add',
              path: '/items/-',
              value: toConcretePrim(params.v as PrimVal),
            },
          ]);
        }
        case 'arr_replace': {
          const idx = params.idx as number;
          return runPatch([
            {
              op: 'replace',
              path: `/items/${idx}`,
              value: toConcretePrim(params.v as PrimVal),
            },
          ]);
        }
        case 'arr_remove': {
          const idx = params.idx as number;
          return runPatch([{ op: 'remove', path: `/items/${idx}` }]);
        }
        case 'atomic_batch_set': {
          const val = toConcretePrim(params.v as PrimVal);
          // Two-step atomic batch: step 1 (/a) always succeeds on its own,
          // so if step 2 (/nested/x) fails, applyJsonPatch MUST roll back /a.
          return runPatch([
            { op: 'add', path: '/a', value: val },
            { op: 'replace', path: '/nested/x', value: val },
          ]);
        }
        default:
          throw new Error(`Unknown JsonDocument action: ${action}`);
      }
    },
    observe(): Record<string, unknown> {
      const aVal = getByPointer(doc, '/a');
      const bVal = getByPointer(doc, ESCAPED_B_POINTER);
      const nestedVal = getByPointer(doc, '/nested');
      const nestedExists = nestedVal !== undefined && isJsonObject(nestedVal);
      const nestedXVal = nestedExists ? getByPointer(doc, '/nested/x') : undefined;

      const itemsVal = getByPointer(doc, '/items');
      const arrExists = Array.isArray(itemsVal);
      const arrLen = arrExists ? itemsVal.length : 0;
      const arr: Record<string, SlotVal> = {
        '0': arrExists ? projectSlot(getByPointer(doc, '/items/0')) : 'Missing',
        '1': arrExists ? projectSlot(getByPointer(doc, '/items/1')) : 'Missing',
        '2': arrExists ? projectSlot(getByPointer(doc, '/items/2')) : 'Missing',
      };

      let roundtripOk = false;
      try {
        const serialized = stringifyJson(doc);
        const reparsed = parseJson(serialized);
        const reparsedPadded = parseJson(` \n\r\t${serialized}\t\r\n `);
        roundtripOk =
          deepEqualJson(reparsed, doc) && deepEqualJson(reparsedPadded, doc);
      } catch {
        roundtripOk = false;
      }

      return {
        a: projectSlot(aVal),
        b: projectSlot(bVal),
        nested_exists: nestedExists,
        nested_x: projectSlot(nestedXVal),
        arr_exists: arrExists,
        arr_len: arrLen,
        arr,
        roundtrip_ok: roundtripOk,
      };
    },
  };
}
