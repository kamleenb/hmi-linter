export interface RuleConfig {
	enabled: boolean;
	fix: "safe" | "unsafe" | "off";
}

export interface HmiLintConfig {
	theme: {
		/** Module specifier or path to import the theme from. */
		module: string;
		/** Named export holding the theme object, or 'default'. */
		export: string | "default";
	};
	tokens: {
		outFile: string;
		snapshotFile: string;
	};
	contrast: {
		minRatioNormalText: number;
		minRatioLargeText: number;
		/** [foreground token path, background token path][] */
		pairs: [string, string][];
	};
	rules: {
		noLiteralColors: RuleConfig;
		noLiteralFontSize: RuleConfig;
		noLiteralSpacing: RuleConfig;
		noLiteralSvgColor: RuleConfig;
	};
}
