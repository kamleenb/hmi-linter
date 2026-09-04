/**
 * This app's own hmi-lint config -- points `theme.module` at its own
 * ./theme.ts rather than hmi-linter's internal mock theme. Nothing about
 * the tokens:extract / tokens:diff / contrast commands changes: they read
 * whatever theme this config points them at.
 */
import type { HmiLintConfig } from 'hmi-linter/dist/config.js';

const config: HmiLintConfig = {
  theme: {
    module: './theme.ts',
    export: 'theme',
  },
  tokens: {
    outFile: './tokens.generated.json',
    snapshotFile: './tokens.snapshot.json',
  },
  contrast: {
    minRatioNormalText: 4.5,
    minRatioLargeText: 3,
    pairs: [
      ['palette.text.primary', 'palette.background.default'],
      ['palette.text.secondary', 'palette.background.default'],
      ['palette.primary.contrastText', 'palette.primary.main'],
      ['palette.error.contrastText', 'palette.error.main'],
    ],
  },
  rules: {
    noLiteralColors: { enabled: true, fix: 'unsafe' },
    noLiteralFontSize: { enabled: true, fix: 'unsafe' },
    noLiteralSpacing: { enabled: true, fix: 'safe' },
    noLiteralSvgColor: { enabled: true, fix: 'unsafe' },
  },
};

export default config;
