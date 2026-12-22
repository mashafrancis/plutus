/**
 * Creates an empty, timestamped migration file for the next schema change.
 *
 * Usage: bun run db:generate -- add_budget_table
 */
import { readdir, writeFile } from "node:fs/promises"
import path from "node:path"

const migrationsDir = path.resolve(import.meta.dirname, "../migrations")
const rawName = process.argv.slice(2).find((arg) => arg !== "--") ?? "change"
const name = rawName
	.toLowerCase()
	.replace(/[^a-z0-9]+/g, "_")
	.replace(/^_+|_+$/g, "")

const existing = (await readdir(migrationsDir)).filter((file) => /^\d+_.*\.sql$/.test(file))
const next = existing.reduce((max, file) => Math.max(max, Number.parseInt(file.split("_")[0] ?? "0", 10)), 0) + 1
const fileName = `${String(next).padStart(4, "0")}_${name || "change"}.sql`
const target = path.join(migrationsDir, fileName)

await writeFile(target, `-- ${fileName}\n\n`, { flag: "wx" })
console.log(`Created ${path.relative(process.cwd(), target)}`)
