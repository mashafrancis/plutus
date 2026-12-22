/**
 * Landing Page
 * 
 * Editorial finance hero with interactive preview and clear CTA.
 */
import { html, cx, formatCurrency, formatPercent } from "../kit/primitives/html"
import { Button } from "../kit/primitives/Button"
import { Frame, FramePanel, Card, CardContent } from "../kit/primitives/Frame"
import { Badge } from "../kit/primitives/Badge"
import { SparklineChart, TrendIndicator } from "../kit/charts"
import type { AreaDataPoint } from "../kit/charts"
import { getGoogleAuthUrl } from "../platform/auth"

const mockNetWorthData: AreaDataPoint[] = Array.from({ length: 30 }, (_, i) => ({
	date: new Date(Date.now() - (29 - i) * 24 * 60 * 60 * 1000),
	value: 45000 + Math.sin(i / 5) * 5000 + i * 500 + Math.random() * 1000,
}))

const mockFeatures = [
	{
		icon: `<svg class="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
		title: "Multi-Currency Tracking",
		description: "Track accounts in any currency with automatic exchange rate conversion.",
	},
	{
		icon: `<svg class="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>`,
		title: "Investment Portfolio",
		description: "Monitor stocks, ETFs, crypto, and more with daily performance snapshots.",
	},
	{
		icon: `<svg class="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>`,
		title: "Subscription Manager",
		description: "Never miss a renewal with smart alerts and spending analytics.",
	},
	{
		icon: `<svg class="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48 2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48 2.83-2.83"/></svg>`,
		title: "Financial Goals",
		description: "Set savings goals and track progress with milestone notifications.",
	},
]

const mockStats = [
	{ label: "Active Users", value: "10,000+", trend: 12 },
	{ label: "Transactions Tracked", value: "$2.5B+", trend: 24 },
	{ label: "Goals Achieved", value: "50,000+", trend: 18 },
]

