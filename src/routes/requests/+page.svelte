<script lang="ts">
	import { goto } from "$app/navigation"
	import { page } from "$app/state"
	import {
		filterRequests,
		splitRequests,
		trackingStatuses,
		mediaTypes
	} from "#lib/data/request-filters.js"
	import Discussion from "#lib/components/Discussion.svelte"
	import LiveRequests from "#lib/components/LiveRequests.svelte"
	import TrackingForm from "#lib/components/TrackingForm.svelte"
	import Availability from "#lib/components/Availability.svelte"
	import { enhanceForm } from "#lib/enhance-form.ts"
	import Button from "#lib/components/ui/button/button.svelte"
	import Poster from "#lib/components/Poster.svelte"
	import type { PageData } from "./$types"
	let { data }: { data: PageData } = $props()

	let feedback = $state<{ message: string; error: boolean } | null>(null)
	let timer: ReturnType<typeof setTimeout>
	function report(message: string, error: boolean) {
		clearTimeout(timer)
		feedback = { message, error }
		timer = setTimeout(() => (feedback = null), 6000)
	}
	const tabs = [
		{ key: "active", label: "Active", status: "" },
		{ key: "completed", label: "Completed", status: "Available" },
		{ key: "declined", label: "Declined", status: "Declined" }
	] as const
	let discussion = $derived(page.url.searchParams.get("discussion"))
	let tab = $derived(
		tabs.find((t) =>
			discussion
				? sections[t.key].some((w) => w.item.id === discussion)
				: t.status === page.url.searchParams.get("status")
		) ?? tabs[0]
	)
	const activeStatuses = trackingStatuses.filter((s) => s !== "Declined")
	const fields = [
		{ key: "status", label: "Tracking status", all: "All statuses", values: activeStatuses },
		{ key: "type", label: "Media type", all: "All types", values: mediaTypes }
	] as const

	let sections = $derived(splitRequests(data.wishes))
	let titles = $derived(sections[tab.key])
	function sectionLink(mine: boolean, section: (typeof tabs)[number], keep = true) {
		const params = new URLSearchParams()
		if (keep) {
			for (const key of ["q", "sort", "type"]) {
				const value = page.url.searchParams.get(key)
				if (value) params.set(key, value)
			}
		}
		if (mine) params.set("view", "mine")
		if (section.status) params.set("status", section.status)
		return "/requests" + (params.size ? "?" + params : "")
	}
	let requesters = $derived(
		[
			...new Map(
				titles.flatMap((w) => w.members).map((w) => [w.requesterId, w.requester])
			).entries()
		].sort((a, b) => a[1].localeCompare(b[1]))
	)
	let filters = $derived({
		q: page.url.searchParams.get("q") ?? "",
		sort: option("sort", ["oldest", "title", "priority"]),
		status: tab.status ? "" : option("status", activeStatuses),
		type: option("type", mediaTypes),
		requester: data.showAll
			? option(
					"requester",
					requesters.map(([id]) => id)
				)
			: ""
	})
	let matches = $derived(filterRequests(titles, filters))
	let active = $derived(Object.values(filters).some(Boolean))
	let base = $derived(sectionLink(!data.showAll, tab, false))
	function option(name: string, choices: string[]) {
		const value = page.url.searchParams.get(name) || ""
		return choices.includes(value) ? value : ""
	}
	function changeFilter(name: keyof typeof filters, value: string) {
		const url = new URL(base, page.url.origin)
		for (const [key, selection] of Object.entries({ ...filters, [name]: value })) {
			if (selection) url.searchParams.set(key, selection)
		}
		goto(url, { reset: false, replace: true })
	}
	function action(name: string) {
		const params = new URLSearchParams(page.url.search)
		params.delete("/status")
		params.delete("/remove")
		params.delete("/comment")
		return "?/" + name + (params.size ? "&" + params : "")
	}
</script>

