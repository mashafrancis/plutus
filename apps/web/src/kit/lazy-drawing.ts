import { Effect, Queue, Stream } from "effect"
import { Subscription } from "effect/ui"
import type { Html } from "effect/ui/html"
import type { Animated } from "./isometric/iso-figure"
import type { DrawingName } from "./isometric"

export const DRAWING_READY_EVENT = "plutus:drawing-ready"

type DrawingFn = typeof import("./isometric").Drawing

let drawing: DrawingFn | null = null
let loading = false

const requestDrawing = (): void => {
	if (drawing || loading || typeof window === "undefined") return
	loading = true
	void import("./isometric")
		.then((mod) => {
			drawing = mod.Drawing
			loading = false
			window.dispatchEvent(new Event(DRAWING_READY_EVENT))
		})
		.catch(() => {
			loading = false
		})
}

export const Drawing = <M>(
	h: Html.H<M>,
	options: {
		readonly name: DrawingName
		readonly animated?: Animated
		readonly title?: string
		readonly className?: string
	},
) => {
	if (drawing) return drawing(h, options)
	requestDrawing()
	return h.div.attrs({
		class: options.className ?? "w-28",
		style: "aspect-ratio: 192 / 184",
		"aria-hidden": "true",
	})
}

export const drawingReadySubscription = <M>(message: M) =>
	Subscription.make(
		"drawing-ready",
		Stream.callback<M>((queue) =>
			Effect.gen(function* () {
				const onReady = () => Queue.offerUnsafe(queue, message)
				if (drawing) onReady()
				window.addEventListener(DRAWING_READY_EVENT, onReady)
				yield* Effect.addFinalizer(() =>
					Effect.sync(() => window.removeEventListener(DRAWING_READY_EVENT, onReady)),
				)
			}),
		),
	)
