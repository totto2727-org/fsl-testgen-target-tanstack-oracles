/**
 * Order-preserving JSON parser and serializer for `fsl-testgen` Protocol 1.
 *
 * Why this module maintains a custom JSON parser instead of using `JSON.parse`:
 * 1. **Object key order preservation (`testgen-input.v1` / Protocol 1 contract)**:
 *    `fsl-testgen` requires generators to emit state fields, parameters, and map
 *    entries in the exact member order provided by `fslc`. JavaScript's `JSON.parse`
 *    produces plain objects whose own property iteration reorders array-index keys
 *    (`"0"`, `"1"`, …) before non-index keys in ascending numeric order, losing the
 *    original key order for integer-keyed maps and mixed-key objects.
 * 2. **Pre-rounding detection of unsafe integer literals**:
 *    `JSON.parse` immediately rounds integer literals outside JavaScript's exact
 *    IEEE-754 safe integer range (`Number.MIN_SAFE_INTEGER`..`Number.MAX_SAFE_INTEGER`)
 *    before user code can inspect them. Scanning raw numeric lexemes during parsing
 *    allows the plugin to detect unsafe integers before precision loss and refuse
 *    the request with the exact original lexeme and JSON path.
 */
import { Array, Effect, Predicate, Schema, String } from 'effect'

import { OrderedJsonParseError } from './errors.ts'

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER)
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER)
const INTEGER_LEXEME_RE = /^-?(?:0|[1-9]\d*)$/u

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

type ValueParser = (cursor: ParseCursor, path: string) => Effect.Effect<ParseStep<unknown>, OrderedJsonParseError>

const advance = (cursor: ParseCursor, token: string): ParseCursor => ({
  ...cursor,
  index: cursor.index + token.length,
})

const skipWs = (cursor: ParseCursor): ParseCursor => {
  const matcher = /[ \t\r\n]*/uy
  matcher.lastIndex = cursor.index
  matcher.exec(cursor.text)
  return { ...cursor, index: matcher.lastIndex }
}

const scanStringEnd = (text: string, start: number): Effect.Effect<number, OrderedJsonParseError> => {
  const matcher = /"(?:[^"\\]|\\[\s\S])*"/uy
  matcher.lastIndex = start
  const matched = matcher.exec(text)
  if (Predicate.isNullish(matched)) {
    return Effect.fail(new OrderedJsonParseError({ message: `Unterminated string at offset ${start}`, offset: start }))
  }
  return Effect.succeed(start + matched[0].length)
}

const parseRawJson = (raw: string, offset: number): Effect.Effect<unknown, OrderedJsonParseError> =>
  Effect.try({
    catch: (cause) =>
      new OrderedJsonParseError({
        message: `Invalid JSON literal at offset ${offset}: ${globalThis.String(cause)}`,
        offset,
      }),
    try: (): unknown => JSON.parse(raw),
  })

const parseBigIntSafe = (lexeme: string, offset: number): Effect.Effect<bigint, OrderedJsonParseError> =>
  Effect.try({
    catch: (cause) =>
      new OrderedJsonParseError({
        message: `Invalid integer literal at offset ${offset}: ${globalThis.String(cause)}`,
        offset,
      }),
    try: () => BigInt(lexeme),
  })

const parseString = (cursor: ParseCursor): Effect.Effect<ParseStep<string>, OrderedJsonParseError> =>
  Effect.gen(function* () {
    const start = cursor.index
    if (cursor.text[start] !== '"') {
      return yield* new OrderedJsonParseError({
        message: `Expected '"' at offset ${start}`,
        offset: start,
      })
    }
    const end = yield* scanStringEnd(cursor.text, start)
    const parsed = yield* parseRawJson(cursor.text.slice(start, end), start)
    if (!Predicate.isString(parsed)) {
      return yield* new OrderedJsonParseError({
        message: `Expected string literal at offset ${start}`,
        offset: start,
      })
    }
    return { cursor: { ...cursor, index: end }, value: parsed }
  })

const scanNumberLexeme = (text: string, start: number): { end: number; lexeme: string; isFloat: boolean } => {
  const matcher = /-?\d*(?:\.\d*)?(?:[eE][+-]?\d*)?/uy
  matcher.lastIndex = start
  const matched = matcher.exec(text)
  const lexeme = matched?.[0] ?? ''
  return {
    end: start + lexeme.length,
    isFloat: lexeme.includes('.') || lexeme.includes('e') || lexeme.includes('E'),
    lexeme,
  }
}

const parseNumber = (cursor: ParseCursor, path: string): Effect.Effect<ParseStep<number>, OrderedJsonParseError> =>
  Effect.gen(function* () {
    const start = cursor.index
    const { end, isFloat, lexeme } = scanNumberLexeme(cursor.text, start)
    const parsed = yield* parseRawJson(lexeme, start)
    if (!Predicate.isNumber(parsed)) {
      return yield* new OrderedJsonParseError({
        message: `Expected number literal at offset ${start}`,
        offset: start,
      })
    }
    const nextUnsafe =
      isFloat || !INTEGER_LEXEME_RE.test(lexeme)
        ? cursor.unsafeIntegers
        : yield* parseBigIntSafe(lexeme, start).pipe(
            Effect.map((big) =>
              big < MIN_SAFE_BIGINT || big > MAX_SAFE_BIGINT
                ? [...cursor.unsafeIntegers, { lexeme, path: String.isEmpty(path) ? '$' : path }]
                : cursor.unsafeIntegers,
            ),
          )
    return {
      cursor: { ...cursor, index: end, unsafeIntegers: nextUnsafe },
      // oxlint-disable-next-line no-magic-numbers -- Normalize IEEE-754 negative zero (-0) to +0 for JSON value equality.
      value: Object.is(parsed, -0) ? 0 : parsed,
    }
  })

