import { defineEnvVars } from "@sveltejs/kit/env"

export const variables = defineEnvVars({
	WISH_WEBHOOK_URL: { public: false, schema: (value) => value?.trim() || undefined },
	WISH_HOOK_COMMAND: { public: false, schema: (value) => value?.trim() || undefined },
	JELLYFIN_URL: { public: false, schema: (value) => value?.trim() || undefined },
	TMDB_API_KEY: {
		public: false,
		schema: (value) => value?.trim() || undefined
	},
	TMDB_API_READ_ACCESS_TOKEN: {
		public: false,
		schema: (value) => value?.trim() || undefined
	}
})
