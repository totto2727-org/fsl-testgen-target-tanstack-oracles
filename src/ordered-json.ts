import { Array, Effect, Predicate, Schema, String } from 'effect'

import { PluginError } from './errors.ts'

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER)
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER)
const SPACE_CODE = 32
const TAB_CODE = 9
const LF_CODE = 10
const CR_CODE = 13
const ESCAPE_STEP = 2
const CHAR_STEP = 1
const TRUE_LEN = 4
const FALSE_LEN = 5
const NULL_LEN = 4
const ZERO = 0
const NEG_ZERO = -0

const JSON_NULL: unknown = JSON.parse('null')

export interface UnsafeIntegerFinding {
  path: string
  lexeme: string
}

const OrderedEntrySchema = Schema.mutable(Schema.Tuple([Schema.String, Schema.Unknown]))
const OrderedObjectSchema = Schema.Struct({
  entries: Schema.mutable(Schema.Array(OrderedEntrySchema)),
  kind: Schema.Literal('OrderedObject'),
})

export interface OrderedObject {
  kind: 'OrderedObject'
  entries: [string, unknown][]
}

export interface ParsedOrderedJson {
  value: unknown
  unsafeIntegers: UnsafeIntegerFinding[]
}

export const makeOrderedObject = (entries: [string, unknown][]): OrderedObject => ({
  entries,
  kind: 'OrderedObject',
})

export const isOrderedObject = Schema.is(OrderedObjectSchema)

export const getOrderedField = (obj: OrderedObject, key: string): unknown => {
  const found = obj.entries.find(([entryKey]) => entryKey === key)
  return Predicate.isNotNullish(found) ? found[1] : undefined
}

export const hasOrderedField = (obj: OrderedObject, key: string): boolean =>
  obj.entries.some(([entryKey]) => entryKey === key)

interface ParseCursor {
  text: string
  index: number
  unsafeIntegers: UnsafeIntegerFinding[]
}

interface ParseStep<A> {
  cursor: ParseCursor
  value: A
}

type ValueParser = (cursor: ParseCursor, path: string) => Effect.Effect<ParseStep<unknown>, PluginError>

const isWhitespaceCode = (code: number | undefined): boolean =>
  code === SPACE_CODE || code === TAB_CODE || code === LF_CODE || code === CR_CODE

const skipWs = (cursor: ParseCursor): ParseCursor => {
  const nextIndex = (idx: number): number => {
    if (idx >= cursor.text.length) {
      return idx
    }
    const code = cursor.text.codePointAt(idx)
    return isWhitespaceCode(code) ? nextIndex(idx + CHAR_STEP) : idx
  }
  return { ...cursor, index: nextIndex(cursor.index) }
}

const scanStringEnd = (text: string, idx: number, start: number): Effect.Effect<number, PluginError> => {
  if (idx >= text.length) {
    return Effect.fail(
      new PluginError({ kind: 'OrderedJson', message: `Unterminated string at offset ${start}`, offset: start }),
    )
  }
  const ch = text[idx]
  if (ch === '\\') {
    return scanStringEnd(text, idx + ESCAPE_STEP, start)
  }
  if (ch === '"') {
    return Effect.succeed(idx + CHAR_STEP)
  }
  return scanStringEnd(text, idx + CHAR_STEP, start)
}

const parseRawJson = (raw: string, offset: number): Effect.Effect<unknown, PluginError> =>
  Effect.try({
    catch: (cause) =>
      new PluginError({
        kind: 'OrderedJson',
        message: `Invalid JSON literal at offset ${offset}: ${globalThis.String(cause)}`,
        offset,
      }),
    try: (): unknown => JSON.parse(raw),
  })

const parseString = (cursor: ParseCursor): Effect.Effect<ParseStep<string>, PluginError> =>
  Effect.gen(function* () {
    const start = cursor.index
    if (cursor.text[start] !== '"') {
      return yield* new PluginError({
        kind: 'OrderedJson',
        message: `Expected '"' at offset ${start}`,
        offset: start,
      })
    }
    const end = yield* scanStringEnd(cursor.text, start + CHAR_STEP, start)
    const parsed = yield* parseRawJson(cursor.text.slice(start, end), start)
    if (!Predicate.isString(parsed)) {
      return yield* new PluginError({
        kind: 'OrderedJson',
        message: `Expected string literal at offset ${start}`,
        offset: start,
      })
    }
    return { cursor: { ...cursor, index: end }, value: parsed }
  })

const scanDigits = (text: string, idx: number): number => {
  if (idx >= text.length) {
    return idx
  }
  const ch = text[idx]
  if (Predicate.isNotNullish(ch) && ch >= '0' && ch <= '9') {
    return scanDigits(text, idx + CHAR_STEP)
  }
  return idx
}

