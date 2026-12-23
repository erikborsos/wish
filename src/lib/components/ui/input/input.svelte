<script lang="ts">
	import { cn } from "#lib/utils.js"
	import type { HTMLInputAttributes } from "svelte/elements"
	let { class: className, value = $bindable(), ...rest }: HTMLInputAttributes = $props()
</script>

<input
	bind:value
	class={cn(
		"flex h-10 w-full rounded-lg border border-input bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring",
		className
	)}
	{...rest}
/>
