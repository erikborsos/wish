import { spawn } from "node:child_process"
import { isAbsolute } from "node:path"
import { onWishCreated } from "./wish-events.ts"

async function postWish(url: string, body: string, timeout: number) {
	const response = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body,
		redirect: "error",
		signal: AbortSignal.timeout(timeout)
	})
	await response.body?.cancel()
	if (!response.ok) throw new Error("Webhook rejected the wish")
}

function runCommand(command: string, payload: string, timeout: number) {
	if (!isAbsolute(command)) throw new Error("Expected an absolute executable path")
	return new Promise<void>((resolve, reject) => {
		const child = spawn(command, [], {
			shell: false,
			stdio: ["pipe", "ignore", "ignore"],
			env: { PATH: process.env.PATH },
			timeout,
			killSignal: "SIGKILL"
		})
		child.once("error", reject)
		child.stdin.once("error", reject)
		child.once("close", (code) => {
			if (code === 0) resolve()
			else reject(new Error("Wish command failed"))
		})
		child.stdin.end(payload + "\n")
	})
}

export function registerWishHooks(webhook?: string, command?: string, timeout = 10000) {
	const subscriptions: Array<() => void> = []
	if (webhook)
		subscriptions.push(
			onWishCreated(async (wish) => {
				try {
					await postWish(webhook, JSON.stringify(wish), timeout)
				} catch {
					console.error("Wish webhook failed. Check WISH_WEBHOOK_URL and the receiving service.")
				}
			})
		)
	if (command)
		subscriptions.push(
			onWishCreated(async (wish) => {
				try {
					await runCommand(command, JSON.stringify(wish), timeout)
				} catch {
					console.error("Wish command failed. Check WISH_HOOK_COMMAND and executable permissions.")
				}
			})
		)
	return () => subscriptions.forEach((unsubscribe) => unsubscribe())
}
