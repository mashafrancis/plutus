import { dropQuery, peekQuery, queryKeys, writeQuery } from "./query-cache"

export const TOAST_EVENT = "plutus:toast"

type CachePatch = {
	readonly key: string
	readonly previous: unknown
	readonly next: unknown
}

const snapshots = new Map<string, unknown>()
const patches = new Map<string, ReadonlyArray<CachePatch>>()

export const showToast = (message: string): void => {
	if (typeof window === "undefined") return
	window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: message }))
}

export const rememberChange = (id: string, snapshot: unknown): void => {
	snapshots.set(id, snapshot)
}

export const takeChange = <T>(id: string): T | undefined => {
	const snapshot = snapshots.get(id) as T | undefined
	snapshots.delete(id)
	return snapshot
}

export const patchCached = (
	id: string,
	match: (key: string) => boolean,
	update: (value: unknown) => unknown,
): void => {
	const nextPatches: CachePatch[] = []
	for (const key of queryKeys()) {
		if (!match(key)) continue
		const previous = peekQuery(key)
		if (previous === undefined) continue
		const next = update(previous)
		writeQuery(key, next)
		nextPatches.push({ key, previous, next })
	}
	patches.set(id, nextPatches)
}

export const rollbackCached = (id: string): void => {
	const current = patches.get(id) ?? []
	patches.delete(id)
	for (const patch of current) {
		if (peekQuery(patch.key) !== patch.next) continue
		if (patch.previous === undefined) dropQuery(patch.key)
		else writeQuery(patch.key, patch.previous)
	}
}

export const forgetCached = (id: string): void => {
	patches.delete(id)
}
