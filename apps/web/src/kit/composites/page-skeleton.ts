import type { Html } from "effect/ui/html"
import { cn } from "../cn"
import { Card, CardContent, CardHeader } from "../primitives/Card"
import { Skeleton } from "../primitives/Skeleton"

export const PageSkeleton = <M>(
	h: Html.H<M>,
	options: { readonly cards?: number; readonly titleWidth?: string; readonly subtitle?: boolean } = {},
) =>
	h.div
		.attrs({ class: "flex flex-1 flex-col gap-6 p-4 lg:p-6", role: "status", "aria-label": "Loading" })
		.children(
			h.div
				.class("flex items-center justify-between")
				.children(
					h.div.children(
						Skeleton(h, cn("h-8", options.titleWidth ?? "w-32")),
						options.subtitle === false ? null : Skeleton(h, "mt-2 h-4 w-48"),
					),
					Skeleton(h, "h-8 w-32"),
				),
			h.div
				.class("grid gap-4 md:grid-cols-2 lg:grid-cols-4")
				.children(
					Array.from({ length: options.cards ?? 4 }, (_, index) =>
						Card(h, {}, [
							CardHeader(h, { className: "flex flex-row items-center justify-between pb-2" }, [
								Skeleton(h, "h-4 w-24"),
								Skeleton(h, "h-4 w-4"),
							]),
							CardContent(h, {}, [Skeleton(h, "h-8 w-32"), Skeleton(h, "mt-2 h-3 w-20")]),
						]).key(String(index)),
					),
				),
			Card(h, {}, [
				CardHeader(h, {}, [Skeleton(h, "h-5 w-40"), Skeleton(h, "h-4 w-32")]),
				CardContent(h, {}, [Skeleton(h, "h-[200px] w-full")]),
			]),
		)
