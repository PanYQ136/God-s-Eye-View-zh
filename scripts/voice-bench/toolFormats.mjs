/**
 * Pure converters from the production Realtime tool list
 * (`{ type:'function', name, description, parameters }`) to other providers'
 * tool formats. Descriptions and schemas are carried over unchanged except
 * where a target cannot represent them; every such change is listed below.
 */

const PERMISSIVE_SCALAR = Object.freeze(['string', 'number', 'boolean']);

const clone = (value) => JSON.parse(JSON.stringify(value));

/**
 * Normalize a JSON schema for OpenAI-compatible local servers.
 *
 * Only one change: a property schema with no `type` (and no enum / anyOf /
 * oneOf / $ref / const that would imply one) gets a permissive scalar union.
 * `analyst_query.filters[].value` is `{}` in production — valid JSON Schema,
 * but chat templates that print `type` for every property (Gemma's among
 * them) crash on it.
 */
export function normalizeSchemaForChat(schema) {
  const out = clone(schema);
  const visit = (node, isRoot) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return;
    const implied = ['type', 'enum', 'anyOf', 'oneOf', 'allOf', '$ref', 'const'].some((k) => k in node);
    if (!isRoot && !implied) node.type = [...PERMISSIVE_SCALAR];
    if (node.properties) for (const sub of Object.values(node.properties)) visit(sub, false);
    if (node.items) visit(node.items, false);
    for (const key of ['anyOf', 'oneOf', 'allOf']) if (Array.isArray(node[key])) node[key].forEach((s) => visit(s, false));
  };
  visit(out, true);
  return out;
}

/**
 * Every schema location normalizeSchemaForChat changes, as
 * `{ tool, path, from, to }` — logged in summary.md so the per-provider
 * payload difference is explicit rather than implied.
 */
export function chatNormalizationDiff(realtimeTools) {
  const changes = [];
  const walk = (before, after, tool, where) => {
    if (!before || typeof before !== 'object' || Array.isArray(before)) return;
    if (JSON.stringify(before.type) !== JSON.stringify(after.type)) {
      changes.push({ tool, path: where, from: before.type === undefined ? '(untyped)' : before.type, to: after.type });
    }
    for (const [k, v] of Object.entries(before.properties || {})) walk(v, after.properties[k], tool, `${where}.${k}`);
    if (before.items) walk(before.items, after.items, tool, `${where}[]`);
  };
  for (const tool of realtimeTools) walk(tool.parameters, normalizeSchemaForChat(tool.parameters), tool.name, tool.name);
  return changes;
}

/** Realtime tools → Chat Completions tools (`{type:'function', function:{...}}`). */
export function toChatTools(realtimeTools, { normalize = true } = {}) {
  return realtimeTools.map((tool) => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: normalize ? normalizeSchemaForChat(tool.parameters) : clone(tool.parameters),
    },
  }));
}

// Keywords the Gemini OpenAPI-subset `Schema` does not accept. `not` has no
// Gemini equivalent and is dropped (the bench grades arguments itself, so a
// dropped negation loosens the model's hint, never the verdict);
// `additionalProperties` is rejected by the API outright, so it cannot be
// carried over in this mode — `parametersJsonSchema` mode keeps it verbatim.
const GEMINI_DROP = new Set([
  'additionalProperties', '$schema', 'default', 'examples', '$id', 'not', '$ref',
]);

// Gemini's Schema `type` is an enum (STRING, NUMBER, INTEGER, BOOLEAN,
// ARRAY, OBJECT); lowercase JSON Schema types are rejected.
const GEMINI_TYPE = Object.freeze({
  string: 'STRING',
  number: 'NUMBER',
  integer: 'INTEGER',
  boolean: 'BOOLEAN',
  array: 'ARRAY',
  object: 'OBJECT',
});

const geminiType = (t) => GEMINI_TYPE[String(t).toLowerCase()] || String(t).toUpperCase();

/**
 * Merge converted `allOf` branches into `out`. Gemini has no `allOf`, so the
 * branches are folded in: properties merge (a later branch wins a clash),
 * `required` unions, and any other keyword a branch sets is taken only when
 * the base schema does not already set it.
 */
