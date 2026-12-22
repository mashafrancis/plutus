/**
 * Plutus entry point.
 *
 * Mounts the Effect UI application through BrowserHost.
 */
import "./styles/index.css"
import { Effect } from "effect"
import { BrowserHost, BrowserRouter } from "effect/ui/html"
import { Maple } from "@maple-dev/effect-sdk/client"
import { App, initialRoute } from "./root/App"
import { applyTheme, readTheme } from "./platform/theme"
import { AppRoute } from "./route"

const TracerLive = Maple.layer({
	serviceName: "plutus-web",
	serviceVersion: "0.0.0",
	endpoint: "https://ingest.maple.dev",
	ingestKey: "maple_pk_Fm-4vxgt-mPWv39JOBA4jg2oX9_9qiUV",
	environment: import.meta.env.MODE,
})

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
}).pipe(Effect.provide(BrowserRouter.layer({ routes: AppRoute })), Effect.provide(TracerLive))

Effect.runFork(Effect.scoped(program))
