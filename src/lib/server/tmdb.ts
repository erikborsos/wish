import { cacheSeasons } from "./seasons.js"
import { TMDB_API_KEY, TMDB_API_READ_ACCESS_TOKEN } from "$app/env/private"
import { error } from "@sveltejs/kit"
import { tmdbAuth } from "./tmdb-auth.js"
import type { Media } from "#lib/data/media.js"

import { discoverParams, type DiscoveryFilters, type Kind } from "../data/discovery.js"
type Title = {
	id: number
	original_language?: string
	genre_ids?: number[]
	seasons?: { season_number: number; name: string; episode_count: number }[]
	media_type?: string
	title?: string
	name?: string
	release_date?: string
	first_air_date?: string
	vote_average?: number
	poster_path?: string | null
	backdrop_path?: string | null
	overview?: string
	runtime?: number
	number_of_seasons?: number
	genres?: { id: number; name: string }[]
}
type Configuration = {
	images: { secure_base_url: string; poster_sizes: string[]; backdrop_sizes?: string[] }
}
type Fetch = typeof globalThis.fetch

async function get<T>(fetch: Fetch, path: string, params: Record<string, string> = {}): Promise<T> {
	const auth = tmdbAuth(TMDB_API_READ_ACCESS_TOKEN, TMDB_API_KEY)
	if (!auth) error(503, "The movie catalog is not configured yet.")
	const url = new URL(`https://api.themoviedb.org/3/${path}`)
	if (auth.apiKey) url.searchParams.set("api_key", auth.apiKey)
	for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
	let response: Response
	try {
		response = await fetch(url, {
			headers: auth.headers,
			signal: AbortSignal.timeout(10000)
		})
	} catch {
		error(503, "The movie catalog is temporarily unavailable. Please try again.")
	}
	if (response.status === 401 || response.status === 403)
		error(502, "TMDB authentication failed. Check the configured API credential.")
	if (response.status === 429)
		error(503, "TMDB is receiving too many requests. Please try again shortly.")
	if (response.status === 404) error(404, "Title not found")
	if (!response.ok) error(502, "Unable to load the movie catalog. Please try again later.")
	return response.json()
}

function isAnime(item: Title) {
	return (
		item.original_language === "ja" &&
		(item.genre_ids?.includes(16) || item.genres?.some((g) => g.id === 16))
	)
}

function seasonList(item: Title) {
	return item.seasons?.map((s) => ({
		number: s.season_number,
		name: s.name,
		episodes: s.episode_count
	}))
}
export async function fetchSeasons(fetch: Fetch, id: string) {
	const match = /^tv-([1-9]\d*)$/.exec(id)
	if (!match) return
	return seasonList(await get<Title>(fetch, "tv/" + match[1]))
}
function normalize(item: Title, kind: Kind, config: Configuration): Media {
	const wide = config.images.backdrop_sizes ?? []
	const backdropSize = wide.includes("w1280") ? "w1280" : wide.at(-1)
	const date = kind === "movie" ? item.release_date : item.first_air_date
	const sizes = config.images.poster_sizes
	const size = sizes.includes("w500") ? "w500" : sizes[sizes.length - 1]
	return {
		id: `${kind}-${item.id}`,
		title: item.title || item.name || "Untitled",
		year: date ? Number(date.slice(0, 4)) : null,
		type: isAnime(item) ? "Anime" : kind === "movie" ? "Movie" : "TV Show",
		seasons: seasonList(item),
		rating: item.vote_average ? item.vote_average.toFixed(1) : "Unrated",
		genre: item.genres?.map((g) => g.name).join(" · ") || "",
		backdrop:
			item.backdrop_path && backdropSize
				? config.images.secure_base_url + backdropSize + item.backdrop_path
				: undefined,
		poster: item.poster_path
			? `${config.images.secure_base_url}${size}${item.poster_path}`
			: undefined,
		description: item.overview || "No description available.",
		runtime:
			kind === "movie"
				? item.runtime
					? `${item.runtime} min`
					: "Runtime unavailable"
				: item.number_of_seasons
					? `${item.number_of_seasons} seasons`
					: "Seasons unavailable"
	}
}

export async function catalog(
	fetch: Fetch,
	query: string,
	page: number,
	kind: Kind | "anime" | undefined,
	filters: DiscoveryFilters
) {
	const anime = kind === "anime"
	const filtered = !!(filters.genre || filters.year || filters.rating)
	const kinds: (Kind | undefined)[] = anime || (!kind && filtered) ? ["movie", "tv"] : [kind]
	const [config, groups] = await Promise.all([
		get<Configuration>(fetch, "configuration"),
		Promise.all(
			kinds.map(async (mediaKind) => {
				const options = mediaKind ? discoverParams(mediaKind, filters, anime) : {}
				if (!options) return { mediaKind, results: [], total_pages: 0 }
				const params: Record<string, string> = { page: String(page) }
				let path: string
				if (query) {
					path = "search/" + (mediaKind ?? "multi")
					Object.assign(params, { query, include_adult: "false" })
					if (filters.year)
						params[mediaKind === "movie" ? "primary_release_year" : "first_air_date_year"] = String(
							filters.year
						)
				} else if (anime || filtered) {
					path = "discover/" + mediaKind
					Object.assign(params, options, { include_adult: "false" })
				} else path = mediaKind ? mediaKind + "/popular" : "trending/all/week"
				const result = await get<{ results: Title[]; total_pages: number }>(fetch, path, params)
				return { mediaKind, ...result }
			})
		)
	])
	const media = groups.flatMap(({ mediaKind, results }) =>
		results.flatMap((item) => {
			const source = mediaKind ?? item.media_type
			if (source !== "movie" && source !== "tv") return []
			if (anime && !isAnime(item)) return []
			if (query && filters.genre && !item.genre_ids?.includes(filters.genre[source]!)) return []
			if (query && (item.vote_average ?? 0) < filters.rating) return []
			const normalized = normalize(item, source, config)
			if (query && filters.year && normalized.year !== filters.year) return []
			return [normalized]
		})
	)
	return {
		media,
		totalPages: Math.max(...groups.map((g) => g.total_pages))
	}
}

export async function title(fetch: Fetch, id: string) {
	const match = /^(movie|tv)-([1-9]\d*)$/.exec(id)
	if (!match) error(404, "Title not found")
	const kind = match[1] as Kind
	const [item, config] = await Promise.all([
		get<Title>(fetch, `${kind}/${match[2]}`),
		get<Configuration>(fetch, "configuration")
	])
	const media = normalize(item, kind, config)
	if (kind === "tv") cacheSeasons(id, media.seasons)
	return media
}
