#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Command } from "commander";
import type { HmiLintConfig } from "./config.js";
import { checkContrast, formatContrastResults } from "./contrast/check.js";
import { diffTokens, formatDiff } from "./tokens/diff.js";
import {
	type ExtractedTokens,
	extractTokens,
	loadTheme,
} from "./tokens/extract.js";

async function loadConfig(configPath: string): Promise<HmiLintConfig> {
	const resolved = pathToFileURL(path.resolve(configPath)).href;
	const mod = await import(resolved);
	return mod.default as HmiLintConfig;
}

// The consuming project's root, as far as hmi-lint can tell: the directory
// holding its config file. Theme packages are resolved from here.
function configDir(): string {
	return path.dirname(path.resolve(program.opts().config));
}

async function readJsonIfExists(
	filePath: string,
): Promise<ExtractedTokens | undefined> {
	try {
		return JSON.parse(await readFile(filePath, "utf8"));
	} catch (err: any) {
		if (err.code === "ENOENT") return undefined;
		throw err;
	}
}

const program = new Command();
program
	.name("hmi-lint")
	.description(
		"Lint MUI/HMI code for design-token consistency and accessibility",
	)
	.option(
		"-c, --config <path>",
		"path to hmi-lint config",
		"./hmi-lint.config.ts",
	);

program
	.command("tokens:extract")
	.description(
		"Extract normalized tokens from the configured theme into tokens.outFile",
	)
	.action(async () => {
		const config = await loadConfig(program.opts().config);
		const theme = await loadTheme(config, configDir());
		const tokens = extractTokens(theme);
		await writeFile(config.tokens.outFile, JSON.stringify(tokens, null, 2));
		console.log(`Wrote ${config.tokens.outFile}`);
	});

program
	.command("tokens:diff")
	.description("Diff freshly extracted tokens against the committed snapshot")
	.action(async () => {
		const config = await loadConfig(program.opts().config);
		const theme = await loadTheme(config, configDir());
		const fresh = extractTokens(theme);
		const previous = await readJsonIfExists(config.tokens.snapshotFile);

		if (!previous) {
			console.log(
				`No snapshot at ${config.tokens.snapshotFile} yet — nothing to diff against.`,
			);
			console.log(`Run "hmi-lint tokens:snapshot" to create one.`);
			return;
		}
		console.log(formatDiff(diffTokens(previous, fresh)));
	});

program
	.command("tokens:snapshot")
	.description("Write current extracted tokens as the new baseline snapshot")
	.action(async () => {
		const config = await loadConfig(program.opts().config);
		const theme = await loadTheme(config, configDir());
		const tokens = extractTokens(theme);
		await writeFile(
			config.tokens.snapshotFile,
			JSON.stringify(tokens, null, 2),
		);
		console.log(`Wrote ${config.tokens.snapshotFile}`);
	});

program
	.command("contrast")
	.description(
		"Check configured foreground/background token pairs against WCAG contrast minimums",
	)
	.action(async () => {
		const config = await loadConfig(program.opts().config);
		const theme = await loadTheme(config, configDir());
		const tokens = extractTokens(theme);
		const results = checkContrast(tokens, config);
		console.log(formatContrastResults(results));
		if (results.some((r) => !r.pass)) process.exitCode = 1;
	});

async function runBiome(args: string[]): Promise<void> {
	const { spawn } = await import("node:child_process");
	await new Promise<void>((resolve) => {
		const child = spawn("biome", args, { stdio: "inherit" });
		child.on("exit", (code) => {
			if (code) process.exitCode = code;
			resolve();
		});
	});
}

async function runContrast(): Promise<void> {
	const config = await loadConfig(program.opts().config);
	const theme = await loadTheme(config, configDir());
	const tokens = extractTokens(theme);
	const results = checkContrast(tokens, config);
	console.log(`\n${formatContrastResults(results)}`);
	if (results.some((r) => !r.pass)) process.exitCode = 1;
}

program
	.command("check")
	.description(
		"Run Biome lint (token/spacing/SVG rules + a11y) plus the contrast check",
	)
	.option("--write", "apply safe autofixes")
	.option("--unsafe", "also apply unsafe autofixes (requires --write)")
	.action(async (opts) => {
		const args = ["lint", "."];
		if (opts.write) args.push("--write");
		if (opts.write && opts.unsafe) args.push("--unsafe");
		await runBiome(args);
		await runContrast();
	});

program
	.command("ci")
	.description(
		"CI entrypoint: the equivalent of `biome ci` (lint checks, no modifications) plus the contrast check",
	)
	.action(async () => {
		await runBiome(["ci", "."]);
		await runContrast();
	});

program.parseAsync(process.argv);
