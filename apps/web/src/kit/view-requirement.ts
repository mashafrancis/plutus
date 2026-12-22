import type { View } from "effect/ui"

/**
 * Headless kit parts type their returned element through `ReturnType<B["attr"]>`,
 * which widens the element's requirements to `any`. These parts need no
 * services, so restore the requirement to `never`.
 */
export const withoutRequirements = <M>(content: unknown): View.Content<M, never> =>
	content as View.Content<M, never>
