import { existsSync } from "node:fs"
import { writeFile } from "node:fs/promises"

const file = new URL("../src/lib/assets/8hrasg.png", import.meta.url)
if (!existsSync(file)) {
	try {
		const response = await fetch("https://i.imgflip.com/8hrasg.png", {
			signal: AbortSignal.timeout(6000),
			redirect: "error"
		})
		if (!response.ok) throw new Error("HTTP " + response.status)
		const png = Buffer.from(await response.arrayBuffer())
		if (
			png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
			png.subarray(-8).toString("hex") !== "49454e44ae426082"
		)
			throw new Error("Invalid PNG")
		await writeFile(file, png, { flag: "wx" })
	} catch (error) {
		console.warn("Using the bundled SVG favicon.", error.message)
	}
}
