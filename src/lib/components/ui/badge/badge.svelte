<script lang="ts">
	import { cn } from "#lib/utils.js"
	import type { HTMLAttributes } from "svelte/elements"
	let { class: className, children, ...rest }: HTMLAttributes<HTMLSpanElement> = $props()
</script>

<span
	class={cn(
		"inline-flex items-center gap-1 rounded-sm border border-border bg-muted px-2 py-0.5 text-xs font-bold text-foreground",
		className
	)}
	{...rest}
>
	{@render children?.()}
</span>
