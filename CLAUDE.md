# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Configurable linting for HMI/MUI UIs: design-token consistency (colors, font
sizes, spacing), MUI theme usage, inline/JSX SVG coloring, and accessibility
(structural a11y + WCAG contrast). The linter reads rule *shape* from the
theme's structure, not from hardcoded values, so it stays correct as the
style guide evolves.

The project is really two halves, run by two different things:

- **Static half**: custom [GritQL](https://biomejs.dev/linter/plugins/)
  rules in `rules/*.grit`, run by Biome itself (`biome lint`/`biome ci`, or
  any editor's Biome extension). Wired into `biome.json`'s `plugins` array —
  a `.grit` file does nothing until it's listed there.
- **Theme-aware half**: the `hmi-lint` CLI (`src/cli.ts`), for anything that
  needs the theme's *real values* rather than just its shape — currently
  just WCAG contrast checking (`src/contrast/check.ts`), which needs actual
  color math on palette tokens that a static AST linter can't do.

Both halves share `src/tokens/extract.ts`'s `loadTheme`/`extractTokens` —
the one place that actually imports and flattens the configured theme
object, regardless of which command asked for it.

## Commands

```
npm install

npm run tokens:extract     # theme -> tokens.generated.json
npm run tokens:diff        # diff current theme against tokens.snapshot.json
npm run cli -- tokens:snapshot   # commit current extraction as new baseline (no npm alias)

npm run contrast           # WCAG contrast check on configured pairs (src/contrast/check.ts)
npm run lint:biome         # biome lint only, no contrast check
npm run format             # biome format --write

npm run check              # local dev: biome lint (rules + a11y) + contrast
npm run check -- --write             # apply safe autofixes
npm run check -- --write --unsafe    # also apply unsafe autofixes (review the diff)
npm run ci                 # CI entrypoint: biome ci (no mutation) + contrast; non-zero exit on failure

npm run build              # tsc -> dist/ (also the only type-check; there's no separate typecheck script)
npm test                   # extraction/diff/contrast unit tests + spacing safe-fix (shells out to real biome)
npm run test:functional    # slow: spins up a throwaway Verdaccio registry, publishes, installs, lints end-to-end
```

`npm run cli -- <subcommand>` reaches any CLI subcommand without an npm
alias. All subcommands accept `-c/--config <path>` (default
`./hmi-lint.config.ts`).

Run a single test file directly, e.g.:
```
node --import tsx --test src/tokens/diff.test.ts
```

`examples/violations.tsx` is a fixture with intentional violations (plus a
clean counterpart) for developing/verifying rules —
`npx biome lint examples/violations.tsx` shows every rule fire.
`npx biome search "\`padding: \$value\`" examples/violations.tsx` runs a
GritQL pattern ad hoc without wiring it into `biome.json` first, useful
while iterating on a new pattern.

## Architecture

- `src/config.ts` — the `HmiLintConfig` shape (`theme`, `tokens`,
  `contrast`, `rules`). `hmi-lint.config.ts` at the repo root is the actual
  config instance, currently pointed at `examples/mock-theme.ts` as a
  stand-in until a real theme package exists (swap `theme.module`/`export`
  when it does — nothing else needs to change, since extraction only
  assumes `.palette`/`.typography`/`.spacing`/`.breakpoints` shape).
- `src/tokens/extract.ts` — `loadTheme` (dynamic-imports the configured
  theme module) and `extractTokens` (flattens it into dot-path tokens).
  Shared by every CLI command.
- `src/tokens/diff.ts` — diffs two extracted-token snapshots (used by
  `tokens:diff`).
- `src/contrast/check.ts` — checks configured foreground/background token
  pairs from `contrast.pairs` against WCAG AA minimums
  (`contrast.minRatioNormalText`/`minRatioLargeText`).
- `src/cli.ts` — Commander-based CLI wiring all of the above into
  `tokens:extract`/`tokens:diff`/`tokens:snapshot`/`contrast`/`check`/`ci`.
  `check` shells out to `biome lint` (with `--write`/`--unsafe`
  passthrough); `ci` shells out to `biome ci` (no mutation) — both then run
  the contrast check.
- `rules/*.grit` — the four custom Biome plugin rules. See
  `rules/README.md` for the full GritQL anatomy walkthrough (metavariables,
  `register_diagnostic`, `fix_kind`, the safe-fix pattern used by
  `no-literal-spacing`) before writing or editing one — don't rediscover
  that from scratch:
  - `no-literal-colors` / `no-literal-font-size` — diagnostic-only
    (`fix_kind = unsafe` with no rewrite): picking the correct
    `theme.palette.*`/`theme.typography.*` token means guessing intent, so
    there's nothing safe to auto-apply.
  - `no-literal-spacing` — mixed: px values that are an exact multiple of
    the 8px MUI spacing scale rewrite safely to `theme.spacing(n)` (same
    rendered pixel value, enumerated branch-by-branch in the `.grit` file);
    everything else is diagnostic-only.
  - `no-literal-svg-color` — rewrites `fill`/`stroke` to `currentColor` but
    marked `fix_kind = unsafe` since that's a real rendering change (icon
    now inherits ambient `color`), not just a reference swap.
  - None of these are scoped to MUI's `sx` prop specifically — they match
    any `key: value` shaped object property, so plain `style={{ color: ...
    }}` on a native element is flagged the same as `sx={{ color: ... }}`.
  - All four report under the single shared `lint/plugin` Biome category
    (GritQL plugins don't get individual suppression keys), so a
    `// biome-ignore lint/plugin: <reason>` comment silences *all* of
    hmi-linter's rules on that line, not just one.
  - Standalone `.svg` files and plain HTML/CSS strings are out of scope for
    these rules — Biome's GritQL plugins only parse JS/TS/CSS/JSON, not
    HTML/XML. (Planned follow-up: a separate SVGO-based lane for standalone
    SVGs, exposed as its own CLI command — see README's "Status / not yet
    done".)
- `examples/external-app/` — a full worked example of a *consuming* app
  (with its own unrelated Biome config) adopting hmi-linter's rules via
  `biome.json`'s `plugins` array, plus using the token/contrast CLI against
  a real WCAG contrast failure. Useful as a reference when changing how the
  package is consumed downstream.

## Gotchas

- **Biome only sees `src/**` and `examples/**`** (`biome.json`
  `files.includes`). Root files (`hmi-lint.config.ts`), `test/`, and
  `rules/*.grit` are never linted or formatted by Biome. That's why
  `no-literal-spacing.test.ts` writes its scratch fixture to
  `examples/.tmp-*.tsx`: a fixture anywhere else would silently produce no
  diagnostics. Any new rule test must do the same.
- **`npm run lint:biome` / `check` exit non-zero on this repo by design**,
  because `examples/violations.tsx` has intentional violations. A failing
  exit code here is not proof you broke anything. Diff the diagnostics
  instead.
- **ESM + NodeNext**: relative imports in `src/` need the `.js` extension
  (`./tokens/extract.js`), even though the files are `.ts`. Run TS via `tsx`
  (`node --import tsx ...`), not `ts-node`.
- **Formatting is mixed, so match the file you're in.** Non-test `src/*.ts`
  is Biome-formatted (tabs, double quotes), but the `*.test.ts`/fixture
  files and root configs use 2-space, single quotes and are *not*
  Biome-formatted. **Don't run `npm run format` or `biome format --write
  src`**: it restyles every test file and buries the real diff. Format
  only the specific files you changed, if any.
- **Theme package resolution**: `loadTheme(config, baseDir)` resolves a
  package `theme.module` (e.g. `@acme/design-system`) from `baseDir`, which
  the CLI sets to the config file's directory, via `import-meta-resolve`.
  Never go back to a bare `import(specifier)`: that resolves from
  hmi-linter's own install location and breaks linked/pnpm installs.
  Relative `./` paths still resolve from `process.cwd()`.
- **`hmi-lint.config.ts`'s `rules` block is not wired up**: it's
  documentation only. Fix safety actually lives in each `.grit` file's
  `fix_kind`. Changing `fix: 'safe'` in the config does nothing.
- **`tokens.snapshot.json` is committed; `tokens.generated.json` is
  gitignored.** Only regenerate the snapshot when a theme change is
  intended, and call that out in the commit.
- After changing contrast pairs or the theme, run `npm run contrast`. It's
  the only check that looks at real color values.

## Workflow

- Work on a feature branch and open a PR into `main`. Never commit
  directly to `main`.
- Before calling work done, run `npm test` plus `npx biome lint
  examples/violations.tsx` if any rule changed. Run `npm run
  test:functional` only when packaging/consumption changed (`package.json`
  `files`/`bin`, `examples/external-app/`), since it's slow.
- When behavior or commands change, keep `README.md` (esp. "Commands" and
  "Status / not yet done") and this file in sync.

## Adding a new `.grit` rule

Follow `rules/README.md`'s full checklist: write the rule, add it to
`biome.json`'s `plugins`, add a firing case to `examples/violations.tsx`,
verify with `biome lint`/`--write`/`--write --unsafe` as appropriate, add a
regression test modeled on `src/rules/no-literal-spacing.test.ts` if there's
a rewrite, and update the `## How it's built` list in the top-level
`README.md` plus `hmi-lint.config.ts`'s `rules` block comment.