const scanNumberEnd = (text: string, start: number): { end: number; isFloat: boolean } => {
  const afterSign = text[start] === '-' ? start + CHAR_STEP : start
  const afterInt = scanDigits(text, afterSign)
  const hasDot = text[afterInt] === '.'
  const afterFrac = hasDot ? scanDigits(text, afterInt + CHAR_STEP) : afterInt
  const expChar = text[afterFrac]
  const hasExp = expChar === 'e' || expChar === 'E'
  if (!hasExp) {
    return { end: afterFrac, isFloat: hasDot }
  }
  const expSignChar = text[afterFrac + CHAR_STEP]
  const expStart = expSignChar === '+' || expSignChar === '-' ? afterFrac + ESCAPE_STEP : afterFrac + CHAR_STEP
  return { end: scanDigits(text, expStart), isFloat: true }
}

const parseNumber = (cursor: ParseCursor, path: string): Effect.Effect<ParseStep<number>, PluginError> =>
  Effect.gen(function* () {
    const start = cursor.index
    const { end, isFloat } = scanNumberEnd(cursor.text, start)
    const lexeme = cursor.text.slice(start, end)
    const nextUnsafe = isFloat
      ? cursor.unsafeIntegers
      : (() => {
          const big = BigInt(lexeme)
          const isUnsafe = big < MIN_SAFE_BIGINT || big > MAX_SAFE_BIGINT
          return isUnsafe
            ? [...cursor.unsafeIntegers, { lexeme, path: String.isEmpty(path) ? '$' : path }]
            : cursor.unsafeIntegers
        })()
    const parsed = yield* parseRawJson(lexeme, start)
    if (!Predicate.isNumber(parsed)) {
      return yield* new PluginError({
        kind: 'OrderedJson',
        message: `Expected number literal at offset ${start}`,
        offset: start,
      })
    }
    return {
      cursor: { ...cursor, index: end, unsafeIntegers: nextUnsafe },
      value: Object.is(parsed, NEG_ZERO) ? ZERO : parsed,
    }
  })

interface ObjectParseState {
  cursor: ParseCursor
  path: string
  acc: [string, unknown][]
  parseVal: ValueParser
}

const parseObjectEntries = (state: ObjectParseState): Effect.Effect<ParseStep<OrderedObject>, PluginError> =>
  Effect.gen(function* () {
    const afterWs = skipWs(state.cursor)
    const keyStep = yield* parseString(afterWs)
    const afterKey = skipWs(keyStep.cursor)
    if (afterKey.text[afterKey.index] !== ':') {
      return yield* new PluginError({
        kind: 'OrderedJson',
        message: `Expected ':' at offset ${afterKey.index}`,
        offset: afterKey.index,
      })
    }
    const childPath = String.isEmpty(state.path) ? keyStep.value : `${state.path}.${keyStep.value}`
    const valStep = yield* state.parseVal({ ...afterKey, index: afterKey.index + CHAR_STEP }, childPath)
    const afterVal = skipWs(valStep.cursor)
    const nextAcc: [string, unknown][] = [...state.acc, [keyStep.value, valStep.value]]
    const sep = afterVal.text[afterVal.index]
    if (sep === ',') {
      return yield* parseObjectEntries({
        acc: nextAcc,
        cursor: { ...afterVal, index: afterVal.index + CHAR_STEP },
        parseVal: state.parseVal,
        path: state.path,
      })
    }
    if (sep === '}') {
      return { cursor: { ...afterVal, index: afterVal.index + CHAR_STEP }, value: makeOrderedObject(nextAcc) }
    }
    return yield* new PluginError({
      kind: 'OrderedJson',
      message: `Expected ',' or '}' at offset ${afterVal.index}`,
      offset: afterVal.index,
    })
  })

interface ArrayParseState {
  cursor: ParseCursor
  path: string
  idx: number
  acc: unknown[]
  parseVal: ValueParser
}

const parseArrayItems = (state: ArrayParseState): Effect.Effect<ParseStep<unknown[]>, PluginError> =>
  Effect.gen(function* () {
    const valStep = yield* state.parseVal(state.cursor, `${state.path}[${state.idx}]`)
    const afterVal = skipWs(valStep.cursor)
    const nextAcc = [...state.acc, valStep.value]
    const sep = afterVal.text[afterVal.index]
    if (sep === ',') {
      return yield* parseArrayItems({
        acc: nextAcc,
        cursor: { ...afterVal, index: afterVal.index + CHAR_STEP },
        idx: state.idx + CHAR_STEP,
        parseVal: state.parseVal,
        path: state.path,
      })
    }
    if (sep === ']') {
      return { cursor: { ...afterVal, index: afterVal.index + CHAR_STEP }, value: nextAcc }
    }
    return yield* new PluginError({
      kind: 'OrderedJson',
      message: `Expected ',' or ']' at offset ${afterVal.index}`,
      offset: afterVal.index,
    })
  })

