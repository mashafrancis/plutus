/**
 * Skeleton Primitive
 * 
 * Loading placeholder components with pulse animation.
 */
import { cx, html } from "./html"

export interface SkeletonProps {
	readonly width?: string | number
	readonly height?: string | number
	readonly variant?: "text" | "circular" | "rectangular"
	readonly class?: string
}

export const Skeleton = (props?: SkeletonProps): string => {
	const {
		width,
		height,
		variant = "rectangular",
		class: className,
	} = props ?? {}

	const style: string[] = []
	if (width) style.push(`width: ${typeof width === "number" ? `${width}px` : width}`)
	if (height) style.push(`height: ${typeof height === "number" ? `${height}px` : height}`)

	return html("div", {
		class: cx(
			"animate-pulse bg-muted",
			variant === "circular" && "rounded-full",
			variant === "text" && "rounded h-4",
			variant === "rectangular" && "rounded-md",
			className,
		),
		style: style.length > 0 ? style.join("; ") : undefined,
		"aria-hidden": true,
	})
}

/** Skeleton text line */
export const SkeletonText = (props?: { width?: string; class?: string }): string =>
	Skeleton({
		variant: "text",
		width: props?.width ?? "100%",
		class: props?.class,
	})

/** Skeleton circle (avatar placeholder) */
export const SkeletonCircle = (props?: { size?: number; class?: string }): string =>
	Skeleton({
		variant: "circular",
		width: props?.size ?? 40,
		height: props?.size ?? 40,
		class: props?.class,
	})

/** Skeleton card */
export const SkeletonCard = (props?: { class?: string }): string =>
	html(
		"div",
		{
			class: cx(
				"rounded-lg border border-border p-4 space-y-3",
				props?.class,
			),
		},
		Skeleton({ height: 20, width: "60%" }),
		Skeleton({ height: 16, width: "80%" }),
		Skeleton({ height: 16, width: "40%" }),
	)

/** Skeleton table row */
export const SkeletonTableRow = (props?: { columns?: number; class?: string }): string => {
	const columns = props?.columns ?? 4
	const cells = Array.from({ length: columns }, () =>
		html("td", { class: "p-3" }, Skeleton({ height: 20 })),
	).join("")

	return html("tr", { class: props?.class }, cells)
}

/** Skeleton data grid */
export const SkeletonDataGrid = (props?: { rows?: number; columns?: number; class?: string }): string => {
	const rows = props?.rows ?? 5
	const columns = props?.columns ?? 4

	const headerCells = Array.from({ length: columns }, () =>
		html("th", { class: "p-3" }, Skeleton({ height: 16, width: "70%" })),
	).join("")

	const bodyRows = Array.from({ length: rows }, () =>
		SkeletonTableRow({ columns }),
	).join("")

	return html(
		"div",
		{
			class: cx("rounded-lg border border-border overflow-hidden", props?.class),
		},
		html(
			"table",
			{ class: "w-full" },
			html("thead", { class: "bg-muted/50" }, html("tr", null, headerCells)),
			html("tbody", null, bodyRows),
		),
	)
}

/** Skeleton chart */
export const SkeletonChart = (props?: { height?: number; class?: string }): string =>
	html(
		"div",
		{
			class: cx("rounded-lg border border-border p-4", props?.class),
		},
		html(
			"div",
			{ class: "flex items-center justify-between mb-4" },
			Skeleton({ height: 20, width: 120 }),
			Skeleton({ height: 32, width: 100 }),
		),
		Skeleton({ height: props?.height ?? 200 }),
	)

/** Skeleton KPI tile */
export const SkeletonKpiTile = (props?: { class?: string }): string =>
	html(
		"div",
		{
			class: cx(
				"rounded-lg border border-border p-4 space-y-3",
				props?.class,
			),
		},
		html(
			"div",
			{ class: "flex items-center justify-between" },
			SkeletonCircle({ size: 32 }),
			Skeleton({ height: 20, width: 60 }),
		),
		Skeleton({ height: 28, width: "50%" }),
		html(
			"div",
			{ class: "flex gap-1" },
			...Array.from({ length: 8 }, () => Skeleton({ width: 4, height: 24 })),
		),
	)
