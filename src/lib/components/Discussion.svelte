<script lang="ts">
	import { enhanceForm, type FormSubmit } from "#lib/enhance-form.ts"
	import { onMount, tick } from "svelte"
	import { ChevronDown, LockKeyhole, MessagesSquare, Send } from "@lucide/svelte"
	import Button from "./ui/button/button.svelte"
	let {
		selected,
		member,
		media,
		action
	}: {
		selected: boolean
		member: {
			requesterId: string
			requester: string
			own: boolean
			comments: { author: string; admin: number; at: string; body: string }[]
		}
		media: string
		action: string
	} = $props()
	let details: HTMLDetailsElement
	let log: HTMLOListElement
	let draft = $state("")
	let sending = $state(false)
	let error = $state("")
	let localTime = $state<Intl.DateTimeFormat>()
	onMount(() => {
		localTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })
	})
	function latest() {
		if (details.open) log.scrollTop = log.scrollHeight
	}
	$effect(() => {
		if (selected) {
			details.open = true
			details.scrollIntoView({ block: "center" })
		}
	})

	const submitComment: FormSubmit = ({ cancel }) => {
		if (sending || !draft.trim()) {
			cancel()
			return
		}
		sending = true
		error = ""
		return async ({ result, update }) => {
			try {
				if (result.type === "failure")
					error = String(result.data?.message ?? "Could not post message.")
				else if (result.type === "error")
					error = "Could not send. Refresh to check before trying again."
				else if (result.type === "redirect") await update()
				else {
					await update({ navigate: false, reset: false })
					draft = ""
					await tick()
					latest()
				}
			} catch {
				error = "Refresh to check whether your message was posted."
			} finally {
				sending = false
			}
		}
	}
</script>

<details bind:this={details} ontoggle={latest}>
	<summary>
		<MessagesSquare size={17} aria-hidden="true" />
		<span class="subject">Discussion{member.own ? "" : " with " + member.requester}</span>
		<span class="count">{member.comments.length}</span>
		<ChevronDown class="chevron" size={16} aria-hidden="true" />
	</summary>
	<div class="conversation">
		<p class="privacy">
			<LockKeyhole size={13} aria-hidden="true" />Private to the requester and server admins.
			Deleted with the request.
		</p>
		<ol bind:this={log} aria-label="Discussion messages" aria-live="polite">
			{#each member.comments as comment}
				<li>
					<span class={["initial", { staff: comment.admin }]} aria-hidden="true">
						{Array.from(comment.author)[0]?.toUpperCase() ?? "?"}
					</span>
					<div>
						<div class="byline">
							<strong>{comment.author}</strong>
							{#if comment.admin}<span class="role">Admin</span>{/if}
							<time datetime={comment.at}>
								{localTime?.format(new Date(comment.at)) ??
									comment.at.slice(0, 16).replace("T", " ") + " UTC"}
							</time>
						</div>
						<p class="message">{comment.body}</p>
					</div>
				</li>
			{/each}
		</ol>
		<form method="POST" {action} {@attach enhanceForm(submitComment)}>
			<div class="composer">
				<input type="hidden" name="id" value={media} />
				<input type="hidden" name="requester" value={member.requesterId} />
				<textarea
					name="body"
					aria-label="Discussion message"
					placeholder={member.comments.length
						? "Write a reply…"
						: "Ask about subtitles, language or a specific edition…"}
					rows="2"
					maxlength="1000"
					required
					readonly={sending}
					bind:value={draft}
					onkeydown={(e) => {
						if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.isComposing) {
							e.preventDefault()
							e.currentTarget.form?.requestSubmit()
						}
					}}></textarea>
				<div class="compose-actions">
					<span class="remaining">{draft.length} / 1,000</span>
					<Button type="submit" size="sm" disabled={sending || !draft.trim()}>
						<Send size={14} />{sending ? "Sending…" : member.comments.length ? "Reply" : "Send"}
					</Button>
				</div>
			</div>
			{#if error}<p role="alert" class="mt-2 text-sm text-destructive">{error}</p>{/if}
		</form>
	</div>
</details>

<style>
	details {
		border-top: 1px solid var(--border);
		--inset: clamp(16px, 3vw, 28px);
	}
	summary,
	.byline,
	.privacy,
	.compose-actions {
		display: flex;
		align-items: center;
		gap: 9px;
	}
	summary {
		list-style: none;
		padding: 15px var(--inset);
		font-size: 14px;
		cursor: pointer;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary :global(svg),
	.privacy :global(svg) {
		flex: none;
	}
	summary :global(.chevron) {
		margin-left: auto;
		color: var(--muted-foreground);
	}
	details[open] summary :global(.chevron) {
		transform: rotate(180deg);
	}
	.subject,
	.byline strong {
		overflow-wrap: anywhere;
		min-width: 0;
	}
	.count,
	.role,
	.initial {
		display: inline-grid;
		place-items: center;
		background: var(--muted);
		font-weight: 650;
	}
	.count {
		min-width: 22px;
		padding: 2px 6px;
		border-radius: 20px;
		font-size: 11px;
		color: var(--foreground);
	}
	.conversation {
		padding: 0 var(--inset) 22px;
	}
	.privacy,
	time,
	.remaining {
		font-size: 12px;
		color: var(--muted-foreground);
	}
	.privacy {
		align-items: baseline;
		line-height: 1.55;
	}
	ol {
		max-height: 22rem;
		overflow: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
	}
	li {
		display: grid;
		grid-template-columns: 34px minmax(0, 1fr);
		gap: 12px;
		padding-top: 20px;
	}
	.initial {
		height: 34px;
		border-radius: 50%;
		font-size: 14px;
	}
	.role,
	.staff {
		color: var(--primary);
		background: color-mix(in srgb, var(--primary) 12%, var(--card));
	}
	.role {
		font-size: 11px;
		padding: 2px 7px;
		border-radius: 5px;
	}
	.byline {
		flex-wrap: wrap;
		font-size: 13px;
		gap: 4px 8px;
		line-height: 1.6;
	}
	.message {
		margin-top: 4px;
		font-size: 14px;
		line-height: 1.6;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	.composer {
		margin-top: 18px;
		border: 1px solid var(--input);
		background: var(--background);
		border-radius: 11px;
		overflow: hidden;
	}
	.composer:focus-within {
		border-color: var(--primary);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 12%, transparent);
	}
	.composer textarea {
		display: block;
		width: 100%;
		padding: 13px 15px 5px;
		line-height: 1.55;
		min-height: 64px;
		border: 0;
		outline: none;
		font-size: 14px;
		resize: vertical;
	}
	.compose-actions {
		padding: 6px 10px 10px 15px;
		justify-content: space-between;
	}
	.remaining {
		font-variant-numeric: tabular-nums;
	}
	@media (max-width: 540px) {
		li {
			grid-template-columns: 28px minmax(0, 1fr);
			gap: 9px;
		}
		.initial {
			height: 28px;
			font-size: 12px;
		}
		time {
			width: 100%;
			font-size: 11px;
		}
		.composer textarea {
			font-size: 16px;
		}
	}
</style>
