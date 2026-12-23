import { fetchSeasons } from "#lib/server/tmdb.js"
import { error, json } from "@sveltejs/kit"
import { checkAvailability, inbox, markRead } from "#lib/server/notifications.js"
import type { RequestHandler } from "./$types"

export const POST: RequestHandler = async ({ locals, request, url, fetch }) => {
	if (!locals.user || !locals.library) error(401)
	if (
		request.headers.get("origin") !== url.origin ||
		request.headers.get("content-type") !== "application/json"
	)
		error(403)
	const body = await request.json().catch(() => null)
	const { owner, isAdmin } = locals.user
	if (body?.owner !== owner) error(403)
	if (body.action === "refresh")
		await checkAvailability(owner, locals.library, (id) => fetchSeasons(fetch, id))
	else if (
		(body.action === "read" || body.action === "all") &&
		Number.isSafeInteger(body.id) &&
		body.id > 0
	)
		markRead(owner, body.id, body.action === "all", isAdmin)
	else error(400)
	return json(inbox(owner, isAdmin))
}
