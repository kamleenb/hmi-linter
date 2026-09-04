# Example: consuming hmi-linter from another app

This folder is a stand-in for a *separate* project — one with its own
Biome config, its own formatting/rule preferences, and its own file layout
— that adds `hmi-linter` as a dependency purely to pick up its custom
design-token rules (`no-literal-colors`, `no-literal-font-size`,
`no-literal-spacing`, `no-literal-svg-color`).

## The pattern

`biome.json` in this folder is a realistic "someone else's app" config:
3-space indent, a 100-char line width, its own `files.includes` scoped to
`src/**` — none of that has anything to do with hmi-linter. The only line
that came from adopting this package is `plugins`:

```json
"plugins": [
  "./node_modules/hmi-linter/rules/no-literal-colors.grit",
  "./node_modules/hmi-linter/rules/no-literal-font-size.grit",
  "./node_modules/hmi-linter/rules/no-literal-spacing.grit",
  "./node_modules/hmi-linter/rules/no-literal-svg-color.grit"
]
```

**Why not Biome's `extends`?** Biome configs support an `extends` field for
inheriting from another JSON file, which looks like the obvious fit here.
It doesn't work for this, though: relative paths *inside* an extended file
(like the `./rules/*.grit` paths in this package's own `biome.json`) are
resolved relative to the extending project's config, not the file that
declared them — so an extended `plugins` array ends up pointing at paths
that don't exist in the consumer's project. This was verified directly
against Biome 2.5.12 while building this example. The reliable pattern is
to declare `plugins` yourself, pointing into
`node_modules/hmi-linter/rules/`, exactly as above. Everything else in your
`biome.json` — `extends` included, if you use it for other shared config —
is unaffected.

`src/example.tsx` has one hardcoded color (no safe fix — picking the right
`theme.palette.*` token means guessing) and one hardcoded spacing value
that's an exact multiple of the 8px scale (safely autofixable to
`theme.spacing(n)`, see [`rules/README.md`](../../rules/README.md)).

## Bringing your own theme

The Biome rules above are static/syntactic — they don't need to know your
theme's actual values. The `tokens:extract` / `tokens:diff` / `contrast`
commands are different: they read your *real* theme object, so this app
also has its own `theme.ts` (a plain `createTheme()` call with this app's
own palette — deliberately different from hmi-linter's internal
`examples/mock-theme.ts`) and its own `hmi-lint.config.ts` pointing at it:

```ts
// hmi-lint.config.ts
import type { HmiLintConfig } from 'hmi-linter/dist/config.js';

const config: HmiLintConfig = {
  theme: { module: './theme.ts', export: 'theme' },
  tokens: { outFile: './tokens.generated.json', snapshotFile: './tokens.snapshot.json' },
  contrast: {
    minRatioNormalText: 4.5,
    minRatioLargeText: 3,
    pairs: [['palette.text.primary', 'palette.background.default'], /* ... */],
  },
  rules: { /* ... */ },
};

export default config;
```

That's the entire integration point: `theme.module` is just a path Node
resolves and imports (see `src/tokens/extract.ts`'s `loadTheme`) — it
doesn't have to be built with MUI's `createTheme()` at all, any object
shaped like one (`.palette` / `.typography` / `.spacing` / `.breakpoints`)
works. Running the extractor against this app's config pulls out *this
app's* colors, not the mock theme's:

```
$ node node_modules/hmi-linter/dist/cli.js contrast
  [PASS] palette.text.primary on palette.background.default — 14.63:1 (min 4.5:1)
  [FAIL] palette.text.secondary on palette.background.default — 4.45:1 (min 4.5:1)
  [PASS] palette.primary.contrastText on palette.primary.main — 4.50:1 (min 4.5:1)
  [PASS] palette.error.contrastText on palette.error.main — 4.53:1 (min 4.5:1)

3/4 pairs pass.
```

(That FAIL is real, not staged — this theme's `text.secondary` (`#6c757d`)
on `background.default` (`#f8f9fa`) is 0.05 short of WCAG AA. That's the
kind of thing this check exists to catch.) `tokens:extract` and
`tokens:snapshot` work the same way, reading this same config and theme.

Once installed for real, this is `npx hmi-lint contrast` — the CLI's
`--config` option defaults to `./hmi-lint.config.ts` in the current
directory, which is exactly this setup.

## Trying it yourself

This example lives inside the hmi-linter repo itself, so `node_modules`
isn't actually populated — in a real project you'd get `hmi-linter` there
via `npm install hmi-linter` (see the root `README.md`'s "Using hmi-linter
in another project"). To exercise this folder as-is, point
`node_modules/hmi-linter` at the repo root instead:

```
cd examples/external-app
mkdir -p node_modules
ln -s ../../.. node_modules/hmi-linter
npx --prefix ../.. biome lint .              # both rule sets fire
npx --prefix ../.. biome lint --write .      # applies the safe spacing fix
npm --prefix ../.. run build                 # only needed once, to produce dist/cli.js
node node_modules/hmi-linter/dist/cli.js tokens:extract  # reads THIS app's theme.ts
node node_modules/hmi-linter/dist/cli.js contrast        # WCAG check against it
```
