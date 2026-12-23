<script lang="ts">
	import { untrack } from "svelte"
	import { enhanceForm, type FormSubmit } from "#lib/enhance-form.ts"
	import { trackingStatuses } from "#lib/data/request-filters.js"
	import Button from "./ui/button/button.svelte"

	let {
		wish,
		action,
		report
	}: {
		wish: { item: { id: string; title: string }; status: string; reason: string | null }
		action: string
		report: (message: string, error: boolean) => void
	} = $props()
	let status = $state(untrack(() => wish.status))
	let reason = $state(untrack(() => wish.reason ?? ""))
	let saving = $state(false)

	const submitTracking: FormSubmit = () => {
		saving = true
		return async ({ result, update }) => {
			try {
				if (result.type === "redirect") {
					await update()
					return
				}
				if (result.type === "error") {
					report("Could not save tracking. Please try again.", true)
					return
				}
				if (result.type === "failure") {
					report(String(result.data?.message ?? "Could not update tracking."), true)
					return
				}
				report(wish.item.title + " — " + result.data?.message, false)
				await update({ reset: false, navigate: false })
			} catch {
				report("Reload the page to verify the tracking status.", true)
			} finally {
				saving = false
			}
		}
	}
</script>

<form
	method="POST"
	{action}
	class="flex flex-wrap items-center gap-2"
	{@attach enhanceForm(submitTracking)}
>
	<input type="hidden" name="id" value={wish.item.id} />
	<select
		name="status"
		disabled={saving}
		bind:value={status}
		aria-label={"Shared tracking status for " + wish.item.title}
		class="rounded-md border bg-background p-2 text-sm"
	>
		{#each trackingStatuses as value}<option {value}>{value}</option>{/each}
	</select>
	{#if status === "Declined"}
		<label class="grid w-full gap-1 text-sm">
			Reason for declining (optional)
			<textarea
				name="reason"
				maxlength="500"
				rows="2"
				bind:value={reason}
				disabled={saving}
				class="rounded-md border bg-background p-2"
				placeholder="Visible to everyone who requested this title"></textarea>
		</label>
	{/if}
	<Button size="sm" variant="outline" type="submit" disabled={saving}>
		{saving ? "Saving…" : "Update for all"}
	</Button>
</form>
