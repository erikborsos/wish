<script lang="ts">
	import { onMount, untrack } from "svelte"
	import { Bell, CheckCheck, Check, X } from "@lucide/svelte"
	import Button from "./ui/button/button.svelte"
	import type { LayoutData } from "../../routes/$types"
	type Inbox = NonNullable<LayoutData["inbox"]>
	let { owner, initial, onopen }: { owner: string; initial: Inbox; onopen: () => void } = $props()
	let feed = $derived(initial)
	let open = $state(false)
	let panel: HTMLDivElement
	let failed = $state(false)
	let refreshing = $state(false)
	let saving = $state(false)
	let version = 0
	type Notice = Inbox["items"][number]
	let latest = untrack(() => initial.items[0]?.id ?? 0)
	let toasts = $state<Notice[]>([])
	const timers = new Map<number, ReturnType<typeof setTimeout>>()
	function dismiss(id: number) {
		clearTimeout(timers.get(id))
		timers.delete(id)
		toasts = toasts.filter((n) => n.id !== id)
	}
	function message(item: Notice) {
		if (item.status === "Declined" && item.reason) return "Declined — " + item.reason
		if (item.status === "Discussion") return "New message from " + item.author
		if (item.status === "Requested") return "Requested by " + item.requester
		return item.status === "Available" ? "Available in Jellyfin" : item.status
	}
	function destination(item: Notice) {
		if (item.threadOwner)
			return (
				"/requests?" +
				new URLSearchParams({ discussion: item.mediaId, participant: item.threadOwner })
			)
		return item.status === "Requested" ? "/requests" : "/media/" + item.mediaId
	}
	function visit(item: Notice) {
		open = false
		dismiss(item.id)
		if (item.unread) update("read", item.id)
	}
	$effect(() => {
		const items = feed.items
		untrack(() => {
			const fresh = items.filter((n) => n.unread && n.id > latest)
			latest = Math.max(latest, items[0]?.id ?? 0)
			for (const toast of toasts)
				if (!items.some((n) => n.id === toast.id && n.unread)) dismiss(toast.id)
			for (const item of fresh.slice(0, 3).reverse()) {
				if (toasts.length === 3) dismiss(toasts[2].id)
				toasts = [item, ...toasts]
				timers.set(
					item.id,
					setTimeout(() => dismiss(item.id), 7000)
				)
			}
		})
	})

	const time = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })
	async function update(action: "refresh" | "read" | "all", id?: number) {
		const refresh = action === "refresh"
		if (saving || (refresh && refreshing)) return
		if (refresh) refreshing = true
		else saving = true
		const token = ++version
		try {
			const response = await fetch("/notifications", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ owner, action, id })
			})
			if (!response.ok) throw new Error()
			const next: Inbox = await response.json()
			if (token === version) {
				feed = next
				failed = false
			}
		} catch {
			if (token === version) failed = true
		} finally {
			if (refresh) refreshing = false
			else saving = false
		}
	}
	function toggle() {
		open = !open
		if (open) {
			onopen()
			update("refresh")
		}
	}
	onMount(() => {
		function poll() {
			if (!document.hidden) update("refresh")
		}
		poll()
		const interval = setInterval(poll, 60000)
		document.addEventListener("visibilitychange", poll)
		return () => {
			clearInterval(interval)
			for (const timer of timers.values()) clearTimeout(timer)
			document.removeEventListener("visibilitychange", poll)
		}
	})
</script>

<svelte:window
	onpointerdown={(e) => {
		if (open && !panel.contains(e.target as Node)) open = false
	}}
	onkeydown={(e) => {
		if (open && e.key === "Escape") {
			open = false
			panel.querySelector("button")?.focus()
		}
	}}
/>
<div class="relative" bind:this={panel}>
	<Button
		size="icon"
		variant="ghost"
		aria-label={"Notifications, " + feed.unread + " unread"}
		aria-expanded={open}
		onclick={toggle}
	>
		<Bell size={18} />
		{#if feed.unread}<span
				class="unread-count absolute -top-1 -right-1 min-w-4 rounded-sm bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground"
			>
				{feed.unread > 99 ? "99+" : feed.unread}
			</span>{/if}
	</Button>
	{#if open}
		<section aria-label="Notifications" class="header-popover inbox">
			<div class="flex items-center justify-between gap-2">
				<h3 class="font-semibold">Notifications</h3>
				{#if feed.unread}<button
						class="flex items-center gap-1 text-xs"
						disabled={saving}
						onclick={() => update("all", feed.items[0].id)}
					>
						<CheckCheck size={15} /> Mark all read
					</button>{/if}
			</div>
			{#if failed}<p role="alert">
					Couldn’t update notifications. <button
						class="underline"
						onclick={() => update("refresh")}
					>
						Retry
					</button>
				</p>{/if}
			<ul class="my-3 max-h-[50dvh] divide-y overflow-y-auto">
				{#each feed.items as item (item.id)}
					<li class="flex items-center gap-2 py-3">
						<a
							class="min-w-0 flex-1 hover:underline"
							href={destination(item)}
							onclick={() => visit(item)}
						>
							<span class={["block break-words", { "font-semibold": item.unread }]}>
								{item.title}
							</span>
							<span class="my-1 block break-words">{message(item)}</span>
							<time class="text-[11px] text-muted-foreground" datetime={item.createdAt}>
								{time.format(new Date(item.createdAt))}
							</time>
						</a>
						{#if item.unread}<Button
								variant="ghost"
								size="icon"
								disabled={saving}
								aria-label={"Mark " + item.title + " as read"}
								title="Mark as read"
								onclick={() => update("read", item.id)}
							>
								<Check size={16} />
							</Button>{/if}
					</li>
				{:else}
					<li>
						<p>
							{refreshing
								? "Checking for updates…"
								: "No notifications yet. Tracking changes and available titles will appear here."}
						</p>
					</li>
				{/each}
			</ul>
			<a href="/requests?view=mine" onclick={() => (open = false)}>View my requests →</a>
		</section>
	{/if}
</div>

<div
	aria-live="polite"
	aria-relevant="additions"
	class="pointer-events-none fixed right-4 bottom-4 z-[80] grid w-[min(360px,calc(100vw-2rem))] gap-3"
>
	{#each toasts as toast (toast.id)}
		<div
			class="notice pointer-events-auto flex items-start gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-lg"
		>
			<Bell size={17} class="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
			<a
				class="min-w-0 flex-1 hover:underline"
				href={destination(toast)}
				onclick={() => visit(toast)}
			>
				<span class="line-clamp-3 block text-xs break-words text-muted-foreground">
					{message(toast)}
				</span>
				<strong class="mt-1 block text-sm break-words">{toast.title}</strong>
			</a>
			<button
				aria-label={"Dismiss notification for " + toast.title}
				class="p-1"
				onclick={() => dismiss(toast.id)}
			>
				<X size={15} />
			</button>
		</div>
	{/each}
</div>

<style>
	@media (prefers-reduced-motion: no-preference) {
		.notice {
			animation: appear 180ms ease-out;
		}
		@keyframes appear {
			from {
				opacity: 0;
				transform: translateY(8px);
			}
		}
	}

	.inbox.header-popover {
		width: min(350px, calc(100vw - 24px));
		padding: 16px;
	}
	@media (max-width: 640px) {
		.inbox.header-popover {
			position: fixed;
			top: 62px;
			right: 12px;
		}
	}
</style>
