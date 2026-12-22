/**
 * Dialog Primitive
 * 
 * Modal dialog with backdrop, header, content, and footer.
 * Note: Interactive dialogs require JS event binding.
 */
import { cx, html, uid } from "./html"

export interface DialogProps {
	readonly open?: boolean
	readonly class?: string
	readonly id?: string
	readonly "aria-label"?: string
	readonly "aria-labelledby"?: string
	readonly "aria-describedby"?: string
}

/** Dialog backdrop */
export const DialogBackdrop = (): string =>
	html("div", {
		class: cx(
			"fixed inset-0 z-modal-backdrop bg-black/50",
			"data-[state=open]:animate-in data-[state=open]:fade-in-0",
			"data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
		),
		"data-slot": "backdrop",
	})

/** Dialog container */
export const Dialog = (
	props: DialogProps,
	...children: (string | null | undefined)[]
): string => {
	const {
		open = false,
		class: className,
		id,
		"aria-label": ariaLabel,
		"aria-labelledby": ariaLabelledby,
		"aria-describedby": ariaDescribedby,
	} = props

	const dialogId = id ?? uid("dialog")

	if (!open) return ""

	return html(
		"div",
		{
			class: "fixed inset-0 z-modal overflow-y-auto",
			role: "dialog",
			"aria-modal": true,
			"aria-label": ariaLabel,
			"aria-labelledby": ariaLabelledby,
			"aria-describedby": ariaDescribedby,
			id: dialogId,
			"data-state": "open",
		},
		DialogBackdrop(),
		html(
			"div",
			{
				class: "flex min-h-full items-center justify-center p-4",
			},
			html(
				"div",
				{
					class: cx(
						"relative w-full max-w-lg",
						"bg-background border border-border rounded-lg shadow-xl",
						"animate-in fade-in-0 zoom-in-95",
						className,
					),
					"data-slot": "content",
				},
				...children,
			),
		),
	)
}

/** Dialog header */
export const DialogHeader = (
	props: { class?: string } | null,
	...children: (string | null | undefined)[]
): string =>
	html(
		"div",
		{
			class: cx(
				"flex flex-col gap-1.5 p-6 pb-0",
				props?.class,
			),
			"data-slot": "header",
		},
		...children,
	)

/** Dialog title */
export const DialogTitle = (props: { class?: string; id?: string } | null, content: string): string =>
	html(
		"h2",
		{
			class: cx(
				"text-lg font-semibold leading-none tracking-tight",
				props?.class,
			),
			id: props?.id,
		},
		content,
	)

/** Dialog description */
export const DialogDescription = (props: { class?: string; id?: string } | null, content: string): string =>
	html(
		"p",
		{
			class: cx(
				"text-sm text-muted-foreground",
				props?.class,
			),
			id: props?.id,
		},
		content,
	)

/** Dialog content/body */
export const DialogContent = (
	props: { class?: string } | null,
	...children: (string | null | undefined)[]
): string =>
	html(
		"div",
		{
			class: cx("p-6", props?.class),
			"data-slot": "body",
		},
		...children,
	)

/** Dialog footer */
export const DialogFooter = (
	props: { class?: string } | null,
	...children: (string | null | undefined)[]
): string =>
	html(
		"div",
		{
			class: cx(
				"flex flex-col-reverse gap-2 p-6 pt-0 sm:flex-row sm:justify-end",
				props?.class,
			),
			"data-slot": "footer",
		},
		...children,
	)

/** Dialog close button (X) */
export const DialogClose = (props?: { class?: string }): string =>
	html(
		"button",
		{
			type: "button",
			class: cx(
				"absolute right-4 top-4",
				"rounded-sm opacity-70 ring-offset-background",
				"transition-opacity hover:opacity-100",
				"focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
				"disabled:pointer-events-none",
				props?.class,
			),
			"aria-label": "Close",
			"data-action": "close",
		},
		`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
	)

/** Confirm dialog helper */
export const ConfirmDialog = (props: {
	open?: boolean
	title: string
	description: string
	confirmLabel?: string
	cancelLabel?: string
	variant?: "default" | "destructive"
	id?: string
}): string => {
	const {
		open = false,
		title,
		description,
		confirmLabel = "Confirm",
		cancelLabel = "Cancel",
		variant = "default",
		id,
	} = props

	const titleId = `${id ?? uid("dialog")}-title`
	const descId = `${id ?? uid("dialog")}-desc`

	return Dialog(
		{
			open,
			id,
			"aria-labelledby": titleId,
			"aria-describedby": descId,
		},
		DialogClose(),
		DialogHeader(
			null,
			DialogTitle({ id: titleId }, title),
			DialogDescription({ id: descId }, description),
		),
		DialogFooter(
			null,
			html(
				"button",
				{
					type: "button",
					class: "inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium border border-input bg-background hover:bg-accent hover:text-accent-foreground transition-colors",
					"data-action": "cancel",
				},
				cancelLabel,
			),
			html(
				"button",
				{
					type: "button",
					class: cx(
						"inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium transition-colors",
						variant === "destructive"
							? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
							: "bg-primary text-primary-foreground hover:bg-primary/90",
					),
					"data-action": "confirm",
				},
				confirmLabel,
			),
		),
	)
}
