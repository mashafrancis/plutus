/**
 * bklit Charts - effect/ui native SVG charts
 * 
 * Native d3-powered charts following bklit design language.
 */

// Core utilities
export {
	calcDimensions,
	createLinearScale,
	createTimeScale,
	createBandScale,
	getExtent,
	getTimeExtent,
	createGradient,
	createPattern,
	renderYAxis,
	renderTimeXAxis,
	renderCategoryXAxis,
	renderGrid,
	createTooltipContent,
	chartWrapper,
	CHART_COLORS,
	type ChartMargin,
	type ChartDimensions,
	type GradientStop,
	type TimeAccessor,
	type ValueAccessor,
} from "./core"

// Area charts
export {
	AreaChart,
	MultiAreaChart,
	type AreaDataPoint,
	type AreaChartProps,
	type MultiAreaSeries,
	type MultiAreaChartProps,
} from "./AreaChart"

// Bar charts
export {
	BarChart,
	ComparisonBarChart,
	waterfallData,
	type BarDataPoint,
	type BarSeries,
	type BarChartProps,
	type WaterfallDataPoint,
	type ComparisonBarChartProps,
} from "./BarChart"

// Sparklines
export {
	SparklineChart,
	TrendIndicator,
	CssSparkline,
	type SparklineVariant,
	type SparklineChartProps,
	type TrendIndicatorProps,
	type CssSparklineProps,
} from "./SparklineChart"

// Donut charts
export {
	DonutChart,
	RingChart,
	MultiRingChart,
	type DonutSegment,
	type DonutChartProps,
	type RingChartProps,
	type MultiRingData,
	type MultiRingChartProps,
} from "./DonutChart"

// Progress bars
export {
	ProgressBarChart,
	CohortBar,
	GoalProgress,
	BudgetProgress,
	StackedProgress,
	type ProgressVariant,
	type ProgressBarChartProps,
	type CohortSegment,
	type CohortBarProps,
	type GoalProgressProps,
	type BudgetProgressProps,
	type StackedProgressSegment,
	type StackedProgressProps,
} from "./ProgressBarChart"
