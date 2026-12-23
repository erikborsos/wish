<script lang="ts">
	import { enhanceForm } from "#lib/enhance-form.ts"
	import Button from "#lib/components/ui/button/button.svelte"
	import Input from "#lib/components/ui/input/input.svelte"
	import type { PageProps } from "./$types"
	let { data, form }: PageProps = $props()
	let pending = $state(false)
	let poll = $state<HTMLFormElement>()
	let code = $derived(form && "code" in form ? form.code : "")
	$effect(() => {
		if (!code || pending || !poll) return
		const timer = setTimeout(() => poll?.requestSubmit(), 3000)
		return () => clearTimeout(timer)
	})
</script>

<svelte:head><title>Sign in · Wish</title></svelte:head>
<div class="page-content">
	<section class="login-panel">
		<h1>Sign in with Jellyfin</h1>
		<p class="mt-3 text-sm text-muted-foreground">
			Use your Jellyfin account to save wishes and choose seasons.
		</p>
		{#if data.configured}
			{#if form?.message}<p role="alert" class="mt-4 text-sm text-destructive">
					{form.message}
				</p>{/if}
			{#if code}
				<div class="mt-6 space-y-4 text-center">
					<p class="text-sm">
						In a signed-in Jellyfin app, open your profile, choose <strong>Quick Connect</strong> and
						enter this code.
					</p>
					<p class="quick-code rounded-lg py-4 font-mono text-3xl font-bold tracking-widest">
						{code}
					</p>
					<p role="status" class="text-sm text-muted-foreground">Waiting for approval…</p>
					<form
						bind:this={poll}
						method="POST"
						{@attach enhanceForm(() => {
							pending = true
							return async ({ update }) => {
								try {
									await update({ reset: false })
								} finally {
									pending = false
								}
							}
						})}
					>
						<input type="hidden" name="intent" value="check" />
						<input type="hidden" name="code" value={code} />
						<noscript><button type="submit">Check approval</button></noscript>
					</form>
					<form method="POST" {@attach enhanceForm()}>
						<input type="hidden" name="intent" value="cancel" />
						<Button type="submit" variant="outline" disabled={pending}>Cancel</Button>
					</form>
				</div>
			{:else}
				<form
					class="mt-6"
					method="POST"
					{@attach enhanceForm(() => {
						pending = true
						return async ({ update }) => {
							try {
								await update()
							} finally {
								pending = false
							}
						}
					})}
				>
					<input type="hidden" name="intent" value="quick" />
					<Button type="submit" disabled={pending} class="w-full">Use Quick Connect</Button>
				</form>
				<p class="login-divider">or sign in with a password</p>
				<form
					method="POST"
					class="mt-6 space-y-5"
					{@attach enhanceForm(() => {
						pending = true
						return async ({ update }) => {
							try {
								await update()
							} finally {
								pending = false
							}
						}
					})}
				>
					<label class="block space-y-2">
						<span>Username</span><Input
							name="username"
							autocomplete="username"
							value={form?.username ?? ""}
							required
							maxlength={256}
						/>
					</label>
					<label class="block space-y-2">
						<span>Password</span><Input
							name="password"
							type="password"
							autocomplete="current-password"
							maxlength={1024}
						/>
					</label>

					<Button type="submit" disabled={pending} class="w-full" variant="outline">Sign in</Button>
				</form>
			{/if}
		{:else}
			<div role="status" class="mt-6 rounded-lg border p-4 text-sm">
				<p>
					Jellyfin isn’t connected yet. Login will be available once the app owner connects a
					Jellyfin server.
				</p>
			</div>
		{/if}
	</section>
</div>
