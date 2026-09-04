# The `.grit` rules

This directory holds the linter's custom rules, written in
[GritQL](https://biomejs.dev/linter/plugins/) — Biome's pattern-matching
query language for describing "find this AST shape, optionally rewrite it."
Biome loads each file as a **plugin**; the top-level `biome.json`'s
`plugins` array is what wires a `.grit` file into the lint run:

```json
{
  "plugins": [
    "./rules/no-literal-colors.grit",
    "./rules/no-literal-font-size.grit",
    "./rules/no-literal-spacing.grit",
    "./rules/no-literal-svg-color.grit"
  ]
}
```

Anything not in that list is inert — dropping a new `.grit` file in this
folder does nothing on its own; see "Adding a new rule" below.

## Anatomy of a rule

Every file here follows the same shape. Take `no-literal-font-size.grit`:

```grit
language js(typescript, jsx)

`fontSize: $value` as $prop where {
    or {
        $value <: r"^['\"]\d+(?:\.\d+)?(?:px|rem|em)['\"]$",
        $value <: r"^\d+(?:\.\d+)?$"
    },
    register_diagnostic(
        span = $prop,
        message = "Hardcoded font size. Reference theme.typography.*.fontSize ...",
        severity = "warn",
        fix_kind = "unsafe"
    )
}
```

- **`language js(typescript, jsx)`** — required first line; tells Biome which
  parser/dialects this pattern runs against.
- **Backtick snippets** (`` `fontSize: $value` ``) are the actual code
  pattern to match, written as a small snippet of real syntax. `$value` is a
  **metavariable**: it binds whatever AST node sits in that position so the
  rest of the rule can reference it.
- **`as $prop`** captures the *whole* matched node (here, the entire
  `fontSize: ...` property) under its own name, distinct from the
  sub-pieces (`$value`) captured inside the snippet. `register_diagnostic`
  below points `span` at `$prop` so the whole property gets underlined, not
  just the value.
- **`where { ... }`** is a list of conditions/side-effects, evaluated in
  order — think of it as the rule's body, all of which must hold for the
  match to count.
- **`r"..."`** is a regex literal matched against a metavariable's source
  text. This is how these rules stay purely syntactic: they check the
  *shape* of a literal (does it look like a hex color / a px value?) without
  needing to know the theme's actual values.
- **`or { ... }`** tries each branch in turn; the rule matches if any one
  does. Used both for "multiple unrelated patterns can trigger this rule"
  (`no-literal-svg-color`'s `fill=` vs `stroke=` case) and for "try the
  specific/safe cases before falling back to a general case"
  (`no-literal-spacing`'s exact-multiple branches before its catch-all
  regex — see below).
- **`register_diagnostic(...)`** is what actually reports the finding:
  - `span` — which captured node the squiggly underline covers.
  - `message` — shown to the developer; these are written to explain *why*
    (drift risk) and *what to do instead*, not just "this is hardcoded."
  - `severity` — `"warn"` here throughout; could be `"error"` to fail CI.
  - `fix_kind` — `"safe"` or `"unsafe"`. This only matters for diagnostics
    that *also* have a rewrite attached (see next point) — it has no effect
    if there's nothing to apply. `"safe"` fixes apply with
    `biome lint --write`; `"unsafe"` ones need `--write --unsafe` as well.
    Diagnostics show either way, with no flags at all.
- **`=>`** is the rewrite operator: `$node <: pattern => replacement`
  replaces the matched span with the replacement's source text if the match
  succeeds. Not every rule has one — `no-literal-colors` and
  `no-literal-font-size` are diagnostic-only today (there's no safe *or*
  useful unsafe rewrite: picking the right `theme.palette.*` /
  `theme.typography.*` token means guessing intent from a bare color/number,
  which the tool can't do reliably).

## What "safe" actually means here

A fix is only as safe as its rewrite is *unambiguous*. That's why:

- **`no-literal-svg-color`** has a rewrite (`fill="#3366ff"` →
  `fill="currentColor"`) but it's `fix_kind = "unsafe"`: swapping to
  `currentColor` is a genuine rendering change (the icon now inherits
  whatever `color` is in scope), not just a different way of writing the
  same value. That's a judgment call for a human, not something to apply
  automatically.
- **`no-literal-spacing`** is a mix. Most px values are still
  diagnostic-only (converting `'13px'` to a `theme.spacing(n)` call means
  guessing which `n` the author meant — there isn't one). But values that
  are an *exact* multiple of the default 8px MUI spacing unit — `'16px'`,
  `'4px'`, `'32px'`, etc., enumerated in 4px steps from 0 to 80px — have
  exactly one correct `theme.spacing(n)` (`theme.spacing(2)`,
  `theme.spacing(0.5)`, `theme.spacing(4)`) that renders to the *identical*
  pixel value. No guessing involved, so those are `fix_kind = "safe"`. The
  rule's `or` block lists each exact literal (with its `=>` rewrite) before
  the general regex catch-all with no rewrite, so an exact match takes the
  specific branch and everything else falls through to the warning-only
  branch. See `rules/no-literal-spacing.grit` for the full table.

  This assumes `theme` is already imported/in scope in the file being
  fixed — the rewrite can't add an import. That's an existing precondition
  of the manual guidance too (the diagnostic message already tells the
  developer to reference `theme.spacing(n)`); the autofix just does the
  same substitution automatically when it's unambiguous.

## Ignoring a diagnostic intentionally

Sometimes a hardcoded value really is intentional (a one-off brand color, a
pixel value that doesn't belong on the spacing scale). Every diagnostic's
message ends with a reminder of how to suppress it, via Biome's normal
suppression-comment mechanism:

```tsx
// biome-ignore lint/plugin: brand red, not a theme color -- see DESIGN-123
<Box sx={{ color: '#ff0000' }}>
```

or, for a whole file that isn't being migrated yet:

```tsx
// biome-ignore-all lint/plugin: legacy screen, ported in a follow-up
```

**The category is `lint/plugin`, not a per-rule name.** Biome doesn't give
GritQL plugin rules individual suppression keys the way built-in rules get
(`lint/style/noNonNullAssertion`, etc.) — every custom rule in this
directory reports under the one shared `plugin` category. That means a
`// biome-ignore lint/plugin: ...` comment silences *all* of hmi-linter's
rules on that line, not just the one you meant to allow — if a line trips
both `no-literal-colors` and `no-literal-spacing`, ignoring one ignores
both. Put the reason in the comment so it's clear at review time what's
actually being allowed, and keep the ignored line as narrow as possible
(don't ignore a whole multi-prop `sx={{ ... }}` object just to allow one
property).

## Adding a new rule

1. Write the `.grit` file here, following the shape above. Biome's
   [GritQL plugin docs](https://biomejs.dev/linter/plugins/) cover the full
   pattern language (this project only uses a subset).
2. Add its path to `plugins` in `biome.json`.
3. Add a case to `examples/violations.tsx` (or a new fixture) so the rule
   has something to fire on, and confirm with:
   ```
   npx biome lint examples/violations.tsx
   ```
4. If the rule has a rewrite, verify both the fix and the "left alone"
   case explicitly — `npx biome lint --write <file>` (safe) or
   `--write --unsafe` (unsafe) — and add a regression test like
   `src/rules/no-literal-spacing.test.ts`, which runs `biome lint --write`
   against a scratch fixture and asserts on the rewritten output.
5. Update the `## How it's built` list in the top-level `README.md` and,
   if the rule has a fix, `hmi-lint.config.ts`'s `rules` block comment.

## Debugging a rule

`biome search` runs a GritQL pattern ad hoc, without needing to wire it
into `biome.json` first — useful when iterating on a pattern:

```
npx biome search "\`padding: \$value\`" examples/violations.tsx
```
