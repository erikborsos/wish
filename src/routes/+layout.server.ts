import { inbox } from "#lib/server/notifications.js"
import { server } from "#lib/server/auth.js"
import type { LayoutServerLoad } from "./$types"
export const load: LayoutServerLoad = ({ locals }) => ({
	user: locals.user,
	inbox: locals.user ? inbox(locals.user.owner, locals.user.isAdmin) : null,
	jellyfinWeb: server ? server + "/web/index.html" : null
})
