/**
 * Input Primitives
 * 
 * Form inputs: Input, Textarea, InputGroup, Select, Checkbox, Switch
 */
import { cx, html, type HtmlAttr, uid } from "./html"

/** ─────────────────────────────────────────────────────────────
 * Input
 * ───────────────────────────────────────────────────────────── */

export interface InputProps {
	readonly type?: "text" | "email" | "password" | "number" | "search" | "tel" | "url" | "date" | "time" | "datetime-local"
	readonly name?: string
	readonly value?: string
	readonly placeholder?: string
	readonly disabled?: boolean
	readonly readonly?: boolean
	readonly required?: boolean
	readonly min?: string | number
	readonly max?: string | number
	readonly step?: string | number
	readonly class?: string
	readonly id?: string
	readonly "aria-label"?: string
	readonly "aria-describedby"?: string
	readonly "aria-invalid"?: boolean
}

const inputBaseClasses = [
	"flex w-full rounded-md",
	"border border-input bg-background",
	"px-3 py-2 text-sm",
	"ring-offset-background",
	"placeholder:text-muted-foreground",
	"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
	"disabled:cursor-not-allowed disabled:opacity-50",
	"[&::-webkit-inner-spin-button]:appearance-none",
	"tabular-nums",
].join(" ")

export const Input = (props: InputProps): string => {
	const { class: className, ...rest } = props
	
	return html("input", {
		class: cx(inputBaseClasses, "h-9", className),
		...rest,
	} as HtmlAttr)
}

/** ─────────────────────────────────────────────────────────────
 * Textarea
 * ───────────────────────────────────────────────────────────── */

export interface TextareaProps {
	readonly name?: string
	readonly value?: string
	readonly placeholder?: string
	readonly disabled?: boolean
	readonly readonly?: boolean
	readonly required?: boolean
	readonly rows?: number
	readonly class?: string
	readonly id?: string
	readonly "aria-label"?: string
}

export const Textarea = (props: TextareaProps, content?: string): string => {
	const { class: className, value, ...rest } = props
	
	return html(
		"textarea",
		{
			class: cx(inputBaseClasses, "min-h-20 resize-y", className),
			...rest,
		} as HtmlAttr,
		content ?? value ?? "",
	)
}

/** ─────────────────────────────────────────────────────────────
 * Input Group (with addons)
 * ───────────────────────────────────────────────────────────── */

export interface InputGroupProps {
	readonly class?: string
}

export const InputGroup = (
	props: InputGroupProps | null,
	...children: (string | null | undefined)[]
): string => {
	const { class: className } = props ?? {}
	
	return html(
		"div",
		{
			class: cx(
				"flex items-center rounded-md border border-input bg-background",
				"focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
				className,
			),
		},
		...children,
	)
}

export const InputGroupAddon = (
	props: { class?: string; position?: "start" | "end" } | null,
	content: string,
): string => {
	const { class: className, position = "start" } = props ?? {}
	
	return html(
		"span",
		{
			class: cx(
				"flex items-center px-3 text-sm text-muted-foreground",
				"bg-muted border-input",
				position === "start" ? "border-r rounded-l-md" : "border-l rounded-r-md",
				className,
			),
		},
		content,
	)
}

export const InputGroupInput = (props: Omit<InputProps, "class">): string => {
	return html("input", {
		class: "flex-1 bg-transparent px-3 py-2 text-sm outline-none disabled:cursor-not-allowed disabled:opacity-50 tabular-nums",
		...props,
	} as HtmlAttr)
}

/** ─────────────────────────────────────────────────────────────
 * Select
 * ───────────────────────────────────────────────────────────── */

export interface SelectOption {
	readonly value: string
	readonly label: string
	readonly disabled?: boolean
}

export interface SelectProps {
	readonly name?: string
	readonly value?: string
	readonly options: readonly SelectOption[]
	readonly placeholder?: string
	readonly disabled?: boolean
	readonly required?: boolean
	readonly class?: string
	readonly id?: string
	readonly "aria-label"?: string
}

export const Select = (props: SelectProps): string => {
	const {
		options,
		value,
		placeholder,
		class: className,
		...rest
	} = props

	const optionsHtml = options
		.map((opt) =>
			html(
				"option",
				{
					value: opt.value,
					disabled: opt.disabled || undefined,
					...(opt.value === value ? { selected: true } : {}),
				} as HtmlAttr,
				opt.label,
			),
		)
		.join("")

	const placeholderOption = placeholder
		? html("option", { value: "", disabled: true } as HtmlAttr, placeholder)
		: ""

	return html(
		"select",
		{
			class: cx(
				"flex h-9 w-full items-center justify-between rounded-md",
				"border border-input bg-background px-3 py-2 text-sm",
				"ring-offset-background",
				"focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
				"disabled:cursor-not-allowed disabled:opacity-50",
				"[&>option]:bg-background",
				className,
			),
			...rest,
		} as HtmlAttr,
		placeholderOption,
		optionsHtml,
	)
}

/** ─────────────────────────────────────────────────────────────
 * Checkbox
 * ───────────────────────────────────────────────────────────── */

export interface CheckboxProps {
	readonly name?: string
	readonly checked?: boolean
	readonly disabled?: boolean
	readonly class?: string
	readonly id?: string
	readonly "aria-label"?: string
	readonly "aria-describedby"?: string
	readonly [key: `data-${string}`]: string | number | boolean | undefined
}

export const Checkbox = (props: CheckboxProps, label?: string): string => {
	const { class: className, checked, id: providedId, ...rest } = props
	const id = providedId ?? uid("checkbox")

	const checkboxInput = html("input", {
		type: "checkbox",
		class: cx(
			"peer size-4 shrink-0 rounded",
			"border border-primary bg-background",
			"ring-offset-background",
			"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
			"disabled:cursor-not-allowed disabled:opacity-50",
			"checked:bg-primary checked:text-primary-foreground",
			"accent-primary",
		),
		id,
		checked: checked || undefined,
		...rest,
	} as HtmlAttr)

	if (!label) return checkboxInput

	return html(
		"div",
		{ class: cx("flex items-center gap-2", className) },
		checkboxInput,
		html(
			"label",
			{
				for: id,
				class: "text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70",
			},
			label,
		),
	)
}

/** ─────────────────────────────────────────────────────────────
 * Switch
 * ───────────────────────────────────────────────────────────── */

export interface SwitchProps {
	readonly name?: string
	readonly checked?: boolean
	readonly disabled?: boolean
	readonly class?: string
	readonly id?: string
	readonly "aria-label"?: string
}

export const Switch = (props: SwitchProps, label?: string): string => {
	const { class: className, checked, id: providedId, ...rest } = props
	const id = providedId ?? uid("switch")

	const switchEl = html(
		"button",
		{
			type: "button",
			role: "switch",
			class: cx(
				"peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full",
				"border-2 border-transparent",
				"transition-colors",
				"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
				"disabled:cursor-not-allowed disabled:opacity-50",
				checked ? "bg-primary" : "bg-input",
			),
			id,
			"aria-checked": checked,
			"data-state": checked ? "checked" : "unchecked",
			...rest,
		} as HtmlAttr,
		html("span", {
			class: cx(
				"pointer-events-none block size-4 rounded-full bg-background shadow-lg ring-0",
				"transition-transform",
				checked ? "translate-x-4" : "translate-x-0",
			),
		}),
	)

	if (!label) return switchEl

	return html(
		"div",
		{ class: cx("flex items-center gap-2", className) },
		switchEl,
		html(
			"label",
			{
				for: id,
				class: "text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70",
			},
			label,
		),
	)
}
