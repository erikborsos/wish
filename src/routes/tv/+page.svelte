<script lang="ts">
	import Discover from "#lib/components/Discover.svelte"
	import type { PageData } from "./$types"
	let { data }: { data: PageData } = $props()
</script>

<Discover {...data} type="TV Show" />
