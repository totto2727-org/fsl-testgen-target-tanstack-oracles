// Real-world style recursive JSON value engine:
// - RFC 6901 JSON Pointer parsing & decoding (~1 -> /, ~0 -> ~)
// - RFC 6902 JSON Patch (add, replace, remove, move) with atomic batch rollback
// - Custom recursive-descent JSON parser and serializer

export type JsonPrimitive = null | boolean | number | string;
export type JsonObject = { [key: string]: JsonValue };
export type JsonArray = JsonValue[];
export type JsonValue = JsonPrimitive | JsonObject | JsonArray;

export type JsonPatchOp =
  | { readonly op: 'add'; readonly path: string; readonly value: JsonValue }
  | { readonly op: 'replace'; readonly path: string; readonly value: JsonValue }
  | { readonly op: 'remove'; readonly path: string }
  | { readonly op: 'move'; readonly from: string; readonly path: string };

export class JsonPatchError extends Error {
  override name = 'JsonPatchError';
}

export class JsonParseError extends Error {
  override name = 'JsonParseError';
}

export function isJsonObject(value: JsonValue): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function cloneJson<T extends JsonValue>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => cloneJson(item)) as T;
  }
  const out: JsonObject = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = cloneJson(v);
  }
  return out as T;
}

export function deepEqualJson(a: JsonValue, b: JsonValue): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqualJson(a[i]!, b[i]!)) return false;
    }
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (!deepEqualJson(a[key]!, b[key]!)) return false;
  }
  return true;
}

export function decodePointerToken(token: string): string {
  return token.replaceAll('~1', '/').replaceAll('~0', '~');
}

export function parseJsonPointer(pointer: string): string[] {
  if (pointer === '') return [];
  if (!pointer.startsWith('/')) {
    throw new JsonPatchError(`Invalid JSON Pointer "${pointer}": must start with "/"`);
  }
  return pointer.slice(1).split('/').map(decodePointerToken);
}

function parseArrayIndex(token: string, length: number, allowEnd: boolean): number {
  if (allowEnd && token === '-') {
    return length;
  }
  if (!/^(0|[1-9][0-9]*)$/.test(token)) {
    throw new JsonPatchError(`Invalid array index token "${token}"`);
  }
  const idx = Number(token);
  const max = allowEnd ? length : length - 1;
  if (idx < 0 || idx > max) {
    throw new JsonPatchError(`Array index ${idx} out of bounds (length=${length})`);
  }
  return idx;
}

export function getByPointer(doc: JsonValue, pointer: string): JsonValue | undefined {
  const tokens = parseJsonPointer(pointer);
  let cur: JsonValue = doc;
  for (const token of tokens) {
    if (Array.isArray(cur)) {
      if (!/^(0|[1-9][0-9]*)$/.test(token)) return undefined;
      const idx = Number(token);
      if (idx < 0 || idx >= cur.length) return undefined;
      cur = cur[idx]!;
    } else if (isJsonObject(cur)) {
      if (!Object.prototype.hasOwnProperty.call(cur, token)) return undefined;
      cur = cur[token]!;
    } else {
      return undefined;
    }
  }
  return cur;
}

function resolveParent(
  doc: JsonValue,
  tokens: readonly string[],
): { parent: JsonObject | JsonArray; lastToken: string } {
  if (tokens.length === 0) {
    throw new JsonPatchError('Operation requires a non-root target pointer');
  }
  let cur: JsonValue = doc;
  for (let i = 0; i < tokens.length - 1; i += 1) {
    const token = tokens[i]!;
    if (Array.isArray(cur)) {
      const idx = parseArrayIndex(token, cur.length, false);
      cur = cur[idx]!;
    } else if (isJsonObject(cur)) {
      if (!Object.prototype.hasOwnProperty.call(cur, token)) {
        throw new JsonPatchError(`Parent path segment "${token}" does not exist`);
      }
      cur = cur[token]!;
    } else {
      throw new JsonPatchError(`Cannot traverse primitive at segment "${token}"`);
    }
  }
  if (cur === null || typeof cur !== 'object') {
    throw new JsonPatchError('Resolved parent is not a container');
  }
  return { parent: cur, lastToken: tokens[tokens.length - 1]! };
}

