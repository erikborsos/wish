export class JellyfinError extends Error {
	status: number
	constructor(status: number, message: string) {
		super(message)
		this.status = status
	}
}
export function serverUrl(value: string | undefined) {
	if (!value) return null
	try {
		const url = new URL(value)
		if (
			!["https:", "http:"].includes(url.protocol) ||
			url.username ||
			url.password ||
			url.search ||
			url.hash
		)
			return null
		return url.toString().replace(/\/+$/, "")
	} catch {
		return null
	}
}
export type JellyfinUser = {
	Id: string
	Name: string
	Policy?: { IsDisabled?: boolean; IsAdministrator?: boolean }
}
export function validUser(user: JellyfinUser | undefined): user is JellyfinUser {
	return (
		!!user &&
		typeof user.Id === "string" &&
		/^[a-fA-F0-9-]{32,36}$/.test(user.Id) &&
		typeof user.Name === "string" &&
		!user.Policy?.IsDisabled
	)
}
export async function jellyfinRequest(
	fetch: typeof globalThis.fetch,
	server: string,
	path: string,
	device: string,
	token?: string,
	body?: unknown
) {
	let response: Response
	try {
		response = await fetch(`${server}/${path}`, {
			method: body === undefined ? "GET" : "POST",
			headers: {
				Authorization: `MediaBrowser Client="Wish", Device="Wish Web", DeviceId="${device}", Version="1.0.0-rc.1"${token ? `, Token="${token.replace(/["\\\r\n]/g, "")}"` : ""}`,
				"Content-Type": "application/json"
			},
			body: body === undefined ? undefined : JSON.stringify(body),
			signal: AbortSignal.timeout(10000),
			redirect: "error"
		})
	} catch {
		throw new JellyfinError(503, "Cannot reach Jellyfin. Please try again later.")
	}
	if (response.status === 404 && path.startsWith("QuickConnect/Connect?"))
		throw new JellyfinError(410, "Quick Connect expired. Request a new code.")
	if (response.status === 401 || response.status === 403)
		throw new JellyfinError(401, "Jellyfin did not accept these credentials or this session.")
	if (!response.ok)
		throw new JellyfinError(503, "Jellyfin could not complete the request. Please try again later.")
	return response
}
