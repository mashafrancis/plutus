/**
 * Plutus Web Vite Configuration
 * 
 * Pure effect/ui SPA with Tailwind v4.
 */
import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig, loadEnv } from "vite"

const envDir = path.resolve(import.meta.dirname, "../..")

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, envDir, "")

	const apiTarget = env.VITE_API_URL?.trim() || env.API_URL?.trim() || "http://localhost:8787"
	// Shape requests go through the local API worker by default. That worker
	// forwards /v1/shape to the sync worker, matching the production route.
	const electricTarget =
		env.VITE_ELECTRIC_SYNC_URL?.trim() ||
		env.ELECTRIC_SYNC_URL?.trim() ||
		env.VITE_ELECTRIC_URL?.trim() ||
		apiTarget

	return {
		envDir,
		resolve: {
			alias: {
				"@": path.resolve(import.meta.dirname, "src"),
				"@plutus/db": path.resolve(import.meta.dirname, "../../packages/db/src"),
			},
		},
		plugins: [
			tailwindcss(),
			{
				// Google only accepts the localhost callback for local development.
				name: "redirect-loopback-ip-to-localhost",
				configureServer(server) {
					server.middlewares.use((req, res, next) => {
						const host = req.headers.host ?? ""
						if (host !== "127.0.0.1" && !host.startsWith("127.0.0.1:")) {
							next()
							return
						}
						const port = host.slice("127.0.0.1".length)
						res.statusCode = 307
						res.setHeader("Location", `http://localhost${port}${req.url ?? "/"}`)
						res.end()
					})
				},
			},
		],
		build: {
			manifest: true,
			target: "esnext",
			modulePreload: { polyfill: false },
		},
		server: {
			proxy: {
				"/api": {
					target: apiTarget,
					changeOrigin: false,
				},
				"/otlp": {
					target: apiTarget,
					changeOrigin: false,
				},
				"/v1/shape": {
					target: electricTarget,
					changeOrigin: true,
				},
			},
		},
	}
})
