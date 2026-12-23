import { env } from "node:process"
import tailwindcss from "@tailwindcss/vite"
import adapter from "@sveltejs/adapter-node"
import { sveltekit } from "@sveltejs/kit/vite"
import { defineConfig, loadEnv } from "vite"

export default defineConfig({
	plugins: [
		{
			name: "wish-database-env",
			apply: "serve",
			config(_, { mode }) {
				const { WISH_DB_PATH } = loadEnv(mode, ".", "WISH_DB_PATH")
				if (WISH_DB_PATH) env.WISH_DB_PATH ??= WISH_DB_PATH
			}
		},
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes("node_modules") ? undefined : true
			},

			adapter: adapter()
		})
	]
})
