const config = {
	useTabs: true,
	singleQuote: false,
	jsxSingleQuote: false,
	semi: false,
	trailingComma: "none",
	printWidth: 100,
	plugins: ["prettier-plugin-svelte", "prettier-plugin-tailwindcss"],
	overrides: [{ files: "*.svelte", options: { parser: "svelte" } }],
	tailwindStylesheet: "./src/routes/layout.css"
}

export default config
