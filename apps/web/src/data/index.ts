/**
 * Data Layer
 * 
 * Provides reactive data stores with ElectricSQL live sync when
 * VITE_ELECTRIC_URL is configured, falling back to HTTP API otherwise.
 */
export * from "./client.js"
export * from "./store.js"
export * from "./electric.js"