function applySingleOpMutating(doc: JsonValue, op: JsonPatchOp): JsonValue {
  switch (op.op) {
    case 'add': {
      const tokens = parseJsonPointer(op.path);
      if (tokens.length === 0) {
        return cloneJson(op.value);
      }
      const { parent, lastToken } = resolveParent(doc, tokens);
      if (Array.isArray(parent)) {
        const idx = parseArrayIndex(lastToken, parent.length, true);
        parent.splice(idx, 0, cloneJson(op.value));
      } else {
        parent[lastToken] = cloneJson(op.value);
      }
      return doc;
    }
    case 'replace': {
      const tokens = parseJsonPointer(op.path);
      if (tokens.length === 0) {
        return cloneJson(op.value);
      }
      const { parent, lastToken } = resolveParent(doc, tokens);
      if (Array.isArray(parent)) {
        const idx = parseArrayIndex(lastToken, parent.length, false);
        parent[idx] = cloneJson(op.value);
      } else {
        if (!Object.prototype.hasOwnProperty.call(parent, lastToken)) {
          throw new JsonPatchError(`Cannot replace missing key "${lastToken}"`);
        }
        parent[lastToken] = cloneJson(op.value);
      }
      return doc;
    }
    case 'remove': {
      const tokens = parseJsonPointer(op.path);
      const { parent, lastToken } = resolveParent(doc, tokens);
      if (Array.isArray(parent)) {
        const idx = parseArrayIndex(lastToken, parent.length, false);
        parent.splice(idx, 1);
      } else {
        if (!Object.prototype.hasOwnProperty.call(parent, lastToken)) {
          throw new JsonPatchError(`Cannot remove missing key "${lastToken}"`);
        }
        delete parent[lastToken];
      }
      return doc;
    }
    case 'move': {
      if (op.path === op.from) {
        if (getByPointer(doc, op.from) === undefined) {
          throw new JsonPatchError(`Cannot move missing source "${op.from}"`);
        }
        return doc;
      }
      if (op.path.startsWith(`${op.from}/`)) {
        throw new JsonPatchError(`Cannot move "${op.from}" into its own descendant "${op.path}"`);
      }
      const movedVal = getByPointer(doc, op.from);
      if (movedVal === undefined) {
        throw new JsonPatchError(`Cannot move missing source "${op.from}"`);
      }
      const afterRemove = applySingleOpMutating(doc, { op: 'remove', path: op.from });
      return applySingleOpMutating(afterRemove, {
        op: 'add',
        path: op.path,
        value: movedVal,
      });
    }
  }
}

/**
 * Atomically apply a sequence of RFC 6902 patch operations.
 * On any failure, the input document is untouched and JsonPatchError is thrown.
 */
export function applyJsonPatch(
  doc: JsonValue,
  ops: readonly JsonPatchOp[],
): JsonValue {
  let draft = cloneJson(doc);
  for (const op of ops) {
    draft = applySingleOpMutating(draft, op);
  }
  return draft;
}

// --- Custom JSON serializer & recursive-descent parser ---

function escapeJsonString(input: string): string {
  let out = '"';
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else out += ch;
  }
  return `${out}"`;
}