interface ObjectParseState {
  cursor: ParseCursor
  path: string
  acc: [string, unknown][]
  parseVal: ValueParser
}

const parseObjectEntries = (state: ObjectParseState): Effect.Effect<ParseStep<OrderedObject>, OrderedJsonParseError> =>
  Effect.gen(function* () {
    const afterWs = skipWs(state.cursor)
    const keyStep = yield* parseString(afterWs)
    const afterKey = skipWs(keyStep.cursor)
    if (afterKey.text[afterKey.index] !== ':') {
      return yield* new OrderedJsonParseError({
        message: `Expected ':' at offset ${afterKey.index}`,
        offset: afterKey.index,
      })
    }
    const childPath = String.isEmpty(state.path) ? keyStep.value : `${state.path}.${keyStep.value}`
    const valStep = yield* state.parseVal(advance(afterKey, ':'), childPath)
    const afterVal = skipWs(valStep.cursor)
    const nextAcc: [string, unknown][] = [...state.acc, [keyStep.value, valStep.value]]
    const sep = afterVal.text[afterVal.index]
    if (sep === ',') {
      return yield* parseObjectEntries({
        acc: nextAcc,
        cursor: advance(afterVal, ','),
        parseVal: state.parseVal,
        path: state.path,
      })
    }
    if (sep === '}') {
      return { cursor: advance(afterVal, '}'), value: makeOrderedObject(nextAcc) }
    }
    return yield* new OrderedJsonParseError({
      message: `Expected ',' or '}' at offset ${afterVal.index}`,
      offset: afterVal.index,
    })
  })

interface ArrayParseState {
  cursor: ParseCursor
  path: string
  acc: unknown[]
  parseVal: ValueParser
}

const parseArrayItems = (state: ArrayParseState): Effect.Effect<ParseStep<unknown[]>, OrderedJsonParseError> =>
  Effect.gen(function* () {
    const valStep = yield* state.parseVal(state.cursor, `${state.path}[${state.acc.length}]`)
    const afterVal = skipWs(valStep.cursor)
    const nextAcc = [...state.acc, valStep.value]
    const sep = afterVal.text[afterVal.index]
    if (sep === ',') {
      return yield* parseArrayItems({
        acc: nextAcc,
        cursor: advance(afterVal, ','),
        parseVal: state.parseVal,
        path: state.path,
      })
    }
    if (sep === ']') {
      return { cursor: advance(afterVal, ']'), value: nextAcc }
    }
    return yield* new OrderedJsonParseError({
      message: `Expected ',' or ']' at offset ${afterVal.index}`,
      offset: afterVal.index,
    })
  })

const parseKeyword = (cursor: ParseCursor, ch: string): Effect.Effect<ParseStep<unknown>, OrderedJsonParseError> => {
  if (cursor.text.startsWith('true', cursor.index)) {
    return Effect.succeed({ cursor: advance(cursor, 'true'), value: true })
  }
  if (cursor.text.startsWith('false', cursor.index)) {
    return Effect.succeed({ cursor: advance(cursor, 'false'), value: false })
  }
  if (cursor.text.startsWith('null', cursor.index)) {
    // oxlint-disable-next-line unicorn/no-null -- JSON null literal must decode to JavaScript null per Protocol 1 / testgen-input.v1.
    return Effect.succeed({ cursor: advance(cursor, 'null'), value: null })
  }
  return Effect.fail(
    new OrderedJsonParseError({
      message: `Unexpected token '${ch}' at offset ${cursor.index}`,
      offset: cursor.index,
    }),
  )
}

const parseValue: ValueParser = (cursor, path) =>
  Effect.gen(function* () {
    const cur = skipWs(cursor)
    if (cur.index >= cur.text.length) {
      return yield* new OrderedJsonParseError({ message: 'Unexpected end of JSON', offset: cur.index })
    }
    const ch = cur.text[cur.index] ?? ''
    if (ch === '{') {
      const inner = skipWs(advance(cur, '{'))
      if (inner.text[inner.index] === '}') {
        return { cursor: advance(inner, '}'), value: makeOrderedObject([]) }
      }
      return yield* parseObjectEntries({ acc: [], cursor: inner, parseVal: parseValue, path })
    }
    if (ch === '[') {
      const inner = skipWs(advance(cur, '['))
      if (inner.text[inner.index] === ']') {
        return { cursor: advance(inner, ']'), value: [] }
      }
      return yield* parseArrayItems({ acc: [], cursor: inner, parseVal: parseValue, path })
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
): Effect.fn.Return<ParsedOrderedJson, OrderedJsonParseError> {
  // oxlint-disable-next-line no-magic-numbers -- Parsing begins at string offset 0.
  const step = yield* parseValue({ index: 0, text, unsafeIntegers: [] }, '')
  const after = skipWs(step.cursor)
  if (after.index !== text.length) {
    return yield* new OrderedJsonParseError({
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
    return JSON.stringify(value)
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
