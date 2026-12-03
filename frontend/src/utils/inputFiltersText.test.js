import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterTyped, searchOnly, textOnly } from './inputFilters.js';

test('free text keeps digits and everyday punctuation but drops other symbols', () => {
  assert.equal(textOnly('Paracetamol 500 mg, 3× a day (after meals)!'), 'Paracetamol 500 mg, 3× a day (after meals)!');
  assert.equal(textOnly('Email clinic@school.edu or https://x.ph/a?b=1'), 'Email clinic@school.edu or https://x.ph/a?b=1');
  assert.equal(textOnly('line one\nline two'), 'line one\nline two');
  assert.equal(textOnly('½ tab, ¼ or ¾ ⅓²'), '½ tab, ¼ or ¾ ');
  assert.equal(textOnly('bad <b>{x}</b> * $ ^ ~ |'), 'bad bx/b     ');
});

test('search keeps names, IDs and emails but drops other symbols', () => {
  assert.equal(searchOnly("2023-00001-BN-0 O'Neil, maria@school.edu"), "2023-00001-BN-0 O'Neil, maria@school.edu");
  assert.equal(searchOnly('para*cet$amol'), 'paracetamol');
});

test('only newly typed or pasted characters are filtered; saved ones stay', () => {
  assert.equal(filterTyped('Note <old>', 'Note <old> $new', textOnly), 'Note <old> new');
  assert.equal(filterTyped('Note <old>', 'X$ Note <old>', textOnly), 'X Note <old>');
  assert.equal(filterTyped('ab<c', 'ab<c', textOnly), 'ab<c');
  assert.equal(filterTyped('ab<c', 'a<c', textOnly), 'a<c');
  assert.equal(filterTyped('', 'Hi*', textOnly), 'Hi');
  assert.equal(filterTyped(undefined, 'Juan2', (v) => v.replace(/\d/g, '')), 'Juan');
});
