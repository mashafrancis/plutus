/**
 * HTML Rendering Utilities for effect/ui
 * 
 * Pure functions for building DOM elements in the Effect UI pattern.
 * No React, no JSX - just declarative HTML construction.
 */

/** CSS class builder - filters falsy values and joins */
export const cx = (...classes: (string | false | null | undefined)[]): string =>
	classes.filter(Boolean).join(" ")

/** HTML attribute type - supports all standard HTML/ARIA attributes */
export type HtmlAttr = {
	readonly class?: string
	readonly id?: string
	readonly style?: string
	readonly role?: string
	readonly tabindex?: number | string
	readonly disabled?: boolean
	readonly hidden?: boolean
	readonly type?: string
	readonly name?: string
	readonly value?: string | number
	readonly href?: string
	readonly src?: string
	readonly alt?: string
	readonly title?: string
	readonly for?: string
	readonly placeholder?: string
	readonly checked?: boolean
	readonly readonly?: boolean
	readonly required?: boolean
	readonly min?: string | number
	readonly max?: string | number
	readonly step?: string | number
	readonly rows?: number
	readonly cols?: number
	readonly colspan?: number
	readonly rowspan?: number
	readonly width?: string | number
	readonly height?: string | number
	readonly target?: string
	readonly rel?: string
	readonly method?: string
	readonly action?: string
	readonly autocomplete?: string
	readonly autofocus?: boolean
	readonly multiple?: boolean
	readonly accept?: string
	readonly pattern?: string
	readonly maxlength?: number
	readonly minlength?: number
	readonly spellcheck?: boolean
	readonly wrap?: string
	readonly download?: boolean | string
	readonly draggable?: boolean
	readonly contenteditable?: boolean
	// ARIA attributes
	readonly "aria-label"?: string
	readonly "aria-labelledby"?: string
	readonly "aria-describedby"?: string
	readonly "aria-expanded"?: boolean
	readonly "aria-selected"?: boolean
	readonly "aria-pressed"?: boolean | "mixed"
	readonly "aria-checked"?: boolean | "mixed"
	readonly "aria-controls"?: string
	readonly "aria-haspopup"?: boolean | "menu" | "listbox" | "tree" | "grid" | "dialog"
	readonly "aria-hidden"?: boolean
	readonly "aria-live"?: "off" | "polite" | "assertive"
	readonly "aria-valuenow"?: number
	readonly "aria-valuemin"?: number
	readonly "aria-valuemax"?: number
	readonly "aria-valuetext"?: string
	readonly "aria-modal"?: boolean
	readonly "aria-orientation"?: "horizontal" | "vertical"
	readonly "aria-busy"?: boolean
	readonly "aria-disabled"?: boolean
	readonly "aria-invalid"?: boolean | "grammar" | "spelling"
	readonly "aria-required"?: boolean
	readonly "aria-current"?: boolean | "page" | "step" | "location" | "date" | "time"
	readonly "aria-sort"?: "none" | "ascending" | "descending" | "other"
	// Data attributes
	readonly "data-state"?: string
	readonly "data-slot"?: string
	readonly "data-value"?: string
	readonly "data-index"?: number | string
	readonly [key: `data-${string}`]: string | number | boolean | undefined
}

/** Convert attributes object to HTML string */
export const attrsToString = (attrs: HtmlAttr): string => {
	const parts: string[] = []
	for (const [key, value] of Object.entries(attrs)) {
		if (value === undefined || value === null) continue
		if (typeof value === "boolean") {
			if (value) parts.push(key)
		} else {
			parts.push(`${key}="${String(value).replace(/"/g, "&quot;")}"`)
		}
	}
	return parts.join(" ")
}

/** Escape HTML special characters */
export const escapeHtml = (str: string): string =>
	str
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#039;")

/** Create an HTML element string */
export const html = (
	tag: string,
	attrs: HtmlAttr | null,
	...children: (string | null | undefined)[]
): string => {
	const attrStr = attrs ? ` ${attrsToString(attrs)}` : ""
	const content = children.filter((c) => c != null).join("")
	
	const voidElements = new Set([
		"area", "base", "br", "col", "embed", "hr", "img", "input",
		"link", "meta", "param", "source", "track", "wbr"
	])
	
	if (voidElements.has(tag)) {
		return `<${tag}${attrStr} />`
	}
	
	return `<${tag}${attrStr}>${content}</${tag}>`
}

