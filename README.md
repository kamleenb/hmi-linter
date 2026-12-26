# hmi-linter

Configurable linting for HMI/MUI UIs: design-token consistency (colors, font
sizes, spacing), MUI theme usage, inline/JSX SVG coloring, and accessibility
(built-in structural a11y rules + WCAG contrast checks). Built to track a
style guide that changes over time — the linter reads from your theme, not
from hardcoded rule values, wherever that's possible.

## How it's built

- **[Biome](https://biomejs.dev)** is the linter/formatter engine (matches
  the team's existing toolchain). Custom rules are written as
  [GritQL plugins](https://biomejs.dev/linter/plugins/) in `rules/*.grit` —
  see [`rules/README.md`](rules/README.md) for how the rule files
  themselves are structured and how to add one:
  - `no-literal-colors` — hardcoded hex/rgb/hsl in object properties (e.g.
    `sx={{ color: '#fff' }}`, `styled()` calls). Suggests referencing
    `theme.palette.*` instead. Diagnostic-only — no safe fix exists, since
    picking the right token means guessing intent.
  - `no-literal-font-size` — hardcoded `fontSize` values. Suggests
    `theme.typography.*.fontSize`. Diagnostic-only, same reasoning.
  - `no-literal-spacing` — hardcoded px margin/padding/gap. Values that are
    an exact multiple of the 8px MUI spacing scale (e.g. `'16px'`) are
    **safely autofixed** to `theme.spacing(n)` — same rendered pixel value,
    no guessing. Everything else is diagnostic-only.
  - `no-literal-svg-color` — hardcoded `fill`/`stroke` on inline JSX
    `<svg>`/`<path>` elements. Ships a rewrite to `currentColor`, marked
    unsafe since that's a real rendering change, not just a reference swap.
  - Biome's built-in `a11y` rule group is enabled in `biome.json` for
    structural checks (alt text, aria roles, etc.) — no custom code needed
    for those.
  - Each rule's `fix_kind` controls autofix: `"safe"` fixes apply with
    `biome lint --write`; `"unsafe"` ones require `--write --unsafe` as
    well. Diagnostics always show without either flag.
  - None of these rules are scoped to a specific prop like `sx` — they match
    any object property shaped like `key: value`, wherever it appears. A
    plain native element using React's own `style` object
    (`<div style={{ color: '#ff0000' }}>`) gets flagged exactly the same as
    `<Box sx={{ color: '#ff0000' }}>`. Bypassing MUI's components for
    vanilla HTML tags doesn't bypass the token rules. (What this *doesn't*
    cover: an actual standalone `.html` file, or a CSS string like
    `style="color: red"` — Biome's GritQL plugins only target JavaScript,
    CSS, and JSON today, not HTML, so that would need a different tool
    entirely, the same way standalone `.svg` files do below.)
  - A hardcoded value is sometimes intentional. Every diagnostic message
    says how to allow it: `// biome-ignore lint/plugin: <reason>` above the
    line (or `// biome-ignore-all lint/plugin: <reason>` for a whole file).
    That category is shared by all four rules — see
    [`rules/README.md`](rules/README.md#ignoring-a-diagnostic-intentionally)
    for the scoping caveat that comes with that.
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

## Biome vs. the `hmi-lint` CLI

This tool is really two halves, run by two different things:

- **The static half** is the Grit rules above, run by Biome itself
  (`biome lint`, or any editor's Biome extension) — no custom CLI needed.
  Installing this package and adding `plugins` entries to your `biome.json`
  is enough (see "Using hmi-linter in another project" below).
- **The theme-aware half** is `hmi-lint`, this package's own CLI
  (`src/cli.ts`), for anything that needs your theme's *real values*, not
  just its shape. WCAG contrast checking is the reason it exists: that
  needs actual color math on your palette, which a static AST linter can't
  do (see `src/contrast/check.ts`).

`hmi-lint` wraps four commands:

- `tokens:extract` — imports your theme (via `hmi-lint.config.ts`'s
  `theme.module`), flattens it, writes `tokens.generated.json`.
- `tokens:diff` — extracts fresh and diffs against the committed
  `tokens.snapshot.json`, so a theme package bump shows exactly what
  changed.
- `tokens:snapshot` — commits the current extraction as the new baseline.
- `contrast` — runs the WCAG check against your configured
  foreground/background pairs; exits 1 on any failing pair.
- `check` — convenience wrapper: `biome lint` (with `--write`/`--unsafe`
  passthrough) plus `contrast`, one command for both halves. Meant for local
  dev, where you may want fixes applied.
- `ci` — the pipeline equivalent of `check`: runs `biome ci` instead of
  `biome lint` (checks formatting/linting/assist without modifying
  anything, matching what `biome ci` itself does) plus `contrast`, and
  exits non-zero if either fails. No `--write` — a CI run shouldn't be
  mutating files. This is the one to point a CI pipeline at
  (`npx hmi-lint ci`); `check` is the one to run locally.

Both halves ultimately share `src/tokens/extract.ts`'s `loadTheme` — that's
the one place that actually finds and reads your theme object, regardless
of which command asked for it.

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

A package `theme.module` is resolved from the directory holding your
`hmi-lint.config.ts`, i.e. your project, not from wherever hmi-linter
itself is installed. So the theme package just needs to be a dependency of
your app; this works the same with npm, pnpm, workspaces, or a linked
(`file:`/`npm link`) hmi-linter. The export must be a finished theme
object: if the package exports a factory (`createAppTheme('dark')`) or
several themes, add a small local module that builds the one to check and
point `theme.module` at that instead.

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
npm run ci                 # pipeline entrypoint: `biome ci` (no modifications) + contrast check

npm test                   # unit tests: tokens/extract+diff, contrast, the spacing safe-fix
npm run test:functional    # slower: publishes to a throwaway local registry, installs, lints (see below)
npm run lint:biome         # biome lint only, no contrast check
npm run format              # biome format --write
```

`examples/violations.tsx` is a fixture with intentional violations (and a
clean counterpart) used to develop/verify the rules — `npm run lint:biome
examples/violations.tsx` is a quick way to see every rule fire.

`npm test` is the fast unit-test loop (extraction/diff/contrast logic, plus
an integration test that runs the real `no-literal-spacing` plugin against
scratch fixtures). `npm run test:functional`
(`test/functional/private-registry-install-and-lint.test.ts`) is a slower,
network-touching end-to-end test: it spins up
[Verdaccio](https://verdaccio.org/) (a throwaway private npm registry) on
an ephemeral port, publishes the real built package to it, installs it into
a fresh temp project from nothing but that registry, and asserts Biome
actually lints (and safely autofixes) using the installed rules — proof
that a real `npm install hmi-linter` works end to end, not just the
`file:../..` shortcut `examples/external-app/` uses for its day-to-day demo.
Kept out of the fast suite since it hits the network and takes a few
seconds to spin the registry up.

## Using hmi-linter in another project

Once this package is published (or installed from a local path/tarball —
`npm install /path/to/hmi-linter` or `npm install hmi-linter@<tarball-url>`
work the same way), a consuming app picks up its rules like this:

1. **Install it.**
   ```
   npm install --save-dev hmi-linter
   ```
2. **Point your `biome.json` at its rules.** Add a `plugins` entry per rule
   — nothing else in your existing `biome.json` needs to change:
   ```json
   {
     "plugins": [
       "./node_modules/hmi-linter/rules/no-literal-colors.grit",
       "./node_modules/hmi-linter/rules/no-literal-font-size.grit",
       "./node_modules/hmi-linter/rules/no-literal-spacing.grit",
       "./node_modules/hmi-linter/rules/no-literal-svg-color.grit"
     ]
   }
   ```
   (Biome's `extends` field can't shortcut this — see
   [`examples/external-app/README.md`](examples/external-app/README.md)
   for why, and for a full worked example of an app with its own unrelated
   Biome settings adopting these rules alongside them.)
3. **Run Biome as you already do.** `biome lint` picks the new rules up
   automatically; `biome lint --write` applies the safe fixes (currently
   just `no-literal-spacing`'s exact-multiple cases — see
   [`rules/README.md`](rules/README.md)); `--write --unsafe` also applies
   the rest.
4. **(Optional) use the token/contrast tooling.** These commands are
   separate from the Biome rules and need your own `hmi-lint.config.ts`
   pointing at your own theme (see "The theme is the source of truth"
   above) — `examples/external-app/` has a full worked example of this,
   including a real WCAG contrast failure it catches:
   ```
   npx hmi-lint tokens:extract   # your theme -> tokens.generated.json
   npx hmi-lint tokens:snapshot  # commit as the baseline for future diffs
   npx hmi-lint contrast         # WCAG AA check on your configured pairs
   npx hmi-lint check            # both: biome lint + contrast, one command
   ```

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
- `no-literal-colors` and `no-literal-font-size` are still diagnostic-only
  for the same reason `no-literal-svg-color`'s rewrite is unsafe: there's
  no exact-match table for them the way `no-literal-spacing` has one for
  the 8px scale. If your theme's color/font-size values are worth hardcoding
  a lookup table for (the way spacing's 8px scale was), the same enumerated
  `or {}` pattern would apply — see `rules/README.md`.
