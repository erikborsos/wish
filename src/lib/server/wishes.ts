import { publishWishCreated } from "./wish-events.ts"
import { trackingStatuses, type Priority } from "../data/request-filters.ts"
import { db } from "./db.ts"
import type { Media } from "#lib/data/media.js"

const wishRows = `FROM wishes LEFT JOIN title_progress p ON
 p.media_id = wishes.media_id AND p.server_id = json_extract(owner_id,'$[0]')`
type Row = {
	media_id: string
	priority: Priority
	status?: string
	reason: string | null
	media_json: string
	seasons_json: string | null
	created_at: string
}
function decode(row: Row) {
	return {
		priority: row.priority,
		status: row.status ?? "Pending",
		reason: row.reason,
		item: JSON.parse(row.media_json) as Media,
		seasons: row.seasons_json === null ? null : (JSON.parse(row.seasons_json) as number[]),
		createdAt: row.created_at
	}
}
export function requestedIds(owner: string) {
	return new Set(
		(
			db.prepare("SELECT media_id FROM wishes WHERE owner_id=?").all(owner) as {
				media_id: string
			}[]
		).map((row) => row.media_id)
	)
}
export function listWishes(owner: string) {
	return (
		db
			.prepare(
				`SELECT wishes.*, p.status,p.reason ${wishRows} WHERE owner_id = ? ORDER BY created_at DESC, wishes.media_id`
			)
			.all(owner) as Row[]
	).map(decode)
}
export function visibleWishes(user: NonNullable<App.Locals["user"]>, mineOnly = false) {
	if (!user.isAdmin || mineOnly)
		return listWishes(user.owner).map((w) => ({ ...w, requesterId: user.id, own: true }))
	const [server] = JSON.parse(user.owner)
	const rows = db
		.prepare(
			`SELECT wishes.*,p.status,p.reason,json_extract(owner_id,'$[1]') AS requester ${wishRows}
 WHERE json_extract(owner_id,'$[0]')=? ORDER BY created_at DESC,wishes.media_id,owner_id`
		)
		.all(server) as (Row & { requester: string })[]
	return rows.map((row) => ({
		...decode(row),
		requesterId: row.requester,
		own: row.requester === user.id
	}))
}
export function findWish(owner: string, id: string) {
	const row = db
		.prepare(
			`SELECT wishes.*, p.status,p.reason ${wishRows} WHERE owner_id = ? AND wishes.media_id = ?`
		)
		.get(owner, id) as Row | undefined
	return row ? decode(row) : null
}
export function saveWish(
	owner: string,
	item: Media,
	seasons: number[] | null,
	requesterName: string | null = null,
	priority: Priority = "Normal"
) {
	const selected = seasons === null ? null : [...new Set(seasons)].sort((a, b) => a - b)
	const media = JSON.stringify(item)
	const scope = selected === null ? null : JSON.stringify(selected)
	db.exec("BEGIN IMMEDIATE")
	try {
		const updated = db
			.prepare(
				"UPDATE wishes SET media_json=?, seasons_json=?, priority=? WHERE owner_id=? AND media_id=?"
			)
			.run(media, scope, priority, owner, item.id)
		if (!updated.changes) {
			db.prepare(
				"INSERT INTO wishes (owner_id, media_id, media_json, seasons_json, requester_name, priority) VALUES (?, ?, ?, ?, ?, ?)"
			).run(owner, item.id, media, scope, requesterName, priority)
		}
		db.exec("COMMIT")
		if (updated.changes) return
	} catch (error) {
		db.exec("ROLLBACK")
		throw error
	}
	publishWishCreated({ owner, requesterName, item, seasons: selected, priority })
}
export function removeWish(owner: string, id: string) {
	db.prepare("DELETE FROM wishes WHERE owner_id = ? AND media_id = ?").run(owner, id)
}

export function setStatus(
	user: NonNullable<App.Locals["user"]>,
	id: string,
	status: string,
	reason = ""
) {
	const note = status === "Declined" ? reason.trim() || null : null
	if (note && note.length > 500) return false
	if (!user.isAdmin || !trackingStatuses.includes(status)) return false
	const [server] = JSON.parse(user.owner)
	return (
		db
			.prepare(
				`INSERT OR REPLACE INTO title_progress (server_id,media_id,status,reason,actor,actor_owner)
 SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM wishes WHERE json_extract(owner_id,'$[0]')=? AND media_id=?) RETURNING status`
			)
			.get(server, id, status, note, user.name, user.owner, server, id) !== undefined
	)
}

export function trackingHistory(user: NonNullable<App.Locals["user"]>, mineOnly: boolean) {
	const all = user.isAdmin && !mineOnly
	const rows = db
		.prepare(
			`SELECT media_id AS mediaId,status,reason,actor,created_at AS at
 FROM notifications WHERE status NOT IN ('Requested','Available','Discussion')
 AND ${all ? "json_extract(owner_id,'$[0]')" : "owner_id"}=?
 GROUP BY media_id,status,reason,actor,created_at ORDER BY MAX(id) DESC`
		)
		.all(all ? JSON.parse(user.owner)[0] : user.owner) as {
		mediaId: string
		status: string
		reason: string | null
		actor: string | null
		at: string
	}[]
	const history = new Map<string, typeof rows>()
	for (const row of rows) {
		const list = history.get(row.mediaId) ?? []
		list.push(row)
		history.set(row.mediaId, list)
	}
	return history
}
