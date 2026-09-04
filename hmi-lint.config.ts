/**
 * HMI Linter configuration.
 *
 * `theme` tells the extractor how to load your MUI theme. Point it at the
 * real theme package once you have it — until then this points at the local
 * mock theme so the rest of the pipeline (extraction, diff, contrast checks)
 * can be built and tested end-to-end.
 *
 * Example once the real package arrives:
 *   theme: { module: '@yourorg/design-system', export: 'theme' }
 */
import type { HmiLintConfig } from './src/config.js';

const config: HmiLintConfig = {
  theme: {
    // Path or package specifier to import from.
    module: './examples/mock-theme.ts',
    // Named export on that module holding the MUI theme object.
    // Use 'default' if the module does `export default theme`.
    export: 'theme',
  },
  tokens: {
    // Where extracted tokens are written.
    outFile: './tokens.generated.json',
    // Snapshot compared against by `hmi-lint tokens:diff`.
    snapshotFile: './tokens.snapshot.json',
  },
  contrast: {
    // Minimum WCAG contrast ratios to enforce.
    minRatioNormalText: 4.5,
    minRatioLargeText: 3,
    // Named foreground/background token pairs to check, expressed as
    // dot-paths into the extracted tokens (see tokens.generated.json).
    pairs: [
      ['palette.text.primary', 'palette.background.default'],
      ['palette.text.secondary', 'palette.background.default'],
      ['palette.text.primary', 'palette.background.paper'],
      ['palette.primary.contrastText', 'palette.primary.main'],
      ['palette.secondary.contrastText', 'palette.secondary.main'],
      ['palette.error.contrastText', 'palette.error.main'],
    ],
  },
  rules: {
    // NOT YET WIRED UP: this block documents intent, but fix safety is
    // currently set directly per-rule via `fix_kind` in each rules/*.grit
    // file. Making this config the real source of truth would mean
    // templating fix_kind into the .grit files at build time. Left as a
    // documented follow-up rather than built speculatively — see README's
    // "Status / not yet done".
    //
    // Current per-rule reality:
    // - noLiteralColors / noLiteralFontSize: diagnostic-only, no rewrite.
    //   Picking the right theme.* token means guessing intent, so there's
    //   nothing safe to auto-apply.
    // - noLiteralSpacing: "safe" fix for values that are an exact multiple
    //   of the 8px spacing scale (rewritten to theme.spacing(n), same
    //   pixel value either way) — see rules/README.md. Everything else
    //   (odd px values) is diagnostic-only, same reasoning as above.
    // - noLiteralSvgColor: has a rewrite (-> currentColor) but it's marked
    //   "unsafe" because it's a real visual change, not just a reference
    //   swap — only apply it where inheriting the surrounding color is
    //   actually the intent.
    noLiteralColors: { enabled: true, fix: 'unsafe' },
    noLiteralFontSize: { enabled: true, fix: 'unsafe' },
    noLiteralSpacing: { enabled: true, fix: 'safe' },
    noLiteralSvgColor: { enabled: true, fix: 'unsafe' },
  },
};

export default config;
