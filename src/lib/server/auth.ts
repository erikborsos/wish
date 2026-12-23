import { JELLYFIN_URL } from "$app/env/private"
import { createAuth } from "./auth-core.ts"
import { serverUrl } from "./jellyfin-client.ts"
export { requireUser, safeNext, checkLoginRate } from "./auth-core.ts"
export const server = serverUrl(JELLYFIN_URL)
export const { startQuick, checkQuick, cancelQuick, login, authenticate, logout } =
	createAuth(server)
