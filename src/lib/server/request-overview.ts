import { discussions } from "./discussions.ts"
import { fetchSeasons } from "#lib/server/tmdb.js"
import { refreshSeasons } from "#lib/server/seasons.js"
import { groupRequests } from "#lib/data/request-filters.js"
import { requireUser } from "#lib/server/auth.js"
import { availability } from "#lib/server/library.js"
import { trackingHistory, visibleWishes } from "#lib/server/wishes.js"
import { error, type ServerLoadEvent } from "@sveltejs/kit"

export async function requestOverview(event: ServerLoadEvent, dashboard = false) {
	event.depends("wish:requests")
	const user = requireUser(event)
	if (dashboard && !user.isAdmin) error(403, "Only administrators can view this dashboard.")
	const showAll = user.isAdmin && (dashboard || event.url.searchParams.get("view") !== "mine")
	const wishes = visibleWishes(user, !showAll)
	const names = new Map([[user.id, user.name]])
	if (user.isAdmin && wishes.some((w) => !w.own)) {
		try {
			const users = await (await event.locals.library!.get("Users")).json()
			for (const account of users)
				if (typeof account.Name === "string") names.set(account.Id, account.Name)
		} catch {}
	}
	await refreshSeasons(wishes, (id) => fetchSeasons(event.fetch, id))
	const results = await availability(event.locals.library!, wishes)
	const thread = dashboard ? null : discussions(user, !showAll)
	const history = dashboard ? null : trackingHistory(user, !showAll)
	return {
		checkedAt: Date.now(),
		showAll,
		wishes: groupRequests(
			wishes.map((wish, i) => ({
				...wish,
				requester: names.get(wish.requesterId) ?? wish.requesterId,
				library: results[i]
			}))
		).map((w) => ({
			...w,
			members: w.members.map((member) => ({
				...member,
				comments: thread?.(w.item.id, member.requesterId) ?? []
			})),
			history: history?.get(w.item.id) ?? []
		}))
	}
}
