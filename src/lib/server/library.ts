import type { Media } from "../data/media.ts"

export type Library = {
	server: string
	serverId: string
	userId: string
	get: (path: string) => Promise<Response>
}
type Item = {
	Id: string
	Type: string
	ProviderIds?: Record<string, string>
	ParentIndexNumber?: number
	IndexNumber?: number
	IndexNumberEnd?: number
}

async function query(lib: Library, params: Record<string, string>): Promise<Item[]> {
	const result = await (
		await lib.get(
			"Items?" +
				new URLSearchParams({
					UserId: lib.userId,
					Recursive: "true",
					IsMissing: "false",
					...params
				})
		)
	).json()
	if (!Array.isArray(result.Items)) throw new Error("Invalid library response")
	return result.Items
}

async function lookup(lib: Library, media: Media[]) {
	const matches = new Map<string, string>()
	const unknown = new Set<string>()
	for (let i = 0; i < media.length; i += 40) {
		const batch = media.slice(i, i + 40)
		try {
			const items = await query(lib, {
				IncludeItemTypes: "Movie,Series",
				Fields: "ProviderIds",
				AnyProviderIdEquals: batch.map((m) => "Tmdb." + m.id.split("-")[1]).join(",")
			})
			for (const item of items) {
				const id = (item.Type === "Series" ? "tv-" : "movie-") + item.ProviderIds?.Tmdb
				if (item.Id && batch.some((m) => m.id === id)) matches.set(id, item.Id)
			}
		} catch {
			for (const m of batch) unknown.add(m.id)
		}
	}
	return { matches, unknown }
}

export async function catalogAvailability(lib: Library | undefined, media: Media[]) {
	if (!lib) return media
	const { matches } = await lookup(lib, media)
	return media.map((m) => ({ ...m, inLibrary: matches.has(m.id) }))
}

export async function availability(
	lib: Library,
	entries: { item: Media; seasons: number[] | null }[]
) {
	const { matches, unknown } = await lookup(
		lib,
		entries.map((e) => e.item)
	)
	const results: { state: string; url?: string }[] = []
	for (let i = 0; i < entries.length; i += 4) {
		results.push(
			...(await Promise.all(
				entries.slice(i, i + 4).map(async ({ item, seasons }) => {
					const id = matches.get(item.id)
					if (!id)
						return { state: unknown.has(item.id) ? "Availability unknown" : "Not in library" }
					const url =
						lib.server +
						"/web/index.html#!/details?" +
						new URLSearchParams({ id, serverId: lib.serverId })
					if (item.id.startsWith("movie-")) return { state: "Available", url }
					try {
						const episodes = await query(lib, {
							ParentId: id,
							IncludeItemTypes: "Episode",
							ExcludeLocationTypes: "Virtual"
						})
						const wanted = item.seasons?.filter((s) =>
							seasons ? seasons.includes(s.number) : s.number > 0
						)
						const relevant = episodes.filter(
							(e) => !seasons || seasons.includes(e.ParentIndexNumber ?? -1)
						)
						if (!relevant.length)
							return { state: seasons ? "Requested seasons missing" : "No episodes available" }
						const complete =
							wanted?.length &&
							(!seasons || wanted.length === seasons.length) &&
							wanted.every(
								(s) =>
									s.episodes > 0 &&
									Array.from({ length: s.episodes }, (_, j) => j + 1).every((n) =>
										relevant.some(
											(e) =>
												e.ParentIndexNumber === s.number &&
												(e.IndexNumber ?? Infinity) <= n &&
												(e.IndexNumberEnd ?? e.IndexNumber ?? 0) >= n
										)
									)
							)
						return { state: complete ? "Available" : "Partially available", url }
					} catch {
						return { state: "Availability unknown" }
					}
				})
			))
		)
	}
	return results
}
