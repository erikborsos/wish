<script lang="ts">
	import { onMount } from "svelte"
	import { invalidate } from "$app/navigation"
	import { RefreshCw } from "@lucide/svelte"
	let { checkedAt }: { checkedAt: number } = $props()
	let busy = $state(false)
	let failed = $state(false)
	async function refresh() {
		if (busy || document.hidden) return
		busy = true
		try {
			await invalidate("wish:requests", true)
			failed = false
		} catch {
			failed = true
		} finally {
			busy = false
		}
	}
	onMount(() => {
		const timer = setInterval(refresh, 60000)
		document.addEventListener("visibilitychange", refresh)
		return () => {
			clearInterval(timer)
			document.removeEventListener("visibilitychange", refresh)
		}
	})
</script>

<div class="mb-5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
	<button
		class="live-refresh inline-flex items-center gap-2 px-3 py-2 text-foreground hover:bg-muted"
		disabled={busy}
		onclick={refresh}
	>
		<RefreshCw size={13} class={busy ? "animate-spin" : ""} />{busy ? "Refreshing…" : "Refresh"}
	</button>
	{#if failed}<span role="alert">Refresh failed. Try again.</span>{:else}
		<span>
			Updates every minute · Last checked <time datetime={new Date(checkedAt).toISOString()}>
				{new Date(checkedAt).toISOString().slice(11, 16)} UTC
			</time>
		</span>
	{/if}
</div>
