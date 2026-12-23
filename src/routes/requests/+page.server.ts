import { postComment } from "#lib/server/discussions.js"
import { requestOverview } from "#lib/server/request-overview.js"
import { requireUser } from "#lib/server/auth.js"
import { setStatus, removeWish } from "#lib/server/wishes.js"
import { fail } from "@sveltejs/kit"
import type { PageServerLoad, Actions } from "./$types"
export const load: PageServerLoad = (event) => requestOverview(event)
export const actions: Actions = {
	comment: async (event) => {
		const user = requireUser(event)
		const form = await event.request.formData()
		const body = form.get("body")
		if (typeof body !== "string" || !body.trim() || body.trim().length > 1000)
			return fail(400, { message: "Enter a message of up to 1,000 characters." })
		if (!postComment(user, String(form.get("requester")), String(form.get("id")), body))
			return fail(404, { message: "This request is no longer available." })
		return { success: true }
	},
	status: async (event) => {
		const user = requireUser(event)
		if (!user.isAdmin) return fail(403, { message: "Only Jellyfin admins can update tracking." })
		const form = await event.request.formData()
		const status = String(form.get("status"))
		const reason = String(form.get("reason") ?? "").trim()
		if (status === "Declined" && reason.length > 500)
			return fail(400, { message: "Use 500 characters or fewer for the reason." })
		if (!setStatus(user, String(form.get("id")), status, reason))
			return fail(400, {
				message: "Could not update tracking. Reload to check that the request still exists."
			})
		return { success: true, message: "Tracking saved as " + status + "." }
	},
	remove: async (event) => {
		const user = requireUser(event)
		const { request } = event
		const id = (await request.formData()).get("id")
		if (typeof id !== "string" || !/^(movie|tv)-[1-9]\d*$/.test(id)) return fail(400)
		removeWish(user.owner, id)
		return { success: true }
	}
}
