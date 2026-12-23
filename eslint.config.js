import js from "@eslint/js"
import ts from "@typescript-eslint/eslint-plugin"
import { defineConfig } from "eslint/config"
import globals from "globals"
import { parse } from "svelte/compiler"

const svelteScripts = {
	preprocess(source) {
		const { module, instance } = parse(source, { modern: true })
		return [module, instance]
			.filter(Boolean)
			.map(
				({ content }) =>
					source.slice(0, content.start).replace(/[^\r\n]/g, " ") +
					source.slice(content.start, content.end)
			)
	},
	postprocess(messages) {
		return messages.flat()
	}
}

export default defineConfig([
	{
		ignores: [".svelte-kit/**", "build/**", ".jellyfin/**", "coverage/**", "dist/**", "static/**"]
	},
	{
		files: ["**/*.{js,mjs,ts,svelte}"],
		extends: [js.configs.recommended],
		languageOptions: { globals: globals.node },
		rules: {
			"no-unused-vars": ["error", { args: "all", argsIgnorePattern: "^_$" }],
			"no-empty": ["error", { allowEmptyCatch: true }],
			"no-duplicate-imports": "error"
		}
	},
	{
		files: ["**/*.{ts,svelte}"],
		extends: [ts.configs["flat/recommended"]],
		rules: {
			"@typescript-eslint/no-unused-vars": ["error", { args: "all", argsIgnorePattern: "^_$" }]
		}
	},
	{
		files: ["**/*.svelte"],
		processor: svelteScripts,
		languageOptions: { globals: globals.browser },
		rules: {
			"no-undef": "off",
			"@typescript-eslint/no-unused-vars": "off"
		}
	}
])
