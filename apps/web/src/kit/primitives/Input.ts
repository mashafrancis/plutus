import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { cn } from "../cn"

export const inputClass =
	"h-8 w-full min-w-0 rounded-lg border border-border bg-transparent px-2.5 py-1 text-base outline-none transition-colors file:inline-flex file:h-6 file:border-0 file:bg-transparent file:font-medium file:text-foreground file:text-sm placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 dark:disabled:bg-input/80"

export interface InputOptions {
	readonly name: string
	readonly value: string
	readonly type?: string
	readonly placeholder?: string
	readonly className?: string
	readonly id?: string
	readonly disabled?: boolean
	readonly required?: boolean
	readonly min?: string
	readonly step?: string
	readonly onInput: (value: string) => unknown
	readonly label?: string
}

export const Input = <M>(h: Html.H<M>, options: InputOptions) =>
	h.input
		.attrs({
			type: options.type ?? "text",
			name: options.name,
			id: options.id ?? options.name,
			placeholder: options.placeholder,
			class: cn(inputClass, options.className),
			"aria-label": options.label,
			min: options.min,
			step: options.step,
			required: options.required ? "" : undefined,
			"data-slot": "input",
		})
		.value(options.value)
		.disabled(options.disabled ?? false)
		.on("input", ((payload: { readonly value: string }) => options.onInput(payload.value)) as never)

export const Textarea = <M>(
	h: Html.H<M>,
	options: InputOptions & { readonly rows?: number },
) =>
	h.textarea
		.attrs({
			name: options.name,
			id: options.id ?? options.name,
			placeholder: options.placeholder,
			rows: options.rows === undefined ? undefined : String(options.rows),
			class: cn(inputClass, "h-auto min-h-16", options.className),
			"data-slot": "textarea",
		})
		.value(options.value)
		.on("input", ((payload: { readonly value: string }) => options.onInput(payload.value)) as never)

export const Label = <M, const C extends View.Children<M>>(
	h: Html.H<M>,
	options: { readonly for?: string; readonly className?: string },
	children: C,
) =>
	h.label
		.attrs({
			for: options.for,
			class: cn(
				"flex select-none items-center gap-2 font-medium text-sm leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
				options.className,
			),
			"data-slot": "label",
		})
		.children(children)

export const Field = <M>(
	h: Html.H<M>,
	options: { readonly label: string; readonly for?: string },
	control: View.Content<M> | View.Content<M>[],
) =>
	h.div
		.class("flex flex-col gap-2")
		.children(Label(h, { for: options.for }, [options.label]), ...(Array.isArray(control) ? control : [control]))

export const nativeSelectClass = cn(
	inputClass,
	"flex w-full appearance-none items-center justify-between pr-8",
)
