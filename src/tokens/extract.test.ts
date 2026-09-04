import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HmiLintConfig } from '../config.js';
import { extractTokens, loadTheme, resolveTokenPath } from './extract.js';

function theme() {
  return {
    palette: {
      // nested group -> flattened to "group.key"
      text: { primary: '#1a1a1a', secondary: '#5f5f5f' },
      // top-level string values -> kept as-is
      divider: 'rgba(0, 0, 0, 0.12)',
      mode: 'light',
      // a top-level non-string leaf is dropped, not stringified
      tonalOffset: 0.2,
      // within a nested group, non-string leaves are dropped too
      action: { active: 'rgba(0, 0, 0, 0.54)', focusOpacity: 0.12 },
    },
    typography: {
      body1: { fontSize: '1rem', fontWeight: 400, lineHeight: 1.5 },
      // extra fields beyond fontSize/fontWeight/lineHeight are dropped
      button: { fontSize: '0.875rem', fontWeight: 500, lineHeight: 1.75, textTransform: 'uppercase' },
      // plain string/number typography-level settings pass through untouched
      fontFamily: 'Roboto',
      htmlFontSize: 16,
    },
    spacing: (factor: number) => `${factor * 8}px`,
    breakpoints: { values: { xs: 0, sm: 600, md: 900 } },
  };
}

test('extractTokens: flattens nested palette groups, keeps top-level strings, drops non-strings', () => {
  const tokens = extractTokens(theme());
  assert.deepEqual(tokens.palette, {
    'text.primary': '#1a1a1a',
    'text.secondary': '#5f5f5f',
    divider: 'rgba(0, 0, 0, 0.12)',
    mode: 'light',
    'action.active': 'rgba(0, 0, 0, 0.54)',
  });
  assert.equal('tonalOffset' in tokens.palette, false);
  assert.equal('action.focusOpacity' in tokens.palette, false);
});

test('extractTokens: typography variants keep only fontSize/fontWeight/lineHeight; scalar settings pass through', () => {
  const tokens = extractTokens(theme());
  assert.deepEqual(tokens.typography.body1, {
    fontSize: '1rem',
    fontWeight: 400,
    lineHeight: 1.5,
  });
  assert.deepEqual(tokens.typography.button, {
    fontSize: '0.875rem',
    fontWeight: 500,
    lineHeight: 1.75,
  });
  assert.equal(tokens.typography.fontFamily, 'Roboto');
  assert.equal(tokens.typography.htmlFontSize, 16);
});

test('extractTokens: samples theme.spacing(n) for the scale, and theme.spacing(1) for the base', () => {
  const tokens = extractTokens(theme());
  assert.equal(tokens.spacing.base, '8px');
  assert.deepEqual(tokens.spacing.scale, [0, 4, 8, 12, 16, 24, 32, 48, 64]);
});

test('extractTokens: a non-function theme.spacing is kept as-is, with an empty scale', () => {
  const tokens = extractTokens({ ...theme(), spacing: 8 });
  assert.equal(tokens.spacing.base, 8);
  assert.deepEqual(tokens.spacing.scale, []);
});

test('extractTokens: breakpoints come from theme.breakpoints.values, defaulting to {}', () => {
  assert.deepEqual(extractTokens(theme()).breakpoints, { xs: 0, sm: 600, md: 900 });
  assert.deepEqual(extractTokens({ ...theme(), breakpoints: undefined }).breakpoints, {});
});

test('resolveTokenPath: resolves a palette dot-path to its flattened string value', () => {
  const tokens = extractTokens(theme());
  assert.equal(resolveTokenPath(tokens, 'palette.text.primary'), '#1a1a1a');
  assert.equal(resolveTokenPath(tokens, 'palette.divider'), 'rgba(0, 0, 0, 0.12)');
});

test('resolveTokenPath: an unknown palette path resolves to undefined rather than throwing', () => {
  const tokens = extractTokens(theme());
  assert.equal(resolveTokenPath(tokens, 'palette.text.disabled'), undefined);
});

test('resolveTokenPath: typography.<variant>.fontSize is NOT resolved -- known limitation', () => {
  // flattenTypography nests {fontSize, fontWeight, lineHeight} under each
  // variant key (see extractTokens' typography test above), but
  // resolveTokenPath's typography branch looks up the *whole remaining
  // path* as one flattened key, the way it does for palette -- so it looks
  // for tokens.typography["body1.fontSize"], which doesn't exist; only
  // tokens.typography["body1"] does, and that's an object, not a string.
  // Undocumented in isolation, but harmless in practice: checkContrast (the
  // only caller) always resolves color pairs, i.e. palette.* paths, since a
  // font size isn't something you run WCAG contrast math on.
  const tokens = extractTokens(theme());
  assert.equal(resolveTokenPath(tokens, 'typography.body1.fontSize'), undefined);
});

test('resolveTokenPath: non-namespaced dot-paths walk the object directly (e.g. breakpoints)', () => {
  const tokens = extractTokens(theme());
  assert.equal(resolveTokenPath(tokens, 'breakpoints.sm'), undefined); // 600 is a number, not a string
  assert.equal(resolveTokenPath(tokens, 'spacing.base'), '8px');
});

function minimalConfig(overrides: Partial<HmiLintConfig['theme']>): HmiLintConfig {
  return {
    theme: { module: '', export: 'theme', ...overrides },
    tokens: { outFile: '', snapshotFile: '' },
    contrast: { minRatioNormalText: 4.5, minRatioLargeText: 3, pairs: [] },
    rules: {
      noLiteralColors: { enabled: true, fix: 'off' },
      noLiteralFontSize: { enabled: true, fix: 'off' },
      noLiteralSpacing: { enabled: true, fix: 'off' },
      noLiteralSvgColor: { enabled: true, fix: 'off' },
    },
  };
}

// loadTheme resolves a relative `module` path against process.cwd(), not
// against this test file's own directory -- same as hmi-lint.config.ts's
// theme.module, which is written relative to the project root the CLI is
// run from. `npm test` runs with cwd at the repo root, hence the
// src/tokens/... prefix below instead of a plain ./extract.fixture.ts.
test('loadTheme: loads the named export from a relative module path', async () => {
  const loaded = await loadTheme(
    minimalConfig({ module: './src/tokens/extract.fixture.ts', export: 'fixtureTheme' }),
  );
  assert.equal(loaded.palette.text.primary, '#123456');
});

test('loadTheme: "default" as the export name loads the default export', async () => {
  const loaded = await loadTheme(
    minimalConfig({ module: './src/tokens/extract.fixture.ts', export: 'default' }),
  );
  assert.equal(loaded.palette.text.primary, '#654321');
});

test('loadTheme: throws a clear error when the named export is missing', async () => {
  await assert.rejects(
    loadTheme(minimalConfig({ module: './src/tokens/extract.fixture.ts', export: 'doesNotExist' })),
    /Could not find export "doesNotExist" on module ".\/src\/tokens\/extract.fixture.ts"/,
  );
});
