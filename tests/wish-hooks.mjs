import assert from "node:assert/strict"
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import test from "node:test"
import { publishWishCreated } from "../src/lib/server/wish-events.ts"
import { registerWishHooks } from "../src/lib/server/wish-hooks.ts"

const wish = {
	owner: '["server","user"]',
	requesterName: "Alice",
	item: { id: "tv-1", title: '$(echo surprise) "title"' },
	seasons: [1, 3],
	priority: "High"
}
const url = "https://example.invalid/wishes"

async function waitFor(condition) {
	for (let i = 0; i < 200; i++) {
		if (condition()) return
		await delay(10)
	}
	assert.fail("Hook did not finish")
}

test("A failed webhook leaves CLI delivery intact", async (t) => {
	const dir = mkdtempSync(join(tmpdir(), "wish-hooks-"))
	const command = join(dir, "read wish")
	const output = join(dir, "event.json")
	writeFileSync(
		command,
		'#!/bin/sh\ncat > "$0.json" && mv "$0.json" "$(dirname "$0")/event.json"\n',
		{ mode: 0o700 }
	)
	const post = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }))
	const errors = t.mock.method(console, "error", () => {})
	const stop = registerWishHooks(url, command)
	t.after(() => {
		stop()
		rmSync(dir, { recursive: true, force: true })
	})
	publishWishCreated(wish)
	await waitFor(() => existsSync(output) && errors.mock.callCount() === 1)
	assert.deepEqual(JSON.parse(readFileSync(output, "utf8")), wish)
	const [endpoint, options] = post.mock.calls[0].arguments
	assert.equal(endpoint, url)
	assert.equal(options.method, "POST")
	assert.equal(options.headers["Content-Type"], "application/json")
	assert.equal(options.redirect, "error")
	assert.deepEqual(JSON.parse(options.body), wish)
	assert.match(errors.mock.calls[0].arguments[0], /webhook/)
	stop()
	publishWishCreated(wish)
	await delay(10)
	assert.equal(post.mock.callCount(), 1)
})

test("Missing command leaves webhook delivery intact", async (t) => {
	const post = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }))
	const errors = t.mock.method(console, "error", () => {})
	t.after(registerWishHooks(url, "/missing/wish/script", 500))
	publishWishCreated(wish)
	await waitFor(() => errors.mock.callCount() === 1)
	assert.match(errors.mock.calls[0].arguments[0], /command/)
	assert.equal(post.mock.callCount(), 1)
})

test("Both integrations time out independently", async (t) => {
	const dir = mkdtempSync(join(tmpdir(), "wish-timeout-"))
	const command = join(dir, "slow")
	writeFileSync(command, "#!/bin/sh\nexec sleep 5\n", { mode: 0o700 })
	t.after(() => rmSync(dir, { recursive: true, force: true }))
	t.mock.method(
		globalThis,
		"fetch",
		(_, options) =>
			new Promise((_, reject) => {
				options.signal.addEventListener("abort", () => reject(options.signal.reason))
			})
	)
	const errors = t.mock.method(console, "error", () => {})
	t.after(registerWishHooks(url, command, 100))
	publishWishCreated(wish)
	await waitFor(() => errors.mock.callCount() === 2)
})
