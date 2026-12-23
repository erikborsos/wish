import type { Media } from "../data/media.ts"
import type { Priority } from "../data/request-filters.ts"

export interface WishCreated {
	owner: string
	requesterName: string | null
	item: Media
	seasons: number[] | null
	priority: Priority
}

type Listener = (wish: WishCreated) => void | Promise<void>
const listeners = new Set<Listener>()

export function onWishCreated(listener: Listener) {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

export function publishWishCreated(wish: WishCreated) {
	for (const listener of [...listeners]) {
		void Promise.resolve()
			.then(() => listener(structuredClone(wish)))
			.catch(() => console.error("Wish creation listener failed"))
	}
}
