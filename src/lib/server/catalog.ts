import { isHttpError, redirect, type RequestEvent } from "@sveltejs/kit"
import { catalogAvailability } from "./library.js"
import { requestedIds } from "./wishes.js"
import { discoveryFilters } from "../data/discovery.js"
import { catalog } from "./tmdb.js"

const maxPage = 500

export function catalogLoader(kind?: "movie" | "tv" | "anime") {
	return async ({ fetch, url, locals }: Pick<RequestEvent, "fetch" | "url" | "locals">) => {
		const raw = url.searchParams.get("page")
		const currentPage = raw && /^[1-9]\d*$/.test(raw) ? Math.min(Number(raw), maxPage) : 1
		const query = url.searchParams.get("q")?.trim() || ""
		const filters = discoveryFilters(url.searchParams)
		try {
			const result = await catalog(fetch, query, currentPage, kind, filters)
			const totalPages = Math.max(1, Math.min(result.totalPages, maxPage))
			if (currentPage > totalPages) {
				const target = new URL(url)
				if (totalPages === 1) target.searchParams.delete("page")
				else target.searchParams.set("page", String(totalPages))
				redirect(307, target.pathname + target.search)
			}
			const media = await catalogAvailability(locals.library, result.media)
			const ids = locals.user ? requestedIds(locals.user.owner) : null
			return {
				media: ids ? media.map((item) => ({ ...item, requested: ids.has(item.id) })) : media,
				currentPage,
				totalPages,
				catalogError: null
			}
		} catch (cause) {
			if (!isHttpError(cause)) throw cause
			return {
				media: [],
				currentPage,
				totalPages: 1,
				catalogError: cause.body.message
			}
		}
	}
}