function mergeGeminiAllOf(out, branches) {
  for (const branch of branches) {
    const sub = toGeminiSchema(branch);
    if (!sub || typeof sub !== 'object') continue;
    // An untyped branch (e.g. `{ required: [...] }`) gains a permissive
    // anyOf from the fallback; that fallback is not a branch constraint and
    // must not leak into the merged schema.
    const branchHadUnion =
      ['anyOf', 'oneOf'].some((k) => k in branch) || Array.isArray(branch.type);
    for (const [key, value] of Object.entries(sub)) {
      if (key === 'anyOf' && !branchHadUnion) continue;
      if (key === 'properties') {
        out.properties = { ...(out.properties || {}), ...value };
      } else if (key === 'required') {
        out.required = [...new Set([...(out.required || []), ...value])];
      } else if (!(key in out)) {
        out[key] = value;
      }
    }
  }
  if (out.properties && !('type' in out) && !('anyOf' in out)) out.type = 'OBJECT';
  return out;
}

/**
 * Convert a JSON schema to the Gemini OpenAPI-subset `Schema`.
 * Recurses through properties / items / anyOf / oneOf, folds `allOf` into
 * the base schema, drops unsupported keywords (additionalProperties, not,
 * $schema, default, ...), uppercases `type` to the Gemini enum, turns a
 * type array into `anyOf` of single types (`null` becomes `nullable`), a
 * `const` into a one-value `enum`, and an untyped property into `anyOf`
 * string|number|boolean.
 */
export function toGeminiSchema(schema) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return schema;
  const out = {};
  let allOf = null;
  for (const [key, value] of Object.entries(schema)) {
    if (GEMINI_DROP.has(key)) continue;
    if (key === 'properties') {
      out.properties = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toGeminiSchema(v)]));
    } else if (key === 'items') {
      out.items = toGeminiSchema(value);
    } else if (key === 'anyOf' || key === 'oneOf') {
      out.anyOf = value.map((s) => toGeminiSchema(s));
    } else if (key === 'allOf') {
      allOf = value;
    } else if (key === 'const') {
      out.enum = [clone(value)];
    } else {
      out[key] = clone(value);
    }
  }
  if (typeof out.type === 'string') {
    out.type = geminiType(out.type);
  } else if (Array.isArray(out.type)) {
    const types = out.type;
    delete out.type;
    const nonNull = types.filter((t) => String(t).toLowerCase() !== 'null');
    if (nonNull.length !== types.length) out.nullable = true;
    if (nonNull.length === 1 && !out.anyOf) {
      out.type = geminiType(nonNull[0]);
    } else if (nonNull.length) {
      out.anyOf = [...(out.anyOf || []), ...nonNull.map((t) => ({ type: geminiType(t) }))];
    }
  }
  if (Array.isArray(allOf)) mergeGeminiAllOf(out, allOf);
  const implied = ['type', 'enum', 'anyOf'].some((k) => k in out);
  if (!implied) out.anyOf = PERMISSIVE_SCALAR.map((t) => ({ type: geminiType(t) }));
  return out;
}

/**
 * Realtime tools → Gemini `functionDeclarations`.
 *   mode 'jsonSchema' (default): pass the production schema verbatim through
 *     `parametersJsonSchema` — full JSON Schema, closest to prompt parity.
 *   mode 'openapi': convert to the OpenAPI-subset `parameters` field.
 * A tool with no properties gets no parameters field in openapi mode (Gemini
 * rejects an empty OBJECT schema there).
 */
export function toGeminiDeclarations(realtimeTools, { mode = 'jsonSchema' } = {}) {
  return realtimeTools.map((tool) => {
    const decl = { name: tool.name, description: tool.description };
    const params = tool.parameters;
    if (mode === 'jsonSchema') {
      decl.parametersJsonSchema = clone(params);
    } else if (params && Object.keys(params.properties || {}).length) {
      decl.parameters = toGeminiSchema(params);
    }
    return decl;
  });
}
