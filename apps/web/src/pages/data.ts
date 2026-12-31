import { Cause, Effect, Queue, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { SupportedTable } from "../data/electric"
import { DATA_CHANGED_EVENT } from "../data/optimistic"
import { awaitCacheRevalidation, cacheGeneration, invalidateQueries } from "../data/query-cache"

export const PAGE_READY_EVENT = "plutus:page-ready"

const announcePage = (): void => {
	if (typeof window === "undefined") return
	window.dispatchEvent(new Event(PAGE_READY_EVENT))
}

export type Loaded<T> = AsyncResult.AsyncResult<T, string>

export const loading = <T>(): Loaded<T> => AsyncResult.initial<T, string>(true)

export const loaded = <T>(value: T): Loaded<T> => AsyncResult.success<T, string>(value)

export const failed = <T>(message: string): Loaded<T> =>
	AsyncResult.failure<T, string>(Cause.fail(message))

export const valueOf = <T>(result: Loaded<T>): T | null =>
	AsyncResult.isSuccess(result) ? result.value : null

export const errorMessage = (error: unknown): string =>
	error instanceof Error && error.message ? error.message : "Something went wrong. Please try again."

export const attempt = <T>(load: () => Promise<T>): Effect.Effect<Loaded<T>> =>
	Effect.promise(async () => {
		try {
			return loaded(await load())
		} catch (error) {
			return failed<T>(errorMessage(error))
		}
	})

/**
 * Loads page data and reloads it when any of the watched Electric shapes
 * changes. The stream ends its shape subscriptions when the page unmounts.
 */
export const loadStream = <T>(
	load: () => Promise<T>,
	tables: ReadonlyArray<SupportedTable> = [],
	options: { readonly page?: boolean } = {},
): Stream.Stream<Loaded<T>> =>
	Stream.callback<Loaded<T>>((queue) =>
		Effect.gen(function* () {
			const settle = (run: () => Promise<T>): Promise<Loaded<T>> =>
				run().then(
					(value) => loaded(value),
					(error: unknown) => failed<T>(errorMessage(error)),
				)
			const refresh = async () => {
				invalidateQueries()
				Queue.offerUnsafe(queue, await settle(load))
			}

			const generation = cacheGeneration()
			Queue.offerUnsafe(queue, yield* Effect.promise(() => settle(load)))
			if (options.page !== false) announcePage()
			if (cacheGeneration() !== generation) {
				yield* Effect.promise(() => awaitCacheRevalidation())
				Queue.offerUnsafe(queue, yield* Effect.promise(() => settle(load)))
			}

			const onDataChanged = () => {
				void refresh()
			}
			window.addEventListener(DATA_CHANGED_EVENT, onDataChanged)
			yield* Effect.addFinalizer(() =>
				Effect.sync(() => {
					window.removeEventListener(DATA_CHANGED_EVENT, onDataChanged)
				}),
			)

			if (tables.length === 0) return
			const electric = yield* Effect.promise(() => import("../data/electric").catch(() => null))
			if (!electric?.isElectricAvailable()) return

			let timer: ReturnType<typeof setTimeout> | undefined
			const stops = tables.map((table) =>
				electric.startShapeSync(table, () => {
					if (timer) clearTimeout(timer)
					timer = setTimeout(() => {
						void refresh()
					}, 150)
				}),
			)

			yield* Effect.addFinalizer(() =>
				Effect.sync(() => {
					if (timer) clearTimeout(timer)
					for (const stop of stops) stop()
				}),
			)
		}),
	)

export const numberFrom = (value: string, fallback = 0): number => {
	const parsed = Number(value)
	return Number.isFinite(parsed) ? parsed : fallback
}
