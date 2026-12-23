export type Kind = "movie" | "tv"
type Genre = { label: string; movie?: number; tv?: number }
export const genres: Genre[] = [
	{ label: "Action", movie: 28, tv: 10759 },
	{ label: "Adventure", movie: 12, tv: 10759 },
	{ label: "Animation", movie: 16, tv: 16 },
	{ label: "Comedy", movie: 35, tv: 35 },
	{ label: "Crime", movie: 80, tv: 80 },
	{ label: "Documentary", movie: 99, tv: 99 },
	{ label: "Drama", movie: 18, tv: 18 },
	{ label: "Family", movie: 10751, tv: 10751 },
	{ label: "Fantasy", movie: 14, tv: 10765 },
	{ label: "History", movie: 36 },
	{ label: "Horror", movie: 27 },
	{ label: "Kids", tv: 10762 },
	{ label: "Music", movie: 10402 },
	{ label: "Mystery", movie: 9648, tv: 9648 },
	{ label: "Reality", tv: 10764 },
	{ label: "Romance", movie: 10749 },
	{ label: "Science fiction", movie: 878, tv: 10765 },
	{ label: "Thriller", movie: 53 },
	{ label: "War", movie: 10752, tv: 10768 },
	{ label: "Western", movie: 37, tv: 37 }
]
export const ratings = [5, 6, 7, 8, 9]
export function discoveryFilters(params: Pick<URLSearchParams, "get">) {
	const year = Number(params.get("year"))
	const rating = Number(params.get("rating"))
	return {
		genre: genres.find((g) => g.label === params.get("genre")),
		year: Number.isInteger(year) && year >= 1880 && year <= 2100 ? year : 0,
		rating: ratings.includes(rating) ? rating : 0
	}
}
export type DiscoveryFilters = ReturnType<typeof discoveryFilters>
export function discoverParams(kind: Kind, filters: DiscoveryFilters, anime: boolean) {
	const params: Record<string, string> = {}
	const genre = filters.genre?.[kind]
	if (filters.genre && !genre) return null
	if (genre || anime)
		params.with_genres = [...new Set([anime ? 16 : null, genre].filter(Boolean))].join(",")
	if (anime) params.with_original_language = "ja"
	if (filters.rating) params["vote_average.gte"] = String(filters.rating)
	if (filters.year)
		params[kind === "movie" ? "primary_release_year" : "first_air_date_year"] = String(filters.year)
	return params
}
