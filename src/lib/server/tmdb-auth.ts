export function tmdbAuth(
	token?: string,
	apiKey?: string
): { apiKey?: string; headers: Record<string, string> } | undefined {
	const credential = token?.trim().replace(/^Bearer\s+/i, "")
	const key =
		apiKey?.trim() || (credential && /^[a-f0-9]{32}$/i.test(credential) ? credential : undefined)
	if (key) return { apiKey: key, headers: { Accept: "application/json" } }
	if (credential)
		return {
			apiKey: undefined,
			headers: { Accept: "application/json", Authorization: `Bearer ${credential}` }
		}
	return undefined
}
