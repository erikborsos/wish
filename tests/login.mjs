import { filterRequests, groupRequests, splitRequests } from "../src/lib/data/request-filters.ts"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { spawnSync } from "node:child_process"

const previous = process.cwd()
const temporary = mkdtempSync(join(tmpdir(), "wish-login-"))
process.chdir(temporary)
delete process.env.WISH_DB_PATH
const customPath = join(temporary, "nested", "custom.sqlite")
const custom = spawnSync(
	process.execPath,
	[
		"--input-type=module",
		"-e",
		`import { db } from ${JSON.stringify(new URL("../src/lib/server/db.ts", import.meta.url).href)};
     db.close();`
	],
	{ env: { ...process.env, WISH_DB_PATH: customPath }, encoding: "utf8" }
)
assert.equal(custom.status, 0, custom.stderr)
const configured = new DatabaseSync(customPath, { readOnly: true })
assert.equal(configured.prepare("SELECT COUNT(*) AS n FROM wishes").get().n, 0)
configured.close()
const legacy = new DatabaseSync("wishes.sqlite")
legacy.exec(
	`CREATE TABLE wishes (media_id TEXT PRIMARY KEY, media_json TEXT NOT NULL, seasons_json TEXT, created_at TEXT NOT NULL); INSERT INTO wishes VALUES ('tv-1', '{"id":"tv-1","title":"Legacy"}', '[1]', '2026-01-01'); PRAGMA user_version=1;`
)
legacy.close()
try {
	const { readiness } = await import("../src/lib/server/health.ts")
	const healthy = await readiness(
		"https://example.test/base",
		async (url) => new Response(url === "https://example.test/base/health" ? "Healthy" : "wrong")
	)
	assert.equal(healthy.status, 200)
	assert.equal((await readiness(null)).status, 200)
	const failed = await readiness("https://example.test", async () => {
		throw Error("private")
	})
	assert.equal(failed.status, 503)
	assert.deepEqual(await failed.json(), {
		status: "unavailable",
		database: "ok",
		jellyfin: "unavailable"
	})
	assert.equal(
		(await readiness("https://example.test", async () => new Response("<html>"))).status,
		503
	)
	const { createAuth, requireUser, safeNext, checkLoginRate } =
		await import("../src/lib/server/auth-core.ts")
	const { serverUrl } = await import("../src/lib/server/jellyfin-client.ts")
	const { db } = await import("../src/lib/server/db.ts")
	const { visibleWishes, setStatus, saveWish, findWish, listWishes, removeWish } =
		await import("../src/lib/server/wishes.ts")
	assert.equal(db.prepare("SELECT COUNT(*) AS n FROM wishes_legacy").get().n, 1)
	assert.equal(db.prepare("SELECT COUNT(*) AS n FROM wishes").get().n, 0)
	assert.equal(serverUrl("https://media.example/jellyfin/"), "https://media.example/jellyfin")
	for (const bad of [
		"file:///tmp/test",
		"https://user:password@example.com",
		"https://example.com?api_key=secret",
		"invalid"
	])
		assert.equal(serverUrl(bad), null)
	const auth = createAuth("https://jellyfin.test/base")
	const users = { alice: "a".repeat(32), bob: "b".repeat(32) }
	const tokens = new Map()
	let revoked = false
	let offline = false
	let remoteLogouts = 0
	const mockFetch = async (url, options) => {
		if (offline) throw new Error("offline")
		assert.ok(String(url).startsWith("https://jellyfin.test/base/"))
		assert.equal(options.redirect, "error")
		assert.match(
			options.headers.Authorization,
			/^MediaBrowser Client="Wish", Device="Wish Web", DeviceId="[a-f0-9-]+", Version="1\.0\.0-rc\.1"/
		)
		if (String(url).endsWith("/Users/AuthenticateByName")) {
			const { Username, Pw } = JSON.parse(options.body)
			if (!users[Username] || Pw !== "correct") return Response.json({}, { status: 401 })
			const token = `jellyfin-secret-${Username}-${tokens.size}`
			tokens.set(token, Username)
			return Response.json({
				AccessToken: token,
				ServerId: "server-1",
				User: { Id: users[Username], Name: Username }
			})
		}
		const token = /Token="([^"]+)"/.exec(options.headers.Authorization)?.[1]
		const username = tokens.get(token)
		if (!username || revoked) return Response.json({}, { status: 401 })
		if (String(url).endsWith("/Users/Me"))
			return Response.json({
				Id: users[username],
				Name: username,
				Policy: username === "alice" ? { IsAdministrator: true } : undefined
			})
		if (String(url).endsWith("/Sessions/Logout")) {
			tokens.delete(token)
			remoteLogouts++
			return new Response(null, { status: 204 })
		}
		throw new Error("Unexpected Jellyfin endpoint")
	}
	function event() {
		const jar = new Map()
		return {
			locals: { user: null },
			url: new URL("https://wish.test/requests"),
			fetch: mockFetch,
			cookies: {
				get: (name) => jar.get(name),
				set: (name, value, options) => {
					assert.equal(options.httpOnly, true)
					assert.equal(options.secure, true)
					assert.equal(options.sameSite, "lax")
					assert.equal(options.path, "/")
					jar.set(name, value)
				},
				delete: (name) => jar.delete(name)
			}
		}
	}
	const alice = event()
	await assert.rejects(auth.login(alice, "alice", "wrong"), { status: 401 })
	assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n, 0)
	await auth.login(alice, "alice", "correct")
	const cookie = alice.cookies.get("wish_session")
	assert.match(cookie, /^[a-f0-9]{64}$/)
	const row = db.prepare("SELECT * FROM sessions").get()
	assert.notEqual(cookie, row.token_hash)
	assert.ok(!cookie.includes("jellyfin-secret"))
	await auth.authenticate(alice)
	assert.equal(requireUser(alice).name, "alice")
	const bob = event()
	await auth.login(bob, "bob", "correct")
	await auth.authenticate(bob)
	assert.notEqual(alice.locals.user.owner, bob.locals.user.owner)
	const item = { id: "tv-99", title: "Private wish", type: "TV Show" }
	const { onWishCreated } = await import("../src/lib/server/wish-events.ts")
	const events = []
	const unsubscribe = onWishCreated((wish) => {
		events.push(wish)
	})
	saveWish(alice.locals.user.owner, item, [3, 1, 3], "alice", "High")
	saveWish(alice.locals.user.owner, item, [1, 3], "alice", "Low")
	assert.equal(findWish(alice.locals.user.owner, item.id).priority, "Low")
	assert.throws(
		() => saveWish(alice.locals.user.owner, item, null, "alice", "Unknown"),
		/CHECK constraint/
	)
	await Promise.resolve()
	assert.deepEqual(events, [
		{
			owner: alice.locals.user.owner,
			item,
			seasons: [1, 3],
			requesterName: "alice",
			priority: "High"
		}
	])
	unsubscribe()
	assert.deepEqual(findWish(alice.locals.user.owner, item.id).seasons, [1, 3])
	assert.equal(listWishes(bob.locals.user.owner).length, 0)
	const { requestedIds } = await import("../src/lib/server/wishes.ts")
	assert.equal(requestedIds(alice.locals.user.owner).has(item.id), true)
	assert.equal(requestedIds(bob.locals.user.owner).has(item.id), false)
	assert.equal(setStatus(bob.locals.user, item.id, "Approved"), false)
	assert.equal(setStatus(alice.locals.user, item.id, "Available"), false)
	assert.equal(setStatus(alice.locals.user, item.id, "Downloading"), true)
	assert.equal(findWish(alice.locals.user.owner, item.id).status, "Downloading")
	removeWish(bob.locals.user.owner, item.id)
	assert.equal(listWishes(alice.locals.user.owner).length, 1)
	saveWish(bob.locals.user.owner, item, null)
	assert.equal(findWish(bob.locals.user.owner, item.id).status, "Downloading")
	const other = JSON.stringify(["server-2", users.bob])
	saveWish(other, item, null)
	const { postComment, discussions } = await import("../src/lib/server/discussions.ts")
	const adminUser = alice.locals.user,
		requester = bob.locals.user
	assert.equal(postComment(requester, adminUser.id, item.id, "spoof"), false)
	assert.equal(postComment(requester, requester.id, "movie-999", "missing"), false)
	assert.equal(postComment(requester, requester.id, item.id, "  "), false)
	assert.equal(postComment(requester, requester.id, item.id, "x".repeat(1001)), false)
	assert.equal(postComment(requester, requester.id, item.id, "  Subtitles? "), true)
	assert.equal(postComment(adminUser, requester.id, item.id, "Yes"), true)
	assert.equal(postComment(adminUser, adminUser.id, item.id, "Private"), true)
	assert.deepEqual(
		discussions(requester, false)(item.id, requester.id).map((c) => [c.body, c.admin]),
		[
			["Subtitles?", 0],
			["Yes", 1]
		]
	)
	assert.equal(discussions(requester, false)(item.id, adminUser.id).length, 0)
	assert.equal(discussions(adminUser, false)(item.id, requester.id).length, 2)
	assert.equal(discussions(adminUser, true)(item.id, requester.id).length, 0)
	assert.equal(discussions({ ...adminUser, owner: other }, false)(item.id, requester.id).length, 0)
	assert.equal(setStatus(bob.locals.user, item.id, "Approved"), false)
	assert.equal(setStatus(alice.locals.user, item.id, "Approved"), true)
	assert.equal(findWish(bob.locals.user.owner, item.id).status, "Approved")
	assert.equal(findWish(alice.locals.user.owner, item.id).status, "Approved")
	assert.equal(findWish(other, item.id).status, "Pending")
	const { inbox, markRead, checkAvailability } = await import("../src/lib/server/notifications.ts")
	const a = alice.locals.user.owner,
		b = bob.locals.user.owner
	assert.equal(setStatus(alice.locals.user, item.id, "Approved"), true)
	assert.deepEqual(inbox(a).items, [])
	assert.equal(
		inbox(a, true).items.some((n) => n.status === "Requested" && n.requester === "alice"),
		false
	)
	assert.equal(inbox(a, true).items.filter((n) => n.status === "Requested").length, 1)
	assert.equal(inbox(b).items[0].status, "Approved")
	assert.equal(inbox(other).unread, 0)
	const reply = inbox(b).items.find((n) => n.status === "Discussion")
	assert.equal(reply.author, adminUser.name)
	assert.equal(reply.threadOwner, requester.id)
	assert.equal(inbox(b).unread, 2)
	assert.equal(inbox(b).items.filter((n) => n.status === "Discussion").length, 1)
	assert.equal(
		inbox(other, true).items.some((n) => n.status === "Discussion"),
		false
	)
	const messages = inbox(a, true).items.filter((n) => n.status === "Discussion")
	assert.deepEqual(
		messages.map((n) => n.author),
		[requester.name]
	)
	markRead(a, messages[0].id, false, true)
	assert.equal(inbox(a, true).items.find((n) => n.id === messages[0].id).unread, 0)
	assert.equal(inbox(b).items.find((n) => n.id === reply.id).unread, 1)
	markRead(b, reply.id)
	assert.equal(inbox(b).unread, 1)
	markRead(a, inbox(b).items[0].id, true)
	assert.equal(inbox(a).unread, 0)
	assert.equal(inbox(b).unread, 1)
	markRead(b, inbox(b).items[0].id)
	const film = { id: "movie-1895", title: "Test film", type: "Movie" }
	saveWish(b, film, null, "Bob")
	const adminFeed = inbox(a, true)
	const newRequest = adminFeed.items[0]
	assert.equal(newRequest.requester, "Bob")
	assert.equal(newRequest.status, "Requested")
	assert.equal(newRequest.mediaId, film.id)
	assert.equal(inbox(b).unread, 0)
	assert.equal(
		inbox(other, true).items.some((n) => n.mediaId === film.id),
		false
	)
	saveWish(b, film, null, "Bob")
	assert.equal(inbox(a, true).unread, adminFeed.unread)
	const secondAdmin = JSON.stringify([JSON.parse(a)[0], "another-admin"])
	markRead(a, newRequest.id, false, true)
	assert.equal(inbox(a, true).unread, adminFeed.unread - 1)
	assert.equal(inbox(secondAdmin, true).items[0].unread, 1)
	markRead(secondAdmin, newRequest.id, true, true)
	assert.equal(inbox(secondAdmin, true).unread, 0)
	assert.equal(inbox(a, true).unread, adminFeed.unread - 1)

	let online = true,
		found = true
	const library = {
		server: "https://example.test",
		serverId: "s",
		userId: users.bob,
		get: async () => {
			if (!online) throw new Error("offline")
			return Response.json({
				Items: found ? [{ Id: "movie", Type: "Movie", ProviderIds: { Tmdb: "1895" } }] : []
			})
		}
	}
	await checkAvailability(b, library)
	assert.equal(inbox(b).items[0].status, "Available")
	assert.equal(inbox(b).items[0].title, film.title)
	online = false
	await checkAvailability(b, library)
	online = true
	await checkAvailability(b, library)
	assert.equal(inbox(b).unread, 1)
	found = false
	await checkAvailability(b, library)
	found = true
	await checkAvailability(b, library)
	assert.equal(inbox(b).unread, 2)
	removeWish(b, film.id)
	assert.equal(
		inbox(a, true).items.some((n) => n.mediaId === film.id),
		false
	)
	assert.equal(inbox(b).unread, 0)
	assert.equal(inbox(a).unread, 0)
	assert.equal(setStatus(alice.locals.user, "movie-404", "Downloading"), false)
	assert.deepEqual(
		visibleWishes(alice.locals.user)
			.map((w) => w.requesterId)
			.sort(),
		[users.alice, users.bob]
	)
	assert.deepEqual(
		visibleWishes(alice.locals.user, true).map((w) => w.requesterId),
		[users.alice]
	)
	assert.equal(visibleWishes(alice.locals.user).filter((w) => w.own).length, 1)
	assert.deepEqual(
		visibleWishes(bob.locals.user).map((w) => w.requesterId),
		[users.bob]
	)
	const rows = visibleWishes(alice.locals.user).map((w) => ({
		...w,
		requester: w.requesterId,
		library: { state: w.own ? "Available" : "Requested seasons missing" }
	}))
	const requests = groupRequests(rows)
	assert.equal(requests.length, 1)
	assert.equal(requests[0].members.length, 2)
	assert.equal(events.length, 1)
	assert.equal(requests[0].members.find((m) => m.own).priority, "Low")
	assert.equal(requests[0].members.find((m) => !m.own).priority, "Normal")
	assert.deepEqual(requests[0].members.find((m) => m.own).seasons, [1, 3])
	assert.equal(requests[0].members.find((m) => !m.own).seasons, null)
	assert.equal(requests[0].library.state, "Partially available")
	const movies = groupRequests(
		rows.map((w) => ({
			...w,
			item: { id: "movie-1895", type: "Movie" },
			library: { state: "Available" }
		}))
	)
	assert.equal(movies.length, 1)
	assert.equal(movies[0].library.state, "Available")
	const unknown = { ...requests[0], library: { state: "Availability unknown" } }
	const sections = splitRequests([...requests, ...movies, unknown])
	assert.deepEqual(sections.active, [...requests, unknown])
	assert.deepEqual(sections.completed, movies)
	assert.equal(splitRequests([]).active.length, 0)
	assert.deepEqual(splitRequests([{ ...requests[0], library: { state: "Available" } }]).active, [])

	const available = { ...requests[0], status: "Pending", library: { state: "Available" } }
	const partial = { ...available, library: { state: "Partially available" } }
	const byStatus = (status) =>
		filterRequests([available, partial], { status, type: "", requester: "" })
	assert.deepEqual(byStatus("Available"), [available])
	assert.deepEqual(byStatus("Pending"), [partial])
	const filters = { status: "Approved", type: "TV Show", requester: users.bob }
	const sample = ["Zulu", "Alpha", "Beta"].map((title, i) => ({
		...requests[0],
		item: { ...item, title },
		members: [
			{
				...requests[0].members[0],
				priority: ["Low", "High", "Normal"][i],
				createdAt: "2026-01-0" + (3 - i)
			}
		]
	}))
	const sorted = (sort, q = "") =>
		filterRequests(sample, { status: "", requester: "", type: "", q, sort }).map(
			(w) => w.item.title
		)
	assert.deepEqual(sorted(""), ["Zulu", "Alpha", "Beta"])
	assert.deepEqual(sorted("priority"), ["Alpha", "Beta", "Zulu"])
	assert.deepEqual(sorted("oldest"), ["Beta", "Alpha", "Zulu"])
	assert.deepEqual(sorted("title"), ["Alpha", "Beta", "Zulu"])
	assert.deepEqual(sorted("title", " ALP "), ["Alpha"])
	const { discoveryFilters, discoverParams } = await import("../src/lib/data/discovery.ts")
	const discovery = discoveryFilters(new URLSearchParams("genre=Drama&rating=7&year=2020"))
	assert.deepEqual(discoverParams("tv", discovery, true), {
		with_genres: "16,18",
		with_original_language: "ja",
		"vote_average.gte": "7",
		first_air_date_year: "2020"
	})
	assert.deepEqual(discoverParams("movie", discovery, false), {
		with_genres: "18",
		"vote_average.gte": "7",
		primary_release_year: "2020"
	})
	assert.deepEqual(
		discoverParams(
			"movie",
			discoveryFilters(new URLSearchParams("year=invalid&rating=99&genre=bad")),
			false
		),
		{}
	)
	assert.deepEqual(filterRequests(requests, filters), requests)
	assert.equal(filterRequests(requests, { ...filters, type: "Anime" }).length, 0)
	assert.equal(filterRequests(requests, { ...filters, status: "Downloading" }).length, 0)
	assert.equal(filterRequests(requests, { ...filters, requester: users.alice }).length, 1)
	assert.deepEqual(filterRequests(requests, { status: "", type: "", requester: "" }), requests)
	assert.equal(filterRequests(requests, { ...filters, requester: "absent" }).length, 0)
	assert.equal(setStatus(bob.locals.user, item.id, "Declined", "test"), false)
	assert.equal(setStatus(alice.locals.user, item.id, "Declined", "x".repeat(501)), false)
	assert.equal(setStatus(alice.locals.user, item.id, "Declined", "  Wrong edition  "), true)
	assert.equal(findWish(b, item.id).reason, "Wrong edition")
	assert.equal(findWish(other, item.id).reason, null)
	assert.equal(inbox(b).items[0].reason, "Wrong edition")
	const declined = groupRequests(
		visibleWishes(alice.locals.user).map((w) => ({
			...w,
			requester: w.requesterId,
			library: { state: "Not in library" }
		}))
	)
	assert.equal(splitRequests(declined).declined[0].reason, "Wrong edition")
	assert.equal(splitRequests(declined).active.length, 0)
	const before = inbox(b).unread
	setStatus(alice.locals.user, item.id, "Declined", "Wrong edition")
	assert.equal(inbox(b).unread, before)
	setStatus(alice.locals.user, item.id, "Declined", "Other edition")
	assert.equal(inbox(b).unread, before + 1)
	setStatus(alice.locals.user, item.id, "Approved")
	assert.equal(findWish(a, item.id).reason, null)
	assert.equal(inbox(b).items[1].reason, "Other edition")
	const { trackingHistory } = await import("../src/lib/server/wishes.ts")
	const history = trackingHistory(alice.locals.user, false).get(item.id)
	assert.equal(history[0].actor, alice.locals.user.name)
	assert.equal(history[0].status, "Approved")
	assert.ok(Date.parse(history[0].at))
	assert.equal(history[1].reason, "Other edition")
	assert.equal(history.filter((change) => change.reason === "Wrong edition").length, 1)
	assert.equal(
		trackingHistory(bob.locals.user, false)
			.get(item.id)
			.some((change) => change.status === "Downloading"),
		false
	)
	assert.equal(trackingHistory({ ...alice.locals.user, owner: other }, false).size, 0)
	const { refreshSeasons } = await import("../src/lib/server/seasons.ts")
	const { availability } = await import("../src/lib/server/library.ts")
	const first = { number: 1, name: "First season", episodes: 1 }
	const series = [null, [1]].map((seasons) => ({ item: { ...item, seasons: [first] }, seasons }))
	const mockLibrary = {
		...library,
		get: async (path) =>
			Response.json({
				Items: path.includes("ParentId")
					? [{ ParentIndexNumber: 1, IndexNumber: 1 }]
					: [{ Id: "series", Type: "Series", ProviderIds: { Tmdb: "99" } }]
			})
	}
	assert.deepEqual(
		(await availability(mockLibrary, series)).map((r) => r.state),
		["Available", "Available"]
	)
	let calls = 0
	const load = async () => {
		calls++
		return [first, { number: 2, name: "Second season", episodes: 2 }]
	}
	await Promise.all([refreshSeasons(series, load), refreshSeasons(series, load)])
	await refreshSeasons(series, load)
	assert.equal(calls, 1)
	assert.deepEqual(
		(await availability(mockLibrary, series)).map((r) => r.state),
		["Partially available", "Available"]
	)
	db.exec("UPDATE season_cache SET next_check=0")
	series[0].item.seasons = [first]
	await refreshSeasons(series, async () => {
		throw new Error("offline")
	})
	assert.equal(series[0].item.seasons.length, 2)

	removeWish(bob.locals.user.owner, item.id)
	assert.equal(findWish(alice.locals.user.owner, item.id).status, "Approved")
	removeWish(alice.locals.user.owner, item.id)
	saveWish(bob.locals.user.owner, item, null)
	assert.equal(discussions(requester, false)(item.id, requester.id).length, 0)
	assert.equal(
		inbox(b).items.some((n) => n.status === "Discussion"),
		false
	)
	assert.equal(findWish(bob.locals.user.owner, item.id).status, "Pending")
	removeWish(other, item.id)
	saveWish(alice.locals.user.owner, item, [2])
	assert.equal(listWishes(alice.locals.user.owner).length, 1)
	assert.deepEqual(findWish(alice.locals.user.owner, item.id).seasons, [2])
	const persistence = spawnSync(
		process.execPath,
		[
			"--input-type=module",
			"-e",
			`import { DatabaseSync } from 'node:sqlite'; import assert from 'node:assert/strict'; const db = new DatabaseSync('wishes.sqlite'); assert.equal(db.prepare('SELECT COUNT(*) AS n FROM wishes').get().n, 2); assert.equal(db.prepare('SELECT COUNT(*) AS n FROM wishes_legacy').get().n, 1);`
		],
		{ encoding: "utf8" }
	)
	assert.equal(persistence.status, 0, persistence.stderr)
	await auth.logout(alice)
	assert.equal(alice.cookies.get("wish_session"), undefined)
	assert.equal(remoteLogouts, 1)
	assert.equal(
		db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?").get(users.alice).n,
		0
	)
	alice.cookies.set("wish_session", cookie, {
		path: "/",
		httpOnly: true,
		sameSite: "lax",
		secure: true
	})
	await auth.authenticate(alice)
	assert.equal(alice.locals.user, null)
	assert.throws(
		() => requireUser(alice),
		(cause) => cause.status === 303 && cause.location.startsWith("/login?next=")
	)
	db.prepare("UPDATE sessions SET expires_at = 0 WHERE user_id = ?").run(users.bob)
	await auth.authenticate(bob)
	assert.equal(bob.locals.user, null)
	await auth.login(bob, "bob", "correct")
	revoked = true
	await auth.authenticate(bob)
	assert.equal(bob.locals.user, null)
	assert.equal(bob.cookies.get("wish_session"), undefined)
	revoked = false
	await auth.login(bob, "bob", "correct")
	offline = true
	await assert.rejects(auth.authenticate(bob), (cause) => cause.status === 503)
	assert.equal(bob.locals.user, null)
	await auth.logout(bob)
	assert.equal(bob.cookies.get("wish_session"), undefined)
	assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n, 0)
	for (const next of [
		"https://evil.test",
		"//evil.test",
		"/\\evil.test",
		"/login",
		"/logout",
		"/\nfoo"
	])
		assert.equal(safeNext(next), "/requests")
	assert.equal(safeNext("/media/tv-1?foo=bar"), "/media/tv-1?foo=bar")
	for (let i = 0; i < 10; i++) assert.equal(checkLoginRate("test-address"), true)
	assert.equal(checkLoginRate("test-address"), false)
	await assert.rejects(createAuth(null).login(event(), "alice", "correct"), { status: 503 })
	offline = false
	const quick = event()
	let approved = false
	let deviceHeader
	quick.fetch = async (url, options) => {
		if (url.endsWith("/QuickConnect/Initiate")) {
			assert.equal(options.method, "POST")
			deviceHeader = options.headers.Authorization
			return Response.json({ Code: "123456", Secret: "private+secret" })
		}
		if (url.endsWith("/QuickConnect/Connect?secret=private%2Bsecret")) {
			assert.equal(options.method, "GET")
			assert.equal(options.headers.Authorization, deviceHeader)
			return Response.json({ Authenticated: approved })
		}
		if (url.endsWith("/Users/AuthenticateWithQuickConnect")) {
			assert.equal(options.headers.Authorization, deviceHeader)
			assert.deepEqual(JSON.parse(options.body), { Secret: "private+secret" })
			assert.equal(options.method, "POST")
			tokens.set("quick-token", "bob")
			return Response.json({
				AccessToken: "quick-token",
				ServerId: "server-1",
				User: { Id: users.bob, Name: "bob" }
			})
		}
		return mockFetch(url, options)
	}
	const code = await auth.startQuick(quick)
	assert.equal(code, "123456")
	assert.match(quick.cookies.get("wish_quick"), /^[a-f0-9]{64}$/)
	await assert.rejects(auth.checkQuick(event(), code), { status: 410 })
	assert.equal(await auth.checkQuick(quick, code), false)
	assert.equal(quick.cookies.get("wish_session"), undefined)
	auth.cancelQuick(quick)
	await assert.rejects(auth.checkQuick(quick, code), { status: 410 })
	approved = true
	await auth.startQuick(quick)
	assert.equal(await auth.checkQuick(quick, code), true)
	await auth.authenticate(quick)
	assert.equal(quick.locals.user.id, users.bob)
	await assert.rejects(auth.checkQuick(quick, code), { status: 410 })
	await auth.logout(quick)
	await auth.startQuick(quick)
	quick.fetch = async () => new Response(null, { status: 404 })
	await assert.rejects(auth.checkQuick(quick, code), { status: 410 })
	quick.fetch = async () => new Response(null, { status: 401 })
	await assert.rejects(auth.startQuick(quick), { status: 403 })
	console.log(
		"Passed: readiness, discussion alerts, Quick Connect, Jellyfin login/rejection, base paths, secure cookies, session hashing, legacy migration, private wishes, discussions, badges, declines, season refresh, notifications, history, discovery, request filters, persistence, logout/revocation, expiry, offline handling, auth redirects, rate limiting, and unconfigured setup."
	)
} finally {
	process.chdir(previous)
	rmSync(temporary, { recursive: true, force: true })
}

