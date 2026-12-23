import { db } from "./db.ts"

export async function readiness(server: string | null, request: typeof fetch = globalThis.fetch) {
	let database = "ok"
	let jellyfin = server ? "unavailable" : "unconfigured"
	try {
		db.prepare("SELECT 1 FROM wishes LIMIT 1").get()
	} catch {
		database = "unavailable"
	}
	if (server) {
		try {
			const response = await request(server + "/health", {
				signal: AbortSignal.timeout(3000),
				redirect: "error"
			})
			if (response.ok && (await response.text()).trim() === "Healthy") jellyfin = "ok"
		} catch {}
	}
	const ready = database === "ok" && jellyfin !== "unavailable"
	return Response.json(
		{ status: ready ? "ready" : "unavailable", database, jellyfin },
		{ status: ready ? 200 : 503 }
	)
}
