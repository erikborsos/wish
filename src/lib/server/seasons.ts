import { db } from "./db.ts"
import type { Media } from "../data/media.ts"

type Seasons = NonNullable<Media["seasons"]>
type SeasonLoader = (id: string) => Promise<Media["seasons"]>
const pending = new Map<string, Promise<Seasons | undefined>>()
const hour = 3600000

export function cacheSeasons(id: string, seasons: Media["seasons"]) {
	if (!seasons?.length) return
	db.prepare("INSERT OR REPLACE INTO season_cache VALUES(?,?,?)").run(
		id,
		JSON.stringify(seasons),
		Date.now() + 6 * hour
	)
}

async function readSeasons(id: string, load: SeasonLoader) {
	const row = db.prepare("SELECT * FROM season_cache WHERE media_id=?").get(id) as
		{ seasons: string | null; next_check: number } | undefined
	const cached: Seasons | undefined = row?.seasons ? JSON.parse(row.seasons) : undefined
	if (row && row.next_check > Date.now()) return cached
	try {
		const latest = await load(id)
		if (
			latest?.length &&
			latest.every((s) => Number.isInteger(s.number) && Number.isInteger(s.episodes))
		) {
			cacheSeasons(id, latest)
			return latest
		}
	} catch {}
	db.prepare(
		"INSERT INTO season_cache VALUES(?,NULL,?) ON CONFLICT(media_id) DO UPDATE SET next_check=excluded.next_check"
	).run(id, Date.now() + 5 * 60000)
	return cached
}

export async function refreshSeasons(wishes: { item: Media }[], load: SeasonLoader) {
	const series = new Map<string, Media[]>()
	for (const { item } of wishes) {
		if (!item.id.startsWith("tv-")) continue
		const group = series.get(item.id) ?? []
		group.push(item)
		series.set(item.id, group)
	}
	const entries = [...series]
	for (let i = 0; i < entries.length; i += 4) {
		await Promise.all(
			entries.slice(i, i + 4).map(async ([id, items]) => {
				let request = pending.get(id)
				if (!request) {
					request = readSeasons(id, load).finally(() => pending.delete(id))
					pending.set(id, request)
				}
				const seasons = await request
				if (seasons) for (const item of items) item.seasons = seasons
			})
		)
	}
}
