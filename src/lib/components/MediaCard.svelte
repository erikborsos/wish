<script lang="ts">
	import Poster from "#lib/components/Poster.svelte"
	import { Check, Bookmark, Star } from "@lucide/svelte"
	import type { Media } from "#lib/data/media.js"
	let { item, eager }: { item: Media; eager: boolean } = $props()
</script>

<a href="/media/{item.id}" class="media-card block min-w-0" title={item.title}>
	<div class="poster">
		<Poster src={item.poster} alt="" loading={eager ? "eager" : "lazy"} />
		{#if item.requested || item.inLibrary}
			<div class="poster-badges">
				{#if item.requested}<span><Bookmark size={12} />Requested</span>{/if}
				{#if item.inLibrary}<span class="available"><Check size={13} />In Jellyfin</span>{/if}
			</div>
		{/if}
	</div>
	<h3>{item.title}</h3>
	<div class="media-caption">
		<span>{item.year ?? "TBA"}</span><span aria-hidden="true">·</span><span>{item.type}</span>
		{#if item.rating && item.rating !== "Unrated"}<span class="media-score">
				<Star size={12} fill="currentColor" /><span class="sr-only">Rating </span>{item.rating}
			</span>{/if}
	</div>
</a>
