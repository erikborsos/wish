<script lang="ts">
	import { Play } from "@lucide/svelte"
	let { library }: { library: { state: string; url?: string } } = $props()
</script>

<div class="my-3 flex flex-wrap items-center gap-3 text-xs">
	<span class="flex items-center gap-2">
		<span
			class="size-2.5 border border-foreground {library.url ? 'bg-foreground' : 'bg-background'}"
		></span>{library.state}
	</span>
	{#if library.url}<a
			href={library.url}
			target="_blank"
			rel="noopener noreferrer"
			class="watch-link inline-flex items-center gap-2 bg-primary px-3 py-2 text-primary-foreground"
		>
			<Play size={14} />Watch now
		</a>{/if}
</div>
