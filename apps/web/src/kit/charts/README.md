# Charts

React-free port of [Bklit UI](https://bklit.com) registry sources. Fetched 2026-12-29 from `https://bklit.com/r/<name>.json` (etag `8cce8c00d3575da487bab4947caef5bd`, last-modified Fri, 25 Dec 2026 21:43:23 GMT). Skills lock commit `2dbc18a08e57d273603d05591f86029f5e445078`.

| Plutus                                             | Bklit registry item        | Notes                                                                                   |
| -------------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------- |
| `AreaChart` + `Area` + `Line`                      | `area-chart`, `line-chart` | `curveMonotoneX` areas, `curveNatural` lines, gradient fill 0.4 → 0, clip reveal 1100ms |
| `BarChart` + `Bar`                                 | `bar-chart`                | band padding 0.2, round caps `min(width/2, 8)`, grow animation                          |
| `PieChart`                                         | `pie-chart`                | d3 pie + arc, hover offset 10, donut is `innerRadius`                                   |
| `RingChart` + `Ring`                               | `ring-chart`               | stroke 12, gap 6, base inner 60, track `var(--border)`                                  |
| `LineSparkline` / `AreaSparkline` / `BarSparkline` | `sparkline`                | height 32, no tooltip                                                                   |
| `ProgressBarChart`                                 | `gauge-chart` linear       | linear track only                                                                       |
| `Grid`, `XAxis`, `YAxis`, `BarXAxis`               | `grid`, `x-axis`, `y-axis` | dashed `4,4` grid, 5 ticks, BarXAxis maxLabels 12                                       |
| `ChartTooltip`                                     | `chart-tooltip`            | rows, muted labels, mono tabular values                                                 |

## Deliberate deviations

- No React, `react-dom`, or Motion. Enter motion is CSS (`chart-reveal`, `chart-bar-grow`) at 1100ms `cubic-bezier(0.85, 0, 0.15, 1)`.
- NumberFlow rolling digits are static Geist Mono figures. Plutus type ramp forbids `font-bold` and arbitrary `text-[clamp()]`, so center stats use `text-kpi` / `text-xs`.
- Date pill is a solid capsule. Liquid-glass refraction needs the React tooltip portal.
- Crosshair and tooltip use CSS `:hover` / `:focus-within` columns instead of Motion springs.
- `--chart-1` … `--chart-5`, `--chart-positive`, and `--chart-negative` keep the existing Plutus palette. Other `--chart-*` tokens come from Bklit.
- `ShareBar` is a Plutus composition bar, not a Bklit registry item.
- ParentSize is a `ResizeObserver` mount that writes the measured CSS pixel size into the SVG viewBox. Charts stay view functions so pages keep `AreaChart(h, options)`.
- Below 420px, area charts keep 3 x ticks and bar charts keep 4 labels unless `showAllLabels` is set. Bklit defaults stay at 5 ticks and 12 bar labels on wider cards.
- `BarChart` keeps `onBarClick`, `selectedIndex`, and `referenceLine` because Insights and Budgets need them.
- Ring `arc` maps to Bklit `startAngle` / `endAngle` for the open budget and category rings.
- Left margin grows past Bklit's 40px when a currency tick is wider than the gutter. Cards shorter than 180px use a 12px top and 22px bottom margin so the plot stays readable.
- X positions fall back to the row index when a label is empty, repeated, or not a unique date. Bar bands are keyed by row index so blank cash-flow labels stay separate. Insights net-worth rows label only the first and last point.
- Pie slice tooltips are HTML siblings of the SVG. A hover mount shows the matching tooltip because HTML inside `<svg>` does not render.
- Missing series samples stay off the path. A shorter comparison period ends at its last sample instead of dropping to zero.
- Vertical grid lines use even columns. Bklit places them on the x-scale ticks. `fadeVertical` is unused because pages leave vertical grids off.
