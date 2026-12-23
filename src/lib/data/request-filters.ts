import type { Media } from "./media.ts"

export const priorities = ["Low", "Normal", "High"] as const
export type Priority = (typeof priorities)[number]
export function isPriority(value: unknown): value is Priority {
	return priorities.some((priority) => priority === value)
}

export const trackingStatuses = ["Pending", "Approved", "Downloading", "Declined"]
export function splitRequests<T extends ReturnType<typeof groupRequests>[number]>(rows: T[]) {
	const declined: typeof rows = []
	const active: typeof rows = []
	const completed: typeof rows = []
	for (const row of rows) {
		if (row.library.state === "Available") completed.push(row)
		else if (row.status === "Declined") declined.push(row)
		else active.push(row)
	}
	return { active, completed, declined }
}
export const mediaTypes: Media["type"][] = ["Movie", "TV Show", "Anime"]

type RequestRow = {
	requesterId: string
	requester: string
	own: boolean
	priority: Priority
	createdAt: string
	seasons: number[] | null
	status: string
	reason: string | null
	library: { state: string; url?: string }
	item: Media
}

export function groupRequests(rows: RequestRow[]) {
	const groups = new Map<string, RequestRow[]>()
	for (const row of rows) {
		const group = groups.get(row.item.id)
		if (group) group.push(row)
		else groups.set(row.item.id, [row])
	}
	return [...groups.values()].map((members) => {
		const { item, status, library, reason } = members[0]
		const mixed = members.some((m) => m.library.state !== library.state)
		const playable = members.find(
			(m) => m.library.state === "Available" || m.library.state === "Partially available"
		)
		return {
			item,
			reason,
			status,
			own: members.some((m) => m.own),
			library: !mixed
				? library
				: playable
					? { state: "Partially available", url: playable.library.url }
					: { state: "Availability unknown" },
			members: members.map(
				({ requesterId, requester, own, priority, createdAt, seasons, library }) => ({
					requesterId,
					requester,
					own,
					priority,
					createdAt,
					seasons,
					state: library.state
				})
			)
		}
	})
}

export function filterRequests<T extends ReturnType<typeof groupRequests>[number]>(
	rows: T[],
	filters: { status: string; requester: string; type: string; q?: string; sort?: string }
) {
	const term = filters.q?.trim().toLowerCase()
	const matches = rows.filter(
		(row) =>
			(!term || row.item.title.toLowerCase().includes(term)) &&
			(!filters.status ||
				(row.library.state === "Available" ? "Available" : row.status) === filters.status) &&
			(!filters.requester || row.members.some((m) => m.requesterId === filters.requester)) &&
			(!filters.type || row.item.type === filters.type)
	)
	if (filters.sort === "title")
		matches.sort((a, b) =>
			a.item.title.localeCompare(b.item.title, undefined, { numeric: true, sensitivity: "base" })
		)
	else if (filters.sort === "oldest")
		matches.sort((a, b) => a.members.at(-1)!.createdAt.localeCompare(b.members.at(-1)!.createdAt))
	if (filters.sort === "priority") {
		const rank = (row: T) =>
			row.members.reduce(
				(max, member) =>
					!filters.requester || member.requesterId === filters.requester
						? Math.max(max, priorities.indexOf(member.priority))
						: max,
				-1
			)
		matches.sort((a, b) => rank(b) - rank(a))
	}
	return matches
}
