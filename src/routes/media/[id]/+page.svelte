<script lang="ts">
	import { priorities } from "#lib/data/request-filters.ts"
	import Availability from "#lib/components/Availability.svelte"
	import Poster from "#lib/components/Poster.svelte"
	import { ArrowLeft, Star, Film } from "@lucide/svelte"
	import Button from "#lib/components/ui/button/button.svelte"
	import Badge from "#lib/components/ui/badge/badge.svelte"
	import { enhanceForm } from "#lib/enhance-form.ts"
	import type { ActionData, PageData } from "./$types"
	let { data, form }: { data: PageData; form: ActionData } = $props()
	let scope = $state("all")
	let selected = $state<number[]>([])
	$effect(() => {
		scope = data.wish?.seasons ? "selected" : "all"
		selected = data.wish?.seasons ?? []
	})
</script>

<svelte:head><title>{data.item.title} · Wish</title></svelte:head>
<div class="page-content detail-page">
	{#if data.item.backdrop}<div class="detail-backdrop" aria-hidden="true">
			<img
				src={data.item.backdrop}
				alt=""
				onerror={(e) => e.currentTarget.setAttribute("hidden", "")}
			/>
		</div>{/if}
	<Button href="/" variant="ghost" size="sm" class="mb-6 -ml-3 text-muted-foreground">
		<ArrowLeft size={15} /> Back to titles
	</Button>
	<section class="detail-panel">
		<Poster class="detail-poster" src={data.item.poster} alt={data.item.title} />
		<div class="detail-content">
			<h1>{data.item.title}</h1>
			<div class="detail-meta">
				<span class="flex items-center gap-1 text-foreground">
					<Star size={14} fill="currentColor" />{data.item.rating}
				</span><span>{data.item.year ?? "TBA"}</span><span>{data.item.runtime}</span><Badge>
					{data.item.type}
				</Badge>
			</div>
			{#if data.item.genre}<div class="mt-5"><Badge>{data.item.genre}</Badge></div>{/if}
			<p class="synopsis">{data.item.description}</p>
			{#if data.library}<Availability library={data.library} />{/if}
			<div class="request-box">
				<h3><Film size={18} /> {data.wish ? "Edit your wish" : "Make a wish"}</h3>
				{#if !data.wish}
					<p>Saving a wish does not start a download.</p>
				{:else if data.library?.state !== "Available"}
					<p>Tracking: {data.wish.status}</p>
					{#if data.wish.reason}<p class="break-words">{data.wish.reason}</p>{/if}
				{/if}
				{#if data.wish}<p>
						Saved: {data.wish.seasons === null
							? data.item.id.startsWith("tv-")
								? "All seasons (including future seasons)"
								: "Movie"
							: `Seasons ${data.wish.seasons.join(", ")}`}
					</p>{/if}
				{#if data.user}
					<form method="POST" action="?/save" {@attach enhanceForm()} class="mt-4 space-y-4">
						<fieldset>
							<legend class="mb-2 font-medium">Wish priority</legend>
							<div class="flex flex-wrap gap-4">
								{#each priorities as level}
									<label class="flex items-center gap-2">
										<input
											type="radio"
											name="priority"
											value={level}
											checked={(data.wish?.priority ?? "Normal") === level}
										/>{level}
									</label>
								{/each}
							</div>
						</fieldset>
						{#if data.item.id.startsWith("tv-")}
							<fieldset class="space-y-3">
								<legend class="mb-2 font-medium">Seasons to wish for</legend>
								<label class="block">
									<input type="radio" name="scope" value="all" bind:group={scope} /> All seasons, including
									future seasons
								</label>
								<label class="block">
									<input type="radio" name="scope" value="selected" bind:group={scope} /> Choose
									seasons{scope === "selected" ? " (" + selected.length + ")" : ""}
								</label>
								{#if scope === "selected"}
									{#each data.item.seasons ?? [] as season}
										<label class="block">
											<input
												type="checkbox"
												name="season"
												value={season.number}
												bind:group={selected}
											/>
											{season.name} · {season.episodes} episodes
										</label>
									{:else}<p>
											Season information is unavailable. Try again later or choose all seasons.
										</p>{/each}
								{/if}
							</fieldset>
						{/if}
						<Button type="submit">{data.wish ? "Update wish" : "Save wish"}</Button>
					</form>
					{#if data.wish}<form method="POST" action="?/remove" {@attach enhanceForm()} class="mt-3">
							<Button type="submit" variant="outline">Remove wish</Button>
						</form>{/if}
				{:else}
					<Button href={`/login?next=${encodeURIComponent(`/media/${data.item.id}`)}`} class="mt-4">
						Sign in to make a wish
					</Button>
				{/if}
				{#if form?.message}<p role="status">{form.message}</p>{/if}
			</div>
		</div>
	</section>
</div>
