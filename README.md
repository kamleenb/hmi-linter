# hmi-linter

Configurable linting for HMI/MUI UIs: design-token consistency (colors, font
sizes, spacing), MUI theme usage, inline/JSX SVG coloring, and accessibility
(built-in structural a11y rules + WCAG contrast checks). Built to track a
style guide that changes over time — the linter reads from your theme, not
from hardcoded rule values, wherever that's possible.

## How it's built

- **[Biome](https://biomejs.dev)** is the linter/formatter engine (matches
  the team's existing toolchain). Custom rules are written as
  [GritQL plugins](https://biomejs.dev/linter/plugins/) in `rules/*.grit`:
  - `no-literal-colors` — hardcoded hex/rgb/hsl in object properties (e.g.
    `sx={{ color: '#fff' }}`, `styled()` calls). Suggests referencing
    `theme.palette.*` instead.
  - `no-literal-font-size` — hardcoded `fontSize` values. Suggests
    `theme.typography.*.fontSize`.
  - `no-literal-spacing` — hardcoded px margin/padding/gap. Suggests
    `theme.spacing(n)` / the MUI sx spacing-unit shorthand.
  - `no-literal-svg-color` — hardcoded `fill`/`stroke` on inline JSX
    `<svg>`/`<path>` elements. Ships a rewrite to `currentColor`.
  - Biome's built-in `a11y` rule group is enabled in `biome.json` for
    structural checks (alt text, aria roles, etc.) — no custom code needed
    for those.
  - Each rule's `fix_kind` controls autofix: `"safe"` fixes apply with
    `biome lint --write`; `"unsafe"` ones (the default here, since these are
    value-guessing rewrites) require `--write --unsafe`. Diagnostics always
    show without either flag.
- **WCAG contrast checking** is *not* something Biome's static AST linter can
  do (it needs actual color math on token values, not code patterns), so
  it's a separate small module (`src/contrast/check.ts`) that reads
  extracted palette tokens and checks configured foreground/background pairs
  against WCAG AA minimums (4.5:1 normal text, 3:1 large text/UI — see
  `hmi-lint.config.ts`).
- **Standalone `.svg` asset files** (not inline JSX) aren't handled yet —
  Biome doesn't parse XML/SVG. If/when that's needed, the plan is a
  separate lane using [SVGO](https://github.com/svg/svgo) with a custom
  plugin, exposed as its own CLI command rather than folded into Biome's fix
  pass.

## The theme is the source of truth

You don't yet have the theme npm package, so `hmi-lint.config.ts` points
`theme.module` at `./examples/mock-theme.ts`, a stand-in built with MUI's
`createTheme()`. **Once you have the real package**, change two lines in
`hmi-lint.config.ts`:

```ts
theme: {
  module: '@yourorg/design-system', // or wherever the theme is exported from
  export: 'theme',                  // the named export, or 'default'
},
```

Nothing else needs to change — extraction (`src/tokens/extract.ts`) only
assumes the loaded object has MUI-shaped `.palette` / `.typography` /
`.spacing` / `.breakpoints` properties, it doesn't care how the object was
constructed.

### Keeping the linter in sync as the style guide evolves

```
hmi-lint tokens:extract    # pull current tokens out of the theme -> tokens.generated.json
hmi-lint tokens:snapshot   # commit this as the new baseline -> tokens.snapshot.json
hmi-lint tokens:diff       # compare current theme against the last committed baseline
```

Run `tokens:diff` whenever the theme package bumps versions to see exactly
what changed (colors added/removed/changed, font sizes, spacing scale,
breakpoints) before running `tokens:snapshot` to accept the new baseline.
This is also useful as a lightweight design-review artifact since there's no
separate style-guide document today.

The token-consistency rules (`no-literal-colors` etc.) intentionally don't
need to know the specific palette values — they just enforce that code
reaches through `theme.*` rather than hardcoding. So day-to-day palette
tweaks in the theme package don't require touching the `.grit` rules at all.

## Commands

```
npm install

npm run tokens:extract     # theme -> tokens.generated.json
npm run tokens:diff        # diff against tokens.snapshot.json
npm run contrast           # WCAG contrast check on configured pairs
npm run check              # biome lint (rules + a11y) + contrast check
npm run check -- --write             # apply safe autofixes
npm run check -- --write --unsafe    # also apply unsafe autofixes (review the diff!)

npm test                   # unit tests for the diff/contrast logic
npm run lint:biome         # biome lint only, no contrast check
npm run format              # biome format --write
```

`examples/violations.tsx` is a fixture with intentional violations (and a
clean counterpart) used to develop/verify the rules — `npm run lint:biome
examples/violations.tsx` is a quick way to see every rule fire.

## Status / not yet done

- Real theme package not wired in yet (see above) — extraction has only
  been exercised against the mock theme.
- `hmi-lint.config.ts`'s `rules.*.fix` block is aspirational: today, fix
  safety is set directly per-rule in each `.grit` file's `fix_kind`, not
  read dynamically from this config. Wiring that up (e.g. a small
  templating step) is a reasonable follow-up once you know which rules you
  actually want to flip.
- Standalone `.svg` asset linting/fixing (SVGO lane) — not started.
- Layout-structure rules beyond spacing (e.g. enforcing `Stack`/`Grid`
  usage over ad hoc flexbox) — not started; flag specific patterns you want
  caught and they can be added as more `.grit` rules the same way as the
  existing ones.
