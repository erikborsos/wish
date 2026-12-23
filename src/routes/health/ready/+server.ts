import { server } from "#lib/server/auth.js"
import { readiness } from "#lib/server/health.js"

export const GET = () => readiness(server)
