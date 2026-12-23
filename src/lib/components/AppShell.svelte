<script lang="ts">
	import { navigating, page } from "$app/state"
	import { afterNavigate } from "$app/navigation"
	import {
		Film,
		Search,
		Moon,
		Monitor,
		Sun,
		ChevronDown,
		ArrowUpRight,
		UserRound
	} from "@lucide/svelte"
	import Notifications from "./Notifications.svelte"
	import Button from "#lib/components/ui/button/button.svelte"
	import { onMount, type Snippet } from "svelte"
	let { children, icon }: { children: Snippet; icon: string } = $props()
	let iconFailed = $state(false)
	let account = $state(false)
	let profile = $state<HTMLDivElement>()
	let catalog = $derived(["/", "/movies", "/tv", "/anime"].includes(page.url.pathname))
	afterNavigate(() => (account = false))
	function outside(event: Event) {
		if (event.target instanceof Node && !profile?.contains(event.target)) account = false
	}
	let theme = $state("dark")
	onMount(() => {
		theme = document.documentElement.dataset.theme ?? "dark"
	})
	$effect(() => {
		const preference = matchMedia("(prefers-color-scheme: dark)")
		const mode = theme
		function update() {
			document.documentElement.dataset.theme = mode
			document.documentElement.classList.toggle(
				"dark",
				mode === "dark" || (mode === "system" && preference.matches)
			)
		}
		update()
		preference.addEventListener("change", update)
		return () => preference.removeEventListener("change", update)
	})
	function toggleTheme() {
		theme = theme === "system" ? "light" : theme === "light" ? "dark" : "system"
		try {
			localStorage.setItem("wish-theme", theme)
		} catch {}
	}
</script>

<svelte:window
	onclick={outside}
	onfocusin={outside}
	onkeydown={(e) => {
		if (e.key === "Escape") account = false
	}}
/>
<div class="app-main">
	<header class="site-header">
		<div class="topbar">
			<a href="/" class="brand" aria-label="Wish home">
				{#if iconFailed}<Film size={26} />{:else}<img
						src={icon}
						width="32"
						height="32"
						alt=""
						referrerpolicy="no-referrer"
						onerror={() => (iconFailed = true)}
					/>{/if}
				<span class="wordmark">wish</span>
			</a>
			<nav aria-label="Main" class="main-nav">
				<a
					href="/"
					aria-current={catalog || page.url.pathname.startsWith("/media/") ? "page" : undefined}
				>
					Discover
				</a>
				<a href="/requests" aria-current={page.url.pathname === "/requests" ? "page" : undefined}>
					Requests
				</a>
				{#if page.data.user?.isAdmin}<a
						href="/admin"
						aria-current={page.url.pathname === "/admin" ? "page" : undefined}
					>
						Dashboard
					</a>{/if}
			</nav>
			<div class="topbar-actions">
				{#if !catalog}<Button
						href="/#title-search"
						variant="ghost"
						size="icon"
						aria-label="Search titles"
					>
						<Search size={18} />
					</Button>{/if}
				<Button
					variant="ghost"
					size="icon"
					onclick={toggleTheme}
					title={"Theme: " +
						theme +
						" · Switch to " +
						(theme === "system" ? "light" : theme === "light" ? "dark" : "system")}
					aria-label={"Theme: " + theme + ". Change theme"}
				>
					{#if theme === "system"}<Monitor size={18} />{:else if theme === "light"}<Sun
							size={18}
						/>{:else}<Moon size={18} />{/if}
				</Button>
				{#if page.data.user && page.data.inbox}
					{#key page.data.user.owner}
						<Notifications
							owner={page.data.user.owner}
							initial={page.data.inbox}
							onopen={() => (account = false)}
						/>
					{/key}
				{/if}

				{#if page.data.user}
					<div class="relative" bind:this={profile}>
						<button
							class="account"
							onclick={() => (account = !account)}
							aria-expanded={account}
							aria-label="Account menu"
						>
							<span class="avatar">{page.data.user.name.charAt(0).toUpperCase() || "?"}</span>
							<ChevronDown size={14} />
						</button>
						{#if account}<div class="header-popover profile-menu">
								<strong>{page.data.user.name}</strong>
								<a href="/requests?view=mine">My requests</a>
								{#if page.data.jellyfinWeb}<a
										href={page.data.jellyfinWeb}
										target="_blank"
										rel="noopener noreferrer"
									>
										Open Jellyfin <ArrowUpRight size={14} />
									</a>{/if}
								<form method="POST" action="/logout"><button type="submit">Sign out</button></form>
							</div>{/if}
					</div>
				{:else}
					<Button href="/login" size="sm" class="ml-2"><UserRound size={15} /> Sign in</Button>
				{/if}
			</div>
		</div>
	</header>
	{#if navigating.to}<div class="film-loader" role="status">
			<span class="sr-only">Loading</span>
		</div>{/if}
	<main>{@render children()}</main>
	<footer class="page-footer">
		<div class="footer-brand">
			Wish {#if page.data.jellyfinWeb}<a
					href={page.data.jellyfinWeb}
					target="_blank"
					rel="noopener noreferrer"
				>
					Open Jellyfin <ArrowUpRight size={13} />
				</a>{:else}<span>Jellyfin not configured</span>{/if}
		</div>
		<section aria-label="Credits" class="space-y-2 text-xs">
			<div class="flex items-center gap-3">
				<h2 class="font-medium text-foreground">Credits</h2>
				<a href="https://www.themoviedb.org">
					<img
						src="https://www.themoviedb.org/assets/2/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg"
						alt="TMDB"
						width="72"
						loading="lazy"
						referrerpolicy="no-referrer"
					/>
				</a>
			</div>
			<p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
		</section>
	</footer>
</div>
