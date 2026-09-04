import { hex as hexContrast } from "wcag-contrast";
import type { HmiLintConfig } from "../config.js";
import { type ExtractedTokens, resolveTokenPath } from "../tokens/extract.js";

export interface ContrastResult {
	foregroundPath: string;
	backgroundPath: string;
	foreground?: string;
	background?: string;
	ratio?: number;
	minRequired: number;
	pass: boolean;
	reason?: string;
}

/**
 * Checks configured foreground/background token pairs against WCAG AA
 * contrast minimums. Uses `minRatioNormalText` for every pair since we don't
 * currently know which pairs back large text vs body text — tighten a given
 * pair's requirement by lowering it in config if you know it's large-text-only.
 */
export function checkContrast(
	tokens: ExtractedTokens,
	config: HmiLintConfig,
): ContrastResult[] {
	return config.contrast.pairs.map(([fgPath, bgPath]) => {
		const foreground = resolveTokenPath(tokens, fgPath);
		const background = resolveTokenPath(tokens, bgPath);
		const minRequired = config.contrast.minRatioNormalText;

		if (!foreground || !background) {
			return {
				foregroundPath: fgPath,
				backgroundPath: bgPath,
				foreground,
				background,
				minRequired,
				pass: false,
				reason: `Could not resolve ${!foreground ? fgPath : bgPath} in extracted tokens`,
			};
		}

		let ratio: number;
		try {
			ratio = hexContrast(foreground, background);
		} catch {
			return {
				foregroundPath: fgPath,
				backgroundPath: bgPath,
				foreground,
				background,
				minRequired,
				pass: false,
				reason: `Non-hex color(s) not yet supported: ${foreground}, ${background}`,
			};
		}

		return {
			foregroundPath: fgPath,
			backgroundPath: bgPath,
			foreground,
			background,
			ratio,
			minRequired,
			pass: ratio >= minRequired,
		};
	});
}

export function formatContrastResults(results: ContrastResult[]): string {
	const lines = results.map((r) => {
		const status = r.pass ? "PASS" : "FAIL";
		const ratioStr = r.ratio
			? `${r.ratio.toFixed(2)}:1 (min ${r.minRequired}:1)`
			: (r.reason ?? "unresolved");
		return `  [${status}] ${r.foregroundPath} on ${r.backgroundPath} — ${ratioStr}`;
	});
	const failures = results.filter((r) => !r.pass).length;
	return [
		...lines,
		"",
		`${results.length - failures}/${results.length} pairs pass.`,
	].join("\n");
}
