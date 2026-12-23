import type { Handle } from "@sveltejs/kit/hooks"
import { authenticate } from "#lib/server/auth.js"
import { WISH_WEBHOOK_URL, WISH_HOOK_COMMAND } from "$app/env/private"
import { registerWishHooks } from "#lib/server/wish-hooks.ts"

const unregister = registerWishHooks(WISH_WEBHOOK_URL, WISH_HOOK_COMMAND)
if (import.meta.hot) import.meta.hot.dispose(unregister)

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.user = null
	if (!["/logout", "/health/live", "/health/ready"].includes(event.route.id ?? ""))
		await authenticate(event)
	const response = await resolve(event)
	response.headers.set("Cache-Control", "private, no-store")
	return response
}
