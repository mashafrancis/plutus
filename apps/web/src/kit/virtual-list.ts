import { Effect, Queue, Stream } from "effect"
import { Subscription } from "effect/ui"

/** Lists at or under this length render every row. */
export const VIRTUAL_THRESHOLD = 100
export const VIRTUAL_OVERSCAN = 8

export interface ScrollWindow {
	readonly scrollTop: number
	readonly viewport: number
	readonly listOffset: number
	readonly rowHeight: number
}

export const initialScrollWindow = (rowHeight: number): ScrollWindow => ({
	scrollTop: 0,
	viewport: 800,
	listOffset: 0,
	rowHeight,
})

export const visibleRange = (
	count: number,
	scrollIntoList: number,
	viewport: number,
	rowHeight: number,
	overscan = VIRTUAL_OVERSCAN,
): { readonly start: number; readonly end: number } => {
	if (count <= VIRTUAL_THRESHOLD || rowHeight <= 0) return { start: 0, end: count }
	const start = Math.max(0, Math.floor(Math.max(0, scrollIntoList) / rowHeight) - overscan)
	const span = Math.ceil(Math.max(viewport, rowHeight) / rowHeight) + overscan * 2
	return { start, end: Math.min(count, start + span) }
}

export interface DaySlice {
	readonly day: string
	readonly before: number
	readonly start: number
	readonly end: number
	readonly after: number
}

/**
 * Which rows of each day stay mounted. A day that is only partly on screen
 * still keeps its sticky header, and the rows above and below become padding.
 */
export const daySlices = (
	days: ReadonlyArray<{ readonly day: string; readonly count: number }>,
	scrollIntoList: number,
	viewport: number,
	headerHeight: number,
	rowHeight: number,
	overscan = VIRTUAL_OVERSCAN,
): { readonly slices: ReadonlyArray<DaySlice>; readonly before: number; readonly after: number } => {
	const total = days.reduce((sum, day) => sum + day.count, 0)
	if (total <= VIRTUAL_THRESHOLD) {
		return {
			slices: days.map((day) => ({ day: day.day, before: 0, start: 0, end: day.count, after: 0 })),
			before: 0,
			after: 0,
		}
	}
	const viewStart = Math.max(0, scrollIntoList) - overscan * rowHeight
	const viewEnd = Math.max(0, scrollIntoList) + Math.max(viewport, rowHeight) + overscan * rowHeight
	const slices: DaySlice[] = []
	let offset = 0
	let before = 0
	let after = 0
	let seen = false
	for (const day of days) {
		const height = headerHeight + day.count * rowHeight
		const dayStart = offset
		const dayEnd = offset + height
		offset = dayEnd
		if (dayEnd < viewStart) {
			before += height
			continue
		}
		if (dayStart > viewEnd) {
			after += height
			continue
		}
		seen = true
		const rowsTop = dayStart + headerHeight
		const start = Math.max(0, Math.floor((viewStart - rowsTop) / rowHeight))
		const end = Math.min(day.count, Math.ceil((viewEnd - rowsTop) / rowHeight))
		const safeStart = Math.min(start, day.count)
		const safeEnd = Math.max(safeStart, end)
		slices.push({
			day: day.day,
			before: safeStart,
			start: safeStart,
			end: safeEnd,
			after: day.count - safeEnd,
		})
	}
	if (!seen && days.length > 0) {
		const first = days[0]
		if (first) slices.push({ day: first.day, before: 0, start: 0, end: Math.min(first.count, overscan), after: Math.max(0, first.count - overscan) })
	}
	return { slices, before, after }
}

const scrollKey = () => `plutus:scroll:${location.pathname}`

export const pageScrollSubscription = <M>(
	toMessage: (window: ScrollWindow) => M,
	rowSelector: string,
	fallbackRowHeight: number,
) =>
	Subscription.make(
		"page-scroll",
		Stream.callback<M>((queue) =>
			Effect.gen(function* () {
				let frame = 0
				const publish = () => {
					const scroller = document.querySelector("[data-page-scroll]")
					if (!(scroller instanceof HTMLElement)) return
					const list = scroller.querySelector("[data-virtual-list]")
					const marked = scroller.querySelector(rowSelector)
					const row = marked instanceof HTMLElement ? (marked.closest("tr") ?? marked) : null
					const listOffset =
						list instanceof HTMLElement
							? list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
							: 0
					const rowHeight =
						row instanceof HTMLElement && row.getBoundingClientRect().height > 0
							? row.getBoundingClientRect().height
							: fallbackRowHeight
					Queue.offerUnsafe(
						queue,
						toMessage({
							scrollTop: scroller.scrollTop,
							viewport: scroller.clientHeight,
							listOffset,
							rowHeight,
						}),
					)
				}
				const restore = () => {
					const scroller = document.querySelector("[data-page-scroll]")
					if (!(scroller instanceof HTMLElement)) return
					const saved = Number(sessionStorage.getItem(scrollKey()) ?? "0")
					if (saved > 0 && scroller.scrollHeight > saved) scroller.scrollTop = saved
					publish()
				}
				const onScroll = () => {
					const scroller = document.querySelector("[data-page-scroll]")
					if (scroller instanceof HTMLElement) sessionStorage.setItem(scrollKey(), String(scroller.scrollTop))
					if (frame) return
					frame = requestAnimationFrame(() => {
						frame = 0
						publish()
					})
				}
				const scroller = document.querySelector("[data-page-scroll]")
				scroller?.addEventListener("scroll", onScroll, { passive: true })
				const retries = [0, 50, 150, 400].map((delay) => window.setTimeout(restore, delay))
				yield* Effect.addFinalizer(() =>
					Effect.sync(() => {
						scroller?.removeEventListener("scroll", onScroll)
						if (frame) cancelAnimationFrame(frame)
						for (const timer of retries) window.clearTimeout(timer)
					}),
				)
			}),
		),
	)
