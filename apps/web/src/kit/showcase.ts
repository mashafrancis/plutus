/**
 * UI Kit Showcase
 * 
 * Live documentation and examples for the Plutus UI Kit.
 * All examples are pure effect/ui - no React.
 */
import {
	html,
	Button,
	Badge,
	DeltaBadge,
	CountBadge,
	StatusBadge,
	Frame,
	FrameHeader,
	FrameTitle,
	FrameDescription,
	FramePanel,
	FrameFooter,
	Card,
	CardContent,
	Input,
	Textarea,
	InputGroup,
	InputGroupAddon,
	Select,
	Checkbox,
	Switch,
	Tabs,
	Alert,
	AlertTitle,
	AlertDescription,
	Progress,
	HatchedProgress,
	CircularProgress,
	Skeleton,
	SkeletonText,
	SkeletonCircle,
	EmptyState,
	EmptyStateHeader,
	EmptyStateMedia,
	EmptyStateTitle,
	EmptyStateDescription,
	EmptyStateContent,
	Avatar,
	AvatarGroup,
	Separator,
	KpiTile,
	KpiBand,
	AreaChart,
	BarChart,
	SparklineChart,
	TrendIndicator,
	DonutChart,
	RingChart,
	MultiRingChart,
	ProgressBarChart,
	CohortBar,
	GoalProgress,
	BudgetProgress,
} from "./index"

const Section = (title: string, description: string, content: string): string =>
	html(
		"section",
		{ class: "mb-16" },
		html("h2", { class: "text-2xl font-bold mb-2" }, title),
		html("p", { class: "text-muted-foreground mb-6" }, description),
		content,
	)

const Example = (title: string, content: string): string =>
	html(
		"div",
		{ class: "mb-8" },
		html("h3", { class: "text-lg font-semibold mb-4 text-muted-foreground" }, title),
		html("div", { class: "p-6 bg-background rounded-lg border" }, content),
	)

const ExampleGrid = (content: string): string =>
	html("div", { class: "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" }, content)

