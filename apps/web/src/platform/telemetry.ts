/**
 * Telemetry Platform Service
 * 
 * Maple, Sentry, OpenPanel, and Databuddy integration.
 * No React imports - vanilla JS/TS.
 */

export interface TelemetryService {
	trackPageView: (path: string) => void
	trackEvent: (name: string, properties?: Record<string, unknown>) => void
	trackError: (error: Error, context?: Record<string, unknown>) => void
	identifyUser: (userId: string, traits?: Record<string, unknown>) => void
}

export const initTelemetry = (): void => {
	// Maple telemetry - will be enabled when VITE_MAPLE_INGEST_KEY is set
	// OpenPanel, Databuddy - placeholder for Phase 2
	console.debug("[telemetry] initialized")
}

export const telemetry: TelemetryService = {
	trackPageView: (path: string) => {
		console.debug("[telemetry] page view:", path)
	},

	trackEvent: (name: string, properties?: Record<string, unknown>) => {
		console.debug("[telemetry] event:", name, properties)
	},

	trackError: (error: Error, context?: Record<string, unknown>) => {
		console.error("[telemetry] error:", error, context)
	},

	identifyUser: (userId: string, traits?: Record<string, unknown>) => {
		console.debug("[telemetry] identify:", userId, traits)
	},
}
