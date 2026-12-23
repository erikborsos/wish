declare global {
	namespace App {
		interface Locals {
			library?: import("./lib/server/library.ts").Library
			user: { id: string; name: string; owner: string; isAdmin: boolean } | null
		}
	}
}

export {}
