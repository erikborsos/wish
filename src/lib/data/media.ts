export type Media = {
	id: string
	inLibrary?: boolean
	requested?: boolean
	seasons?: { number: number; name: string; episodes: number }[]
	title: string
	year: number | null
	type: "Movie" | "TV Show" | "Anime"
	rating: string
	genre: string
	poster?: string
	backdrop?: string
	description: string
	runtime: string
}
