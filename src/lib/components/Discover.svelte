<script lang="ts">
	import { page } from "$app/state"
	import { goto } from "$app/navigation"
	import { Search, SlidersHorizontal, ArrowRight, X } from "@lucide/svelte"
	import Button from "#lib/components/ui/button/button.svelte"
	import { genres, ratings, discoveryFilters } from "../data/discovery.js"
	import MediaCard from "./MediaCard.svelte"
	import type { Media } from "#lib/data/media.js"
	let {
		type,
		media,
		currentPage,
		totalPages,
		catalogError
	}: {
		type?: "Movie" | "TV Show" | "Anime"
		media: Media[]
		currentPage: number
		totalPages: number
		catalogError: string | null
	} = $props()
	const categories = [
		["All", "/"],
		["Movies", "/movies"],
		["TV shows", "/tv"],
		["Anime", "/anime"]
	]
	let tab = $state("All")
	let expanded = $state(false)
	function categoryLink(path: string) {
		const params = new URLSearchParams(page.url.search)
		params.delete("page")
		params.delete("browse")
		return path + (params.size ? "?" + params : "")
	}
	let filters = $derived(discoveryFilters(page.url.searchParams))
	let hasFilters = $derived(!!(filters.genre || filters.year || filters.rating))
	let choices = $derived(
		genres.filter((g) => (type === "Movie" ? g.movie : type === "TV Show" ? g.tv : true))
	)
	let query = $derived(page.url.searchParams.get("q") || "")
	let search = $state("")
	$effect(() => {
		search = query
		expanded = hasFilters
		tab = "All"
	})
	let filtered = $derived(
		media.filter(
			(item) =>
				(!type ||
					item.type === type ||
					(type === "Movie" && item.id.startsWith("movie-")) ||
					(type === "TV Show" && item.id.startsWith("tv-"))) &&
				(tab === "All" || item.type === tab)
		)
	)
	function pageLink(number: number) {
		const params = new URLSearchParams(page.url.search)
		if (number === 1) params.delete("page")
		else params.set("page", String(number))
		return page.url.pathname + (params.size ? "?" + params : "")
	}
	function submit(event: SubmitEvent) {
		event.preventDefault()
		tab = "All"
		const params = new URLSearchParams()
		const form = new FormData(event.currentTarget as HTMLFormElement)
		for (const [key, value] of form)
			if (typeof value === "string" && value.trim()) params.set(key, value.trim())
		goto(page.url.pathname + (params.size ? "?" + params : ""))
	}
</script>

<svelte:head>
	<title
		>{type ? (type === "Movie" ? "Movies" : type === "Anime" ? "Anime" : "TV shows") : "Discover"} · Wish</title
	>
</svelte:head>
{#snippet pagination()}
	{#if totalPages > 1}
		<nav aria-label="Catalog pages" class="pagination">
			<Button
				size="sm"
				variant="outline"
				href={currentPage > 1 ? pageLink(currentPage - 1) : undefined}
				disabled={currentPage === 1}
			>
				Previous
			</Button>
			<span aria-current="page">Page {currentPage} of {totalPages}</span>
			<Button
				size="sm"
				variant="outline"
				href={currentPage < totalPages ? pageLink(currentPage + 1) : undefined}
				disabled={currentPage === totalPages}
			>
				Next
			</Button>
		</nav>
	{/if}
{/snippet}
<div class="page-content catalog">
	<form onsubmit={submit} role="search" class="catalog-form">
		<h1>
			{query
				? "Search results"
				: type === "Movie"
					? "Movies"
					: type === "TV Show"
						? "TV shows"
						: (type ?? "Discover")}
		</h1>
		<div class="request-search">
			<Search size={19} aria-hidden="true" />
			<input
				id="title-search"
				name="q"
				bind:value={search}
				type="search"
				aria-label="Search titles"
				placeholder={type
					? "Search " + (type === "Movie" ? "movies" : type === "TV Show" ? "TV shows" : "anime")
					: "Search movies, shows and anime"}
			/>
			<button type="submit" aria-label="Search">Search <ArrowRight size={16} /></button>
		</div>
		<div class="catalog-toolbar">
			<nav aria-label="Browse by category" class="category-nav">
				{#each categories as [label, path]}
					<a
						href={categoryLink(path)}
						aria-current={page.url.pathname === path ? "page" : undefined}
					>
						{label}
					</a>
				{/each}
			</nav>
			<button
				type="button"
				class="filter-toggle"
				aria-expanded={expanded}
				aria-controls="filters"
				onclick={() => (expanded = !expanded)}
			>
				<SlidersHorizontal size={16} />Filters{#if hasFilters}<span
						aria-label="Applied"
						class="filter-dot"
					></span>{/if}
			</button>
		</div>
		<div class="filter-panel" id="filters" hidden={!expanded}>
			<div class="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
				{#if !type}<label class="grid gap-1.5">
						On this page<select class="rounded-md border bg-background p-2" bind:value={tab}>
							<option value="All">All types</option><option value="Movie">Movies</option><option
								value="TV Show"
							>
								TV shows
							</option><option value="Anime">Anime</option>
						</select>
					</label>{/if}
				<label class="grid gap-1.5">
					Genre
					<select
						name="genre"
						class="rounded-md border bg-background p-2"
						value={filters.genre?.label ?? ""}
					>
						<option value="">All genres</option>
						{#each choices as g}<option value={g.label}>{g.label}</option>{/each}
					</select>
				</label>
				<label class="grid gap-1.5">
					Release year
					<input
						class="min-w-0 rounded-md border bg-background p-2"
						name="year"
						type="number"
						min="1880"
						max="2100"
						placeholder="Any year"
						value={filters.year || ""}
					/>
				</label>
				<label class="grid gap-1.5">
					Minimum rating
					<select
						name="rating"
						class="rounded-md border bg-background p-2"
						value={String(filters.rating || "")}
					>
						<option value="">Any rating</option>
						{#each ratings as rating}<option value={String(rating)}>{rating}+ / 10</option>{/each}
					</select>
				</label>
				<div class="flex items-center gap-2 lg:col-start-4">
					<Button type="submit">Apply</Button>
					<Button
						variant="ghost"
						onclick={() => (tab = "All")}
						href={page.url.pathname + (query ? "?q=" + encodeURIComponent(query) : "")}
					>
						Clear
					</Button>
				</div>
			</div>
			{#if query && hasFilters}<p class="mt-2 text-xs text-muted-foreground">
					Title searches filter each results page. Other pages may have more matches.
				</p>{/if}
		</div>
	</form>
	{#if query}<div class="query-info">
			<span>{filtered.length} on this page for “{query}”</span><a
				href={page.url.pathname}
				aria-label="Clear search"
			>
				<X size={15} />Clear
			</a>
		</div>{/if}
	{#if catalogError}
		<div class="empty-state" role="alert">
			<h3>Catalog unavailable</h3>
			<p>{catalogError}</p>
		</div>
	{:else if filtered.length}
		<div class="media-grid">
			{#each filtered as item, index (item.id)}<MediaCard {item} eager={index < 5} />{/each}
		</div>
	{:else}
		<div class="empty-state">
			<Search size={28} />
			<h3>No matching titles{totalPages > 1 ? " on this page" : ""}</h3>
			<p>
				{totalPages > 1
					? "Try another page or change your search."
					: "Try a different title or media type."}
			</p>
		</div>
	{/if}
	{@render pagination()}
</div>
