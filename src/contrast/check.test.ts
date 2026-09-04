import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HmiLintConfig } from '../config.js';
import type { ExtractedTokens } from '../tokens/extract.js';
import { checkContrast } from './check.js';

function config(pairs: [string, string][]): HmiLintConfig {
  return {
    theme: { module: '', export: '' },
    tokens: { outFile: '', snapshotFile: '' },
    contrast: { minRatioNormalText: 4.5, minRatioLargeText: 3, pairs },
    rules: {
      noLiteralColors: { enabled: true, fix: 'off' },
      noLiteralFontSize: { enabled: true, fix: 'off' },
      noLiteralSpacing: { enabled: true, fix: 'off' },
      noLiteralSvgColor: { enabled: true, fix: 'off' },
    },
  };
}

function tokens(palette: Record<string, string>): ExtractedTokens {
  return {
    extractedAt: '2020-01-01T00:00:00.000Z',
    palette,
    typography: {},
    spacing: { base: '8px', scale: [] },
    breakpoints: {},
  };
}

test('black on white passes WCAG AA', () => {
  const results = checkContrast(
    tokens({ 'text.primary': '#000000', 'background.default': '#ffffff' }),
    config([['palette.text.primary', 'palette.background.default']]),
  );
  assert.equal(results[0].pass, true);
  assert.ok(results[0].ratio! > 20);
});

test('low-contrast greys fail WCAG AA', () => {
  const results = checkContrast(
    tokens({ 'text.primary': '#777777', 'background.default': '#888888' }),
    config([['palette.text.primary', 'palette.background.default']]),
  );
  assert.equal(results[0].pass, false);
});

test('unresolved token path fails with a reason instead of throwing', () => {
  const results = checkContrast(
    tokens({ 'text.primary': '#000000' }),
    config([['palette.text.primary', 'palette.background.missing']]),
  );
  assert.equal(results[0].pass, false);
  assert.match(results[0].reason ?? '', /palette\.background\.missing/);
});
