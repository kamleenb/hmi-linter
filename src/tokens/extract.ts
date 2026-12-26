import path from "node:path";
import { pathToFileURL } from "node:url";
import { resolve as resolveModule } from "import-meta-resolve";
import type { HmiLintConfig } from "../config.js";

export interface ExtractedTokens {
	extractedAt: string;
	palette: Record<string, unknown>;
	typography: Record<string, unknown>;
	spacing: { base: unknown; scale: number[] };
	breakpoints: Record<string, unknown>;
}

/**
 * Loads the theme object referenced by config, tolerating either a real MUI
 * theme (from `createTheme()`) or any plain object shaped like one — the
 * eventual npm package doesn't have to construct it via MUI's API for this
 * to work, it just needs `.palette` / `.typography` / `.spacing` /
 * `.breakpoints` properties.
 *
 * A package specifier (e.g. `@acme/design-system`) is resolved from
 * `baseDir` (the consuming project, i.e. the config file's directory), not
 * from wherever hmi-linter itself is installed. A plain `import(specifier)`
 * here would resolve relative to this file, which only finds the theme
 * package by luck of npm hoisting, and fails outright when hmi-linter is
 * linked (`file:` dep, `npm link`, monorepo workspaces) or under pnpm.
 * Relative paths keep resolving against process.cwd(), as before.
 */
export async function loadTheme(
	config: HmiLintConfig,
	baseDir: string = process.cwd(),
): Promise<Record<string, any>> {
	const specifier = config.theme.module;
	let resolved: string;
	if (specifier.startsWith(".")) {
		resolved = pathToFileURL(path.resolve(specifier)).href;
	} else {
		// Trailing slash matters: the parent URL must point *inside* baseDir.
		const parent = pathToFileURL(path.join(path.resolve(baseDir), "/")).href;
		try {
			resolved = resolveModule(specifier, parent);
		} catch (err: any) {
			throw new Error(
				`Could not resolve theme module "${specifier}" from ${baseDir}. ` +
					`Is it installed in this project? (${err.code ?? err.message})`,
			);
		}
	}

	const mod = await import(resolved);
	const theme =
		config.theme.export === "default" ? mod.default : mod[config.theme.export];

	if (!theme || typeof theme !== "object") {
		throw new Error(
			`Could not find export "${config.theme.export}" on module "${specifier}". ` +
				`Check hmi-lint.config.ts's theme.module / theme.export.`,
		);
	}
	return theme;
}

function flattenPalette(palette: Record<string, any>): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(palette ?? {})) {
		if (value && typeof value === "object") {
			for (const [subKey, subValue] of Object.entries(value)) {
				if (typeof subValue === "string") {
					out[`${key}.${subKey}`] = subValue;
				}
			}
		} else if (typeof value === "string") {
			out[key] = value;
		}
	}
	return out;
}

function flattenTypography(
	typography: Record<string, any>,
): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(typography ?? {})) {
		if (value && typeof value === "object" && "fontSize" in value) {
			out[key] = {
				fontSize: value.fontSize,
				fontWeight: value.fontWeight,
				lineHeight: value.lineHeight,
			};
		} else if (typeof value === "string" || typeof value === "number") {
			out[key] = value;
		}
	}
	return out;
}

function spacingScale(spacingFn: any): number[] {
	// MUI's theme.spacing is a function; sample the multiples we care about.
	if (typeof spacingFn === "function") {
		return [0, 0.5, 1, 1.5, 2, 3, 4, 6, 8].map((m) => {
			const v = spacingFn(m);
			return typeof v === "string" ? Number.parseFloat(v) : v;
		});
	}
	return [];
}

export function extractTokens(theme: Record<string, any>): ExtractedTokens {
	return {
		extractedAt: new Date().toISOString(),
		palette: flattenPalette(theme.palette),
		typography: flattenTypography(theme.typography),
		spacing: {
			base:
				typeof theme.spacing === "function" ? theme.spacing(1) : theme.spacing,
			scale: spacingScale(theme.spacing),
		},
		breakpoints: theme.breakpoints?.values ?? {},
	};
}

/**
 * Resolve a dot-path like "palette.text.primary" against extracted tokens.
 * `palette`/`typography` are flat maps keyed by the *remaining* dot-path
 * (see flattenPalette/flattenTypography), so everything after the namespace
 * is rejoined into a single key rather than walked node-by-node.
 */
export function resolveTokenPath(
	tokens: ExtractedTokens,
	dotPath: string,
): string | undefined {
	const [namespace, ...rest] = dotPath.split(".");
	if (namespace === "palette" || namespace === "typography") {
		const value = (tokens as any)[namespace]?.[rest.join(".")];
		return typeof value === "string" ? value : undefined;
	}
	let cur: any = tokens;
	for (const part of dotPath.split(".")) {
		if (cur == null) return undefined;
		cur = cur[part];
	}
	return typeof cur === "string" ? cur : undefined;
}
