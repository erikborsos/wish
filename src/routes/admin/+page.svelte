<script lang="ts">
	import LiveRequests from "#lib/components/LiveRequests.svelte"
	import Poster from "#lib/components/Poster.svelte"
	import { splitRequests } from "#lib/data/request-filters.js"
	import type { PageData } from "./$types"
	let { data }: { data: PageData } = $props()
	let sections = $derived(splitRequests(data.wishes))
	let pending = $derived(sections.active.filter((w) => w.status === "Pending"))
	let members = $derived(data.wishes.flatMap((w) => w.members))
	let stats = $derived([
		{ label: "Active titles", value: sections.active.length, href: "/requests" },
		{ label: "Awaiting approval", value: pending.length, href: "/requests?status=Pending" },
		{ label: "Completed", value: sections.completed.length, href: "/requests?status=Available" },
		{ label: "Declined", value: sections.declined.length, href: "/requests?status=Declined" }
	])
</script>

<svelte:head><title>Admin dashboard · Wish</title></svelte:head>
<div class="page-content dashboard">
	<div class="page-heading">
		<div>
			<h1>Admin dashboard</h1>
			<p>
				{members.length} individual requests · {data.wishes.length} unique titles · {new Set(
					members.map((m) => m.requesterId)
				).size} requesters
			</p>
		</div>
	</div>
	<LiveRequests checkedAt={data.checkedAt} />
	<div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
		{#each stats as stat}
			<a href={stat.href} class="stat-tile bg-card p-4">
				<span class="text-sm text-muted-foreground">{stat.label}</span>
				<strong class="mt-2 block text-3xl tabular-nums">{stat.value}</strong>
			</a>
		{/each}
	</div>
	<div class="mt-8 grid gap-6 lg:grid-cols-3">
		<section class="rounded-xl border p-5 lg:col-span-2">
			<div class="mb-3 flex justify-between gap-3">
				<h2 class="font-semibold">Awaiting approval</h2>
				<a class="text-sm underline" href="/requests?status=Pending">Review all</a>
			</div>
			{#each pending.slice(0, 6) as wish}
				<a
					class="flex items-center gap-3 border-t py-3 hover:underline"
					href={"/requests?status=Pending&q=" + encodeURIComponent(wish.item.title)}
				>
					<Poster src={wish.item.poster} alt="" class="w-10 rounded" />
					<div class="min-w-0">
						<strong class="block truncate text-sm">{wish.item.title}</strong>
						<p class="truncate text-xs text-muted-foreground">
							{wish.members.map((m) => m.requester).join(", ")}
						</p>
					</div>
					<time class="ml-auto shrink-0 text-xs text-muted-foreground">
						{wish.members[0].createdAt.slice(0, 10)}
					</time>
				</a>
			{:else}<p class="text-sm text-muted-foreground">No titles need review.</p>{/each}
		</section>
		<section class="rounded-xl border p-5">
			<h2 class="mb-4 font-semibold">Active titles by status</h2>
			{#each ["Pending", "Approved", "Downloading"] as status}
				{const count = $derived(sections.active.filter((w) => w.status === status).length)}
				<a class="mb-5 block text-sm hover:underline" href={"/requests?status=" + status}>
					<span class="flex justify-between">{status}<strong>{count}</strong></span>
					<span class="mt-2 block h-2 overflow-hidden rounded-none bg-muted">
						<span
							class="block h-full rounded-none bg-primary"
							style:width={(100 * count) / (sections.active.length || 1) + "%"}
						></span>
					</span>
				</a>
			{/each}
		</section>
	</div>
</div>
