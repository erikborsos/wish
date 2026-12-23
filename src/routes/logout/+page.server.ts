import { redirect } from "@sveltejs/kit"
import { logout } from "#lib/server/auth.js"
import type { Actions } from "./$types"
export const actions: Actions = {
	default: async (event) => {
		await logout(event)
		redirect(303, "/login")
	}
}
