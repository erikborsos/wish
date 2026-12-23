import { enhance } from "$app/forms"
import { fromAction } from "svelte/attachments"

export type FormSubmit = NonNullable<Parameters<typeof enhance>[1]>

export function enhanceForm(submit?: FormSubmit) {
	return fromAction(enhance, () => submit)
}
