import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ExtractedTokens } from './extract.js';
import { diffTokens } from './diff.js';

function baseTokens(overrides: Partial<ExtractedTokens> = {}): ExtractedTokens {
  return {
    extractedAt: '2020-01-01T00:00:00.000Z',
    palette: { 'primary.main': '#1565c0' },
    typography: {},
    spacing: { base: '8px', scale: [0, 4, 8, 12] },
    breakpoints: { xs: 0, sm: 600 },
    ...overrides,
  };
}

test('identical extractions (including array-valued fields) produce no diff', () => {
  const before = baseTokens();
  const after = baseTokens({ spacing: { base: '8px', scale: [0, 4, 8, 12] } });
  assert.deepEqual(diffTokens(before, after), []);
});

test('detects a changed color and a newly added token', () => {
  const before = baseTokens();
  const after = baseTokens({
    palette: { 'primary.main': '#0d47a1', 'secondary.main': '#7b1fa2' },
  });
  const changes = diffTokens(before, after);
  assert.deepEqual(
    changes.map((c) => c.path),
    ['palette.primary.main', 'palette.secondary.main'],
  );
  assert.equal(changes[0].kind, 'changed');
  assert.equal(changes[1].kind, 'added');
});

test('detects a removed token', () => {
  const before = baseTokens();
  const after = baseTokens({ palette: {} });
  const changes = diffTokens(before, after);
  assert.deepEqual(changes, [{ path: 'palette.primary.main', kind: 'removed', before: '#1565c0' }]);
});
