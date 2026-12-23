<script lang="ts">
	import "./layout.css"
	import fallback from "#lib/assets/favicon.svg"
	const icons = import.meta.glob<string>("../lib/assets/8hrasg.png", {
		eager: true,
		import: "default",
		query: "?url"
	})
	const icon = icons["../lib/assets/8hrasg.png"] ?? fallback
	import AppShell from "#lib/components/AppShell.svelte"
	import type { LayoutProps } from "./$types"
	let { children }: LayoutProps = $props()
</script>

<svelte:head>
	<link rel="icon" href={icon} /><link rel="apple-touch-icon" href={icon} /><meta
		name="description"
		content="Request movies and TV shows for your Jellyfin library."
	/>
</svelte:head>
<AppShell {icon}>{@render children()}</AppShell>
