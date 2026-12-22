/**
 * Applies the SQL files in packages/db/migrations in filename order.
 *
 * Usage: DATABASE_URL=postgres://... bun run db:migrate
 *
 * Applied files are recorded in the schema_migrations table, so running
 * the command again only applies new files.
 */
import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import { SQL } from "bun"

const migrationsDir = path.resolve(import.meta.dirname, "../migrations")

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
	console.error("DATABASE_URL is required to run migrations")
	process.exit(1)
}

const sql = new SQL(connectionString)

try {
	await sql.unsafe(`
		CREATE TABLE IF NOT EXISTS schema_migrations (
			name TEXT PRIMARY KEY,
			applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)
	`)

	const appliedRows = (await sql.unsafe("SELECT name FROM schema_migrations")) as Array<{ name: string }>
	const applied = new Set(appliedRows.map((row) => row.name))
	const files = (await readdir(migrationsDir)).filter((file) => file.endsWith(".sql")).sort()

	for (const file of files) {
		if (applied.has(file)) {
			console.log(`Skipping ${file}, already applied`)
			continue
		}
		const contents = await readFile(path.join(migrationsDir, file), "utf8")
		await sql.begin(async (tx) => {
			await tx.unsafe(contents)
			await tx.unsafe("INSERT INTO schema_migrations (name) VALUES ($1)", [file])
		})
		console.log(`Applied ${file}`)
	}
} finally {
	await sql.close()
}