export const renderKitShowcase = (): string => {
	const header = html(
		"header",
		{ class: "mb-12 pb-8 border-b" },
		html("h1", { class: "text-4xl font-bold mb-4" }, "Plutus UI Kit"),
		html(
			"p",
			{ class: "text-xl text-muted-foreground max-w-2xl" },
			"Maple-style effect/ui Design System with Tailwind v4 tokens matching ReUI Pro's financial aesthetic. Zero React - pure DOM-based rendering.",
		),
		html(
			"div",
			{ class: "flex gap-3 mt-6" },
			Badge({ variant: "primary-light" }, "Phase 2"),
			Badge({ variant: "success-light" }, "effect/ui"),
			Badge({ variant: "info-light" }, "Tailwind v4"),
		),
	)

	const primitives = Section(
		"Primitives",
		"Core UI building blocks following bklit design language.",
		[
			Example(
				"Buttons",
				html(
					"div",
					{ class: "flex flex-wrap items-center gap-3" },
					Button({ variant: "default" }, "Default"),
					Button({ variant: "secondary" }, "Secondary"),
					Button({ variant: "outline" }, "Outline"),
					Button({ variant: "ghost" }, "Ghost"),
					Button({ variant: "destructive" }, "Destructive"),
					Button({ size: "sm" }, "Small"),
					Button({ size: "lg" }, "Large"),
					Button({ disabled: true }, "Disabled"),
				),
			),
			Example(
				"Badges",
				html(
					"div",
					{ class: "flex flex-wrap items-center gap-3" },
					Badge({ variant: "default" }, "Default"),
					Badge({ variant: "success-light" }, "Success"),
					Badge({ variant: "warning-light" }, "Warning"),
					Badge({ variant: "destructive-light" }, "Error"),
					Badge({ variant: "info-light" }, "Info"),
					Badge({ variant: "primary-light" }, "Primary"),
					DeltaBadge(12.5, { format: "percent" }),
					DeltaBadge(-8.3, { format: "percent" }),
					CountBadge(42),
					StatusBadge("success-light", "Active"),
				),
			),
			Example(
				"Inputs",
				html(
					"div",
					{ class: "grid grid-cols-2 gap-4" },
					html(
						"div",
						{},
						html("label", { class: "block text-sm font-medium mb-1" }, "Email"),
						Input({ type: "email", placeholder: "you@example.com" }),
					),
					html(
						"div",
						{},
						html("label", { class: "block text-sm font-medium mb-1" }, "Amount"),
						InputGroup(
							{},
							InputGroupAddon({}, "$"),
							Input({ type: "number", placeholder: "0.00" }),
						),
					),
					html(
						"div",
						{},
						html("label", { class: "block text-sm font-medium mb-1" }, "Category"),
						Select({
							placeholder: "Select category...",
							options: [
								{ value: "food", label: "Food & Dining" },
								{ value: "transport", label: "Transportation" },
							],
						}),
					),
					html(
						"div",
						{},
						html("label", { class: "block text-sm font-medium mb-1" }, "Notes"),
						Textarea({ placeholder: "Add notes...", rows: 2 }),
					),
					html(
						"div",
						{ class: "flex items-center gap-4 col-span-2" },
						html("div", { class: "flex items-center gap-2" },
							Checkbox({ id: "recurring" }),
							html("label", { for: "recurring" }, "Recurring"),
						),
						html("div", { class: "flex items-center gap-2" },
							Switch({ id: "active", checked: true }),
							html("label", { for: "active" }, "Active"),
						),
					),
				),
			),
			Example(
				"Alerts",
				html(
					"div",
					{ class: "space-y-4" },
					Alert(
						{ variant: "default" },
						AlertTitle(null, "Information"),
						AlertDescription(null, "This is a default alert message."),
					),
					Alert(
						{ variant: "success" },
						AlertTitle(null, "Success"),
						AlertDescription(null, "Your changes have been saved."),
					),
					Alert(
						{ variant: "warning" },
						AlertTitle(null, "Warning"),
						AlertDescription(null, "Your subscription expires in 3 days."),
					),
					Alert(
						{ variant: "destructive" },
						AlertTitle(null, "Error"),
						AlertDescription(null, "Failed to process payment."),
					),
				),
			),
			Example(
				"Progress",
				html(
					"div",
					{ class: "space-y-4" },
					Progress({ value: 60, max: 100 }),
					HatchedProgress({ value: 45, max: 100 }),
					html(
						"div",
						{ class: "flex gap-6" },
						CircularProgress({ value: 25, size: 80 }),
						CircularProgress({ value: 60, size: 80 }),
						CircularProgress({ value: 90, size: 80 }),
					),
				),
			),
			Example(
				"Skeletons",
				html(
					"div",
					{ class: "space-y-4" },
					html(
						"div",
						{ class: "flex items-center gap-4" },
						SkeletonCircle({ size: 48 }),
						html(
							"div",
							{ class: "flex-1" },
							SkeletonText({ width: "50%", class: "mb-2" }),
							SkeletonText({ width: "75%" }),
						),
					),
					Skeleton({ width: "100%", height: 100, class: "rounded-lg" }),
				),
			),
			Example(
				"Avatars",
				html(
					"div",
					{ class: "flex items-center gap-4" },
					Avatar({ name: "John Doe", size: "sm" }),
					Avatar({ name: "Jane Smith", size: "default" }),
					Avatar({ name: "Alex Johnson", size: "lg" }),
					AvatarGroup({
						max: 3,
						avatars: [
							{ name: "Alice" },
							{ name: "Bob" },
							{ name: "Charlie" },
							{ name: "David" },
							{ name: "Eve" },
						],
					}),
				),
			),
		].join(""),
	)

	const frames = Section(
		"Frames & Cards",
		"Container components with headers, panels, and footers.",
		[
			Example(
				"Frame with Header",
				Frame(
					{ variant: "elevated" },
					FrameHeader(
						{},
						html(
							"div",
							{},
							FrameTitle(null, "Account Overview"),
							FrameDescription(null, "Summary of your financial accounts"),
						),
						Button({ size: "sm" }, "Add Account"),
					),
					FramePanel(
						{},
						html("div", { class: "text-center py-8 text-muted-foreground" }, "No accounts yet"),
					),
					FrameFooter({}, html("span", { class: "text-sm text-muted-foreground" }, "Last updated: Just now")),
				),
			),
			Example(
				"Card Variants",
				ExampleGrid(
					[
						Card(
							{ variant: "default" },
							CardContent({}, html("div", { class: "text-center py-4" }, "Default Card")),
						),
						Card(
							{ variant: "elevated" },
							CardContent({}, html("div", { class: "text-center py-4" }, "Elevated Card")),
						),
						Card(
							{ variant: "outline" },
							CardContent({}, html("div", { class: "text-center py-4" }, "Outlined Card")),
						),
					].join(""),
				),
			),
		].join(""),
	)

	const tabs = Section(
		"Tabs",
		"Tab navigation for switching between views.",
		Example(
			"Default Tabs",
			Tabs({
				tabs: [
					{ id: "overview", label: "Overview" },
					{ id: "analytics", label: "Analytics" },
					{ id: "reports", label: "Reports" },
				],
				activeTab: "overview",
			}),
		),
	)

	const emptyStates = Section(
		"Empty States",
		"Placeholder UI for empty data states.",
		Example(
			"Empty State",
			EmptyState(
				null,
				EmptyStateHeader(
					null,
					EmptyStateMedia(null, "📊"),
				),
				EmptyStateContent(
					null,
					EmptyStateTitle(null, "No transactions"),
					EmptyStateDescription(null, "Start tracking by adding your first transaction."),
				),
				Button({ size: "sm" }, "Add Transaction"),
			),
		),
	)

	const kpiComposites = Section(
		"Finance Composites - KPIs",
		"Dashboard KPI tiles and bands following dashboard-8 pattern.",
		[
			Example(
				"KPI Tiles",
				ExampleGrid(
					[
						KpiTile({
							title: "Total Balance",
							value: 125430.5,
							format: "currency",
							delta: 8.5,
							deltaLabel: "vs last month",
							sparkline: [65, 70, 68, 72, 78, 82, 85, 88, 92, 95],
						}),
						KpiTile({
							title: "Monthly Income",
							value: 12500,
							format: "currency",
							delta: 12.3,
						}),
						KpiTile({
							title: "Savings Rate",
							value: 0.342,
							format: "percent",
							delta: -2.1,
						}),
					].join(""),
				),
			),
			Example(
				"KPI Band",
				KpiBand({
					tiles: [
						{ title: "Net Worth", value: 285000, format: "currency", delta: 15.2 },
						{ title: "Cash Flow", value: 3240, format: "currency", delta: 8.1 },
						{ title: "Investments", value: 156000, format: "currency", delta: -3.4 },
						{ title: "Debt", value: 42000, format: "currency", delta: -12.0 },
					],
				}),
			),
		].join(""),
	)

	const charts = Section(
		"bklit Charts",
		"Native d3-powered SVG charts following bklit design language.",
		[
			Example(
				"Area Chart",
				AreaChart({
					data: Array.from({ length: 12 }, (_, i) => ({
						date: new Date(2026, i, 1),
						value: 100000 + Math.random() * 50000 + i * 5000,
						comparison: 90000 + i * 4000,
					})),
					width: 600,
					height: 200,
					showComparison: true,
					valueFormat: "currency",
				}),
			),
			Example(
				"Bar Chart",
				BarChart({
					data: [
						{ category: "Jan", value: 4200 },
						{ category: "Feb", value: 3800 },
						{ category: "Mar", value: 5100 },
						{ category: "Apr", value: 4700 },
						{ category: "May", value: 5500 },
						{ category: "Jun", value: 4900 },
					],
					width: 600,
					height: 200,
					valueFormat: "currency",
				}),
			),
			Example(
				"Sparklines",
				html(
					"div",
					{ class: "flex flex-wrap items-center gap-8" },
					html(
						"div",
						{ class: "flex items-center gap-3" },
						SparklineChart({
							data: [65, 70, 68, 72, 78, 82, 85, 88, 92, 95],
							variant: "line",
							width: 100,
							height: 32,
						}),
						TrendIndicator({ value: 12.5 }),
					),
					html(
						"div",
						{ class: "flex items-center gap-3" },
						SparklineChart({
							data: [85, 82, 78, 75, 72, 68, 65, 62, 58, 55],
							variant: "area",
							width: 100,
							height: 32,
							color: "var(--color-chart-negative)",
						}),
						TrendIndicator({ value: -8.3 }),
					),
					html(
						"div",
						{},
						SparklineChart({
							data: [30, 45, 25, 60, 35, 55, 40, 70, 45, 65],
							variant: "bar",
							width: 100,
							height: 32,
						}),
					),
				),
			),
			Example(
				"Donut Chart",
				html(
					"div",
					{ class: "flex flex-wrap gap-8" },
					DonutChart({
						data: [
							{ id: "stocks", label: "Stocks", value: 65000, color: "var(--color-chart-1)" },
							{ id: "bonds", label: "Bonds", value: 25000, color: "var(--color-chart-2)" },
							{ id: "real-estate", label: "Real Estate", value: 35000, color: "var(--color-chart-3)" },
							{ id: "cash", label: "Cash", value: 15000, color: "var(--color-chart-4)" },
						],
						size: 180,
						centerValue: "$140K",
						centerLabel: "Total",
						valueFormat: "currency",
					}),
					html(
						"div",
						{ class: "flex gap-6 items-center" },
						RingChart({
							value: 72,
							size: 100,
							valueLabel: "Goal",
						}),
						MultiRingChart({
							data: [
								{ id: "savings", label: "Savings", value: 15000, max: 25000, color: "var(--color-chart-1)" },
								{ id: "invest", label: "Invest", value: 48000, max: 50000, color: "var(--color-chart-2)" },
								{ id: "debt", label: "Debt Paid", value: 8000, max: 15000, color: "var(--color-chart-3)" },
							],
							size: 140,
						}),
					),
				),
			),
			Example(
				"Progress Bars",
				html(
					"div",
					{ class: "space-y-6" },
					ProgressBarChart({
						value: 72,
						label: "Monthly Budget",
						valueFormat: "percent",
						hatched: true,
					}),
					GoalProgress({
						current: 15000,
						target: 25000,
						label: "Emergency Fund",
					}),
					BudgetProgress({
						spent: 8240,
						budget: 9000,
						label: "December Budget",
					}),
					CohortBar({
						segments: [
							{ id: "housing", label: "Housing", value: 2800, color: "var(--color-chart-1)" },
							{ id: "food", label: "Food", value: 1200, color: "var(--color-chart-2)" },
							{ id: "transport", label: "Transport", value: 850, color: "var(--color-chart-3)" },
							{ id: "other", label: "Other", value: 3390, color: "var(--color-chart-4)" },
						],
						height: 32,
					}),
				),
			),
		].join(""),
	)

	const content = html(
		"div",
		{ class: "max-w-7xl mx-auto px-6 py-12" },
		header,
		primitives,
		frames,
		tabs,
		emptyStates,
		Separator(),
		kpiComposites,
		Separator(),
		charts,
	)

	return content
}
