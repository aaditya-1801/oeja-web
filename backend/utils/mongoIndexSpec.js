import { isDeepStrictEqual } from 'node:util';

const SEMANTIC_OPTIONS = ['unique', 'partialFilterExpression', 'sparse', 'expireAfterSeconds', 'collation', 'hidden', 'wildcardProjection', 'weights', 'default_language', 'language_override', 'storageEngine'];

export const matchesMongoIndexSpec = (actual, expected) => actual?.name === expected.options.name
  && isDeepStrictEqual(actual.key, expected.key)
  && SEMANTIC_OPTIONS.every((option) => {
    const actualValue = option === 'unique' ? Boolean(actual[option]) : (actual[option] ?? null);
    const expectedValue = option === 'unique' ? Boolean(expected.options[option]) : (expected.options[option] ?? null);
    return isDeepStrictEqual(actualValue, expectedValue);
  });
