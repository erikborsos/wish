import { fail, redirect } from "@sveltejs/kit"
import {
	checkLoginRate,
	startQuick,
	checkQuick,
	cancelQuick,
	login,
	safeNext,
	server
} from "#lib/server/auth.js"
import { JellyfinError } from "#lib/server/jellyfin-client.js"
import type { Actions, PageServerLoad } from "./$types"
export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.user) redirect(303, safeNext(url.searchParams.get("next")))
	return { configured: !!server }
}
export const actions: Actions = {
	default: async (event) => {
		if (!server)
			return fail(503, {
				message: "Jellyfin is not configured yet. Set JELLYFIN_URL to your server address.",
				username: ""
			})
		if (event.locals.user) redirect(303, safeNext(event.url.searchParams.get("next")))
		const form = await event.request.formData()
		const intent = form.get("intent")
		if (intent === "cancel") {
			cancelQuick(event)
			return { code: "", username: "", message: "" }
		}
		if (intent !== "check" && !checkLoginRate(event.getClientAddress()))
			return fail(429, {
				message: "Too many login attempts. Try again in 15 minutes.",
				username: ""
			})

		if (intent === "quick" || intent === "check") {
			try {
				const code = intent === "quick" ? await startQuick(event) : String(form.get("code"))
				if (intent === "quick" || !(await checkQuick(event, code)))
					return { code, username: "", message: "" }
			} catch (cause) {
				if (!(cause instanceof JellyfinError)) throw cause
				return fail(cause.status, { message: cause.message, username: "" })
			}
			redirect(303, safeNext(event.url.searchParams.get("next")))
		}
		const username = form.get("username")
		const password = form.get("password")
		if (
			typeof username !== "string" ||
			!username.trim() ||
			username.length > 256 ||
			typeof password !== "string" ||
			password.length > 1024
		)
			return fail(400, { message: "Enter your Jellyfin username and password.", username: "" })
		try {
			await login(event, username.trim(), password)
		} catch (cause) {
			if (!(cause instanceof JellyfinError)) throw cause
			return fail(cause.status, { message: cause.message, username: username.trim() })
		}
		redirect(303, safeNext(event.url.searchParams.get("next")))
	}
}
