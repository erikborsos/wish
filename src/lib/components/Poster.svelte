<script lang="ts">
	import { asset } from "$app/paths"

	let {
		src,
		alt,
		class: className,
		loading
	}: {
		src?: string
		alt: string
		class?: string
		loading?: "lazy" | "eager"
	} = $props()
	let failedSrc = $state<string>()
	const fallback = asset("poster-placeholder.svg")

	let source = $derived(src && failedSrc !== src ? src : fallback)
	let loaded = $state<string>()
</script>

{#key source}
	<img
		src={source}
		{alt}
		class={[className, { skeleton: loaded !== source }]}
		{loading}
		onload={() => (loaded = source)}
		onerror={() => {
			if (source === fallback) loaded = source
			else failedSrc = src
		}}
	/>
{/key}

<style>
	.skeleton {
		aspect-ratio: 2 / 3;
		color: transparent;
		background: var(--muted);
	}
	@media (prefers-reduced-motion: no-preference) {
		.skeleton {
			background-image: linear-gradient(
				105deg,
				transparent 35%,
				color-mix(in oklab, var(--foreground) 7%, transparent) 50%,
				transparent 65%
			);
			background-size: 250% 100%;
			animation: shimmer 1.5s ease-in-out infinite;
		}
		@keyframes shimmer {
			from {
				background-position: 100% 0;
			}
			to {
				background-position: 0 0;
			}
		}
	}
</style>
