import { db } from "./db.ts"
import { availability, type Library } from "./library.ts"
import { refreshSeasons } from "./seasons.ts"
import { listWishes } from "./wishes.ts"

export function inbox(owner: string, isAdmin = false) {
	const rows = db
		.prepare(
			`WITH feed AS (
 SELECT n.id,n.media_id AS mediaId,n.status,n.reason,n.created_at AS createdAt,
 CASE WHEN n.status='Requested' OR (n.status='Discussion' AND n.owner_id!=?)
 THEN r.notification_id IS NULL ELSE n.unread END AS unread,
 CASE WHEN n.status='Discussion' THEN n.actor END AS author,
 CASE WHEN n.status='Discussion' THEN json_extract(n.owner_id,'$[1]') END AS threadOwner,
 CASE WHEN n.status='Requested' THEN COALESCE(w.requester_name,'Someone') END AS requester,
 json_extract(w.media_json,'$.title') AS title
 FROM notifications n JOIN wishes w USING(owner_id,media_id)
 LEFT JOIN admin_notification_reads r ON r.notification_id=n.id AND r.admin_owner=?
 WHERE (n.status != 'Requested' OR n.owner_id != ?) AND n.actor_owner IS NOT ? AND ((n.owner_id=? AND n.status!='Requested') OR
 (?=1 AND n.status IN ('Requested','Discussion') AND json_extract(n.owner_id,'$[0]')=json_extract(?,'$[0]')))
 )
 SELECT *,sum(unread) OVER () AS total FROM feed ORDER BY id DESC LIMIT 50`
		)
		.all(owner, owner, owner, owner, owner, Number(isAdmin), owner) as {
		author: string | null
		threadOwner: string | null
		id: number
		mediaId: string
		status: string
		reason: string | null
		createdAt: string
		unread: number
		title: string
		requester: string | null
		total: number
	}[]
	return { items: rows, unread: rows[0]?.total ?? 0 }
}

export function markRead(owner: string, id: number, through = false, isAdmin = false) {
	const op = through ? "<=" : "="
	db.prepare(
		`UPDATE notifications SET unread=0 WHERE owner_id=? AND status!='Requested' AND id ${op} ?`
	).run(owner, id)
	if (isAdmin)
		db.prepare(
			`INSERT OR IGNORE INTO admin_notification_reads(admin_owner,notification_id)
 SELECT ?,id FROM notifications WHERE status IN ('Requested','Discussion') AND id ${op} ?
 AND json_extract(owner_id,'$[0]')=json_extract(?,'$[0]')`
		).run(owner, id, owner)
}

export async function checkAvailability(
	owner: string,
	library: Library,
	load?: Parameters<typeof refreshSeasons>[1]
) {
	const wishes = listWishes(owner)
	if (!wishes.length) return
	if (load) await refreshSeasons(wishes, load)
	const results = await availability(library, wishes)
	const current =
		"SELECT owner_id,media_id FROM wishes WHERE owner_id=? AND media_id=? AND created_at=? AND seasons_json IS ?"
	const add = db.prepare("INSERT OR IGNORE INTO available_wishes " + current)
	const remove = db.prepare(
		"DELETE FROM available_wishes WHERE (owner_id,media_id) IN (" + current + ")"
	)
	results.forEach(({ state }, i) => {
		if (state === "Availability unknown") return
		const wish = wishes[i]
		const statement = state === "Available" ? add : remove
		statement.run(
			owner,
			wish.item.id,
			wish.createdAt,
			wish.seasons === null ? null : JSON.stringify(wish.seasons)
		)
	})
}
