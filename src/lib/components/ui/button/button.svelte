<script lang="ts">
	import { cn } from "#lib/utils.js"
	import type { HTMLButtonAttributes, HTMLAnchorAttributes } from "svelte/elements"
	import type { Snippet } from "svelte"
	let {
		class: className,
		variant = "default",
		size = "default",
		href,
		children,
		...rest
	}: HTMLButtonAttributes & {
		href?: string
		variant?: "default" | "ghost" | "outline"
		size?: "default" | "sm" | "icon"
		children?: Snippet
	} = $props()
	const variants = {
		default: "bg-primary text-primary-foreground hover:bg-primary/90",
		ghost: "hover:bg-accent hover:text-accent-foreground",
		outline: "bg-card hover:bg-accent"
	}
	let classes = $derived(
		cn(
			"inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
			variants[variant],
			variant !== "ghost" && "button-face",
			size === "icon" ? "size-9" : size === "sm" ? "h-8 px-3" : "h-10 px-4",
			className
		)
	)
</script>

{#if href}<a {href} class={classes} {...rest as HTMLAnchorAttributes}>
		{@render children?.()}
	</a>{:else}<button class={classes} {...rest}>{@render children?.()}</button>{/if}
