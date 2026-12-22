export interface Point {
	readonly x: number
	readonly y: number
}

export const finite = (value: number): number => (Number.isFinite(value) ? value : 0)

export const round = (value: number): number => Math.round(finite(value) * 100) / 100

/** Monotone cubic interpolation through the points, matching d3's curveMonotoneX. */
export const monotonePath = (points: ReadonlyArray<Point>): string => {
	if (points.length === 0) return ""
	const first = points[0]
	if (!first) return ""
	if (points.length === 1) return `M${round(first.x)},${round(first.y)}`
	if (points.length === 2) {
		const second = points[1]
		if (!second) return ""
		return `M${round(first.x)},${round(first.y)} L${round(second.x)},${round(second.y)}`
	}

	const n = points.length
	const slopes: number[] = []
	for (let i = 0; i < n - 1; i++) {
		const a = points[i]
		const b = points[i + 1]
		if (!a || !b) continue
		const dx = b.x - a.x
		slopes.push(dx === 0 ? 0 : (b.y - a.y) / dx)
	}

	const tangents: number[] = [slopes[0] ?? 0]
	for (let i = 1; i < n - 1; i++) {
		const previous = slopes[i - 1] ?? 0
		const next = slopes[i] ?? 0
		if (previous * next <= 0) {
			tangents.push(0)
		} else {
			const a = points[i - 1]
			const b = points[i]
			const c = points[i + 1]
			if (!a || !b || !c) {
				tangents.push(0)
				continue
			}
			const h0 = b.x - a.x
			const h1 = c.x - b.x
			const common = h0 + h1
			const denominator = (common + h1) / previous + (common + h0) / next
			tangents.push(denominator === 0 ? 0 : (3 * common) / denominator)
		}
	}
	tangents.push(slopes[n - 2] ?? 0)

	let path = `M${round(first.x)},${round(first.y)}`
	for (let i = 0; i < n - 1; i++) {
		const a = points[i]
		const b = points[i + 1]
		if (!a || !b) continue
		const dx = (b.x - a.x) / 3
		path += ` C${round(a.x + dx)},${round(a.y + dx * (tangents[i] ?? 0))} ${round(b.x - dx)},${round(b.y - dx * (tangents[i + 1] ?? 0))} ${round(b.x)},${round(b.y)}`
	}
	return path
}

export const extent = (values: ReadonlyArray<number>): { readonly min: number; readonly max: number } => {
	let min = Number.POSITIVE_INFINITY
	let max = Number.NEGATIVE_INFINITY
	for (const value of values) {
		const safe = finite(value)
		if (safe < min) min = safe
		if (safe > max) max = safe
	}
	if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 }
	if (min === max) return { min: min - 1, max: max + 1 }
	return { min, max }
}

export const polar = (cx: number, cy: number, radius: number, angle: number): Point => ({
	x: cx + radius * Math.cos(angle),
	y: cy + radius * Math.sin(angle),
})

export const arcPath = (
	cx: number,
	cy: number,
	outerRadius: number,
	innerRadius: number,
	start: number,
	end: number,
): string => {
	const sweep = end - start
	if (sweep <= 0) return ""
	const large = sweep > Math.PI ? 1 : 0
	if (sweep >= Math.PI * 2 - 0.0001) {
		const mid = start + Math.PI
		return [
			arcPath(cx, cy, outerRadius, innerRadius, start, mid),
			arcPath(cx, cy, outerRadius, innerRadius, mid, start + Math.PI * 2 - 0.0001),
		].join(" ")
	}
	const outerStart = polar(cx, cy, outerRadius, start)
	const outerEnd = polar(cx, cy, outerRadius, end)
	if (innerRadius <= 0) {
		return `M${round(cx)},${round(cy)} L${round(outerStart.x)},${round(outerStart.y)} A${round(outerRadius)},${round(outerRadius)} 0 ${large} 1 ${round(outerEnd.x)},${round(outerEnd.y)} Z`
	}
	const innerEnd = polar(cx, cy, innerRadius, end)
	const innerStart = polar(cx, cy, innerRadius, start)
	return `M${round(outerStart.x)},${round(outerStart.y)} A${round(outerRadius)},${round(outerRadius)} 0 ${large} 1 ${round(outerEnd.x)},${round(outerEnd.y)} L${round(innerEnd.x)},${round(innerEnd.y)} A${round(innerRadius)},${round(innerRadius)} 0 ${large} 0 ${round(innerStart.x)},${round(innerStart.y)} Z`
}

export const chartPalette = [
	"var(--chart-1)",
	"var(--chart-2)",
	"var(--chart-3)",
	"var(--chart-4)",
	"var(--chart-5)",
] as const

export const paletteColor = (index: number): string =>
	chartPalette[((index % chartPalette.length) + chartPalette.length) % chartPalette.length] ?? "var(--chart-1)"
