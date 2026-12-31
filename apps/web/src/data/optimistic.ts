import { dropQuery, peekQuery, queryKeys, writeQuery } from "./query-cache"

export const TOAST_EVENT = "plutus:toast"

type CachePatch = {
	readonly key: string
	readonly previous: unknown
	readonly next: unknown
}

const snapshots = new Map<string, unknown>()
const patches = new Map<string, ReadonlyArray<CachePatch>>()

export const DATA_CHANGED_EVENT = "plutus:data-changed"

export type ToastUndo = {
	readonly resource: "transactions" | "accounts" | "categories" | "budgets" | "goals" | "subscriptions" | "investments" | "quick-add"
	readonly id: string
}

export type ToastDetail = {
	readonly message: string
	readonly undo?: ToastUndo
}

export const showToast = (message: string, undo?: ToastUndo): void => {
	if (typeof window === "undefined") return
	window.dispatchEvent(new CustomEvent<ToastDetail>(TOAST_EVENT, { detail: { message, undo } }))
}

export const announceDataChanged = (): void => {
	if (typeof window === "undefined") return
	window.dispatchEvent(new Event(DATA_CHANGED_EVENT))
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
	update: (value: unknown, key: string) => unknown,
): void => {
	const nextPatches: CachePatch[] = []
	for (const key of queryKeys()) {
		if (!match(key)) continue
		const previous = peekQuery(key)
		if (previous === undefined) continue
		const next = update(previous, key)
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
