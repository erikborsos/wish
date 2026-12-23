import { isPriority } from "#lib/data/request-filters.js"
import { availability } from "#lib/server/library.js"
import { requireUser } from "#lib/server/auth.js"
import { title } from "#lib/server/tmdb.js"
import { findWish, saveWish, removeWish } from "#lib/server/wishes.js"
import { fail } from "@sveltejs/kit"
import type { PageServerLoad, Actions } from "./$types"
export const load: PageServerLoad = async ({ fetch, params, locals }) => {
	const item = await title(fetch, params.id)
	const wish = locals.user ? findWish(locals.user.owner, params.id) : null
	const library = locals.library
		? (await availability(locals.library, [{ item, seasons: wish?.seasons ?? null }]))[0]
		: null
	return { item, wish, library }
}
export const actions: Actions = {
	save: async (event) => {
		const user = requireUser(event)
		const { fetch, params, request } = event
		const item = await title(fetch, params.id)
		const form = await request.formData()
		const priority = form.get("priority") ?? "Normal"
		if (!isPriority(priority)) return fail(400, { message: "Choose a valid priority." })
		let seasons: number[] | null = null
		if (item.id.startsWith("tv-")) {
			const mode = form.get("scope")
			if (mode !== "all" && mode !== "selected")
				return fail(400, { message: "Choose all seasons or specific seasons." })
			if (mode === "selected") {
				const values = form.getAll("season")
				if (!values.length || values.some((v) => typeof v !== "string" || !/^\d+$/.test(v)))
					return fail(400, { message: "Select at least one season." })
				seasons = values.map(Number)
				if (seasons.some((n) => !item.seasons?.some((s) => s.number === n)))
					return fail(400, {
						message: "One of these seasons is no longer available. Reload and try again."
					})
			}
		}
		saveWish(user.owner, item, seasons, user.name, priority)
		return { message: "Wish saved." }
	},
	remove: async (event) => {
		const user = requireUser(event)
		removeWish(user.owner, event.params.id)
		return { message: "Wish removed." }
	}
}
