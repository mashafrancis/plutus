/**
 * Root Model
 * 
 * The root state of the Plutus application.
 * Following Maple's pattern of a central model with session, route, and page state.
 */
import { Data } from "effect"
import type { AppRoute } from "../route"

export interface User {
	readonly id: string
	readonly email: string
	readonly name: string | null
	readonly avatarUrl: string | null
}

export type Session = Data.TaggedEnum<{
	SignedOut: {}
	Resolving: {}
	SignedIn: { user: User }
}>

export const Session = Data.taggedEnum<Session>()

export interface RootModel {
	readonly route: AppRoute
	readonly session: Session
	readonly isNavigating: boolean
}

export type RootMessage = Data.TaggedEnum<{
	Navigate: { route: AppRoute; pushState: boolean }
	PopState: { route: AppRoute }
	SessionResolved: { user: User | null }
	SignOut: {}
}>

export const RootMessage = Data.taggedEnum<RootMessage>()

export const initialModel = (route: AppRoute): RootModel => ({
	route,
	session: Session.Resolving(),
	isNavigating: false,
})