/** Create a div element */
export const div = (attrs: HtmlAttr | null, ...children: (string | null | undefined)[]): string =>
	html("div", attrs, ...children)

/** Create a span element */
export const span = (attrs: HtmlAttr | null, ...children: (string | null | undefined)[]): string =>
	html("span", attrs, ...children)

/** Create a button element */
export const button = (
	attrs: HtmlAttr & {
		readonly type?: "button" | "submit" | "reset"
		readonly name?: string
		readonly value?: string
	} | null,
	...children: (string | null | undefined)[]
): string => html("button", { type: "button", ...attrs }, ...children)

/** Create an input element */
export const input = (
	attrs: HtmlAttr & {
		readonly type?: string
		readonly name?: string
		readonly value?: string
		readonly placeholder?: string
		readonly checked?: boolean
		readonly min?: string | number
		readonly max?: string | number
		readonly step?: string | number
		readonly readonly?: boolean
		readonly required?: boolean
	} | null
): string => html("input", attrs)

/** Create a label element */
export const label = (
	attrs: HtmlAttr & { readonly for?: string } | null,
	...children: (string | null | undefined)[]
): string => html("label", attrs, ...children)

/** Create an SVG element string */
export const svg = (
	attrs: HtmlAttr & {
		readonly viewBox?: string
		readonly width?: string | number
		readonly height?: string | number
		readonly fill?: string
		readonly stroke?: string
		readonly "stroke-width"?: string | number
		readonly xmlns?: string
	} | null,
	...children: (string | null | undefined)[]
): string => html("svg", { xmlns: "http://www.w3.org/2000/svg", ...attrs }, ...children)

/** Create a path element */
export const path = (attrs: { d: string; fill?: string; stroke?: string; "stroke-width"?: string | number; "stroke-linecap"?: string; "stroke-linejoin"?: string }): string =>
	`<path ${attrsToString(attrs as HtmlAttr)} />`

/** Create a circle element */
export const circle = (attrs: { cx: number | string; cy: number | string; r: number | string; fill?: string; stroke?: string }): string =>
	`<circle ${attrsToString(attrs as HtmlAttr)} />`

/** Create a rect element */
export const rect = (attrs: { x?: number | string; y?: number | string; width: number | string; height: number | string; rx?: number | string; fill?: string; stroke?: string }): string =>
	`<rect ${attrsToString(attrs as HtmlAttr)} />`

/** Render an element to a container */
export const render = (container: HTMLElement, content: string): void => {
	container.innerHTML = content
}

/** Append an element to a container */
export const append = (container: HTMLElement, content: string): void => {
	const temp = document.createElement("div")
	temp.innerHTML = content
	while (temp.firstChild) {
		container.appendChild(temp.firstChild)
	}
}

/** Create element from HTML string */
export const createElement = (html: string): HTMLElement => {
	const temp = document.createElement("div")
	temp.innerHTML = html.trim()
	return temp.firstElementChild as HTMLElement
}

/** Format number with locale */
export const formatNumber = (value: number, options?: Intl.NumberFormatOptions): string =>
	new Intl.NumberFormat("en-US", options).format(value)

/** Format currency */
export const formatCurrency = (value: number, currency = "USD"): string =>
	formatNumber(value, { style: "currency", currency })

/** Format percentage */
export const formatPercent = (value: number, decimals = 1): string =>
	formatNumber(value / 100, { style: "percent", minimumFractionDigits: decimals, maximumFractionDigits: decimals })

/** Format compact number (1.2K, 3.4M, etc.) */
export const formatCompact = (value: number): string =>
	formatNumber(value, { notation: "compact", compactDisplay: "short" })

/** Generate unique ID */
let idCounter = 0
export const uid = (prefix = "ui"): string => `${prefix}-${++idCounter}`

/** Format date */
export const formatDate = (date: Date, options?: Intl.DateTimeFormatOptions): string =>
	new Intl.DateTimeFormat("en-US", options ?? { month: "short", day: "numeric", year: "numeric" }).format(date)

/** Pluralize a word */
export const pluralize = (word: string, count: number, plural?: string): string =>
	count === 1 ? word : (plural ?? `${word}s`)