<svelte:head><title>{data.showAll ? "All requests" : "My requests"} · Wish</title></svelte:head>
<div class="page-content requests">
	{#if feedback}
		<div
			role={feedback.error ? "alert" : "status"}
			class={[
				"feedback-toast fixed bottom-5 left-1/2 z-50 w-max max-w-[90vw] -translate-x-1/2 rounded-lg border bg-card px-4 py-3 text-sm shadow-lg",
				{ "text-destructive": feedback.error }
			]}
		>
			{feedback.message}
		</div>
	{/if}
	<div class="page-heading">
		<div>
			<h1>{data.showAll ? "All requests" : "My requests"}</h1>
			<p>
				{data.showAll
					? "Wishes from everyone on this Jellyfin server."
					: "Your saved wishes, linked to your Jellyfin account."}
			</p>
		</div>
	</div>
	{#if data.user?.isAdmin}
		<nav
			aria-label="Request view"
			class="mb-6 inline-flex rounded-lg bg-muted p-1 text-sm font-medium"
		>
			{#each [{ label: "All requests", href: sectionLink(false, tab), active: data.showAll }, { label: "My requests", href: sectionLink(true, tab), active: !data.showAll }] as view}
				<a
					href={view.href}
					aria-current={view.active ? "page" : undefined}
					class="rounded-md px-3 py-1.5 {view.active
						? 'bg-background text-foreground shadow-sm'
						: 'text-muted-foreground hover:text-foreground'}"
				>
					{view.label}
				</a>
			{/each}
		</nav>
	{/if}
	<nav
		aria-label="Request progress"
		class="mb-5 flex flex-wrap gap-2 border-b text-sm font-medium sm:gap-5"
	>
		{#each tabs as section}
			<a
				href={sectionLink(!data.showAll, section)}
				aria-current={section.key === tab.key ? "page" : undefined}
				class="border-b-2 px-1 pb-3 {section.key === tab.key
					? 'border-primary text-foreground'
					: 'border-transparent text-muted-foreground hover:text-foreground'}"
			>
				{section.label}
				<span class="ml-1 rounded-sm bg-muted px-2 py-0.5 text-xs tabular-nums">
					{sections[section.key].length}
				</span>
			</a>
		{/each}
	</nav>
	<LiveRequests checkedAt={data.checkedAt} />
	{#if titles.length}
		<section aria-label="Request filters" class="mb-5 rounded-xl bg-muted/60 p-4">
			<div class="mb-3 grid gap-3 sm:grid-cols-3">
				<label class="grid gap-1.5 text-sm font-medium sm:col-span-2">
					Search requests
					<input
						class="min-w-0 rounded-md border bg-background p-2 font-normal"
						type="search"
						placeholder="Search by title…"
						value={filters.q}
						oninput={(event) => changeFilter("q", event.currentTarget.value)}
					/>
				</label>
				<label class="grid gap-1.5 text-sm font-medium">
					Sort by
					<select
						class="rounded-md border bg-background p-2 font-normal"
						value={filters.sort}
						onchange={(event) => changeFilter("sort", event.currentTarget.value)}
					>
						<option value="">Newest first</option><option value="oldest">
							Oldest first
						</option><option value="priority">Highest priority first</option><option value="title">
							Title A–Z
						</option>
					</select>
				</label>
			</div>
			<details
				class="request-filters"
				open={!!(filters.status || filters.type || filters.requester)}
			>
				<summary class="text-sm font-medium">More filters</summary>
				<div class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
					{#each fields.filter((field) => !tab.status || field.key !== "status") as field}
						<label class="grid gap-1.5 text-sm font-medium">
							{field.label}
							<select
								class="rounded-md border bg-background p-2 font-normal"
								value={filters[field.key]}
								onchange={(event) => changeFilter(field.key, event.currentTarget.value)}
							>
								<option value="">{field.all}</option>
								{#each field.values as value}<option {value}>{value}</option>{/each}
							</select>
						</label>
					{/each}
					{#if data.showAll}
						<label class="grid min-w-0 gap-1.5 text-sm font-medium">
							Requester
							<select
								class="min-w-0 rounded-md border bg-background p-2 font-normal"
								value={filters.requester}
								onchange={(event) => changeFilter("requester", event.currentTarget.value)}
							>
								<option value="">All requesters</option>
								{#each requesters as [id, name]}<option value={id}>{name}</option>{/each}
							</select>
						</label>
					{/if}
				</div>
			</details>
			<div class="mt-3 flex min-h-8 items-center justify-between gap-2">
				<p class="text-sm text-muted-foreground" aria-live="polite">
					Showing {matches.length} of {titles.length}
					{titles.length === 1 ? "title" : "titles"}
				</p>
				{#if active}<Button href={base} size="sm" variant="ghost">Clear filters</Button>{/if}
			</div>
		</section>
		<div class="space-y-4">
			{#each matches as wish (wish.item.id)}
				<article class="request-entry">
					<a href="/media/{wish.item.id}" class="ticket-stub">
						<Poster src={wish.item.poster} alt={wish.item.title} class="w-full rounded" />
					</a>
					<div class="min-w-40 flex-1">
						<a
							class="text-lg font-semibold tracking-tight hover:text-primary"
							href="/media/{wish.item.id}"
						>
							{wish.item.title}
						</a>
						<p class="text-sm text-muted-foreground">
							{wish.item.type} · {wish.item.year ?? "TBA"}
						</p>
						{#if data.showAll}
							<p class="text-sm break-all">
								Requested by {wish.members
									.map(
										(m) => m.requester + (m.own ? " (you)" : "") + " · " + m.priority + " priority"
									)
									.join(", ")}
							</p>
						{/if}
						{#if wish.members.length > 1 && wish.item.id.startsWith("movie-")}
							<p class="text-xs text-muted-foreground">
								Latest request {wish.members[0].createdAt.slice(0, 10)}
							</p>
						{:else}
							{#each wish.members as member}
								<p class="text-xs break-all text-muted-foreground">
									{#if wish.members.length > 1}{member.requester} ·
									{/if}
									{#if wish.item.id.startsWith("tv-")}
										{member.seasons === null
											? "All seasons (including future seasons)"
											: "Seasons " + member.seasons.join(", ")} ·
										{#if wish.members.length > 1}{member.state} ·
										{/if}
									{/if}
									{#if !data.showAll}{member.priority} priority ·
									{/if}Saved {member.createdAt.slice(0, 10)}
								</p>
							{/each}
						{/if}
						<details class="mt-2 text-xs">
							<summary class="cursor-pointer text-muted-foreground">Tracking history</summary>
							<ol class="my-2 space-y-2 border-l pl-3">
								{#each wish.history as change}
									<li>
										<strong>{change.status}</strong> · {change.actor ?? "Admin unknown"} ·
										<time datetime={change.at}>{change.at.slice(0, 16).replace("T", " ")} UTC</time>
										{#if change.reason}<p class="break-words text-muted-foreground">
												{change.reason}
											</p>{/if}
									</li>
								{:else}<li>No tracking changes recorded.</li>{/each}
							</ol>
						</details>
						<Availability library={wish.library} />
						{#if wish.library.state !== "Available"}
							{#if wish.reason}<p class="mb-3 text-sm break-words">
									Reason for declining — {wish.reason}
								</p>{/if}
							{#if !data.user?.isAdmin}<p class="text-sm">Tracking: {wish.status}</p>
							{:else}
								{#key JSON.stringify([wish.status, wish.reason])}
									<TrackingForm {wish} action={action("status")} {report} />
								{/key}
							{/if}
						{/if}
					</div>
					{#if wish.own}<form method="POST" action={action("remove")} {@attach enhanceForm()}>
							<input type="hidden" name="id" value={wish.item.id} /><Button
								type="submit"
								variant="outline"
							>
								Remove
							</Button>
						</form>{/if}
					<div class="ticket-threads">
						{#each wish.members as member (member.requesterId)}
							<Discussion
								selected={discussion === wish.item.id &&
									page.url.searchParams.get("participant") === member.requesterId}
								{member}
								media={wish.item.id}
								action={action("comment")}
							/>
						{/each}
					</div>
				</article>
			{:else}
				<div class="empty-state">
					<h3>No matching requests</h3>
					<p>Change or clear the filters to see more requests.</p>
				</div>
			{/each}
		</div>
	{:else if tab.key === "declined"}
		<div class="empty-state"><h3>No declined requests</h3></div>
	{:else if tab.key === "completed"}
		<div class="empty-state">
			<h3>No completed requests yet</h3>
			<p>Titles appear here when Jellyfin has the movie or all requested episodes.</p>
		</div>
	{:else if data.wishes.length}
		<div class="empty-state">
			<h3>No active requests</h3>
			<p>Completed and declined requests are in their own tabs.</p>
		</div>
	{:else}
		<div class="empty-state">
			<h3>No wishes yet</h3>
			<p>Find a title and save a movie, all seasons, or just the seasons you want.</p>
			<Button href="/">Browse titles</Button>
		</div>
	{/if}
</div>
