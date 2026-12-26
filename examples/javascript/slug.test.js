import assert from 'node:assert/strict';
import { test } from 'node:test';

import { slugify } from './slug.js';

const cases = [
  ['Fix the login bug!', 'fix-the-login-bug'],
  ['  Multiple   spaces  ', 'multiple-spaces'],
  ['already-slugged', 'already-slugged'],
  ['', ''],
  ['A'.repeat(45), 'a'.repeat(40)],
];

for (const [input, expected] of cases) {
  test(`slugify(${JSON.stringify(input.slice(0, 24))})`, () => {
    assert.equal(slugify(input), expected);
  });
}
