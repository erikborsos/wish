import { setTimeout } from "node:timers"
import { error, redirect, type RequestEvent } from "@sveltejs/kit"
import { db } from "./db.ts"
import { JellyfinError, jellyfinRequest, validUser, type JellyfinUser } from "./jellyfin-client.ts"

const cookieName = "wish_session"
const lifetime = 7 * 24 * 60 * 60
type Session = {
	token_hash: string
	server_url: string
	server_id: string
	user_id: string
	access_token: string
	device_id: string
	expires_at: number
}
const randomToken = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
		b.toString(16).padStart(2, "0")
	).join("")
async function hash(token: string) {
	return Array.from(
		new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))),
		(b) => b.toString(16).padStart(2, "0")
	).join("")
}
export function requireUser(event: Pick<RequestEvent, "locals" | "url">) {
	if (!event.locals.user)
		redirect(303, `/login?next=${encodeURIComponent(event.url.pathname + event.url.search)}`)
	return event.locals.user
}
export function safeNext(value: string | null) {
	if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\r\n]/.test(value))
		return "/requests"
	const path = new URL(value, "http://wish.local")
	return ["/login", "/logout"].includes(path.pathname) ? "/requests" : path.pathname + path.search
}
export function checkLoginRate(address: string) {
	const now = Date.now()
	db.prepare("DELETE FROM login_attempts WHERE reset_at <= ?").run(now)
	db.prepare(
		`INSERT INTO login_attempts VALUES (?, 1, ?) ON CONFLICT(address) DO UPDATE SET attempts = attempts + 1`
	).run(address, now + 15 * 60 * 1000)
	const row = db.prepare("SELECT attempts FROM login_attempts WHERE address = ?").get(address) as {
		attempts: number
	}
	return row.attempts <= 10
}
export function createAuth(server: string | null) {
	const pending = new Map<
		string,
		{ device: string; secret: string; code: string; expires: number; next: number }
	>()
	const quickCookie = "wish_quick"
	function cancelQuick(event: RequestEvent) {
		const key = event.cookies.get(quickCookie)
		if (key) pending.delete(key)
		event.cookies.delete(quickCookie, { path: "/" })
	}
	async function startQuick(event: RequestEvent) {
		if (!server) throw new JellyfinError(503, "Jellyfin is not configured.")
		cancelQuick(event)
		const device = crypto.randomUUID()
		const response = await jellyfinRequest(
			event.fetch,
			server,
			"QuickConnect/Initiate",
			device,
			undefined,
			{}
		).catch((cause) => {
			if (cause instanceof JellyfinError && cause.status === 401)
				throw new JellyfinError(
					403,
					"Quick Connect is disabled on this Jellyfin server. Sign in with your password."
				)
			throw cause
		})
		const data = await response.json().catch(() => null)
		if (
			typeof data?.Code !== "string" ||
			!/^\d{6}$/.test(data.Code) ||
			typeof data.Secret !== "string" ||
			!data.Secret
		)
			throw new JellyfinError(502, "Invalid Quick Connect response from Jellyfin.")
		const key = randomToken()
		const expires = Date.now() + 10 * 60 * 1000
		pending.set(key, { device, secret: data.Secret, code: data.Code, expires, next: 0 })
		setTimeout(() => pending.delete(key), 600000).unref()
		event.cookies.set(quickCookie, key, {
			path: "/",
			httpOnly: true,
			sameSite: "lax",
			secure: event.url.protocol === "https:",
			maxAge: 600
		})
		return data.Code as string
	}
	async function checkQuick(event: RequestEvent, code: string) {
		const key = event.cookies.get(quickCookie)
		const flow = key && pending.get(key)
		const expired = new JellyfinError(
			410,
			"Quick Connect expired or was cancelled. Request a new code."
		)
		if (!server || !key || !flow || flow.code !== code || flow.expires <= Date.now()) throw expired
		if (flow.next > Date.now()) return false
		flow.next = Date.now() + 2500
		const response = await jellyfinRequest(
			event.fetch,
			server,
			"QuickConnect/Connect?secret=" + encodeURIComponent(flow.secret),
			flow.device
		)
		const state = await response.json().catch(() => null)
		if (typeof state?.Authenticated !== "boolean")
			throw new JellyfinError(502, "Invalid Quick Connect response from Jellyfin.")
		if (!state.Authenticated) return false
		if (!pending.delete(key)) throw expired
		event.cookies.delete(quickCookie, { path: "/" })
		const result = await jellyfinRequest(
			event.fetch,
			server,
			"Users/AuthenticateWithQuickConnect",
			flow.device,
			undefined,
			{ Secret: flow.secret }
		)
		await finishLogin(event, server, flow.device, result)
		return true
	}
	async function login(event: RequestEvent, username: string, password: string) {
		if (!server)
			throw new JellyfinError(503, "Set JELLYFIN_URL on the Wish server to enable Jellyfin login.")
		const device = crypto.randomUUID()
		const response = await jellyfinRequest(
			event.fetch,
			server,
			"Users/AuthenticateByName",
			device,
			undefined,
			{ Username: username, Pw: password }
		)
		await finishLogin(event, server, device, response)
	}
	async function finishLogin(
		event: RequestEvent,
		server: string,
		device: string,
		response: Response
	) {
		let result: { AccessToken?: string; ServerId?: string; User?: JellyfinUser }
		try {
			result = await response.json()
		} catch {
			throw new JellyfinError(502, "Jellyfin returned an invalid login response.")
		}
		if (
			!validUser(result?.User) ||
			typeof result.AccessToken !== "string" ||
			!result.AccessToken ||
			typeof result.ServerId !== "string" ||
			!result.ServerId
		)
			throw new JellyfinError(502, "Jellyfin returned an invalid login response.")
		await logout(event)
		const token = randomToken()
		db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now())
		db.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?)").run(
			await hash(token),
			server,
			result.ServerId,
			result.User.Id,
			result.AccessToken,
			device,
			Date.now() + lifetime * 1000
		)
		event.cookies.set(cookieName, token, {
			path: "/",
			httpOnly: true,
			sameSite: "lax",
			secure: event.url.protocol === "https:",
			maxAge: lifetime
		})
	}
	async function authenticate(event: RequestEvent) {
		event.locals.user = null
		const token = event.cookies.get(cookieName)
		if (!token) return
		const session = /^[a-f0-9]{64}$/.test(token)
			? (db.prepare("SELECT * FROM sessions WHERE token_hash = ?").get(await hash(token)) as
					Session | undefined)
			: undefined
		if (!session || session.expires_at <= Date.now() || session.server_url !== server) {
			if (session) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(session.token_hash)
			event.cookies.delete(cookieName, { path: "/" })
			return
		}
		try {
			const response = await jellyfinRequest(
				event.fetch,
				session.server_url,
				"Users/Me",
				session.device_id,
				session.access_token
			)
			const user = (await response.json()) as JellyfinUser
			if (!validUser(user) || user.Id !== session.user_id)
				throw new JellyfinError(401, "Session is no longer valid.")
			event.locals.library = {
				server: session.server_url,
				serverId: session.server_id,
				userId: user.Id,
				get: (path: string) =>
					jellyfinRequest(
						event.fetch,
						session.server_url,
						path,
						session.device_id,
						session.access_token
					)
			}
			event.locals.user = {
				id: user.Id,
				name: user.Name,
				isAdmin: user.Policy?.IsAdministrator === true,
				owner: JSON.stringify([session.server_id, user.Id])
			}
		} catch (cause) {
			if (cause instanceof JellyfinError && cause.status === 401) {
				db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(session.token_hash)
				event.cookies.delete(cookieName, { path: "/" })
				return
			}
			error(503, "Unable to verify your Jellyfin session. Try again shortly, or sign out.")
		}
	}
	async function logout(event: RequestEvent) {
		cancelQuick(event)
		const token = event.cookies.get(cookieName)
		event.cookies.delete(cookieName, { path: "/" })
		if (!token) return
		const session = db
			.prepare("SELECT * FROM sessions WHERE token_hash = ?")
			.get(await hash(token)) as Session | undefined
		if (!session) return
		db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(session.token_hash)
		try {
			await jellyfinRequest(
				event.fetch,
				session.server_url,
				"Sessions/Logout",
				session.device_id,
				session.access_token,
				{}
			)
		} catch {}
	}

	return { startQuick, checkQuick, cancelQuick, login, authenticate, logout }
}
