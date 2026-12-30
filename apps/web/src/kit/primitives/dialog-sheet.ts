import { Effect, Schema } from "effect"
import { Component, Mount } from "effect/ui"

const MOBILE = "(max-width: 767px)"
const DISMISS_DISTANCE = 96
const DISMISS_VELOCITY = 0.55

const isMobileSheet = (): boolean => window.matchMedia(MOBILE).matches

const setSwipe = (popup: HTMLElement, dy: number): void => {
	const height = Math.max(1, popup.getBoundingClientRect().height)
	const movement = Math.max(0, dy)
	popup.style.setProperty("--drawer-swipe-movement-y", `${movement}px`)
	popup.style.setProperty("--drawer-swipe-progress", String(Math.min(1, movement / height)))
	popup.toggleAttribute("data-swiping", movement > 0)
}

const clearSwipe = (popup: HTMLElement): void => {
	popup.style.setProperty("--drawer-swipe-movement-y", "0px")
	popup.style.setProperty("--drawer-swipe-progress", "0")
	popup.removeAttribute("data-swiping")
}

const closePopup = (popup: HTMLElement): void => {
	popup.querySelector<HTMLElement>("[aria-label='Close']")?.click()
}

const keyboardInset = (): number => {
	const viewport = window.visualViewport
	if (!viewport) return 0
	return Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
}

/** Bottom-sheet swipe, keyboard inset, and focused-field scroll for DialogView. */
export const DialogSheetMount = Mount.make(
	"DialogSheet",
	{ args: { id: Schema.String } },
	(node: HTMLElement) =>
		Effect.callback<Component.Noop>((_resume, signal) => {
			const popup = node
			const body = popup.querySelector<HTMLElement>("[data-slot='dialog-body']")
			let pointerId: number | null = null
			let startY = 0
			let lastY = 0
			let lastT = 0
			let velocity = 0
			let dragging = false
			let startedOnHandle = false

			const applyKeyboard = () => {
				const inset = keyboardInset()
				popup.style.setProperty("--dialog-keyboard-inset", `${inset}px`)
				const active = document.activeElement
				if (inset > 0 && active instanceof HTMLElement && popup.contains(active)) {
					active.scrollIntoView({ block: "nearest", inline: "nearest" })
				}
			}

			const onPointerDown = (event: PointerEvent) => {
				if (!isMobileSheet() || event.button !== 0) return
				const target = event.target
				if (!(target instanceof Element)) return
				if (target.closest("input, textarea, select, [data-swipe-ignore]")) return
				const fromHandle = target.closest("[data-slot='dialog-handle']") !== null
				const scrolled = (body?.scrollTop ?? 0) > 0
				if (!fromHandle && scrolled) return
				pointerId = event.pointerId
				startY = event.clientY
				lastY = event.clientY
				lastT = event.timeStamp
				velocity = 0
				dragging = false
				startedOnHandle = fromHandle
			}

			const onPointerMove = (event: PointerEvent) => {
				if (pointerId !== event.pointerId) return
				const dy = event.clientY - startY
				if (!dragging) {
					if (dy < 8) return
					if (!startedOnHandle && (body?.scrollTop ?? 0) > 0) {
						pointerId = null
						return
					}
					dragging = true
					popup.setPointerCapture(event.pointerId)
				}
				event.preventDefault()
				const dt = Math.max(1, event.timeStamp - lastT)
				velocity = (event.clientY - lastY) / dt
				lastY = event.clientY
				lastT = event.timeStamp
				setSwipe(popup, dy)
			}

			const onPointerUp = (event: PointerEvent) => {
				if (pointerId !== event.pointerId) return
				const dy = event.clientY - startY
				pointerId = null
				if (!dragging) return
				dragging = false
				if (event.type === "pointercancel") {
					clearSwipe(popup)
					return
				}
				const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
				if (dy >= DISMISS_DISTANCE || velocity >= DISMISS_VELOCITY) {
					if (!reduce) setSwipe(popup, Math.max(dy, popup.getBoundingClientRect().height))
					closePopup(popup)
					return
				}
				clearSwipe(popup)
			}

			const onFocusIn = (event: FocusEvent) => {
				const target = event.target
				if (!(target instanceof HTMLElement)) return
				if (!target.matches("input, textarea, select")) return
				target.scrollIntoView({ block: "nearest", inline: "nearest" })
			}

			popup.addEventListener("pointerdown", onPointerDown)
			popup.addEventListener("pointermove", onPointerMove, { passive: false })
			popup.addEventListener("pointerup", onPointerUp)
			popup.addEventListener("pointercancel", onPointerUp)
			popup.addEventListener("focusin", onFocusIn)
			window.visualViewport?.addEventListener("resize", applyKeyboard)
			window.visualViewport?.addEventListener("scroll", applyKeyboard)
			applyKeyboard()
			signal.addEventListener(
				"abort",
				() => {
					popup.removeEventListener("pointerdown", onPointerDown)
					popup.removeEventListener("pointermove", onPointerMove)
					popup.removeEventListener("pointerup", onPointerUp)
					popup.removeEventListener("pointercancel", onPointerUp)
					popup.removeEventListener("focusin", onFocusIn)
					window.visualViewport?.removeEventListener("resize", applyKeyboard)
					window.visualViewport?.removeEventListener("scroll", applyKeyboard)
					clearSwipe(popup)
				},
				{ once: true },
			)
		}),
)
