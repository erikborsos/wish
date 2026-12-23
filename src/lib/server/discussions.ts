import { db } from "./db.ts"

type User = NonNullable<App.Locals["user"]>
type Comment = { author: string; admin: number; body: string; at: string }

export function postComment(user: User, requester: string, media: string, text: string) {
	const body = text.trim()
	if (!body || body.length > 1000 || (!user.isAdmin && requester !== user.id)) return false
	const owner = JSON.stringify([JSON.parse(user.owner)[0], requester])
	return !!db
		.prepare(
			`INSERT INTO request_comments(owner_id,media_id,author,admin,body,actor_owner)
 SELECT owner_id,media_id,?,?,?,? FROM wishes WHERE owner_id=? AND media_id=? RETURNING id`
		)
		.get(user.name, Number(user.isAdmin), body, user.owner, owner, media)
}

export function discussions(user: User, mineOnly: boolean) {
	const all = user.isAdmin && !mineOnly
	const rows = db
		.prepare(
			`SELECT json_extract(owner_id,'$[1]') AS requester, media_id AS media,
 author,admin,body,created_at AS at FROM request_comments
 WHERE ${all ? "json_extract(owner_id,'$[0]')" : "owner_id"}=? ORDER BY id`
		)
		.all(all ? JSON.parse(user.owner)[0] : user.owner) as (Comment & {
		requester: string
		media: string
	})[]
	const threads = new Map<string, Comment[]>()
	for (const { requester, media, ...comment } of rows) {
		const key = JSON.stringify([media, requester])
		const thread = threads.get(key) ?? []
		thread.push(comment)
		threads.set(key, thread)
	}
	return (media: string, requester: string) => threads.get(JSON.stringify([media, requester])) ?? []
}