export function stringifyJson(value: JsonValue): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new JsonParseError(`Cannot serialize non-finite number: ${value}`);
    }
    return String(value);
  }
  if (typeof value === 'string') {
    return escapeJsonString(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stringifyJson).join(',')}]`;
  }
  const entries = Object.entries(value).map(
    ([k, v]) => `${escapeJsonString(k)}:${stringifyJson(v)}`,
  );
  return `{${entries.join(',')}}`;
}

export function parseJson(text: string): JsonValue {
  let pos = 0;

  const skipWs = (): void => {
    while (pos < text.length) {
      const c = text[pos];
      if (c === ' ' || c === '\n' || c === '\r' || c === '\t') {
        pos += 1;
      } else {
        break;
      }
    }
  };

  const parseString = (): string => {
    if (text[pos] !== '"') {
      throw new JsonParseError(`Expected '"' at position ${pos}`);
    }
    pos += 1;
    let out = '';
    while (pos < text.length) {
      const ch = text[pos]!;
      pos += 1;
      if (ch === '"') return out;
      if (ch === '\\') {
        if (pos >= text.length) {
          throw new JsonParseError('Unterminated escape sequence');
        }
        const esc = text[pos]!;
        pos += 1;
        if (esc === '"') out += '"';
        else if (esc === '\\') out += '\\';
        else if (esc === '/') out += '/';
        else if (esc === 'n') out += '\n';
        else if (esc === 'r') out += '\r';
        else if (esc === 't') out += '\t';
        else {
          throw new JsonParseError(`Unsupported escape sequence "\\${esc}"`);
        }
      } else {
        out += ch;
      }
    }
    throw new JsonParseError('Unterminated JSON string');
  };

  const parseNumber = (): number => {
    const start = pos;
    if (text[pos] === '-') pos += 1;
    if (pos >= text.length || text[pos]! < '0' || text[pos]! > '9') {
      throw new JsonParseError(`Invalid number at position ${start}`);
    }
    if (text[pos] === '0') {
      pos += 1;
    } else {
      while (pos < text.length && text[pos]! >= '0' && text[pos]! <= '9') {
        pos += 1;
      }
    }
    if (text[pos] === '.') {
      pos += 1;
      if (pos >= text.length || text[pos]! < '0' || text[pos]! > '9') {
        throw new JsonParseError(`Invalid fraction at position ${pos}`);
      }
      while (pos < text.length && text[pos]! >= '0' && text[pos]! <= '9') {
        pos += 1;
      }
    }
    const raw = text.slice(start, pos);
    const num = Number(raw);
    if (!Number.isFinite(num)) {
      throw new JsonParseError(`Non-finite number "${raw}"`);
    }
    return num;
  };

  const parseArray = (): JsonArray => {
    pos += 1; // consume '['
    skipWs();
    const items: JsonArray = [];
    if (text[pos] === ']') {
      pos += 1;
      return items;
    }
    while (true) {
      skipWs();
      items.push(parseValue());
      skipWs();
      if (text[pos] === ',') {
        pos += 1;
        continue;
      }
      if (text[pos] === ']') {
        pos += 1;
        return items;
      }
      throw new JsonParseError(`Expected ',' or ']' at position ${pos}`);
    }
  };

  const parseObject = (): JsonObject => {
    pos += 1; // consume '{'
    skipWs();
    const obj: JsonObject = {};
    if (text[pos] === '}') {
      pos += 1;
      return obj;
    }
    while (true) {
      skipWs();
      const key = parseString();
      skipWs();
      if (text[pos] !== ':') {
        throw new JsonParseError(`Expected ':' at position ${pos}`);
      }
      pos += 1;
      skipWs();
      obj[key] = parseValue();
      skipWs();
      if (text[pos] === ',') {
        pos += 1;
        continue;
      }
      if (text[pos] === '}') {
        pos += 1;
        return obj;
      }
      throw new JsonParseError(`Expected ',' or '}' at position ${pos}`);
    }
  };

  const parseValue = (): JsonValue => {
    skipWs();
    if (pos >= text.length) {
      throw new JsonParseError('Unexpected end of JSON input');
    }
    const ch = text[pos]!;
    if (ch === '{') return parseObject();
    if (ch === '[') return parseArray();
    if (ch === '"') return parseString();
    if (ch === '-' || (ch >= '0' && ch <= '9')) return parseNumber();
    if (text.startsWith('true', pos)) {
      pos += 4;
      return true;
    }
    if (text.startsWith('false', pos)) {
      pos += 5;
      return false;
    }
    if (text.startsWith('null', pos)) {
      pos += 4;
      return null;
    }
    throw new JsonParseError(`Unexpected token "${ch}" at position ${pos}`);
  };

  const result = parseValue();
  skipWs();
  if (pos !== text.length) {
    throw new JsonParseError(`Unexpected trailing character at position ${pos}`);
  }
  return result;
}
