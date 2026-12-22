/**
 * Plutus Entry Point
 * 
 * Pure effect/ui application entry.
 * No React imports - this is a native Effect UI app.
 */
import "./styles.css"
import { startRoot } from "./root/Root"

const container = document.getElementById("app") ?? document.body

startRoot(container)