const parseKeyword = (cursor: ParseCursor, ch: string): Effect.Effect<ParseStep<unknown>, PluginError> => {
  if (ch === 't' && cursor.text.startsWith('true', cursor.index)) {
    return Effect.succeed({ cursor: { ...cursor, index: cursor.index + TRUE_LEN }, value: true })
  }
  if (ch === 'f' && cursor.text.startsWith('false', cursor.index)) {
    return Effect.succeed({ cursor: { ...cursor, index: cursor.index + FALSE_LEN }, value: false })
  }
  if (ch === 'n' && cursor.text.startsWith('null', cursor.index)) {
    return Effect.succeed({ cursor: { ...cursor, index: cursor.index + NULL_LEN }, value: JSON_NULL })
  }
  return Effect.fail(
    new PluginError({
      kind: 'OrderedJson',
      message: `Unexpected token '${ch}' at offset ${cursor.index}`,
      offset: cursor.index,
    }),
  )
}

const parseValue: ValueParser = (cursor, path) =>
  Effect.gen(function* () {
    const cur = skipWs(cursor)
    if (cur.index >= cur.text.length) {
      return yield* new PluginError({ kind: 'OrderedJson', message: 'Unexpected end of JSON', offset: cur.index })
    }
    const ch = cur.text[cur.index] ?? ''
    if (ch === '{') {
      const inner = skipWs({ ...cur, index: cur.index + CHAR_STEP })
      if (inner.text[inner.index] === '}') {
        return { cursor: { ...inner, index: inner.index + CHAR_STEP }, value: makeOrderedObject([]) }
      }
      return yield* parseObjectEntries({ acc: [], cursor: inner, parseVal: parseValue, path })
    }
    if (ch === '[') {
      const inner = skipWs({ ...cur, index: cur.index + CHAR_STEP })
      if (inner.text[inner.index] === ']') {
        return { cursor: { ...inner, index: inner.index + CHAR_STEP }, value: [] }
      }
      return yield* parseArrayItems({ acc: [], cursor: inner, idx: ZERO, parseVal: parseValue, path })
    }
    if (ch === '"') {
      return yield* parseString(cur)
    }
    if (ch === '-' || (ch >= '0' && ch <= '9')) {
      return yield* parseNumber(cur, path)
    }
    return yield* parseKeyword(cur, ch)
  })

export const parseOrderedJson = Effect.fnUntraced(function* (
  text: string,
): Effect.fn.Return<ParsedOrderedJson, PluginError> {
  const step = yield* parseValue({ index: ZERO, text, unsafeIntegers: [] }, '')
  const after = skipWs(step.cursor)
  if (after.index !== text.length) {
    return yield* new PluginError({
      kind: 'OrderedJson',
      message: `Trailing characters at offset ${after.index}`,
      offset: after.index,
    })
  }
  return { unsafeIntegers: after.unsafeIntegers, value: step.value }
})

export const stringifyOrdered = (value: unknown): string => {
  if (Predicate.isNullish(value)) {
    return 'null'
  }
  if (Predicate.isBoolean(value)) {
    return value ? 'true' : 'false'
  }
  if (Predicate.isNumber(value)) {
    return Object.is(value, NEG_ZERO) ? '0' : JSON.stringify(value)
  }
  if (Predicate.isString(value)) {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stringifyOrdered(item)).join(', ')}]`
  }
  if (isOrderedObject(value)) {
    const parts = value.entries.map(
      ([entryKey, entryVal]) => `${JSON.stringify(entryKey)}: ${stringifyOrdered(entryVal)}`,
    )
    return `{${parts.join(', ')}}`
  }
  if (Predicate.isObject(value)) {
    const parts = Object.entries(value).map(
      ([entryKey, entryVal]) => `${JSON.stringify(entryKey)}: ${stringifyOrdered(entryVal)}`,
    )
    return `{${parts.join(', ')}}`
  }
  return 'null'
}

export const toPlain = (value: unknown): unknown => {
  if (isOrderedObject(value)) {
    return Object.fromEntries(value.entries.map(([entryKey, entryVal]) => [entryKey, toPlain(entryVal)]))
  }
  if (Array.isArray(value)) {
    return value.map((item) => toPlain(item))
  }
  return value
}
