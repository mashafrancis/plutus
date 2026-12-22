/** A positioned text run, the subset of a pdfjs TextItem that layout needs. */
export interface TextRun {
	readonly str: string
	readonly x: number
	readonly y: number
	readonly width: number
	/** Width of one character, used to turn horizontal gaps into spaces. */
	readonly charWidth: number
}

/** Runs whose baselines differ by less than this share a line. */
const LINE_TOLERANCE = 2

/**
 * Rebuilds the visual lines of a page from positioned text runs, the way
 * `pdftotext -layout` does. Runs are grouped by baseline, ordered left to
 * right, and separated by spaces sized to the gaps between them.
 */
export const reconstructLines = (runs: ReadonlyArray<TextRun>): string => {
	const visible = runs.filter((run) => run.str.trim().length > 0).sort((a, b) => b.y - a.y || a.x - b.x)
	const lines: TextRun[][] = []
	for (const run of visible) {
		const line = lines.at(-1)
		const anchor = line?.[0]
		if (line && anchor && Math.abs(anchor.y - run.y) <= LINE_TOLERANCE) line.push(run)
		else lines.push([run])
	}

	return lines
		.map((line) => {
			const ordered = [...line].sort((a, b) => a.x - b.x)
			let text = ""
			let end = 0
			for (const [index, run] of ordered.entries()) {
				const charWidth = run.charWidth > 0 ? run.charWidth : 4
				if (index === 0) {
					text += " ".repeat(Math.max(0, Math.round(run.x / charWidth)))
				} else {
					const gap = run.x - end
					const spaces = gap > charWidth * 0.25 ? Math.max(1, Math.round(gap / charWidth)) : 0
					text += " ".repeat(spaces)
				}
				text += run.str
				end = run.x + run.width
			}
			return text.trimEnd()
		})
		.join("\n")
}
