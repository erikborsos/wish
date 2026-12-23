import { requestOverview } from "#lib/server/request-overview.js"
import type { PageServerLoad } from "./$types"
export const load: PageServerLoad = (event) => requestOverview(event, true)