const { availability } = await import("../src/lib/server/library.ts")
const lib = {
	server: "https://example.test/base",
	serverId: "server",
	userId: "alice",
	get: async (path) => {
		const params = new URLSearchParams(path.split("?")[1])
		assert.equal(params.get("UserId"), "alice")
		return Response.json({
			Items: params.has("ParentId")
				? [{ ParentIndexNumber: 1, IndexNumber: 1 }]
				: [
						{ Id: "series", Type: "Series", ProviderIds: { Tmdb: "7" } },
						{ Id: "movie", Type: "Movie", ProviderIds: { Tmdb: "7" } }
					]
		})
	}
}
const show = {
	id: "tv-7",
	seasons: [
		{ number: 1, episodes: 2 },
		{ number: 2, episodes: 1 }
	]
}
const entries = [
	{ item: show, seasons: [1] },
	{ item: show, seasons: [2] },
	{ item: { id: "movie-7" }, seasons: null }
]
const result = await availability(lib, entries)
assert.deepEqual(
	result.map((r) => r.state),
	["Partially available", "Requested seasons missing", "Available"]
)
assert.equal(
	result[2].url,
	"https://example.test/base/web/index.html#!/details?id=movie&serverId=server"
)
assert.equal(
	(
		await availability(
			{
				...lib,
				get: async () => {
					throw Error()
				}
			},
			entries
		)
	)[0].state,
	"Availability unknown"
)