export const renderLandingPage = (): string => {
	const heroSection = html(
		"section",
		{ class: "relative min-h-[80vh] flex items-center justify-center overflow-hidden" },
		html(
			"div",
			{ class: "absolute inset-0 bg-gradient-to-br from-primary/10 via-background to-background" },
		),
		html(
			"div",
			{ class: "relative z-10 max-w-6xl mx-auto px-6 py-16 text-center" },
			html(
				"div",
				{ class: "mb-6" },
				Badge({ variant: "primary-light" }, "Now in Public Beta"),
			),
			html(
				"h1",
				{ class: "text-5xl md:text-7xl font-bold tracking-tight mb-6" },
				html("span", { class: "text-foreground" }, "Take control of your"),
				html("br"),
				html("span", { class: "text-primary" }, "financial future"),
			),
			html(
				"p",
				{ class: "text-xl text-muted-foreground max-w-2xl mx-auto mb-10" },
				"Plutus brings all your finances together — accounts, investments, subscriptions, and goals — with real-time insights and intelligent tracking.",
			),
			html(
				"div",
				{ class: "flex flex-wrap justify-center gap-4 mb-16" },
				`<a href="${getGoogleAuthUrl()}">${Button({ variant: "default", size: "lg" }, "Get Started Free")}</a>`,
				`<a href="/dashboard" data-action="demo">${Button({ variant: "outline", size: "lg" }, "View Demo")}</a>`,
			),
			html(
				"div",
				{ class: "relative max-w-4xl mx-auto" },
				html(
					"div",
					{ class: "rounded-xl border border-border bg-card shadow-2xl overflow-hidden" },
					html(
						"div",
						{ class: "p-6 border-b border-border bg-muted/30" },
						html(
							"div",
							{ class: "flex items-center justify-between" },
							html(
								"div",
								null,
								html("span", { class: "text-sm text-muted-foreground" }, "Net Worth"),
								html(
									"div",
									{ class: "flex items-baseline gap-2" },
									html("span", { class: "text-3xl font-bold tabular-nums" }, formatCurrency(78450)),
									TrendIndicator({ value: 12.4, showValue: true }),
								),
							),
							html(
								"div",
								{ class: "text-right" },
								html("span", { class: "text-sm text-muted-foreground" }, "This Month"),
								html("div", { class: "text-lg font-semibold text-success" }, `+${formatCurrency(2340)}`),
							),
						),
					),
					html(
						"div",
						{ class: "p-6" },
						SparklineChart({
							data: mockNetWorthData.map((d) => d.value),
							width: 800,
							height: 150,
							color: "var(--color-primary)",
							showArea: true,
						}),
					),
				),
			),
		),
	)

	const featuresSection = html(
		"section",
		{ class: "py-24 px-6 bg-muted/30" },
		html(
			"div",
			{ class: "max-w-6xl mx-auto" },
			html(
				"div",
				{ class: "text-center mb-16" },
				html("h2", { class: "text-3xl md:text-4xl font-bold mb-4" }, "Everything you need to master your money"),
				html(
					"p",
					{ class: "text-lg text-muted-foreground max-w-2xl mx-auto" },
					"Powerful features designed for modern personal finance management.",
				),
			),
			html(
				"div",
				{ class: "grid md:grid-cols-2 lg:grid-cols-4 gap-6" },
				...mockFeatures.map((feature) =>
					Card(
						{ class: "text-center hover:border-primary/50 transition-colors" },
						CardContent(
							{ class: "pt-6" },
							html(
								"div",
								{ class: "size-12 rounded-lg bg-primary/10 text-primary flex items-center justify-center mx-auto mb-4" },
								feature.icon,
							),
							html("h3", { class: "text-lg font-semibold mb-2" }, feature.title),
							html("p", { class: "text-sm text-muted-foreground" }, feature.description),
						),
					),
				),
			),
		),
	)

	const statsSection = html(
		"section",
		{ class: "py-24 px-6" },
		html(
			"div",
			{ class: "max-w-4xl mx-auto" },
			html(
				"div",
				{ class: "grid md:grid-cols-3 gap-8 text-center" },
				...mockStats.map((stat) =>
					html(
						"div",
						null,
						html("div", { class: "text-4xl font-bold text-primary mb-2" }, stat.value),
						html(
							"div",
							{ class: "flex items-center justify-center gap-2" },
							html("span", { class: "text-muted-foreground" }, stat.label),
							html("span", { class: "text-sm text-success" }, `↑${stat.trend}%`),
						),
					),
				),
			),
		),
	)

	const ctaSection = html(
		"section",
		{ class: "py-24 px-6 bg-primary/5" },
		html(
			"div",
			{ class: "max-w-4xl mx-auto text-center" },
			html("h2", { class: "text-3xl md:text-4xl font-bold mb-4" }, "Start your financial journey today"),
			html(
				"p",
				{ class: "text-lg text-muted-foreground mb-8" },
				"Join thousands of users who have taken control of their finances with Plutus.",
			),
			`<a href="${getGoogleAuthUrl()}">${Button({ variant: "default", size: "lg" }, "Sign Up with Google")}</a>`,
		),
	)

	const footer = html(
		"footer",
		{ class: "py-12 px-6 border-t border-border" },
		html(
			"div",
			{ class: "max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6" },
			html(
				"div",
				{ class: "flex items-center gap-2" },
				html("span", { class: "text-xl font-bold text-primary" }, "Plutus"),
				html("span", { class: "text-muted-foreground" }, "Personal Finance"),
			),
			html("p", { class: "text-sm text-muted-foreground" }, `© ${new Date().getFullYear()} Plutus. All rights reserved.`),
		),
	)

	return html(
		"div",
		{ class: "min-h-screen bg-background text-foreground" },
		heroSection,
		featuresSection,
		statsSection,
		ctaSection,
		footer,
	)
}
