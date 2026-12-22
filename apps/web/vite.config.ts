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

	process.env.VITE_API_URL ||= env.API_URL?.trim() || "http://localhost:8787"
	process.env.VITE_ELECTRIC_SYNC_URL ||= env.ELECTRIC_SYNC_URL?.trim() || "http://localhost:8788"

	return {
		envDir,
		resolve: {
			alias: {
				"@": path.resolve(import.meta.dirname, "src"),
				"@plutus/db": path.resolve(import.meta.dirname, "../../packages/db/src"),
			},
		},
		plugins: [tailwindcss()],
		build: {
			manifest: true,
			target: "esnext",
			modulePreload: { polyfill: false },
		},
		server: {
			proxy: {
				"/api": {
					target: process.env.VITE_API_URL,
					changeOrigin: true,
				},
			},
		},
	}
})
