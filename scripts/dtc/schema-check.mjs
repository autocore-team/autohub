// Supports the JSON Schema keywords used by the DTC catalog. Fail closed if
// the schema gains a keyword that this offline checker does not implement.
const supported = new Set([
  '$schema', '$defs', '$ref', 'title', 'description', 'type', 'const', 'enum',
  'properties', 'required', 'additionalProperties', 'items', 'minItems',
  'uniqueItems', 'pattern', 'maxLength', 'minimum', 'maximum'
]);

function isType(value, type) {
  switch (type) {
    case 'null': return value === null;
    case 'object': return value !== null && typeof value === 'object' && !Array.isArray(value);
    case 'array': return Array.isArray(value);
    case 'integer': return Number.isInteger(value);
    case 'string': return typeof value === 'string';
    default: throw new Error('Unsupported schema type: ' + type);
  }
}

export function checkShape(value, schema) {
  const errors = [];
  function visit(item, rule, path) {
    for (const key of Object.keys(rule)) {
      if (!supported.has(key)) throw new Error('Unsupported DTC schema keyword: ' + key);
    }
    const fail = message => errors.push(path + ': ' + message);
    if (rule.$ref) {
      const match = /^#\/\$defs\/([a-zA-Z]+)$/.exec(rule.$ref);
      if (!match || !Object.hasOwn(schema.$defs, match[1])) {
        throw new Error('Unsupported DTC schema reference: ' + rule.$ref);
      }
      visit(item, schema.$defs[match[1]], path);
    }
    if (rule.type && ![rule.type].flat().some(type => isType(item, type))) {
      fail('expected ' + [rule.type].flat().join(' or '));
      return;
    }
    if (rule.enum && !rule.enum.includes(item)) fail('expected one of ' + rule.enum.join(', '));
    if (Object.hasOwn(rule, 'const') && item !== rule.const) fail('expected ' + rule.const);
    if (isType(item, 'object')) {
      for (const key of rule.required ?? []) {
        if (!Object.hasOwn(item, key)) fail('missing ' + key);
      }
      for (const [key, child] of Object.entries(item)) {
        const properties = rule.properties ?? {};
        if (Object.hasOwn(properties, key)) visit(child, properties[key], path + '.' + key);
        else if (rule.additionalProperties === false) fail('unknown field ' + key);
      }
    }
    if (Array.isArray(item)) {
      if (item.length < rule.minItems) fail('expected at least ' + rule.minItems + ' items');
      // Catalog arrays marked unique contain strings.
      if (rule.uniqueItems && new Set(item).size !== item.length) fail('duplicate array item');
      if (rule.items) item.forEach((child, index) => visit(child, rule.items, path + '[' + index + ']'));
    }
    if (typeof item === 'string') {
      if (rule.pattern && !new RegExp(rule.pattern, 'u').test(item)) fail('invalid format');
      if ([...item].length > rule.maxLength) fail('maximum length is ' + rule.maxLength);
    }
    if (typeof item === 'number' && item < rule.minimum) fail('minimum is ' + rule.minimum);
    if (typeof item === 'number' && item > rule.maximum) fail('maximum is ' + rule.maximum);
  }
  visit(value, schema, 'catalog');
  return errors;
}
