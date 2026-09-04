import type { ExtractedTokens } from "./extract.js";

export interface TokenChange {
	path: string;
	kind: "added" | "removed" | "changed";
	before?: unknown;
	after?: unknown;
}

function flattenForDiff(obj: unknown, prefix = ""): Map<string, unknown> {
	const out = new Map<string, unknown>();
	if (obj && typeof obj === "object" && !Array.isArray(obj)) {
		for (const [key, value] of Object.entries(obj)) {
			const nextPrefix = prefix ? `${prefix}.${key}` : key;
			for (const [k, v] of flattenForDiff(value, nextPrefix)) out.set(k, v);
		}
	} else {
		out.set(prefix, obj);
	}
	return out;
}

/** Reports what changed between a previous token snapshot and a fresh extraction. */
export function diffTokens(
	before: ExtractedTokens,
	after: ExtractedTokens,
): TokenChange[] {
	const { extractedAt: _a, ...beforeRest } = before;
	const { extractedAt: _b, ...afterRest } = after;
	const beforeFlat = flattenForDiff(beforeRest);
	const afterFlat = flattenForDiff(afterRest);

	const changes: TokenChange[] = [];
	const allKeys = new Set([...beforeFlat.keys(), ...afterFlat.keys()]);

	for (const key of allKeys) {
		const hasBefore = beforeFlat.has(key);
		const hasAfter = afterFlat.has(key);
		if (!hasBefore && hasAfter) {
			changes.push({ path: key, kind: "added", after: afterFlat.get(key) });
		} else if (hasBefore && !hasAfter) {
			changes.push({ path: key, kind: "removed", before: beforeFlat.get(key) });
		} else {
			const b = beforeFlat.get(key);
			const a = afterFlat.get(key);
			if (JSON.stringify(b) !== JSON.stringify(a)) {
				changes.push({ path: key, kind: "changed", before: b, after: a });
			}
		}
	}

	return changes.sort((x, y) => x.path.localeCompare(y.path));
}

export function formatDiff(changes: TokenChange[]): string {
	if (changes.length === 0) return "No token changes.";
	const lines = changes.map((c) => {
		if (c.kind === "added") return `  + ${c.path}: ${JSON.stringify(c.after)}`;
		if (c.kind === "removed")
			return `  - ${c.path}: ${JSON.stringify(c.before)}`;
		return `  ~ ${c.path}: ${JSON.stringify(c.before)} -> ${JSON.stringify(c.after)}`;
	});
	return [`${changes.length} token change(s):`, ...lines].join("\n");
}
