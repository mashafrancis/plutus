/**
 * Plutus entry point.
 *
 * Mounts the Effect UI application through BrowserHost.
 */
import "./styles/index.css"
import { Effect } from "effect"
import { BrowserHost, BrowserRouter } from "effect/ui/html"
import { App, initialRoute } from "./root/App"
import { applyTheme, readTheme } from "./platform/theme"
import { browserTelemetryLayer } from "./platform/telemetry"
import { AppRoute } from "./route"

applyTheme(readTheme())

const container = document.getElementById("app") ?? document.body
container.replaceChildren()

const program = Effect.gen(function* () {
	yield* Effect.gen(function* () {
		const route = yield* initialRoute
		yield* BrowserHost.mountEffect(App, { route }, container, { key: "plutus" })
	}).pipe(
		Effect.withSpan("pageload", {
			attributes: { "url.path": window.location.pathname },
		}),
	)
	// The mount lives for the lifetime of this scope, so keep the scope open.
	yield* Effect.never
}).pipe(Effect.provide(BrowserRouter.layer({ routes: AppRoute })), Effect.provide(browserTelemetryLayer))

Effect.runFork(Effect.scoped(program))
